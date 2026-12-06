// "Piloto automático" decisions, pure: which transition fits two tracks, and a suggested
// order (by tempo, then keys that combine). The engine does the playing; this only decides.
// Tested in autoMix.test.ts.
import { keyCompat } from "./harmony";
import type { MixTrack, Transition } from "./mix";

/** A sensible transition between `a` and `b` when the user hasn't picked one. */
export function suggestTransition(a: MixTrack, b: MixTrack, mixBpm: number | null): Transition {
  const synced = a.sync && b.sync && !!a.bpm && !!b.bpm && !!mixBpm;
  const shortest = Math.min(a.duration || Infinity, b.duration || Infinity);
  // Tracks under ~1.5 min get short transitions so they don't spend half their life fading.
  const bars = shortest < 90 ? 4 : 8;
  return { bars, style: synced ? "bassSwap" : "fade" };
}

/**
 * Order suggestion for "Ordenar por tempo y tonalidad": slowest to fastest, and among tracks
 * of similar tempo (±3 %) prefer a next one whose key combines. Untimed tracks go last,
 * in their current order. Never applied without the user pressing the button.
 */
export function suggestOrder(tracks: MixTrack[]): MixTrack[] {
  const timed = tracks.filter((t) => t.bpm).sort((a, b) => a.bpm! - b.bpm!);
  const rest = tracks.filter((t) => !t.bpm);
  const out: MixTrack[] = [];
  const pool = [...timed];
  while (pool.length) {
    const last = out[out.length - 1];
    if (!last) {
      out.push(pool.shift()!);
      continue;
    }
    // Candidates within 3 % of the slowest remaining one.
    const slowest = pool[0].bpm!;
    const near = pool.filter((t) => t.bpm! <= slowest * 1.03);
    const best = near.find((t) => keyCompat(last.key, t.key) === "good") ?? near.find((t) => keyCompat(last.key, t.key) === "ok") ?? near[0];
    pool.splice(pool.indexOf(best), 1);
    out.push(best);
  }
  return [...out, ...rest];
}

/** Index of the track the autopilot plays after `currentId` (null = end of the list). */
export function nextTrackIndex(tracks: MixTrack[], currentId: string | null): number | null {
  if (!tracks.length) return null;
  if (currentId === null) return 0;
  const i = tracks.findIndex((t) => t.id === currentId);
  return i >= 0 && i + 1 < tracks.length ? i + 1 : null;
}
