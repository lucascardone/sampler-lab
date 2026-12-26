// "Accidente": breaks the open pattern in one small, unplanned way — a sound comes in late,
// two parts swap, a bar runs backwards. It is dice, not a composer: no finished ideas, only
// a mistake to keep or undo (one undo step). Pure; tested in accident.test.ts.
import { channelNotes, setNotes, type Note, type Pattern, type Song } from "./song";

export const ACCIDENTS = ["late", "stutter", "swap", "hole", "backwards", "octave", "slip", "ghost"] as const;
export type AccidentId = (typeof ACCIDENTS)[number];

export interface Accident {
  song: Song;
  what: AccidentId;
  /** The sound(s) it happened to. */
  name: string;
  other: string;
}

type Dice = () => number;

const pick = <T,>(list: readonly T[], dice: Dice): T => list[Math.min(list.length - 1, Math.floor(dice() * list.length))];

const rowOf = (p: Pattern, id: string) => Array.from({ length: p.steps }, (_, i) => p.rows[id]?.[i] ?? 0);
const hasRow = (p: Pattern, id: string) => (p.rows[id] ?? []).some((v) => v > 0);

function withPattern(song: Song, p: Pattern): Song {
  return { ...song, patterns: song.patterns.map((x) => (x.id === p.id ? p : x)) };
}

/** Move every step/note of a part through `map` (old step → new step, null = gone). */
function remap(song: Song, p: Pattern, id: string, map: (step: number, length: number) => number | null): Song {
  if (channelNotes(p, id).length) {
    const notes = channelNotes(p, id).flatMap((n): Note[] => {
      const start = map(n.start, n.length);
      return start === null ? [] : [{ ...n, start, length: Math.min(n.length, p.steps - start) }];
    });
    return setNotes(song, p.id, id, notes);
  }
  const old = rowOf(p, id);
  const row = old.map(() => 0);
  old.forEach((v, i) => {
    const to = v > 0 ? map(i, 1) : null;
    if (to !== null) row[to] = Math.max(row[to], v);
  });
  return withPattern(song, { ...p, rows: { ...p.rows, [id]: row } });
}

function attempt(song: Song, p: Pattern, what: AccidentId, id: string, dice: Dice): { song: Song; other?: string } | null {
  const steps = p.steps;
  const notes = channelNotes(p, id);
  const wrap = (s: number) => ((s % steps) + steps) % steps;
  const bar = Math.floor(dice() * (steps / 16)) * 16;
  switch (what) {
    case "late": {
      const by = pick([1, 1, 2, 3, -1], dice);
      return { song: remap(song, p, id, (s) => wrap(s + by)) };
    }
    case "stutter": {
      const size = pick([1, 2, 3], dice);
      const from = bar + pick([0, 4, 8], dice);
      if (notes.length) {
        const src = notes.filter((n) => n.start >= from && n.start < from + size);
        if (!src.length) return null; // nothing there to repeat
        const copies = [1, 2, 3].flatMap((k) => src.map((n) => ({ ...n, start: n.start + k * size, length: size })));
        const end = from + size * 4;
        const kept = notes.filter((n) => n.start < from + size || n.start >= end);
        return { song: setNotes(song, p.id, id, [...kept.map((n) => (src.includes(n) ? { ...n, length: size } : n)), ...copies.filter((n) => n.start < steps)]) };
      }
      const row = rowOf(p, id);
      if (!row.slice(from, from + size).some((v) => v > 0)) return null;
      for (let i = size; i < size * 4 && from + i < steps; i++) row[from + i] = row[from + (i % size)];
      return { song: withPattern(song, { ...p, rows: { ...p.rows, [id]: row } }) };
    }
    case "swap": {
      // Only step parts swap: a melody on a hi-hat is noise, not an accident.
      const others = p.channels.filter((c) => c !== id && !channelNotes(p, c).length);
      if (notes.length || !others.length) return null;
      const o = pick(others, dice);
      return { song: withPattern(song, { ...p, rows: { ...p.rows, [id]: rowOf(p, o), [o]: rowOf(p, id) } }), other: o };
    }
    case "hole": {
      const from = bar + pick([4, 8, 12], dice);
      return { song: remap(song, p, id, (s) => (s >= from && s < from + 4 ? null : s)) };
    }
    case "backwards":
      return { song: remap(song, p, id, (s, len) => (s >= bar && s < bar + 16 ? Math.max(bar, bar + 16 - (s - bar) - len) : s)) };
    case "octave": {
      if (!notes.length) return null;
      const which = Math.floor(dice() * notes.length);
      const by = pick([12, -12, 7], dice);
      return { song: setNotes(song, p.id, id, notes.map((n, i) => (i % 3 === which % 3 && n.pitch + by >= 24 && n.pitch + by <= 108 ? { ...n, pitch: n.pitch + by } : n))) };
    }
    case "slip": {
      if (notes.length < 2) return null;
      return { song: setNotes(song, p.id, id, notes.map((n, i) => (i && !n.glide && dice() < 0.5 ? { ...n, glide: Math.min(2, n.length) } : n))) };
    }
    case "ghost": {
      if (notes.length) return null;
      const row = rowOf(p, id);
      const free = row.flatMap((v, i) => (v === 0 && i % 4 !== 0 ? [i] : []));
      for (let k = 0; k < 2 && free.length; k++) row[free.splice(Math.floor(dice() * free.length), 1)[0]] = 0.35;
      return { song: withPattern(song, { ...p, rows: { ...p.rows, [id]: row } }) };
    }
  }
}

const print = (s: Song, id: string) => {
  const p = s.patterns.find((x) => x.id === id);
  return JSON.stringify([p?.rows, p?.notes]);
};

/** One accident in the open pattern, or null if there is nothing in it to break. */
export function accident(song: Song, dice: Dice = Math.random): Accident | null {
  const p = song.patterns.find((x) => x.id === song.currentPatternId);
  const parts = p?.channels.filter((id) => hasRow(p, id) || channelNotes(p, id).length) ?? [];
  if (!p || !parts.length) return null;
  const name = (id?: string) => song.channels.find((c) => c.id === id)?.name ?? "";
  const before = print(song, p.id);
  // Some rolls change nothing (a hole where there was silence): roll again.
  for (let i = 0; i < 40; i++) {
    const what = pick(ACCIDENTS, dice);
    const id = pick(parts, dice);
    const r = attempt(song, p, what, id, dice);
    if (r && print(r.song, p.id) !== before) return { song: r.song, what, name: name(id), other: name(r.other) };
  }
  return null;
}
