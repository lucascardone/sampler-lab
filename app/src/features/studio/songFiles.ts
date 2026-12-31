// "Mis canciones": the pure part — a fresh song, a copy, an imported .json file and the
// export file name. The swapping on disk is in src-tauri/src/songs.rs; the dialog in
// SongsDialog.tsx.
import { newSong, newSongUid, normalizeSong, type DrumNames, type Song } from "./song";

/** A brand-new song with its own uid. */
export function freshSong(drumNames: DrumNames, patternName: string, title: string, trackLabel?: (n: number) => string): Song {
  return { ...newSong(drumNames, patternName, trackLabel), uid: newSongUid(), title };
}

/** "Canción nueva", or "Canción nueva 2", 3…: the first one no other song is called. */
export function freeTitle(base: string, titles: string[]): string {
  const taken = new Set(titles.map((x) => x.trim().toLowerCase()));
  let title = base;
  for (let n = 2; taken.has(title.toLowerCase()); n++) title = `${base} ${n}`;
  return title;
}

/** The same music as a separate song ("Guardar una copia"). */
export function copyOf(song: Song, title: string): Song {
  return { ...song, uid: newSongUid(), title };
}

/**
 * A song read from a .json file, ready to be added: valid, with a new uid (so it never
 * replaces one already in the list) and a name (the file's, if the song had none).
 */
export function importedSong(raw: unknown, fileName: string): Song | null {
  const s = normalizeSong(raw);
  if (!s) return null;
  const fromFile = fileName.replace(/^.*[\\/]/, "").replace(/\.json$/i, "").trim();
  return { ...s, uid: newSongUid(), title: s.title || fromFile };
}

/** Default file name for "Guardar como archivo .json…" (no characters Windows refuses). */
export function exportFileName(title: string, fallback: string): string {
  const clean = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim();
  return `${clean || fallback}.json`;
}

/** The bytes of a song file (what's on disk, pretty-printed). */
export function songFileBytes(song: Song): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(song, null, 2));
}
