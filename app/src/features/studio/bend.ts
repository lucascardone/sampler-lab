// Per-note pitch curves ("Curva" in the piano roll): how a note's pitch moves while it
// sounds. A curve is a few points (time across the note 0..1, semitones off the note) joined
// by smooth / straight / held segments, plus an optional wave on top (vibrato, wobble…) that
// can grow in and fade out. Times are relative to the note, so the curve stretches with it.
//
// Pure data + math only: the piano roll draws it, the engine turns it into a detune curve
// on the voice (live and in the WAV export), and smf.ts writes it as MIDI pitch bend.

export type BendCurve = "smooth" | "linear" | "hold";
export const BEND_CURVES: readonly BendCurve[] = ["smooth", "linear", "hold"];

export interface BendPoint {
  /** Where in the note, 0 = its start, 1 = its end. */
  t: number;
  /** Semitones above (+) or below (−) the note, in cents resolution (0.01). */
  v: number;
  /** How the segment from this point to the next one moves. */
  curve: BendCurve;
}

export type WaveShape = "sine" | "triangle" | "square" | "saw";
export const WAVE_SHAPES: readonly WaveShape[] = ["sine", "triangle", "square", "saw"];

/** A periodic wobble of the pitch, added on top of the points. */
export interface BendWave {
  shape: WaveShape;
  /** Peak swing in semitones (each way). */
  depth: number;
  /** Cycles per second. */
  rate: number;
  /** Part of the note (0..1) over which the swing grows from nothing to full. */
  fadeIn: number;
  /** Part of the note (0..1) at its end over which the swing dies away. */
  fadeOut: number;
}

export interface NoteBend {
  /** Sorted by t. Empty = the pitch stays on the note (only the wave, if any, moves it). */
  points: BendPoint[];
  wave?: BendWave;
}

/** Furthest a point can go from the note, in semitones (an octave each way). */
export const BEND_MAX = 12;
export const WAVE_DEPTH_MAX = 3;
export const WAVE_RATE_MIN = 0.5;
export const WAVE_RATE_MAX = 12;
const MAX_POINTS = 32;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : dflt;
const cents = (v: number) => Math.round(v * 100) / 100;
const frac = (x: number) => x - Math.floor(x);

/** Default wave for "add a wave" (a gentle vibrato). */
export const DEFAULT_WAVE: BendWave = { shape: "sine", depth: 0.3, rate: 5.5, fadeIn: 0.3, fadeOut: 0 };

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/** Pitch offset of the points alone at `x` (0..1 across the note), in semitones. */
export function pointsAt(points: BendPoint[], x: number): number {
  if (!points.length) return 0;
  if (x <= points[0].t) return points[0].v;
  const last = points[points.length - 1];
  if (x >= last.t) return last.v;
  let i = 0;
  while (i < points.length - 2 && points[i + 1].t <= x) i++;
  const a = points[i];
  const b = points[i + 1];
  const span = b.t - a.t;
  if (span <= 0 || a.curve === "hold") return a.v;
  const u = (x - a.t) / span;
  // Smoothstep: leaves and arrives flat, so the slope never jumps at a point.
  const k = a.curve === "smooth" ? u * u * (3 - 2 * u) : u;
  return a.v + (b.v - a.v) * k;
}

/** One cycle of a wave shape at phase `p` (cycles), −1..1, starting at 0 and rising. */
export function waveShape(shape: WaveShape, p: number): number {
  switch (shape) {
    case "sine":
      return Math.sin(2 * Math.PI * p);
    case "triangle":
      return 1 - 4 * Math.abs(frac(p + 0.25) - 0.5);
    case "square":
      return frac(p) < 0.5 ? 1 : -1;
    case "saw":
      return 2 * frac(p + 0.5) - 1;
  }
}

/** How much of the wave's depth is there at `x` (grows in, dies away), 0..1. */
export function waveEnvelope(w: BendWave, x: number): number {
  const up = w.fadeIn > 0 ? x / w.fadeIn : 1;
  const down = w.fadeOut > 0 ? (1 - x) / w.fadeOut : 1;
  return clamp(Math.min(up, down), 0, 1);
}

/** Pitch offset in semitones at `x` (0..1 across a note lasting `seconds`). */
export function bendAt(bend: NoteBend, x: number, seconds: number): number {
  let v = pointsAt(bend.points, x);
  const w = bend.wave;
  if (w && w.depth > 0) v += w.depth * waveEnvelope(w, x) * waveShape(w.shape, x * seconds * w.rate);
  return v;
}

/**
 * The curve sampled evenly over the note, in cents, for AudioParam.setValueCurveAtTime.
 * `perSecond` samples a second (Web Audio ramps linearly between them).
 */
export function bendCents(bend: NoteBend, seconds: number, perSecond = 250): Float32Array {
  const n = Math.max(2, Math.min(8000, Math.ceil(seconds * perSecond) + 1));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = bendAt(bend, i / (n - 1), seconds) * 100;
  return out;
}

/** True if the curve never moves the pitch (nothing to play or draw). */
export function bendIsFlat(bend: NoteBend | undefined): boolean {
  if (!bend) return true;
  return bend.points.every((p) => p.v === 0) && !(bend.wave && bend.wave.depth > 0);
}

// ---------------------------------------------------------------------------
// Editing (pure: each returns a new curve)
// ---------------------------------------------------------------------------

/** Add a point at `t` with value `v`; returns the curve and the new point's index. */
export function addBendPoint(bend: NoteBend | undefined, t: number, v: number): { bend: NoteBend; index: number } {
  const points = bend?.points ?? [];
  const p: BendPoint = { t: clamp(t, 0, 1), v: cents(clamp(v, -BEND_MAX, BEND_MAX)), curve: "smooth" };
  let index = points.findIndex((q) => q.t > p.t);
  if (index < 0) index = points.length;
  // The new point keeps the shape of the segment it splits.
  if (index > 0) p.curve = points[index - 1].curve;
  const next = [...points.slice(0, index), p, ...points.slice(index)].slice(0, MAX_POINTS);
  return { bend: { ...bend, points: next }, index: Math.min(index, next.length - 1) };
}

/** Move point `i`; it stays between its neighbours (points never swap order). */
export function moveBendPoint(bend: NoteBend, i: number, t: number, v: number): NoteBend {
  const pts = bend.points;
  if (!pts[i]) return bend;
  const lo = i > 0 ? pts[i - 1].t : 0;
  const hi = i < pts.length - 1 ? pts[i + 1].t : 1;
  const points = pts.map((p, k) => (k === i ? { ...p, t: clamp(t, lo, hi), v: cents(clamp(v, -BEND_MAX, BEND_MAX)) } : p));
  return { ...bend, points };
}

export function removeBendPoint(bend: NoteBend, i: number): NoteBend {
  return { ...bend, points: bend.points.filter((_, k) => k !== i) };
}

export function setBendCurve(bend: NoteBend, i: number, curve: BendCurve): NoteBend {
  return { ...bend, points: bend.points.map((p, k) => (k === i ? { ...p, curve } : p)) };
}

export function setBendWave(bend: NoteBend | undefined, wave: BendWave | undefined): NoteBend {
  const out: NoteBend = { points: bend?.points ?? [] };
  if (wave) out.wave = wave;
  return out;
}

// ---------------------------------------------------------------------------
// Presets ("Formas listas")
// ---------------------------------------------------------------------------

export type BendPresetId = "vibrato" | "growVibrato" | "scoop" | "rise" | "fall" | "wobble";
export const BEND_PRESETS: { id: BendPresetId; bend: NoteBend }[] = [
  { id: "vibrato", bend: { points: [], wave: { ...DEFAULT_WAVE } } },
  // Starts dead straight and opens into a wide vibrato, like a held sung note.
  { id: "growVibrato", bend: { points: [], wave: { shape: "sine", depth: 0.6, rate: 5.5, fadeIn: 0.85, fadeOut: 0 } } },
  // Slides up into the note from a tone below.
  {
    id: "scoop",
    bend: {
      points: [
        { t: 0, v: -2, curve: "smooth" },
        { t: 0.2, v: 0, curve: "smooth" },
      ],
    },
  },
  {
    id: "rise",
    bend: {
      points: [
        { t: 0, v: 0, curve: "smooth" },
        { t: 1, v: 2, curve: "smooth" },
      ],
    },
  },
  // Holds, then drops off at the end (a guitar/vocal fall).
  {
    id: "fall",
    bend: {
      points: [
        { t: 0, v: 0, curve: "hold" },
        { t: 0.6, v: 0, curve: "smooth" },
        { t: 1, v: -5, curve: "smooth" },
      ],
    },
  },
  { id: "wobble", bend: { points: [], wave: { shape: "triangle", depth: 0.8, rate: 2.5, fadeIn: 0, fadeOut: 0 } } },
];

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** A stored curve made safe (sorted, clamped); undefined if there is nothing usable. */
export function normalizeBend(raw: unknown): NoteBend | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { points?: unknown; wave?: unknown };
  const points: BendPoint[] = (Array.isArray(r.points) ? r.points : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      t: num(p.t, 0, 1, 0),
      v: cents(num(p.v, -BEND_MAX, BEND_MAX, 0)),
      curve: BEND_CURVES.includes(p.curve as BendCurve) ? (p.curve as BendCurve) : "smooth",
    }))
    .sort((a, b) => a.t - b.t)
    .slice(0, MAX_POINTS);
  let wave: BendWave | undefined;
  if (r.wave && typeof r.wave === "object") {
    const w = r.wave as Record<string, unknown>;
    wave = {
      shape: WAVE_SHAPES.includes(w.shape as WaveShape) ? (w.shape as WaveShape) : "sine",
      depth: num(w.depth, 0, WAVE_DEPTH_MAX, DEFAULT_WAVE.depth),
      rate: num(w.rate, WAVE_RATE_MIN, WAVE_RATE_MAX, DEFAULT_WAVE.rate),
      fadeIn: num(w.fadeIn, 0, 1, 0),
      fadeOut: num(w.fadeOut, 0, 1, 0),
    };
  }
  if (!points.length && !wave) return undefined;
  return wave ? { points, wave } : { points };
}
