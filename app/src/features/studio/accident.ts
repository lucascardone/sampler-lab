// "Accidente": something happens to a sound. It comes out backwards, gets stuck, dies like a
// tape or arrives in pieces. Only how the channel plays it changes: the audio file is never
// touched, and undo (or "Dejarlo como era") brings it back. Pure; tested in accident.test.ts.
import type { Channel, Song } from "./song";

export const ACCIDENTS = ["backwards", "stuck", "tape", "pieces"] as const;
export type AccidentId = (typeof ACCIDENTS)[number];

/** Seconds the accident has to be heard in: about what one short note holds. */
const HEARD = 0.6;
/** How long a stuck bit is, and how many times it repeats before moving on. */
const BIT = 0.09;
const TIMES = 4;
/** The order the pieces arrive in. */
const ORDER = [2, 0, 3, 0, 5, 1, 4, 2];

/** Copy `from..to` of a sound into `out` at `at`, with tiny fades so the cut doesn't click. */
function paste(out: Float32Array, at: number, src: Float32Array, from: number, to: number, fade: number) {
  const n = Math.min(to, src.length) - from;
  for (let i = 0; i < n && at + i < out.length; i++) out[at + i] = src[from + i] * Math.min(1, (i + 1) / fade, (n - i) / fade);
}

/** One channel of audio after the accident. Every side of a stereo sound gets the same cuts. */
export function breakAudio(src: Float32Array, rate: number, what: AccidentId): Float32Array {
  const len = src.length;
  const heard = Math.min(len, Math.round(HEARD * rate));
  const fade = Math.max(1, Math.round(0.002 * rate));
  switch (what) {
    case "backwards": {
      // Only the part a note holds: the whole of a long sound would start with its silence.
      const out = src.slice(0, heard).reverse();
      for (let i = 0; i < fade && i < heard; i++) out[heard - 1 - i] *= i / fade;
      return out;
    }
    case "stuck": {
      const bit = Math.min(len, Math.round(BIT * rate));
      const out = new Float32Array(len + bit * (TIMES - 1));
      for (let k = 0; k < TIMES - 1; k++) paste(out, k * bit, src, 0, bit, fade);
      out.set(src, bit * (TIMES - 1));
      return out;
    }
    case "tape": {
      // The speed falls from full to almost nothing, and the pitch with it.
      const total = Math.round(HEARD * 1.3 * rate);
      const out = new Float32Array(total);
      let at = 0;
      for (let i = 0; i < total && at < len - 1; i++) {
        const k = i / total;
        const a = Math.floor(at);
        out[i] = (src[a] + (src[a + 1] - src[a]) * (at - a)) * Math.min(1, (1 - k) * 8);
        at += (1 - k) ** 1.5;
      }
      return out;
    }
    case "pieces": {
      const piece = Math.max(1, Math.floor(heard / 6));
      const out = new Float32Array(piece * ORDER.length);
      ORDER.forEach((p, i) => paste(out, i * piece, src, p * piece, (p + 1) * piece, fade));
      return out;
    }
  }
}

/** Whose turn it is: the sound being looked at, or else the first one that isn't a drum of the app. */
export function victim(song: Song, preferred: (string | null | undefined)[]): Channel | undefined {
  const by = (id: string | null | undefined) => song.channels.find((c) => c.id === id);
  const here = song.patterns.find((p) => p.id === song.currentPatternId)?.channels ?? [];
  return preferred.map(by).find(Boolean) ?? here.map(by).find((c) => c && c.sound.kind !== "builtin") ?? by(here[0]);
}

/** Another accident than the one it already had. */
export function nextAccident(now: AccidentId | null | undefined, dice: () => number = Math.random): AccidentId {
  const rest = ACCIDENTS.filter((a) => a !== now);
  return rest[Math.min(rest.length - 1, Math.floor(dice() * rest.length))];
}
