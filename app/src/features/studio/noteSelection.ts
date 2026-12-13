// Piano-roll selection: which notes a drag rectangle touches, and the edits that act on
// a group of picked notes (move, delete, duplicate, paste, velocity, transforms). All
// pure Note[] → Note[] functions; a selection is a list of indices into the note list,
// and every edit returns the indices the same notes (or the new ones) have afterwards.
import { STEPS_PER_BEAT, type Note } from "./song";

export interface Edit {
  notes: Note[];
  /** Indices of the picked notes in `notes`, sorted. */
  selected: number[];
}

/** Sorted, unique indices that exist in a list of `count` notes. */
export function cleanSelection(sel: Iterable<number>, count: number): number[] {
  return [...new Set(sel)].filter((i) => Number.isInteger(i) && i >= 0 && i < count).sort((a, b) => a - b);
}

/**
 * Notes touched by a rectangle, in grid units: steps (fractional, left/right edges) and
 * pitches (inclusive, low/high). A note counts if any part of it is inside, like
 * dragging a box over files on the Windows desktop.
 */
export function notesInRect(notes: Note[], r: { s0: number; s1: number; p0: number; p1: number }): number[] {
  const sLo = Math.min(r.s0, r.s1);
  const sHi = Math.max(r.s0, r.s1);
  const pLo = Math.min(r.p0, r.p1);
  const pHi = Math.max(r.p0, r.p1);
  return notes.flatMap((n, i) => (n.start < sHi && n.start + n.length > sLo && n.pitch >= pLo && n.pitch <= pHi ? [i] : []));
}

/** Time span of a group, rounded up to whole beats so copies stay on the groove. */
export function blockLength(notes: Note[]): number {
  if (!notes.length) return 0;
  const lo = Math.min(...notes.map((n) => n.start));
  const hi = Math.max(...notes.map((n) => n.start + n.length));
  return Math.ceil((hi - lo) / STEPS_PER_BEAT) * STEPS_PER_BEAT;
}

/** How far a group can move (steps, semitones) without leaving the pattern or the keyboard. */
export function clampMove(group: Note[], ds: number, dp: number, steps: number, low: number, high: number): [number, number] {
  if (!group.length) return [0, 0];
  const minStart = Math.min(...group.map((n) => n.start));
  const maxEnd = Math.max(...group.map((n) => n.start + n.length));
  const lo = Math.min(...group.map((n) => n.pitch));
  const hi = Math.max(...group.map((n) => n.pitch));
  return [Math.max(-minStart, Math.min(steps - maxEnd, ds)), Math.max(low - lo, Math.min(high - hi, dp))];
}

/** Move the picked notes together (clamped as a block, so the shape never squashes). */
export function moveNotes(notes: Note[], sel: number[], ds: number, dp: number, steps: number, low: number, high: number): Edit {
  const set = new Set(sel);
  const [s, p] = clampMove(notes.filter((_, i) => set.has(i)), ds, dp, steps, low, high);
  return { notes: notes.map((n, i) => (set.has(i) ? { ...n, start: n.start + s, pitch: n.pitch + p } : n)), selected: cleanSelection(sel, notes.length) };
}

export function deleteNotes(notes: Note[], sel: number[]): Note[] {
  const set = new Set(sel);
  return notes.filter((_, i) => !set.has(i));
}

/**
 * Add notes at an offset; the pasted ones end up picked. Notes that would start past
 * the pattern end are dropped and long ones are cut at the end (or beyond the keyboard).
 */
export function insertNotes(notes: Note[], add: Note[], offset: number, steps: number, low: number, high: number): Edit {
  const placed = add
    .map((n) => ({ ...n, start: n.start + offset }))
    .filter((n) => n.start >= 0 && n.start < steps && n.pitch >= low && n.pitch <= high)
    .map((n) => ({ ...n, length: Math.max(1, Math.min(n.length, steps - n.start)) }));
  return { notes: [...notes, ...placed], selected: placed.map((_, k) => notes.length + k) };
}

/** Copy of the picked notes right after them (Ctrl+D). */
export function duplicateNotes(notes: Note[], sel: number[], steps: number, low: number, high: number): Edit {
  const group = cleanSelection(sel, notes.length).map((i) => notes[i]);
  if (!group.length) return { notes, selected: [] };
  return insertNotes(notes, group, blockLength(group), steps, low, high);
}

/**
 * Where "Pegar" puts the clipboard: right after the picked notes, or — with nothing
 * picked — at the same place it was copied from (handy to copy a melody to another
 * sound or pattern). If that place still has the very same notes (pasting back into the
 * sound you copied from), it goes right after them instead of hiding on top.
 * Returns the offset to add to the clipboard's starts.
 */
export function pasteOffset(notes: Note[], sel: number[], clip: Note[]): number {
  if (!clip.length) return 0;
  const group = cleanSelection(sel, notes.length).map((i) => notes[i]);
  if (!group.length) {
    const here = new Set(notes.map((n) => `${n.start}:${n.pitch}`));
    return clip.some((n) => here.has(`${n.start}:${n.pitch}`)) ? blockLength(clip) : 0;
  }
  const clipStart = Math.min(...clip.map((n) => n.start));
  const groupStart = Math.min(...group.map((n) => n.start));
  return groupStart + blockLength(group) - clipStart;
}

/** Same velocity (0.05–1) for every picked note. */
export function setVelocity(notes: Note[], sel: number[], velocity: number): Note[] {
  const v = Math.max(0.05, Math.min(1, velocity));
  const set = new Set(sel);
  return notes.map((n, i) => (set.has(i) ? { ...n, velocity: v } : n));
}

/**
 * Run a whole-list edit (a Transformar item, octave up/down) on the picked notes only.
 * The group is shifted to start at 0 and the edit sees its span as the "pattern", so
 * "Al revés" flips just that stretch and "Doble de rápido" squeezes toward its start.
 * The edited notes go at the end of the list and come back picked.
 */
export function editSelection(notes: Note[], sel: number[], steps: number, fn: (group: Note[], span: number) => Note[]): Edit {
  const picked = cleanSelection(sel, notes.length);
  if (!picked.length) return { notes, selected: [] };
  const set = new Set(picked);
  const group = picked.map((i) => notes[i]);
  const start = Math.min(...group.map((n) => n.start));
  const span = Math.max(...group.map((n) => n.start + n.length)) - start;
  const out = fn(
    group.map((n) => ({ ...n, start: n.start - start })),
    span,
  )
    .map((n) => ({ ...n, start: n.start + start }))
    .filter((n) => n.start >= 0 && n.start < steps)
    .map((n) => ({ ...n, length: Math.max(1, Math.min(n.length, steps - n.start)) }));
  const rest = notes.filter((_, i) => !set.has(i));
  return { notes: [...rest, ...out], selected: out.map((_, k) => rest.length + k) };
}
