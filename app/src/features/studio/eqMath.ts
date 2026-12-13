// The channel EQ as numbers (drawn by EqCurve.tsx): the frequency response of the mixer's
// five biquads — cut lows (high-pass), low shelf 200 Hz, mid peak (movable, with a width),
// high shelf 5 kHz, cut highs (low-pass) — computed with the same formulas Web Audio uses,
// plus the log frequency axis the curve and the live spectrum share.
import { decimalMark } from "../../lib/numfmt";
import { EQ_CUT_OFF_HIGH, EQ_CUT_OFF_LOW, type ChannelFx } from "./song";

/** The EQ part of a channel's effects. */
export type EqSettings = Pick<ChannelFx, "low" | "mid" | "high" | "midFreq" | "midQ" | "lowCut" | "highCut">;
export type EqGain = "low" | "mid" | "high";
/** The handles on the curve. */
export type EqHandle = "lowCut" | EqGain | "highCut";

export const FLAT_EQ: EqSettings = { low: 0, mid: 0, high: 0, midFreq: 1000, midQ: 0.8, lowCut: EQ_CUT_OFF_LOW, highCut: EQ_CUT_OFF_HIGH };

/** Shelf corners. Must match the filters built in mixer.ts `createStrip`. */
export const LOW_SHELF_HZ = 200;
export const HIGH_SHELF_HZ = 5000;
const CUT_Q = Math.SQRT1_2;

export const EQ_MAX_DB = 12;
export const F_MIN = 20;
export const F_MAX = 20000;
/** Where the handles can go. */
export const MID_RANGE: [number, number] = [150, 8000];
export const Q_RANGE: [number, number] = [0.3, 6];
export const LOW_CUT_RANGE: [number, number] = [EQ_CUT_OFF_LOW, 1000];
export const HIGH_CUT_RANGE: [number, number] = [1000, EQ_CUT_OFF_HIGH];
/** "Ancho" presets for the mid band: narrow, normal, wide. */
export const MID_WIDTHS = { narrow: 2.5, normal: 0.8, wide: 0.35 } as const;
export type MidWidth = keyof typeof MID_WIDTHS;

/** Frequency → 0..1 across the axis (logarithmic: each octave gets the same width). */
export const xOfFreq = (f: number) => Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN);
/** 0..1 across the axis → frequency. */
export const freqOfX = (x: number) => F_MIN * Math.pow(F_MAX / F_MIN, x);

type BiquadType = "lowshelf" | "peaking" | "highshelf" | "highpass" | "lowpass";

/** Gain in dB of one biquad at frequency `f` (Web Audio / RBJ cookbook; shelf slope 1). */
export function biquadDb(type: BiquadType, freq: number, q: number, gainDb: number, f: number, sampleRate = 48000): number {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(freq, sampleRate / 2)) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === "peaking") {
    const alpha = sin / (2 * q);
    [b0, b1, b2, a0, a1, a2] = [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
  } else if (type === "highpass" || type === "lowpass") {
    const alpha = sin / (2 * q);
    const s = type === "lowpass" ? 1 - cos : 1 + cos;
    const b1v = type === "lowpass" ? 1 - cos : -(1 + cos);
    [b0, b1, b2, a0, a1, a2] = [s / 2, b1v, s / 2, 1 + alpha, -2 * cos, 1 - alpha];
  } else {
    const alpha = (sin / 2) * Math.SQRT2;
    const k = 2 * Math.sqrt(A) * alpha;
    if (type === "lowshelf") {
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

/** Total EQ gain in dB at frequency `f`. Bands at 0 dB and cuts that are off add nothing. */
export function eqDb(eq: EqSettings, f: number, sampleRate = 48000): number {
  let db = 0;
  if (eq.lowCut > EQ_CUT_OFF_LOW) db += biquadDb("highpass", eq.lowCut, CUT_Q, 0, f, sampleRate);
  if (eq.low !== 0) db += biquadDb("lowshelf", LOW_SHELF_HZ, 0, eq.low, f, sampleRate);
  if (eq.mid !== 0) db += biquadDb("peaking", eq.midFreq, eq.midQ, eq.mid, f, sampleRate);
  if (eq.high !== 0) db += biquadDb("highshelf", HIGH_SHELF_HZ, 0, eq.high, f, sampleRate);
  if (eq.highCut < EQ_CUT_OFF_HIGH) db += biquadDb("lowpass", eq.highCut, CUT_Q, 0, f, sampleRate);
  return db;
}

/** A dragged handle's height → gain in dB, in half-dB steps within ±EQ_MAX_DB. */
export function snapDb(db: number): number {
  const v = Math.round(db * 2) / 2;
  return Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, v === 0 ? 0 : v));
}

/**
 * A dragged frequency, rounded to what reads well (10 Hz below 1 kHz, 100 Hz above) and
 * kept in `range`; a cut dragged to its end of the axis snaps to "off".
 */
export function snapHz(hz: number, range: [number, number]): number {
  const [lo, hi] = range;
  const v = Math.max(lo, Math.min(hi, hz));
  if (lo === EQ_CUT_OFF_LOW && v < 25) return EQ_CUT_OFF_LOW;
  if (hi === EQ_CUT_OFF_HIGH && v > 18000) return EQ_CUT_OFF_HIGH;
  const r = v < 1000 ? 10 : 100;
  return Math.max(lo, Math.min(hi, Math.round(v / r) * r));
}

/** "1,2 kHz" / "120 Hz" (decimal mark of the UI language, lib/numfmt). */
export function formatHz(hz: number): string {
  if (hz >= 1000) return `${decimalMark((hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace(/\.0$/, ""))} kHz`;
  return `${Math.round(hz)} Hz`;
}

/** The mid band's width as one of the three named widths (closest). */
export function midWidthOf(q: number): MidWidth {
  const names = Object.keys(MID_WIDTHS) as MidWidth[];
  return names.reduce((best, n) => (Math.abs(Math.log(MID_WIDTHS[n] / q)) < Math.abs(Math.log(MID_WIDTHS[best] / q)) ? n : best));
}

/** True if nothing in the EQ changes the sound. */
export function eqIsFlat(eq: EqSettings): boolean {
  return eq.low === 0 && eq.mid === 0 && eq.high === 0 && eq.lowCut <= EQ_CUT_OFF_LOW && eq.highCut >= EQ_CUT_OFF_HIGH;
}
