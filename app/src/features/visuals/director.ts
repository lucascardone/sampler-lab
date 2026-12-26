// The director: reads the song ahead of time and tells the scenes where they are in it.
// A drop is the first kick on a bar line after a bar (or more) without kicks; the bar
// before it is the build. A loop with no such moment gets a drop every four bars, so there
// is always something to wait for. Pure; tested in director.test.ts.
import { STEPS_PER_BAR, audibleChannels, eventsAt, playLength, type Channel, type Hit, type PlayMode, type Song } from "../studio/song";

const PHRASE = 64;
/** After a drop: full force for half a bar, then it lets go over a bar and a half. */
const HOLD = 8;
const RELEASE = 24;

const named = (c: Channel, builtin: string[], words: RegExp) =>
  c.sound.kind === "builtin" ? builtin.includes(c.sound.id) : words.test(c.name);
export const isKick = (c: Channel) => named(c, ["kick"], /kick|bombo|\bbd\b/i);
/** Hats and rims: they play all the time, so they are the last thing worth naming. */
export const isMinor = (c: Channel) => named(c, ["hat", "openHat", "rim"], /hat|\bhh|rim|shaker|\baro\b/i);
export const isSnare = (c: Channel) => named(c, ["snare", "clap"], /snare|caja|clap|palma/i);

export interface Plan {
  /** Steps in one pass of what plays. */
  total: number;
  /** Steps (inside a pass) where it drops; empty = every PHRASE steps. */
  drops: number[];
  /** Steps (inside a pass) in a stretch of a bar or more without kicks: the song breathes. */
  calm: boolean[];
}

/** Drops from "is there a kick on this step", looking around the loop's end too. */
export function findDrops(kicks: boolean[]): number[] {
  const n = kicks.length;
  const out: number[] = [];
  for (let s = 0; s < n; s += STEPS_PER_BAR) {
    if (!kicks[s] || n <= STEPS_PER_BAR) continue;
    let quiet = true;
    for (let k = 1; k <= STEPS_PER_BAR && quiet; k++) quiet = !kicks[(s - k + n) % n];
    if (quiet) out.push(s);
  }
  return out;
}

/**
 * Which steps belong to a breakdown: two bars or more without kicks. The last one is the
 * build, so a shorter gap would only blink calm for a moment. None if there are no kicks.
 */
export function findCalm(kicks: boolean[]): boolean[] {
  const n = kicks.length;
  const out = kicks.map(() => false);
  const at = kicks.flatMap((k, i) => (k ? [i] : []));
  at.forEach((from, i) => {
    const to = i + 1 < at.length ? at[i + 1] : at[0] + n;
    if (to - from < STEPS_PER_BAR * 2 + 4) return;
    // The first beat still belongs to the kick that has just sounded.
    for (let s = from + 4; s < to; s++) out[s % n] = true;
  });
  return out;
}

export function planSong(song: Song, mode: PlayMode): Plan {
  const total = playLength(song, mode);
  const kick = new Set(song.channels.filter(isKick).map((c) => c.id));
  const kicks = Array.from({ length: total }, (_, i) => soundingHits(song, mode, i).some((h) => kick.has(h.channelId)));
  return { total, drops: findDrops(kicks), calm: findCalm(kicks) };
}

/** What starts at a step and can really be heard (mute, solo). */
export function soundingHits(song: Song, mode: PlayMode, step: number): Hit[] {
  const audible = audibleChannels(song);
  return eventsAt(song, mode, step).hits.filter((h) => audible.has(h.channelId));
}

/** Nothing starts in the next `steps` steps: the silence is a real one, not a gap in the beat. */
export function restsFor(song: Song, mode: PlayMode, index: number, steps: number): boolean {
  const total = playLength(song, mode);
  for (let k = 1; k <= steps && total; k++) if (soundingHits(song, mode, (index + k) % total).length) return false;
  return true;
}

export interface Act {
  /** 0..1 along the bar before a drop. */
  build: number;
  /** 1 when it drops, falling back to 0. */
  drop: number;
  /** 0..1 of the way from the last drop to the next one. */
  progress: number;
  /** Nothing pushes: a stretch without kicks that isn't the build yet. */
  calm: boolean;
}

/** Where a (fractional, ever-growing) step is in the drama. */
export function actAt(plan: Plan, step: number): Act {
  const { total, drops } = plan;
  if (!total || step < 0) return { build: 0, drop: 0, progress: 0, calm: false };
  let next = Infinity;
  let since = Infinity;
  if (!drops.length) {
    const into = step % PHRASE;
    next = PHRASE - into;
    if (step >= PHRASE) since = into;
  } else {
    const at = step % total;
    for (const d of drops) {
      next = Math.min(next, d > at ? d - at : d - at + total);
      const s = at >= d ? at - d : at - d + total;
      if (s <= step) since = Math.min(since, s);
    }
  }
  const drop = since < HOLD ? 1 : Math.max(0, 1 - (since - HOLD) / RELEASE);
  const gone = since < Infinity ? since : Math.max(0, (drops.length ? total : PHRASE) - next);
  const build = next < STEPS_PER_BAR ? 1 - next / STEPS_PER_BAR : 0;
  return { build, drop, progress: gone / (gone + next), calm: !build && (plan.calm[Math.floor(step % total)] ?? false) };
}
