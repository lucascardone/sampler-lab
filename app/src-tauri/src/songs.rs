//! "Mis canciones": several songs kept on this PC.
//!
//! The open song is still `songs/current.json` (autosave, backup and recovery in
//! studio.rs, the phone and the jam room all keep working on that one file). Every other
//! song waits in `songs/saved/<uid>.json`. Opening one swaps them: the open song is put
//! away under its uid, the chosen one becomes `current.json`. The uid and title live inside
//! the song JSON (`uid`, `title`; see docs/SONG_SCHEMA.md), so the files describe themselves.

use crate::commands::{CmdResult, err};
use crate::studio::{read_json, save_song_to};
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SongEntry {
    /// The song's uid ("" for an open song that never had one: an old song).
    pub id: String,
    pub title: String,
    /// Last saved, ms since 1970.
    pub modified: u64,
    /// The one being edited.
    pub open: bool,
}

fn songs_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("songs"))
}

/// A uid is a file name: letters, digits, '-' and '_' only (same rule as `SONG_UID` in song.ts).
pub fn valid_uid(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn uid_of(song: &Value) -> Option<String> {
    song.get("uid").and_then(Value::as_str).filter(|u| valid_uid(u)).map(str::to_string)
}

fn title_of(song: &Value) -> String {
    song.get("title").and_then(Value::as_str).unwrap_or("").to_string()
}

fn modified_ms(path: &Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn write_atomic(path: &Path, song: &Value) -> CmdResult<()> {
    std::fs::create_dir_all(path.parent().unwrap()).map_err(err)?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(song).map_err(err)?).map_err(err)?;
    std::fs::rename(&tmp, path).map_err(err)
}

/// Every song: the open one first, then the rest, newest first.
pub fn list_in(dir: &Path) -> Vec<SongEntry> {
    let mut out = Vec::new();
    let current = dir.join("current.json");
    let open_uid = read_json(&current).map(|song| {
        let id = uid_of(&song).unwrap_or_default();
        out.push(SongEntry { id: id.clone(), title: title_of(&song), modified: modified_ms(&current), open: true });
        id
    });
    let mut rest = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir.join("saved")) {
        for e in entries.flatten() {
            let path = e.path();
            let Some(id) = path.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_suffix(".json")) else { continue };
            // A half-finished swap may leave the open song here too: show it once.
            if !valid_uid(id) || open_uid.as_deref() == Some(id) {
                continue;
            }
            let Some(song) = read_json(&path) else { continue };
            rest.push(SongEntry { id: id.to_string(), title: title_of(&song), modified: modified_ms(&path), open: false });
        }
    }
    rest.sort_by(|a, b| b.modified.cmp(&a.modified));
    out.extend(rest);
    out
}

/// Put the open song away in `saved/` (giving it a uid if it had none). Nothing to do if
/// there's no readable open song.
pub fn stash_current(dir: &Path, fresh_uid: &str) -> CmdResult<()> {
    let Some(mut song) = read_json(&dir.join("current.json")) else { return Ok(()) };
    let uid = match uid_of(&song) {
        Some(u) => u,
        None => {
            if let Some(obj) = song.as_object_mut() {
                obj.insert("uid".into(), Value::String(fresh_uid.to_string()));
            }
            fresh_uid.to_string()
        }
    };
    write_atomic(&dir.join("saved").join(format!("{uid}.json")), &song)
}

/// Make `song` the open one (the backup copy is the same song, so recovery never brings
/// back a different song).
fn make_current(dir: &Path, song: &Value) -> CmdResult<()> {
    save_song_to(dir, song)?;
    std::fs::copy(dir.join("current.json"), dir.join("current.bak.json")).map_err(err)?;
    Ok(())
}

/// Put the open song away and open saved song `id`. Returns it.
pub fn open_in(dir: &Path, id: &str, fresh_uid: &str) -> CmdResult<Value> {
    if !valid_uid(id) {
        return Err(err(tr!("Canción inválida", "Invalid song")));
    }
    let path = dir.join("saved").join(format!("{id}.json"));
    let song = read_json(&path).ok_or_else(|| err(tr!("No encontré esa canción (¿la borraste?).", "Couldn't find that song (did you delete it?).")))?;
    stash_current(dir, fresh_uid)?;
    make_current(dir, &song)?;
    let _ = std::fs::remove_file(&path);
    Ok(song)
}

/// Put the open song away and start `song` (a new one, or a copy).
pub fn new_in(dir: &Path, song: &Value, fresh_uid: &str) -> CmdResult<()> {
    if uid_of(song).is_none() {
        return Err(err(tr!("A la canción nueva le falta su identificador.", "The new song is missing its ID.")));
    }
    stash_current(dir, fresh_uid)?;
    make_current(dir, song)
}

pub fn delete_in(dir: &Path, id: &str) -> CmdResult<()> {
    if !valid_uid(id) {
        return Err(err(tr!("Canción inválida", "Invalid song")));
    }
    let path = dir.join("saved").join(format!("{id}.json"));
    std::fs::remove_file(&path).map_err(|_| err(tr!("No pude borrar esa canción.", "Couldn't delete that song.")))
}

pub fn rename_in(dir: &Path, id: &str, title: &str) -> CmdResult<()> {
    if !valid_uid(id) {
        return Err(err(tr!("Canción inválida", "Invalid song")));
    }
    let path = dir.join("saved").join(format!("{id}.json"));
    let mut song = read_json(&path).ok_or_else(|| err(tr!("No encontré esa canción.", "Couldn't find that song.")))?;
    let title: String = title.trim().chars().take(80).collect();
    song.as_object_mut().ok_or_else(|| err(tr!("Canción inválida", "Invalid song")))?.insert("title".into(), Value::String(title));
    write_atomic(&path, &song)
}

/// Read a song file the user picked ("Importar archivo .json…"). Only checks it looks
/// like a song; the UI normalizes it (normalizeSong) and gives it a new uid.
pub fn read_song_file(path: &Path) -> CmdResult<Value> {
    let meta = std::fs::metadata(path).map_err(|_| err(tr!("No pude abrir ese archivo.", "Couldn't open that file.")))?;
    if meta.len() > 50 * 1024 * 1024 {
        return Err(err(tr!("Ese archivo es demasiado grande para ser una canción.", "That file is too big to be a song.")));
    }
    let v = read_json(path).ok_or_else(|| err(tr!("Ese archivo no es una canción de Sampler Lab (no es un .json válido).", "That file isn't a Sampler Lab song (it isn't valid .json).")))?;
    let looks = v.get("channels").is_some_and(Value::is_array) && v.get("patterns").is_some_and(Value::is_array);
    if !looks {
        return Err(err(tr!("Ese archivo .json no es una canción de Sampler Lab.", "That .json file isn't a Sampler Lab song.")));
    }
    Ok(v)
}

#[tauri::command]
pub async fn songs_read_file(path: String) -> CmdResult<Value> {
    read_song_file(Path::new(&path))
}

fn fresh_uid() -> String {
    format!("s{}", chrono::Local::now().format("%Y%m%d%H%M%S%3f"))
}

#[tauri::command]
pub async fn songs_list(app: AppHandle) -> CmdResult<Vec<SongEntry>> {
    Ok(list_in(&songs_dir(&app)?))
}

#[tauri::command]
pub async fn songs_open(app: AppHandle, id: String) -> CmdResult<Value> {
    open_in(&songs_dir(&app)?, &id, &fresh_uid())
}

#[tauri::command]
pub async fn songs_new(app: AppHandle, song: Value) -> CmdResult<()> {
    new_in(&songs_dir(&app)?, &song, &fresh_uid())
}

#[tauri::command]
pub async fn songs_delete(app: AppHandle, id: String) -> CmdResult<()> {
    delete_in(&songs_dir(&app)?, &id)
}

#[tauri::command]
pub async fn songs_rename(app: AppHandle, id: String, title: String) -> CmdResult<()> {
    rename_in(&songs_dir(&app)?, &id, &title)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn song(uid: Option<&str>, title: &str) -> Value {
        let mut v = json!({ "version": 9, "title": title, "channels": [], "patterns": [{ "id": "p1" }] });
        if let Some(u) = uid {
            v["uid"] = json!(u);
        }
        v
    }

    #[test]
    fn new_puts_the_open_song_away_and_open_swaps_back() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        // An old song without a uid is open.
        save_song_to(d, &song(None, "Vieja")).unwrap();
        new_in(d, &song(Some("snew"), "Nueva"), "sold").unwrap();
        let list = list_in(d);
        assert_eq!(list.len(), 2);
        assert_eq!((list[0].id.as_str(), list[0].title.as_str(), list[0].open), ("snew", "Nueva", true));
        assert_eq!((list[1].id.as_str(), list[1].title.as_str(), list[1].open), ("sold", "Vieja", false));
        // The backup is the open song, not the one put away.
        assert_eq!(read_json(&d.join("current.bak.json")).unwrap()["title"], "Nueva");

        let back = open_in(d, "sold", "unused").unwrap();
        assert_eq!(back["title"], "Vieja");
        let list = list_in(d);
        assert_eq!(list.len(), 2);
        assert!(list[0].open && list[0].id == "sold");
        assert!(!d.join("saved/sold.json").exists());
        assert!(d.join("saved/snew.json").exists());
    }

    #[test]
    fn rename_delete_and_bad_ids() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        save_song_to(d, &song(Some("sa"), "A")).unwrap();
        new_in(d, &song(Some("sb"), "B"), "x").unwrap();
        rename_in(d, "sa", "  Tema A  ").unwrap();
        assert_eq!(list_in(d)[1].title, "Tema A");
        assert!(open_in(d, "../current", "x").is_err());
        assert!(delete_in(d, "..\\x").is_err());
        assert!(new_in(d, &song(None, "Sin id"), "x").is_err());
        delete_in(d, "sa").unwrap();
        assert_eq!(list_in(d).len(), 1);
        assert!(open_in(d, "sa", "x").is_err());
    }

    #[test]
    fn imported_files_must_look_like_songs() {
        let dir = tempfile::tempdir().unwrap();
        let ok = dir.path().join("tema.json");
        std::fs::write(&ok, serde_json::to_vec(&song(Some("sa"), "A")).unwrap()).unwrap();
        assert_eq!(read_song_file(&ok).unwrap()["title"], "A");
        let other = dir.path().join("otro.json");
        std::fs::write(&other, br#"{"hola": 1}"#).unwrap();
        assert!(read_song_file(&other).is_err());
        let junk = dir.path().join("roto.json");
        std::fs::write(&junk, b"no json").unwrap();
        assert!(read_song_file(&junk).is_err());
        assert!(read_song_file(&dir.path().join("nada.json")).is_err());
    }

    #[test]
    fn a_leftover_copy_of_the_open_song_shows_once() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        save_song_to(d, &song(Some("sa"), "A")).unwrap();
        stash_current(d, "x").unwrap();
        assert_eq!(list_in(d).len(), 1);
    }
}
