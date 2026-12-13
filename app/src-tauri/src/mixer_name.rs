// Windows volume mixer integration.
//
// All of the app's sound is played by WebView2 (Web Audio), whose audio runs in a child
// `msedgewebview2.exe` process. Windows therefore lists it in the volume mixer as
// "Microsoft Edge WebView2" (or not recognisably at all), so the user can't find the app there
// and ends up changing the whole system volume. This module watches the audio sessions of every
// output device and, for each one that belongs to our process tree, sets the mixer's display
// name to the app's name and its icon to our .exe. The volume slider itself is native Windows:
// once the entry is recognisable, it just works.
//
// Sessions appear when a page starts playing and can be recreated (device change, WebView2
// restarting its audio service), so a low-frequency background poll keeps them labelled.

#[cfg(windows)]
mod imp {
    use std::collections::HashMap;
    use std::time::Duration;

    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Media::Audio::{
        DEVICE_STATE_ACTIVE, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        MMDeviceEnumerator, eRender,
    };
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    };
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows::core::{GUID, HSTRING, Interface};

    /// How often sessions are re-checked. Cheap (a few COM calls); the name shows up in the
    /// mixer at most this long after the first sound.
    const POLL: Duration = Duration::from_secs(2);

    /// Starts the background labeller. Never fails: if COM or audio is unavailable the app
    /// simply keeps the default mixer entry.
    pub fn start(display_name: String) {
        let icon = std::env::current_exe()
            .map(|p| format!("{},0", p.display()))
            .unwrap_or_default();
        let _ = std::thread::Builder::new().name("mixer-name".into()).spawn(move || {
            // SAFETY: plain COM initialisation for this dedicated thread.
            if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
                return;
            }
            let me = std::process::id();
            loop {
                let _ = label_sessions(me, &display_name, &icon);
                std::thread::sleep(POLL);
            }
        });
    }

    /// Labels every render session owned by `root` or one of its descendants.
    /// Returns how many sessions belong to us (labelled now or already labelled).
    pub fn label_sessions(root: u32, display_name: &str, icon: &str) -> windows::core::Result<usize> {
        let parents = process_parents();
        let name = HSTRING::from(display_name);
        let icon_h = HSTRING::from(icon);
        let mut ours = 0;
        // SAFETY: standard Core Audio enumeration; every interface is reference counted by the
        // `windows` crate and the only raw buffer (GetDisplayName) is freed with CoTaskMemFree.
        unsafe {
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let list = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
            for d in 0..list.GetCount()? {
                let Ok(device) = list.Item(d) else { continue };
                let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
                    continue;
                };
                let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
                for s in 0..sessions.GetCount().unwrap_or(0) {
                    let Ok(control) = sessions.GetSession(s) else { continue };
                    let Ok(control) = control.cast::<IAudioSessionControl2>() else { continue };
                    let Ok(pid) = control.GetProcessId() else { continue };
                    if !is_descendant(pid, root, &parents) {
                        continue;
                    }
                    ours += 1;
                    let current = match control.GetDisplayName() {
                        Ok(p) => {
                            let text = p.to_string().unwrap_or_default();
                            CoTaskMemFree(Some(p.0 as *const _));
                            text
                        }
                        Err(_) => String::new(),
                    };
                    if current != display_name {
                        let _ = control.SetDisplayName(&name, std::ptr::null::<GUID>());
                        if !icon.is_empty() {
                            let _ = control.SetIconPath(&icon_h, std::ptr::null::<GUID>());
                        }
                    }
                }
            }
        }
        Ok(ours)
    }

    /// Snapshot of pid → parent pid for every running process.
    fn process_parents() -> HashMap<u32, u32> {
        let mut map = HashMap::new();
        // SAFETY: Toolhelp snapshot walk with a correctly sized PROCESSENTRY32W; handle closed.
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return map };
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut ok = Process32FirstW(snap, &mut entry).is_ok();
            while ok {
                map.insert(entry.th32ProcessID, entry.th32ParentProcessID);
                ok = Process32NextW(snap, &mut entry).is_ok();
            }
            let _ = CloseHandle(snap);
        }
        map
    }

    /// True if `pid` is `root` or descends from it. Depth-limited because Windows reuses pids,
    /// so a stale parent link could otherwise form a cycle.
    pub(super) fn is_descendant(pid: u32, root: u32, parents: &HashMap<u32, u32>) -> bool {
        let mut cur = pid;
        for _ in 0..16 {
            if cur == root {
                return true;
            }
            match parents.get(&cur) {
                Some(&p) if p != 0 && p != cur => cur = p,
                _ => return false,
            }
        }
        false
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn descendant_walks_the_tree() {
            // 10 (app) → 20 (webview browser) → 30 (audio utility); 40 is unrelated.
            let parents = HashMap::from([(20, 10), (30, 20), (40, 1), (10, 1)]);
            assert!(is_descendant(10, 10, &parents));
            assert!(is_descendant(30, 10, &parents));
            assert!(!is_descendant(40, 10, &parents));
            assert!(!is_descendant(99, 10, &parents));
        }

        #[test]
        fn descendant_survives_pid_cycles() {
            let parents = HashMap::from([(5, 6), (6, 5)]);
            assert!(!is_descendant(5, 10, &parents));
        }

        /// Real end-to-end check: a child process plays a sound, we label its session from this
        /// (other) process and read the label back. Needs an output device, so it's opt-in:
        /// `cargo test mixer_name -- --ignored`.
        #[test]
        #[ignore]
        fn labels_a_child_process_session() {
            let wav = std::env::temp_dir().join("sampler-lab-mixer-test.wav");
            let spec = hound::WavSpec {
                channels: 1,
                sample_rate: 44_100,
                bits_per_sample: 16,
                sample_format: hound::SampleFormat::Int,
            };
            let mut w = hound::WavWriter::create(&wav, spec).unwrap();
            for i in 0..44_100 * 8 {
                // Nearly silent tone: enough to open a session without bothering anyone.
                let v = ((i as f32 * 440.0 * std::f32::consts::TAU / 44_100.0).sin() * 30.0) as i16;
                w.write_sample(v).unwrap();
            }
            w.finalize().unwrap();
            let mut child = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command"])
                .arg(format!("(New-Object Media.SoundPlayer '{}').PlaySync()", wav.display()))
                .spawn()
                .unwrap();
            unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok().unwrap() };
            let me = std::process::id();
            let mut found = 0;
            for _ in 0..20 {
                std::thread::sleep(Duration::from_millis(250));
                found = label_sessions(me, "Sampler Lab (prueba)", "").unwrap();
                if found > 0 {
                    break;
                }
            }
            // Second pass reads back what the first one wrote (no-op if already labelled).
            std::thread::sleep(Duration::from_millis(300));
            let names = session_names(me);
            let _ = child.kill();
            assert!(found > 0, "the child's audio session was not found");
            assert!(names.iter().any(|n| n == "Sampler Lab (prueba)"), "names: {names:?}");
        }

        fn session_names(root: u32) -> Vec<String> {
            let parents = process_parents();
            let mut out = vec![];
            unsafe {
                let devices: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).unwrap();
                let list = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE).unwrap();
                for d in 0..list.GetCount().unwrap() {
                    let device = list.Item(d).unwrap();
                    let manager = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None).unwrap();
                    let sessions = manager.GetSessionEnumerator().unwrap();
                    for s in 0..sessions.GetCount().unwrap() {
                        let c: IAudioSessionControl2 = sessions.GetSession(s).unwrap().cast().unwrap();
                        if is_descendant(c.GetProcessId().unwrap_or(0), root, &parents) {
                            let p = c.GetDisplayName().unwrap();
                            out.push(p.to_string().unwrap_or_default());
                            CoTaskMemFree(Some(p.0 as *const _));
                        }
                    }
                }
            }
            out
        }
    }
}

/// Makes the app show up by name (and icon) in Windows' volume mixer. No-op elsewhere.
pub fn start(display_name: String) {
    #[cfg(windows)]
    imp::start(display_name);
    #[cfg(not(windows))]
    let _ = display_name;
}

/// Opens Windows' per-app volume mixer (Settings → Sound → Volume mixer), where Sampler Lab
/// has its own slider (see `start`). Falls back to the classic mixer on older Windows.
#[tauri::command]
pub fn open_volume_mixer() -> Result<(), String> {
    #[cfg(windows)]
    {
        if tauri_plugin_opener::open_url("ms-settings:apps-volume", None::<&str>).is_ok() {
            return Ok(());
        }
        std::process::Command::new("sndvol.exe")
            .spawn()
            .map(|_| ())
            .map_err(|_| tr!("No se pudo abrir el mezclador de volumen de Windows", "Couldn't open the Windows volume mixer").to_string())
    }
    #[cfg(not(windows))]
    Err("El mezclador de volumen solo existe en Windows".into())
}
