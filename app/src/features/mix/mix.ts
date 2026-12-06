// The Mix document (saved as mixes/current.json) and the pure math around it: tempo
// factors, bar grids and where a deck must start to land on the other deck's beat.
// No audio, no React: everything here is unit-tested (mix.test.ts). Schema: docs/MIX_SCHEMA.md.

export const MIX_VERSION = 1;
export const PAD_COUNT = 8;
export const BEATS_PER_BAR = 4;

export type TransitionStyle = "fade" | "bassSwap" | "filter" | "echo" | "loop" | "cut";
export const TRANSITION_STYLES: TransitionStyle[] = ["fade", "bassSwap", "filter", "echo", "loop", "cut"];
export const TRANSITION_BARS = [1, 2, 4, 8, 16, 32] as const;
export type TransitionBars = (typeof TRANSITION_BARS)[number];

export interface Transition {
  bars: TransitionBars;
  style: TransitionStyle;
}

export interface MixTrack {
  id: string;
  /** Any audio file: a song, a recording, a rendered sample or the Studio song. */
  path: string;
  name: string;
  /** Seconds, original speed (0 until analysed). */
  duration: number;
  /** Detected (or fixed by hand) tempo; null = no steady beat. */
  bpm: number | null;
  /** Seconds from the file start to the first downbeat ("el 1"), at original speed. */
  beatOffset: number;
  key: { tonic: number; minor: boolean } | null;
  /** false = keep its own tempo (no stretch, no beat alignment). */
  sync: boolean;
  /** Linear gain so tracks sound equally loud (from the analysis), 0.25–2. */
  gain: number;
  /** Has been analysed (bpm/key/offset/gain are real, not defaults). */
  analyzed: boolean;
}

export type PadSource =
  | { kind: "file"; path: string; name: string }
  | { kind: "pattern"; patternId: string; name: string };

export interface Mix {
  version: number;
  /** Mix tempo; null = follow the first track that has one. */
  bpm: number | null;
  tracks: MixTrack[];
  /** Keyed by the id of the OUTGOING track. */
  transitions: Record<string, Transition>;
  pads: (PadSource | null)[];
  /** Pads start on: the next beat, the next bar, or right away. */
  quantize: Quantize;
  nextId: number;
}

export type Quantize = "beat" | "bar" | "off";

export const DEFAULT_TRANSITION: Transition = { bars: 8, style: "bassSwap" };

export function newMix(): Mix {
  return { version: MIX_VERSION, bpm: null, tracks: [], transitions: {}, pads: Array(PAD_COUNT).fill(null), quantize: "beat", nextId: 1 };
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);

function normalizeTrack(raw: unknown, i: number): MixTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.path !== "string" || !r.path) return null;
  const k = r.key as { tonic?: unknown; minor?: unknown } | null | undefined;
  return {
    id: str(r.id, `t${i + 1}`),
    path: r.path,
    name: str(r.name, r.path.split(/[\\/]/).pop() ?? "Tema"),
    duration: num(r.duration, 0, 24 * 3600, 0),
    bpm: r.bpm === null ? null : typeof r.bpm === "number" && Number.isFinite(r.bpm) ? Math.max(40, Math.min(250, r.bpm)) : null,
    beatOffset: num(r.beatOffset, 0, 60, 0),
    key: k && typeof k.tonic === "number" ? { tonic: ((Math.round(k.tonic) % 12) + 12) % 12, minor: !!k.minor } : null,
    sync: r.sync !== false,
    gain: num(r.gain, 0.25, 2, 1),
    analyzed: r.analyzed === true,
  };
}

function normalizePad(raw: unknown): PadSource | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.kind === "file" && typeof r.path === "string") return { kind: "file", path: r.path, name: str(r.name, "Pad") };
  if (r.kind === "pattern" && typeof r.patternId === "string") return { kind: "pattern", patternId: r.patternId, name: str(r.name, "Patrón") };
  return null;
}

/** Any JSON (old, partial or damaged) → a valid Mix. Structural, like normalizeSong. */
export function normalizeMix(raw: unknown): Mix {
  const base = newMix();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const tracks: MixTrack[] = [];
  const seen = new Set<string>();
  (Array.isArray(r.tracks) ? r.tracks : []).forEach((t, i) => {
    const n = normalizeTrack(t, i);
    if (n && !seen.has(n.id)) {
      seen.add(n.id);
      tracks.push(n);
    }
  });
  const transitions: Record<string, Transition> = {};
  const rt = r.transitions && typeof r.transitions === "object" ? (r.transitions as Record<string, unknown>) : {};
  for (const [id, v] of Object.entries(rt)) {
    if (!seen.has(id) || !v || typeof v !== "object") continue;
    const t = v as Record<string, unknown>;
    const bars = (TRANSITION_BARS as readonly number[]).includes(t.bars as number) ? (t.bars as TransitionBars) : DEFAULT_TRANSITION.bars;
    const style = TRANSITION_STYLES.includes(t.style as TransitionStyle) ? (t.style as TransitionStyle) : DEFAULT_TRANSITION.style;
    transitions[id] = { bars, style };
  }
  const pads = Array.from({ length: PAD_COUNT }, (_, i) => normalizePad(Array.isArray(r.pads) ? r.pads[i] : null));
  const maxId = tracks.reduce((m, t) => Math.max(m, Number(t.id.replace(/\D/g, "")) || 0), 0);
  return {
    version: MIX_VERSION,
    bpm: typeof r.bpm === "number" && Number.isFinite(r.bpm) ? Math.max(40, Math.min(250, r.bpm)) : null,
    tracks,
    transitions,
    pads,
    quantize: r.quantize === "bar" || r.quantize === "off" ? r.quantize : "beat",
    nextId: Math.max(num(r.nextId, 1, 1e9, 1), maxId + 1),
  };
}

// ---------------------------------------------------------------------------
// Edits (pure Mix → Mix)
// ---------------------------------------------------------------------------

export function addTrack(mix: Mix, path: string, name: string): [Mix, string] {
  const id = `t${mix.nextId}`;
  const track: MixTrack = { id, path, name, duration: 0, bpm: null, beatOffset: 0, key: null, sync: true, gain: 1, analyzed: false };
  return [{ ...mix, tracks: [...mix.tracks, track], nextId: mix.nextId + 1 }, id];
}

export function removeTrack(mix: Mix, id: string): Mix {
  const transitions = { ...mix.transitions };
  delete transitions[id];
  return { ...mix, tracks: mix.tracks.filter((t) => t.id !== id), transitions };
}

/** Move a track `by` places (−1 = up). */
export function moveTrack(mix: Mix, id: string, by: number): Mix {
  const i = mix.tracks.findIndex((t) => t.id === id);
  const j = Math.max(0, Math.min(mix.tracks.length - 1, i + by));
  if (i < 0 || i === j) return mix;
  const tracks = [...mix.tracks];
  const [t] = tracks.splice(i, 1);
  tracks.splice(j, 0, t);
  return { ...mix, tracks };
}

export function updateTrack(mix: Mix, id: string, patch: Partial<MixTrack>): Mix {
  return { ...mix, tracks: mix.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export function transitionOf(mix: Mix, outgoingId: string): Transition {
  return mix.transitions[outgoingId] ?? DEFAULT_TRANSITION;
}

export function setTransition(mix: Mix, outgoingId: string, patch: Partial<Transition>): Mix {
  return { ...mix, transitions: { ...mix.transitions, [outgoingId]: { ...transitionOf(mix, outgoingId), ...patch } } };
}

export function setPad(mix: Mix, index: number, pad: PadSource | null): Mix {
  const pads = [...mix.pads];
  pads[index] = pad;
  return { ...mix, pads };
}

// ---------------------------------------------------------------------------
// Tempo and grid math
// ---------------------------------------------------------------------------

/** The tempo the decks play at. */
export function mixTempo(mix: Mix): number | null {
  return mix.bpm ?? mix.tracks.find((t) => t.bpm)?.bpm ?? null;
}

/** Duration factor to stretch a track to the mix tempo (1 = untouched). */
export function stretchFactor(track: Pick<MixTrack, "bpm" | "sync">, mixBpm: number | null): number {
  if (!track.sync || !track.bpm || !mixBpm) return 1;
  return track.bpm / mixBpm;
}

/** How far the track is pushed from its own tempo, in % (for the ±10 % / ±30 % warnings). */
export function stretchPercent(track: Pick<MixTrack, "bpm" | "sync">, mixBpm: number | null): number {
  const f = stretchFactor(track, mixBpm);
  return Math.round((1 / f - 1) * 1000) / 10;
}

export type StretchLevel = "ok" | "noticeable" | "bad";
export function stretchLevel(percent: number): StretchLevel {
  const a = Math.abs(percent);
  return a > 30 ? "bad" : a > 10 ? "noticeable" : "ok";
}

export const beatSeconds = (bpm: number) => 60 / bpm;
export const barSeconds = (bpm: number) => (60 / bpm) * BEATS_PER_BAR;

/**
 * Beat grid of a deck in its own (prepared) buffer: `offset` = seconds to the first downbeat,
 * `beat` = seconds per beat. Positions are buffer seconds.
 */
export interface Grid {
  offset: number;
  beat: number;
}

/** A track's grid once prepared at `factor` (WSOLA scales time, so the grid scales too). */
export function gridOf(track: Pick<MixTrack, "bpm" | "beatOffset">, factor: number): Grid | null {
  if (!track.bpm) return null;
  return { offset: track.beatOffset * factor, beat: (60 / track.bpm) * factor };
}

/** Phase in beats (can be fractional/negative) of a buffer position on a grid. */
export const beatPhase = (g: Grid, pos: number) => (pos - g.offset) / g.beat;

/**
 * Where (buffer seconds) a deck should start so that, at the same instant, its bar phase
 * matches `targetPhase` (beats of the other deck, any number) — choosing the candidate
 * closest to `cue` (the deck's current/cue position). May be negative: then the deck must
 * start that much later, at offset 0 (see `startPlan`).
 */
export function alignedOffset(g: Grid, targetPhase: number, cue: number): number {
  const barBeats = BEATS_PER_BAR;
  const phaseInBar = ((targetPhase % barBeats) + barBeats) % barBeats;
  // Candidates: g.offset + (phaseInBar + 4k) beats. Pick k nearest to the cue.
  const k = Math.round(((cue - g.offset) / g.beat - phaseInBar) / barBeats);
  return g.offset + (phaseInBar + barBeats * k) * g.beat;
}

/** Turn an aligned offset into (delay, offset): a negative offset becomes a later start. */
export function startPlan(offset: number, rate = 1): { delay: number; offset: number } {
  return offset >= 0 ? { delay: 0, offset } : { delay: -offset / rate, offset: 0 };
}

/** Next time ≥ now on a grid of `unit` seconds anchored at `t0` (pads, "Pasar a" on the bar). */
export function nextGridTime(t0: number, unit: number, now: number, epsilon = 0.005): number {
  if (unit <= 0) return now;
  const n = Math.ceil((now - t0 - epsilon) / unit);
  return t0 + n * unit;
}

/** Loop window (buffer seconds) of `bars` bars containing `pos`, aligned to the grid's bars. */
export function loopWindow(g: Grid, pos: number, bars: number): { start: number; end: number } {
  const bar = g.beat * BEATS_PER_BAR;
  const len = bar * bars;
  const start = g.offset + Math.floor((pos - g.offset) / len) * len;
  return { start: Math.max(0, start), end: Math.max(0, start) + len };
}

/** Default bar where the autopilot starts leaving a track: `bars` before its last full bar. */
export function autoOutTime(duration: number, g: Grid | null, bars: number): number {
  if (!g) return Math.max(0, duration - Math.min(duration / 2, bars * 2));
  const bar = g.beat * BEATS_PER_BAR;
  const lastFull = g.offset + Math.floor((duration - g.offset) / bar) * bar;
  return Math.max(g.offset, lastFull - bars * bar);
}
