// What the visuals know about the music, as pure math (tested in analysis.test.ts):
// loudness by bands, hits (onsets), phrases, and the guard that keeps flashes safe.

/** Log-spaced bands (0..1) from an AnalyserNode's byte spectrum. */
export function logBands(bytes: Uint8Array, sampleRate: number, count: number, out = new Float32Array(count)): Float32Array {
  const hzPerBin = sampleRate / 2 / bytes.length;
  const lo = 35;
  const hi = Math.min(14000, sampleRate / 2);
  for (let i = 0; i < count; i++) {
    const a = Math.floor((lo * (hi / lo) ** (i / count)) / hzPerBin);
    const b = Math.max(a + 1, Math.ceil((lo * (hi / lo) ** ((i + 1) / count)) / hzPerBin));
    let max = 0;
    for (let k = a; k < b && k < bytes.length; k++) max = Math.max(max, bytes[k]);
    out[i] = max / 255;
  }
  return out;
}

/** Mean of a slice of the bands, from..to as fractions 0..1. */
export function bandMean(bands: Float32Array, from: number, to: number): number {
  const a = Math.floor(from * bands.length);
  const b = Math.max(a + 1, Math.floor(to * bands.length));
  let sum = 0;
  for (let i = a; i < b; i++) sum += bands[i];
  return sum / (b - a);
}

/** Tells when a level jumps above its own recent average (a kick, a snare). */
export class Onset {
  private avg = 0;
  private wait = 0;
  constructor(
    private jump = 0.12,
    private gap = 0.11,
  ) {}
  feed(level: number, dt: number): boolean {
    this.wait -= dt;
    const hit = this.wait <= 0 && level > this.avg + this.jump;
    if (hit) this.wait = this.gap;
    this.avg += (level - this.avg) * Math.min(1, dt * 9);
    return hit;
  }
}

/**
 * Full-screen light changes at most ~2 per second (the usual photosensitivity limit is 3),
 * and none at all in "Suave".
 */
export class FlashGuard {
  private last = -Infinity;
  allow(now: number, soft: boolean): boolean {
    if (soft || now - this.last < 0.5) return false;
    this.last = now;
    return true;
  }
}

/** Steps in a phrase (4 bars) and in the "drop" window that ends it (its last bar). */
export const PHRASE = 64;
const DROP = 16;

/** 0..1 inside the last bar of every phrase (the picture breaks apart), else 0. */
export function phraseBreak(steps: number): number {
  const into = (((steps % PHRASE) + PHRASE) % PHRASE) - (PHRASE - DROP);
  return into < 0 ? 0 : (into + 1) / DROP;
}

/** The scene to show after `scene` ("Cambiar solas"). */
export function nextOf<T>(list: readonly T[], scene: T): T {
  return list[(list.indexOf(scene) + 1) % list.length];
}

/** Repeatable noise 0..1 for a pair of integers: same frame, same picture. */
export function hash(a: number, b = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
