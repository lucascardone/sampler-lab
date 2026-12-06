// "Mix" tab backend: the saved mix document, per-track analysis (tempo, key, beat grid,
// loudness), preparing a track at the mix tempo (decode + WSOLA into a cached WAV the page
// can fetch), and writing a live recording of the mix to WAV in chunks.
//
// All playback is Web Audio in the page (features/mix/mixEngine.ts); this module only
// produces files and numbers. Timings measured for F5.1 (release build, this PC): a 6.5-min
// MP3 decodes in 0.36 s, analyses in ~1 s and stretches in ~0.9 s.

use crate::audio::analysis::{analyze, mono};
use crate::audio::beats::{beat_grid, loudness_db};
use crate::audio::decode::decode_file;
use crate::audio::stretch::stretch;
use crate::audio::wav::{WavFormat, write_wav};
use crate::commands::{CmdResult, err};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

/// Cached WAVs of prepared tracks are trimmed (oldest first) above this size.
const CACHE_LIMIT_BYTES: u64 = 3 * 1024 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrackKey {
    pub tonic: u8,
    pub minor: bool,
}

/// What the Mix needs to know about a track.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrackAnalysis {
    pub duration: f64,
    /// Refined tempo (beat grid) or the plain estimate; None = no steady beat found.
    pub bpm: Option<f64>,
    pub bpm_alternative: Option<f64>,
    pub bpm_confidence: f32,
    /// Seconds to the first downbeat ("el 1").
    pub beat_offset: f64,
    /// True when the beat grid locked on (sync is reliable).
    pub grid: bool,
    pub key: Option<TrackKey>,
    /// Integrated loudness, dBFS (see `beats::loudness_db`).
    pub loudness_db: f32,
}

#[derive(Default)]
pub struct MixState {
    analyses: Mutex<Option<HashMap<String, TrackAnalysis>>>,
    rec: Mutex<Option<Recording>>,
}

struct Recording {
    writer: hound::WavWriter<BufWriter<std::fs::File>>,
    tmp: PathBuf,
    path: PathBuf,
}

fn mix_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("mixes"))
}

fn cache_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    let d = app.path().app_cache_dir().map_err(err)?.join("mix");
    std::fs::create_dir_all(&d).map_err(err)?;
    Ok(d)
}

/// Identity of a file's contents for caching: path + size + modification time.
fn file_key(path: &Path) -> CmdResult<String> {
    let meta = std::fs::metadata(path).map_err(|_| err("No encuentro ese archivo (¿lo moviste o lo borraste?)"))?;
    let mtime = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    Ok(format!("{}|{}|{}", path.display(), meta.len(), mtime))
}

fn short_hash(s: &str) -> String {
    let h = Sha256::digest(s.as_bytes());
    h.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

/// The saved mix (`mixes/current.json`), or None the first time. A damaged file falls back to
/// the previous good copy; the page normalises whatever it gets (`normalizeMix`).
#[tauri::command]
pub async fn mix_load(app: AppHandle) -> CmdResult<Option<serde_json::Value>> {
    let dir = mix_dir(&app)?;
    Ok(crate::studio::read_json(&dir.join("current.json")).or_else(|| crate::studio::read_json(&dir.join("current.bak.json"))))
}

#[tauri::command]
pub async fn mix_save(app: AppHandle, mix: serde_json::Value) -> CmdResult<()> {
    crate::studio::save_song_to(&mix_dir(&app)?, &mix)
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

/// Pure analysis of a decoded track (also used by tests).
pub fn analyze_track(buf: &crate::audio::AudioBuffer) -> TrackAnalysis {
    let a = analyze(buf);
    let m = mono(buf);
    let sr = buf.sample_rate as f32;
    let grid = a.tempo.as_ref().and_then(|t| beat_grid(&m, sr, t.bpm));
    let (bpm, alt) = match (grid, a.tempo.as_ref()) {
        (Some(g), Some(t)) => (Some(g.bpm), Some(g.bpm * (t.alternative as f64 / t.bpm as f64))),
        (None, Some(t)) => (Some(t.bpm as f64), Some(t.alternative as f64)),
        _ => (None, None),
    };
    TrackAnalysis {
        duration: buf.duration_secs(),
        bpm,
        bpm_alternative: alt,
        bpm_confidence: a.tempo.as_ref().map(|t| t.confidence).unwrap_or(0.0),
        beat_offset: grid.map(|g| g.offset).unwrap_or(0.0),
        grid: grid.is_some(),
        key: a.key.map(|k| TrackKey { tonic: k.tonic, minor: k.minor }),
        loudness_db: loudness_db(&m, sr),
    }
}

fn analyses_file(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(cache_dir(app)?.join("analysis.json"))
}

/// Tempo, key, beat grid and loudness of any audio file (cached by contents).
#[tauri::command]
pub async fn mix_analyze(app: AppHandle, state: State<'_, MixState>, path: String) -> CmdResult<TrackAnalysis> {
    let p = PathBuf::from(&path);
    let key = file_key(&p)?;
    {
        let mut cache = state.analyses.lock().unwrap();
        let map = cache.get_or_insert_with(|| {
            analyses_file(&app).ok().and_then(|f| std::fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
        });
        if let Some(a) = map.get(&key) {
            return Ok(a.clone());
        }
    }
    let a = tauri::async_runtime::spawn_blocking(move || -> CmdResult<TrackAnalysis> {
        let buf = decode_file(&p).map_err(err)?;
        Ok(analyze_track(&buf))
    })
    .await
    .map_err(err)??;
    let snapshot = {
        let mut cache = state.analyses.lock().unwrap();
        let map = cache.get_or_insert_with(HashMap::new);
        map.insert(key, a.clone());
        serde_json::to_vec(&*map).map_err(err)?
    };
    let f = analyses_file(&app)?;
    let tmp = f.with_extension("json.tmp");
    if std::fs::write(&tmp, snapshot).is_ok() {
        let _ = std::fs::rename(&tmp, &f);
    }
    Ok(a)
}

// ---------------------------------------------------------------------------
// Prepare (decode + stretch to the mix tempo → cached WAV)
// ---------------------------------------------------------------------------

/// A WAV of `path` lasting `factor` × the original (1 = same tempo; 140→128 BPM is 140/128),
/// in the app cache where the page can fetch it. Reused while the file is unchanged.
#[tauri::command]
pub async fn mix_prepare(app: AppHandle, path: String, factor: f64) -> CmdResult<String> {
    let src = PathBuf::from(&path);
    let factor = if factor.is_finite() { factor.clamp(0.5, 2.0) } else { 1.0 };
    // Under 0.05 % the stretch is inaudible and not worth the time.
    let factor = if (factor - 1.0).abs() < 5e-4 { 1.0 } else { factor };
    let dir = cache_dir(&app)?;
    let out = dir.join(format!("{}-x{factor:.4}.wav", short_hash(&file_key(&src)?)));
    if out.is_file() {
        // Touch it so the cache trim keeps what's in use.
        if let Ok(f) = std::fs::File::options().append(true).open(&out) {
            let _ = f.set_modified(std::time::SystemTime::now());
        }
        return Ok(out.to_string_lossy().into_owned());
    }
    let out2 = out.clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        let buf = decode_file(&src).map_err(err)?;
        let buf = if factor == 1.0 { buf } else { stretch(&buf, factor) };
        let tmp = out2.with_extension("wav.tmp");
        // 16-bit: half the size of float, and the source is usually an MP3 anyway.
        write_wav(&tmp, &buf, WavFormat::Pcm16).map_err(err)?;
        std::fs::rename(&tmp, &out2).map_err(err)
    })
    .await
    .map_err(err)??;
    trim_cache(&dir, &out);
    Ok(out.to_string_lossy().into_owned())
}

/// Delete the least recently used prepared WAVs until the folder is under the limit.
fn trim_cache(dir: &Path, keep: &Path) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<(PathBuf, u64, std::time::SystemTime)> = rd
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            let m = e.metadata().ok()?;
            (p.extension().is_some_and(|x| x == "wav")).then(|| (p, m.len(), m.modified().unwrap_or(std::time::UNIX_EPOCH)))
        })
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    files.sort_by_key(|f| f.2);
    for (p, len, _) in files {
        if total <= CACHE_LIMIT_BYTES {
            break;
        }
        if p != keep && std::fs::remove_file(&p).is_ok() {
            total -= len;
        }
    }
}

/// Where to write a render of the Studio song so it can join the mix.
#[tauri::command]
pub fn mix_song_path(app: AppHandle) -> CmdResult<String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    Ok(cache_dir(&app)?.join(format!("cancion-{stamp}.wav")).to_string_lossy().into_owned())
}

// ---------------------------------------------------------------------------
// Live recording ("Grabar lo que toco"): stereo f32 chunks → 24-bit WAV
// ---------------------------------------------------------------------------

fn begin_recording(dir: &Path, sample_rate: u32, name: &str) -> CmdResult<Recording> {
    std::fs::create_dir_all(dir).map_err(err)?;
    let mut path = dir.join(format!("{name}.wav"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{name} ({n}).wav"));
        n += 1;
    }
    let tmp = path.with_extension("wav.tmp");
    let spec = hound::WavSpec { channels: 2, sample_rate, bits_per_sample: 24, sample_format: hound::SampleFormat::Int };
    let writer = hound::WavWriter::create(&tmp, spec).map_err(err)?;
    Ok(Recording { writer, tmp, path })
}

/// Interleaved little-endian f32 stereo frames.
fn write_chunk(rec: &mut Recording, bytes: &[u8]) -> CmdResult<()> {
    const MAX: f32 = 8_388_607.0;
    for b in bytes.chunks_exact(4) {
        let v = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
        let v = if v.is_finite() { v.clamp(-1.0, 1.0) } else { 0.0 };
        rec.writer.write_sample((v * MAX) as i32).map_err(err)?;
    }
    Ok(())
}

fn end_recording(rec: Recording) -> CmdResult<PathBuf> {
    rec.writer.finalize().map_err(err)?;
    std::fs::rename(&rec.tmp, &rec.path).map_err(err)?;
    Ok(rec.path)
}

/// Start writing a live recording of the mix into the recordings folder.
#[tauri::command]
pub fn mix_rec_begin(app: AppHandle, state: State<'_, MixState>, sample_rate: u32) -> CmdResult<String> {
    let mut slot = state.rec.lock().unwrap();
    if let Some(old) = slot.take() {
        let _ = end_recording(old);
    }
    let dir = crate::capture::recordings_dir(&app).map_err(err)?;
    let name = chrono::Local::now().format("Mix %Y-%m-%d %H.%M.%S").to_string();
    let rec = begin_recording(&dir, sample_rate.clamp(8000, 192_000), &name)?;
    let path = rec.path.to_string_lossy().into_owned();
    *slot = Some(rec);
    Ok(path)
}

/// Raw body: interleaved little-endian f32 stereo frames.
#[tauri::command]
pub fn mix_rec_chunk(state: State<'_, MixState>, request: tauri::ipc::Request<'_>) -> CmdResult<()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(err("Datos de grabación inválidos"));
    };
    let mut slot = state.rec.lock().unwrap();
    let rec = slot.as_mut().ok_or_else(|| err("La grabación ya terminó"))?;
    write_chunk(rec, bytes)
}

/// Finish the recording; returns the WAV's path.
#[tauri::command]
pub fn mix_rec_end(state: State<'_, MixState>) -> CmdResult<String> {
    let rec = state.rec.lock().unwrap().take().ok_or_else(|| err("No había ninguna grabación en curso"))?;
    Ok(end_recording(rec)?.to_string_lossy().into_owned())
}

/// Stop at exit: keep what was recorded rather than leaving a .tmp behind.
pub fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<MixState>()
        && let Some(rec) = state.rec.lock().unwrap().take()
    {
        let _ = end_recording(rec);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::AudioBuffer;

    #[test]
    fn recording_writes_a_valid_wav_and_never_overwrites() {
        let dir = tempfile::tempdir().unwrap();
        let mut rec = begin_recording(dir.path(), 48000, "Mix prueba").unwrap();
        let frames: Vec<u8> = (0..4800).flat_map(|i| {
            let v = (i as f32 * 0.05).sin() * 0.5;
            [v.to_le_bytes(), (-v).to_le_bytes()].concat()
        }).collect();
        write_chunk(&mut rec, &frames).unwrap();
        write_chunk(&mut rec, &2.0f32.to_le_bytes().repeat(2)).unwrap(); // clipped, not wrapped
        let p = end_recording(rec).unwrap();
        let r = hound::WavReader::open(&p).unwrap();
        assert_eq!(r.spec().channels, 2);
        assert_eq!(r.duration(), 4801);
        let last: Vec<i32> = r.into_samples::<i32>().map(|s| s.unwrap()).collect();
        assert_eq!(*last.last().unwrap(), 8_388_607);
        // A second recording with the same name gets a suffix.
        let rec2 = begin_recording(dir.path(), 48000, "Mix prueba").unwrap();
        assert!(rec2.path.ends_with("Mix prueba (2).wav"));
        assert!(!dir.path().join("Mix prueba.wav.tmp").exists());
    }

    #[test]
    fn analysis_of_a_beat_finds_its_tempo() {
        // Kick every 0.5 s (120 BPM) starting at 0.25 s, accent each 4th.
        let sr = 44100u32;
        let n = sr as usize * 20;
        let mut x = vec![0.0f32; n];
        for k in 0..40 {
            let s = (0.25 + k as f64 * 0.5) as f64 * sr as f64;
            let s = s as usize;
            let amp = if k % 4 == 0 { 0.9 } else { 0.4 };
            for i in 0..3000.min(n - s) {
                let t = i as f32 / sr as f32;
                x[s + i] += (2.0 * std::f32::consts::PI * 60.0 * t).sin() * (-t / 0.05).exp() * amp;
            }
        }
        let a = analyze_track(&AudioBuffer::new(sr, vec![x]));
        let bpm = a.bpm.unwrap();
        assert!((bpm - 120.0).abs() < 0.5 || (bpm - 240.0).abs() < 1.0 || (bpm - 60.0).abs() < 0.5, "{bpm}");
        assert!(a.grid);
        assert!((a.duration - 20.0).abs() < 0.01);
    }

    #[test]
    fn cache_trim_keeps_the_newest() {
        let dir = tempfile::tempdir().unwrap();
        let keep = dir.path().join("b.wav");
        std::fs::write(dir.path().join("a.wav"), b"x").unwrap();
        std::fs::write(&keep, b"y").unwrap();
        trim_cache(dir.path(), &keep); // under the limit: nothing goes
        assert!(dir.path().join("a.wav").exists() && keep.exists());
    }
}
