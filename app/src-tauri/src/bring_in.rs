//! Bringing the user's own music into the Studio: stems (several audio files that belong
//! together), MIDI files and takes recorded with the microphone.
//!
//! Audio always ends up inside a sound pack (packs.rs), so songs use it like any other
//! sound and keep working if the original files move. Stems become one new pack; recorded
//! takes all go to one app-made pack ("Voces grabadas").

use crate::audio::wav::{WavFormat, write_wav};
use crate::audio::AudioBuffer;
use crate::commands::{CmdResult, err, safe_file_name};
use crate::packs::{self, PACK_VERSION, PLAN_VERSION, Pack, PackItem, PackView, pack_id_for};
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;
use std::sync::Mutex;
use tauri::AppHandle;

/// `_` never comes out of `pack_id_for`, so a folder the user imports can't take this id.
pub const VOICE_PACK_ID: &str = "app_voces";
/// More files than this at once is a sound library, not the parts of a song.
const MAX_STEMS: usize = 40;
const MAX_STEM_BYTES: u64 = 4 * 1024 * 1024 * 1024;
/// Audios sent from the phone (remote.rs) go to their own pack.
pub const PHONE_PACK_ID: &str = "app_celu";
/// Longest audio the phone can send.
const MAX_PHONE_SECONDS: usize = 15 * 60;
const MAX_MIDI_BYTES: u64 = 10 * 1024 * 1024;

/// Two takes saved at once must not both rewrite `pack.json`.
static WRITING: Mutex<()> = Mutex::new(());

/// Every pack, plus the one just written and its new sounds in the order they were given.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Brought {
    pub packs: Vec<PackView>,
    pub pack_id: String,
    pub items: Vec<PackItem>,
}

fn own_pack(id: &str, name: String, origin: &str) -> Pack {
    Pack {
        version: PACK_VERSION,
        id: id.into(),
        name,
        author: String::new(),
        license: "own".into(),
        license_url: None,
        source_url: None,
        origin: origin.into(),
        installed_at: packs::now_iso(),
        items: Vec::new(),
        plan: PLAN_VERSION,
    }
}

fn own_item(id: String, name: String, file: String, category: String) -> PackItem {
    PackItem { id, name, kind: "oneshot".into(), file: Some(file), sfz: None, category, credit: None, hidden: false }
}

/// Copy the given audio files into a new pack named after their folder. Built aside and
/// moved into place at the end, so a failed copy leaves nothing behind.
pub fn import_stems(root: &Path, files: &[String]) -> CmdResult<Pack> {
    if files.is_empty() || files.len() > MAX_STEMS {
        return Err(err(tr!("Elegí entre 1 y {MAX_STEMS} archivos", "Pick between 1 and {MAX_STEMS} files")));
    }
    let mut total = 0;
    for f in files {
        let p = Path::new(f);
        let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if !packs::AUDIO_EXTS.contains(&ext.as_str()) {
            return Err(err(tr!("{name} no es un audio que la app pueda usar", "{name} isn't audio the app can use")));
        }
        total += std::fs::metadata(p).map_err(|e| err(tr!("No se pudo leer {name}: {e}", "Couldn't read {name}: {e}")))?.len();
    }
    if total > MAX_STEM_BYTES {
        return Err(err(tr!("Son demasiado pesados para traerlos juntos (más de 4 GB)", "They are too big to bring in together (over 4 GB)")));
    }

    let taken: HashSet<String> = packs::list_packs(root).into_iter().map(|p| p.pack.id).collect();
    let folder = Path::new(&files[0]).parent().and_then(|d| d.file_name()).map(|n| n.to_string_lossy().into_owned());
    let name = folder.unwrap_or_else(|| "Stems".into());
    let mut pack = own_pack(&pack_id_for(&name, &taken), safe_file_name(&name), "folder");
    let staging = root.join(".tmp").join(&pack.id);
    let _ = std::fs::remove_dir_all(&staging);
    let result = (|| -> CmdResult<Pack> {
        std::fs::create_dir_all(&staging).map_err(err)?;
        let mut ids: HashSet<String> = HashSet::new();
        for f in files {
            let src = Path::new(f);
            // The name as the user wrote it: "03 Lead_vox" means something to them.
            let stem = src.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let ext = src.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
            let id = pack_id_for(&stem, &ids);
            ids.insert(id.clone());
            // The id is unique and plain ASCII: a safe file name on every system.
            let file = format!("{id}.{ext}");
            std::fs::copy(src, staging.join(&file)).map_err(|e| err(tr!("No se pudo copiar {stem}: {e}", "Couldn't copy {stem}: {e}")))?;
            let category = packs::guess_category(&stem);
            pack.items.push(own_item(id, stem, file, category));
        }
        packs::write_pack_json(&staging, &pack)?;
        std::fs::rename(&staging, root.join(&pack.id)).map_err(err)?;
        Ok(pack)
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&staging);
    }
    result
}

/// Write a recorded take as a WAV in the "Voces grabadas" pack (created the first time).
pub fn save_voice(root: &Path, name: &str, audio: &AudioBuffer, stamp: &str) -> CmdResult<PackItem> {
    save_in(root, VOICE_PACK_ID, tr!("Voces grabadas", "Recorded vocals"), "vocals".into(), name, audio, stamp)
}

/// Keep an audio sent from the phone, already decoded there, in the "Audios del celu" pack.
pub fn save_phone_audio(root: &Path, name: &str, audio: &AudioBuffer, stamp: &str) -> CmdResult<PackItem> {
    if !(8000..=192_000).contains(&audio.sample_rate) || audio.channels.len() > 2 {
        return Err(err(tr!("Datos inválidos", "Invalid data")));
    }
    if audio.channels.first().is_some_and(|c| c.len() > MAX_PHONE_SECONDS * audio.sample_rate as usize) {
        return Err(err(tr!("Ese audio es muy largo (máximo {} minutos)", "That audio is too long ({} minutes max)", MAX_PHONE_SECONDS / 60)));
    }
    save_in(root, PHONE_PACK_ID, tr!("Audios del celu", "Audio from the phone"), packs::guess_category(name), name, audio, stamp)
}

/// Add a WAV to one of the app's own packs, creating the pack the first time.
fn save_in(root: &Path, pack_id: &str, pack_name: String, category: String, name: &str, audio: &AudioBuffer, stamp: &str) -> CmdResult<PackItem> {
    if audio.channels.first().is_none_or(|c| c.is_empty()) {
        return Err(err(tr!("La grabación está vacía", "The recording is empty")));
    }
    let _guard = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let dir = root.join(pack_id);
    std::fs::create_dir_all(&dir).map_err(err)?;
    let json = dir.join("pack.json");
    let mut pack: Pack = if json.is_file() {
        // Unreadable: stop here. Starting a new list would hide every earlier take.
        serde_json::from_slice(&std::fs::read(&json).map_err(err)?)
            .map_err(|e| err(tr!("No se pudo leer la lista de {pack_name}: {e}", "Couldn't read the list of {pack_name}: {e}")))?
    } else {
        own_pack(pack_id, pack_name, "voice")
    };
    let base = format!("{}-{stamp}", if pack_id == VOICE_PACK_ID { "voz" } else { "celu" });
    let mut id = base.clone();
    let mut n = 2;
    while dir.join(format!("{id}.wav")).exists() || pack.items.iter().any(|i| i.id == id) {
        id = format!("{base}-{n}");
        n += 1;
    }
    let file = format!("{id}.wav");
    let tmp = dir.join(format!("{id}.wav.tmp"));
    let written = write_wav(&tmp, audio, WavFormat::Pcm24).map_err(err).and_then(|_| std::fs::rename(&tmp, dir.join(&file)).map_err(err));
    if let Err(e) = written {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    let item = own_item(id, name.trim().chars().take(60).collect(), file, category);
    pack.items.push(item.clone());
    packs::write_pack_json(&dir, &pack)?;
    Ok(item)
}

/// The bytes of a MIDI file the user picked. Only `.mid`/`.midi`, and only a sane size.
pub fn read_midi(path: &Path) -> CmdResult<Vec<u8>> {
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if ext != "mid" && ext != "midi" {
        return Err(err(tr!("Ese archivo no es un MIDI (.mid)", "That file isn't MIDI (.mid)")));
    }
    if std::fs::metadata(path).map_err(err)?.len() > MAX_MIDI_BYTES {
        return Err(err(tr!("Ese MIDI es demasiado grande", "That MIDI file is too big")));
    }
    std::fs::read(path).map_err(err)
}

#[tauri::command]
pub async fn stems_import(app: AppHandle, paths: Vec<String>) -> CmdResult<Brought> {
    let root = packs::packs_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let pack = import_stems(&root, &paths)?;
        Ok(Brought { packs: packs::list_packs(&root), pack_id: pack.id, items: pack.items })
    })
    .await
    .map_err(err)?
}

#[tauri::command]
pub async fn midi_file_read(path: String) -> CmdResult<tauri::ipc::Response> {
    read_midi(Path::new(&path)).map(tauri::ipc::Response::new)
}

/// Save a take. Same payload as `export_song`; its `path` is the take's name.
#[tauri::command]
pub async fn voice_save(app: AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<Brought> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(err(tr!("Datos inválidos", "Invalid data")));
    };
    let (meta, audio) = crate::studio::parse_export(bytes).map_err(err)?;
    let root = packs::packs_root(&app)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let item = save_voice(&root, &meta.path, &audio, &stamp)?;
    Ok(Brought { packs: packs::list_packs(&root), pack_id: VOICE_PACK_ID.into(), items: vec![item] })
}

/// Open the download page in the browser. The address is fixed here on purpose: the UI
/// only knows a version number that came from the internet, never a link to follow.
#[tauri::command]
pub async fn open_download_page(app: AppHandle) -> CmdResult<()> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url("https://github.com/lucascardone/sampler-lab/tree/se-ninajirachi", None::<&str>).map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stems_keep_order_and_names_even_when_they_repeat() {
        let tmp = tempfile::tempdir().unwrap();
        let (root, src) = (tmp.path().join("packs"), tmp.path().join("Mi tema"));
        std::fs::create_dir_all(src.join("b")).unwrap();
        for f in ["02 Voz.wav", "01 Batería.WAV", "b/02 Voz.wav"] {
            std::fs::write(src.join(f), f.as_bytes()).unwrap();
        }
        let files: Vec<String> = ["02 Voz.wav", "01 Batería.WAV", "b/02 Voz.wav"].iter().map(|f| src.join(f).to_string_lossy().into_owned()).collect();
        let pack = import_stems(&root, &files).unwrap();
        assert_eq!((pack.id.as_str(), pack.name.as_str()), ("mi-tema", "Mi tema"));
        assert_eq!(pack.items.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["02 Voz", "01 Batería", "02 Voz"]);
        for (item, f) in pack.items.iter().zip(["02 Voz.wav", "01 Batería.WAV", "b/02 Voz.wav"]) {
            let copied = std::fs::read(root.join(&pack.id).join(item.file.as_ref().unwrap())).unwrap();
            assert_eq!(copied, f.as_bytes(), "each sound is its own file");
        }
        assert!(files.iter().all(|f| Path::new(f).exists()), "originals stay");
        assert_eq!(import_stems(&root, &files).unwrap().id, "mi-tema-2", "again = another pack");
    }

    #[test]
    fn stems_that_cannot_be_used_leave_nothing_behind() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("packs");
        let ok = tmp.path().join("a.wav");
        std::fs::write(&ok, b"x").unwrap();
        let ok = ok.to_string_lossy().into_owned();
        let missing = tmp.path().join("no.wav").to_string_lossy().into_owned();
        let doc = tmp.path().join("letra.txt").to_string_lossy().into_owned();
        assert!(import_stems(&root, &[]).is_err());
        assert!(import_stems(&root, &[ok.clone(), missing]).is_err());
        assert!(import_stems(&root, &[ok.clone(), doc]).is_err());
        assert!(import_stems(&root, &vec![ok; MAX_STEMS + 1]).is_err());
        assert!(packs::list_packs(&root).is_empty());
    }

    #[test]
    fn takes_pile_up_in_one_pack() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("packs");
        let take = AudioBuffer::new(48000, vec![vec![0.0, 0.5, -0.5]]);
        let a = save_voice(&root, " Voz 1 ", &take, "20270101-120000").unwrap();
        let b = save_voice(&root, "Voz 2", &take, "20270101-120000").unwrap();
        assert_eq!((a.name.as_str(), a.category.as_str()), ("Voz 1", "vocals"));
        assert_ne!(a.id, b.id, "same second, different take");
        let packs = packs::list_packs(&root);
        assert_eq!(packs.len(), 1);
        assert_eq!(packs[0].pack.items.len(), 2);
        let wav = hound::WavReader::open(root.join(VOICE_PACK_ID).join(b.file.unwrap())).unwrap();
        assert_eq!((wav.spec().channels, wav.spec().sample_rate, wav.duration()), (1, 48000, 3));
        assert!(save_voice(&root, "x", &AudioBuffer::new(48000, vec![vec![]]), "s").is_err());
    }

    #[test]
    fn phone_audios_go_to_their_own_pack_and_have_a_limit() {
        let tmp = tempfile::tempdir().unwrap();
        let audio = AudioBuffer::new(8000, vec![vec![0.1; 10], vec![0.2; 10]]);
        let item = save_phone_audio(tmp.path(), "../../Ruido de la calle", &audio, "s").unwrap();
        assert_eq!((item.name.as_str(), item.file.as_deref()), ("../../Ruido de la calle", Some("celu-s.wav")), "the name never makes a path");
        assert!(tmp.path().join(PHONE_PACK_ID).join("celu-s.wav").is_file());
        let long = AudioBuffer::new(8000, vec![vec![0.0; MAX_PHONE_SECONDS * 8000 + 1]]);
        assert!(save_phone_audio(tmp.path(), "x", &long, "s").is_err());
        assert!(save_phone_audio(tmp.path(), "x", &AudioBuffer::new(1, vec![vec![0.0]]), "s").is_err());
        assert_eq!(packs::list_packs(tmp.path())[0].pack.items.len(), 1);
    }

    #[test]
    fn a_damaged_list_of_takes_is_not_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join(VOICE_PACK_ID);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("pack.json"), b"{roto").unwrap();
        let take = AudioBuffer::new(48000, vec![vec![0.1]]);
        assert!(save_voice(tmp.path(), "Voz", &take, "s").is_err());
        assert_eq!(std::fs::read(dir.join("pack.json")).unwrap(), b"{roto");
    }

    #[test]
    fn only_midi_files_are_read() {
        let tmp = tempfile::tempdir().unwrap();
        let (mid, txt) = (tmp.path().join("a.MID"), tmp.path().join("a.txt"));
        std::fs::write(&mid, b"MThd").unwrap();
        std::fs::write(&txt, b"MThd").unwrap();
        assert_eq!(read_midi(&mid).unwrap(), b"MThd");
        assert!(read_midi(&txt).is_err());
    }
}
