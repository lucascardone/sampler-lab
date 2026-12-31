// What the phone does to the song, as pure functions: notes on a roll made for thumbs
// (only the rows you need) and clips on a timeline that works in whole bars.
import { addClip, STEPS_PER_BAR, type Clip, type Note, type Pattern, type Song } from "../studio/song";
import { inScale, type ScaleId } from "../studio/theory";

/** Rows the roll always offers (C2..C6), before adding the ones the notes use. */
const LOW = 36;
const HIGH = 84;

/** Pitches shown on the roll, highest first. A note outside the scale always gets its row. */
export function rollRows(notes: Pick<Note, "pitch">[], key: number, scale: ScaleId, onlyScale: boolean): number[] {
  const used = new Set(notes.map((n) => n.pitch));
  const lo = Math.min(LOW, ...used);
  const hi = Math.max(HIGH, ...used);
  const rows: number[] = [];
  for (let p = hi; p >= lo; p--) if (!onlyScale || used.has(p) || inScale(p, key, scale)) rows.push(p);
  return rows;
}

/** Add notes (one, or a chord). One already starting there on the same pitch is replaced. */
export function putNotes(notes: Note[], add: Note[]): Note[] {
  return [...notes.filter((n) => !add.some((a) => a.start === n.start && a.pitch === n.pitch)), ...add];
}

/** Move or resize a note without letting it leave the pattern. */
export function nudgeNote(notes: Note[], index: number, d: { start?: number; length?: number; pitch?: number }, steps: number): Note[] {
  return notes.map((n, i) => {
    if (i !== index) return n;
    const length = Math.max(1, Math.min(steps, n.length + (d.length ?? 0)));
    const start = Math.max(0, Math.min(steps - length, n.start + (d.start ?? 0)));
    return { ...n, start, length, pitch: d.pitch ?? n.pitch };
  });
}

/**
 * Start and length of a note played live, on the grid. `from` and `to` are positions in the
 * pattern; a key held past the end comes back lower (the pattern loops). `to` null = the
 * music stopped while the key was down.
 */
export function playedNote(from: number, to: number | null, steps: number): { start: number; length: number } {
  const start = Math.round(from) % steps;
  if (to === null) return { start, length: 1 };
  const held = to >= from ? to - from : to + steps - from;
  return { start, length: Math.max(1, Math.min(steps - start, Math.round(held))) };
}

const overlaps = (c: Clip, start: number, length: number) => c.start < start + length && start < c.start + c.length;

/** Put a pattern on a track at a step. It's cut short if something comes right after. */
export function placePattern(song: Song, pattern: Pattern, trackId: string, start: number): Song {
  const lane = song.clips.filter((c) => c.trackId === trackId);
  if (lane.some((c) => overlaps(c, start, 1))) return song;
  const next = Math.min(...lane.filter((c) => c.start > start).map((c) => c.start));
  return addClip(song, { kind: "pattern", patternId: pattern.id, trackId, start, length: Math.min(pattern.steps, next - start) });
}

/** The same clip again on its track, in the first gap after it where it fits. */
export function repeatClip(song: Song, id: string): Song {
  const clip = song.clips.find((c) => c.id === id);
  if (!clip) return song;
  const lane = song.clips.filter((c) => c.trackId === clip.trackId).sort((a, b) => a.start - b.start);
  let start = clip.start + clip.length;
  for (const c of lane) if (overlaps(c, start, clip.length)) start = c.start + c.length;
  const { id: _, ...copy } = clip;
  return addClip(song, { ...copy, start });
}

/** Bars to draw: the song plus room to grow. */
export function barsToShow(song: Song): number {
  const end = Math.max(0, ...song.clips.map((c) => c.start + c.length));
  return Math.max(16, Math.ceil(end / STEPS_PER_BAR) + 8);
}
