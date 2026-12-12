// The channel EQ as numbers (drawn by EqCurve.tsx): the frequency response of the mixer's three
// biquads (low shelf 200 Hz, mid peak 1 kHz Q 0.8, high shelf 5 kHz), computed with the same
// formulas Web Audio uses, plus the log frequency axis the curve and the live spectrum share.

export type EqBand = "low" | "mid" | "high";

export interface EqBandSpec {
  key: EqBand;
  type: "lowshelf" | "peaking" | "highshelf";
  freq: number;
  q: number;
}

/** Must match the filters built in mixer.ts `createStrip`. */
export const EQ_BANDS: EqBandSpec[] = [
  { key: "low", type: "lowshelf", freq: 200, q: 0 },
  { key: "mid", type: "peaking", freq: 1000, q: 0.8 },
  { key: "high", type: "highshelf", freq: 5000, q: 0 },
];

export const EQ_MAX_DB = 12;
export const F_MIN = 20;
export const F_MAX = 20000;

/** Frequency → 0..1 across the axis (logarithmic: each octave gets the same width). */
export const xOfFreq = (f: number) => Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN);
/** 0..1 across the axis → frequency. */
export const freqOfX = (x: number) => F_MIN * Math.pow(F_MAX / F_MIN, x);

/** Gain in dB of one band at frequency `f` (Web Audio / RBJ cookbook biquads, shelf slope 1). */
export function bandDb(band: EqBandSpec, gainDb: number, f: number, sampleRate = 48000): number {
  if (gainDb === 0) return 0;
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * band.freq) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (band.type === "peaking") {
    const alpha = sin / (2 * band.q);
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cos;
    a2 = 1 - alpha / A;
  } else {
    const alpha = (sin / 2) * Math.SQRT2;
    const k = 2 * Math.sqrt(A) * alpha;
    if (band.type === "lowshelf") {
      b0 = A * (A + 1 - (A - 1) * cos + k);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - k);
      a0 = A + 1 + (A - 1) * cos + k;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - k;
    } else {
      b0 = A * (A + 1 + (A - 1) * cos + k);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - k);
      a0 = A + 1 - (A - 1) * cos + k;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - k;
    }
  }
  const w = (2 * Math.PI * f) / sampleRate;
  const mag2 = (c0: number, c1: number, c2: number) =>
    (c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w)) ** 2 + (c1 * Math.sin(w) + c2 * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(mag2(b0, b1, b2) / mag2(a0, a1, a2));
}

/** Total EQ gain in dB at frequency `f`. */
export function eqDb(gains: Record<EqBand, number>, f: number, sampleRate = 48000): number {
  return EQ_BANDS.reduce((sum, b) => sum + bandDb(b, gains[b.key], f, sampleRate), 0);
}

/** A dragged handle's height → gain in dB, in half-dB steps within ±EQ_MAX_DB. */
export function snapDb(db: number): number {
  const v = Math.round(db * 2) / 2;
  return Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, v === 0 ? 0 : v));
}
