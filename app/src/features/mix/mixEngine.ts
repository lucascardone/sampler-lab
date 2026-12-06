// Mix tab audio: two decks, a crossfader, transitions, the autopilot, pads and the live
// recorder. Web Audio on the same AudioContext as the Studio (one per page); playing here
// stops the Studio and vice versa.
//
//   deck: source → trim → EQ low (also "Graves") → mid → high → low-pass → high-pass → fader
//         ─┬→ crossfader gain ─────────────→ master → limiter → speakers
//          └→ echo send → delay ⟲ feedback ─↗          └→ recorder tap (while recording)
//   pads: one-shots / pattern loops → pad bus → master (not through the crossfader)
//
// Positions are seconds in the deck's *prepared* buffer (stretched to the mix tempo by Rust,
// mix.rs). Grid math lives in mix.ts, curves in transitions.ts — both pure and tested.
import { convertFileSrc } from "@tauri-apps/api/core";
import { api } from "../../lib/api";
import { studioEngine } from "../studio/engine";
import {
  alignedOffset,
  autoOutTime,
  barSeconds,
  beatPhase,
  gridOf,
  loopWindow,
  nextGridTime,
  startPlan,
  stretchFactor,
  type Grid,
  type Mix,
  type MixTrack,
  type PadSource,
  type Quantize,
  type Transition,
} from "./mix";
import { suggestTransition, nextTrackIndex } from "./autoMix";
import { at, crossfadeGains, transitionCurves, type Curves } from "./transitions";

export type DeckId = "a" | "b";
export const DECKS: DeckId[] = ["a", "b"];

/** Knobs of one deck. */
export interface DeckControls {
  /** Fader 0–1.2. */
  volume: number;
  /** −1 low-pass … 0 off … +1 high-pass. */
  filter: number;
  /** "Graves": 1 = normal, 0 = cut. */
  bass: number;
  /** EQ ("Más"), dB −24…+6. */
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  /** Echo send 0–1 ("Más"). */
  echo: number;
}

export const DEFAULT_CONTROLS: DeckControls = { volume: 1, filter: 0, bass: 1, eqLow: 0, eqMid: 0, eqHigh: 0, echo: 0 };

export interface DeckView {
  trackId: string | null;
  name: string;
  status: "empty" | "loading" | "ready" | "error";
  error: string | null;
  playing: boolean;
  /** Buffer seconds. */
  duration: number;
  position: number;
  grid: Grid | null;
  /** Stretch factor of the loaded buffer. */
  factor: number;
  loopBars: number;
  /** Loop window in buffer seconds, while looping. */
  loop: { start: number; end: number } | null;
  controls: DeckControls;
  /** Downsampled peaks for the overview waveform. */
  peaks: Float32Array | null;
}

export interface TransitionView {
  from: DeckId;
  to: DeckId;
  transition: Transition;
  /** 0–1. */
  progress: number;
  auto: boolean;
}

const LOOKAHEAD = 0.06;
const PEAK_COLUMNS = 600;
const LIMITER_THRESHOLD = -1.5;

/** Filter knob → low-pass and high-pass cutoffs (Hz). */
export function filterCutoffs(v: number): { lp: number; hp: number } {
  const x = Math.max(-1, Math.min(1, v));
  return {
    lp: x < 0 ? 20000 * Math.pow(250 / 20000, -x) : 20000,
    hp: x > 0 ? 20 * Math.pow(5000 / 20, x) : 20,
  };
}
/** "Graves" amount → dB added to the low shelf. */
export const bassDb = (bass: number) => -40 * (1 - Math.max(0, Math.min(1, bass)));

class Deck {
  readonly trim: GainNode;
  readonly low: BiquadFilterNode;
  readonly mid: BiquadFilterNode;
  readonly high: BiquadFilterNode;
  readonly lp: BiquadFilterNode;
  readonly hp: BiquadFilterNode;
  readonly fader: GainNode;
  readonly xf: GainNode;
  readonly echoSend: GainNode;
  readonly delay: DelayNode;
  readonly feedback: GainNode;

  track: MixTrack | null = null;
  buffer: AudioBuffer | null = null;
  peaks: Float32Array | null = null;
  factor = 1;
  grid: Grid | null = null;
  status: DeckView["status"] = "empty";
  error: string | null = null;
  src: AudioBufferSourceNode | null = null;
  /** Position anchor: at context time `ctx` the playhead is (or will be) at `pos`. */
  anchor = { ctx: 0, pos: 0, rate: 1 };
  loop: { start: number; end: number; bars: number } | null = null;
  cue = 0;
  controls: DeckControls = { ...DEFAULT_CONTROLS };
  loadToken = 0;

  constructor(readonly ctx: AudioContext, out: AudioNode) {
    const c = ctx;
    this.trim = c.createGain();
    this.low = new BiquadFilterNode(c, { type: "lowshelf", frequency: 180 });
    this.mid = new BiquadFilterNode(c, { type: "peaking", frequency: 1000, Q: 0.8 });
    this.high = new BiquadFilterNode(c, { type: "highshelf", frequency: 3500 });
    this.lp = new BiquadFilterNode(c, { type: "lowpass", frequency: 20000, Q: 0.9 });
    this.hp = new BiquadFilterNode(c, { type: "highpass", frequency: 20, Q: 0.9 });
    this.fader = c.createGain();
    this.xf = c.createGain();
    this.echoSend = new GainNode(c, { gain: 0 });
    this.delay = new DelayNode(c, { maxDelayTime: 4, delayTime: 0.375 });
    this.feedback = new GainNode(c, { gain: 0.5 });
    this.trim.connect(this.low).connect(this.mid).connect(this.high).connect(this.lp).connect(this.hp).connect(this.fader);
    this.fader.connect(this.xf).connect(out);
    // Echo is fed post-fader but before the crossfader, so an "Eco y corte" tail keeps ringing
    // after the crossfader has moved to the other deck.
    this.fader.connect(this.echoSend).connect(this.delay);
    this.delay.connect(this.feedback).connect(this.delay);
    this.delay.connect(out);
  }

  get playing() {
    return this.src !== null;
  }

  /** Playhead (buffer seconds) at context time t; negative while a delayed start is pending. */
  position(t: number): number {
    if (!this.src) return this.cue;
    const raw = this.anchor.pos + (t - this.anchor.ctx) * this.anchor.rate;
    const l = this.loop;
    if (l && raw >= l.end) return l.start + ((raw - l.start) % (l.end - l.start));
    return raw;
  }

  apply(t: number) {
    const c = this.controls;
    const { lp, hp } = filterCutoffs(c.filter);
    this.fader.gain.setTargetAtTime(c.volume, t, 0.01);
    this.low.gain.setTargetAtTime(c.eqLow + bassDb(c.bass), t, 0.01);
    this.mid.gain.setTargetAtTime(c.eqMid, t, 0.01);
    this.high.gain.setTargetAtTime(c.eqHigh, t, 0.01);
    this.lp.frequency.setTargetAtTime(lp, t, 0.01);
    this.hp.frequency.setTargetAtTime(hp, t, 0.01);
    this.echoSend.gain.setTargetAtTime(c.echo, t, 0.01);
  }

  /** Every automated param, for cancelling a transition. */
  params(): AudioParam[] {
    return [this.fader.gain, this.low.gain, this.lp.frequency, this.hp.frequency, this.echoSend.gain, this.xf.gain];
  }

  stopSource(t: number) {
    if (!this.src) return;
    const s = this.src;
    this.src = null;
    try {
      s.stop(t + 0.01);
    } catch {
      /* not started */
    }
    s.onended = null;
  }
}

function peaksOf(b: AudioBuffer, columns: number): Float32Array {
  const out = new Float32Array(columns);
  const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const per = Math.max(1, Math.floor(b.length / columns));
  for (let c = 0; c < columns; c++) {
    let m = 0;
    const s = c * per;
    for (let i = s; i < Math.min(b.length, s + per); i += 16) for (const d of ch) m = Math.max(m, Math.abs(d[i]));
    out[c] = m;
  }
  return out;
}

const WORKER_SRC = "let id=null;onmessage=(e)=>{clearInterval(id);if(e.data)id=setInterval(()=>postMessage(0),e.data)};";
const TAP_SRC = `class Tap extends AudioWorkletProcessor{constructor(){super();this.l=new Float32Array(8192);this.r=new Float32Array(8192);this.n=0}
process(i){const a=i[0];if(a&&a.length){const l=a[0],r=a[1]||a[0];this.l.set(l,this.n);this.r.set(r,this.n);this.n+=l.length;
if(this.n>=8192-128){this.port.postMessage([this.l.slice(0,this.n),this.r.slice(0,this.n)]);this.n=0}}return true}}
registerProcessor("mix-tap",Tap);`;

/** Loads a pad's audio (pattern pads are rendered by the Studio at the mix tempo). */
export type PadLoader = (pad: PadSource, bpm: number | null) => Promise<AudioBuffer>;

export class MixEngine {
  readonly ctx: AudioContext;
  private master: GainNode;
  private limiter: DynamicsCompressorNode;
  private padBus: GainNode;
  readonly decks: Record<DeckId, Deck>;
  private xfValue = 0;
  private transition: { from: DeckId; to: DeckId; t: Transition; t0: number; dur: number; curves: Curves; auto: boolean; loopStep: number } | null = null;
  private listeners = new Set<() => void>();
  private worker: Worker;
  private mix: Mix | null = null;
  private bpm: number | null = null;
  autopilot = false;
  /** The track the autopilot treats as "now playing". */
  private current: { deck: DeckId; trackId: string } | null = null;
  private padBuffers = new Map<string, AudioBuffer>();
  /** What each pad is playing (one-shots and loops), so a tap or "Parar pads" can cut it. */
  private padVoices = new Map<number, Set<{ src: AudioBufferSourceNode; gain: GainNode; loop: boolean }>>();
  padLoader: PadLoader | null = null;
  onError: (e: unknown) => void = () => {};
  private rec: { node: AudioWorkletNode; sink: GainNode; pending: Float32Array[][]; frames: number; started: number; sending: Promise<void> } | null = null;
  private tapReady: Promise<void> | null = null;

  constructor() {
    const studio = studioEngine();
    this.ctx = studio.ctx;
    const c = this.ctx;
    this.master = new GainNode(c, { gain: 0.9 });
    this.limiter = new DynamicsCompressorNode(c, { threshold: LIMITER_THRESHOLD, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
    this.master.connect(this.limiter).connect(c.destination);
    this.padBus = new GainNode(c, { gain: 0.9 });
    this.padBus.connect(this.master);
    this.decks = { a: new Deck(c, this.master), b: new Deck(c, this.master) };
    this.applyCrossfader(c.currentTime);
    // A Worker timer keeps the autopilot ticking while the window is in the tray.
    this.worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" })));
    this.worker.onmessage = () => this.tick();
    // The Studio starting stops the Mix (one thing plays at a time).
    studio.subscribe(() => {
      if (studio.isPlaying() && this.anyPlaying()) this.stopAll();
    });
  }

  // ---- state for the UI ----

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }

  anyPlaying() {
    return this.decks.a.playing || this.decks.b.playing;
  }

  deckView(id: DeckId): DeckView {
    const d = this.decks[id];
    const t = this.ctx.currentTime;
    const tr = this.transitionView();
    // While a transition runs, the knobs show where the curves are.
    const controls = { ...d.controls };
    if (tr && this.transition) {
      const c = this.transition.curves;
      const u = tr.progress;
      if (id === tr.from) {
        controls.bass = at(c.outLow, u);
        controls.filter = at(c.outFilter, u);
        controls.echo = Math.max(controls.echo, at(c.outEcho, u));
      } else {
        controls.bass = at(c.inLow, u);
        controls.filter = at(c.inFilter, u);
      }
    }
    return {
      trackId: d.track?.id ?? null,
      name: d.track?.name ?? "",
      status: d.status,
      error: d.error,
      playing: d.playing,
      duration: d.buffer?.duration ?? 0,
      position: Math.max(0, d.position(t)),
      grid: d.grid,
      factor: d.factor,
      loopBars: d.loop?.bars ?? 0,
      loop: d.loop ? { start: d.loop.start, end: d.loop.end } : null,
      controls,
      peaks: d.peaks,
    };
  }

  crossfader(): number {
    const tr = this.transitionView();
    if (tr && this.transition) {
      const x = at(this.transition.curves.xf, tr.progress);
      return tr.to === "b" ? x : 1 - x;
    }
    return this.xfValue;
  }

  transitionView(): TransitionView | null {
    const tr = this.transition;
    if (!tr) return null;
    const progress = Math.max(0, Math.min(1, (this.ctx.currentTime - tr.t0) / tr.dur));
    return { from: tr.from, to: tr.to, transition: tr.t, progress, auto: tr.auto };
  }

  isRecording() {
    return this.rec !== null;
  }
  recordingSeconds() {
    return this.rec ? this.ctx.currentTime - this.rec.started : 0;
  }

  // ---- document ----

  /** Called whenever the mix document changes (tempo, track fixes, transitions). */
  setMix(mix: Mix, bpm: number | null) {
    const tempoChanged = bpm !== this.bpm;
    this.mix = mix;
    this.bpm = bpm;
    for (const id of DECKS) {
      const d = this.decks[id];
      if (!d.track) continue;
      const fresh = mix.tracks.find((t) => t.id === d.track!.id);
      if (!fresh) continue;
      const needs = stretchFactor(fresh, bpm);
      const gridChanged = fresh.bpm !== d.track.bpm || fresh.beatOffset !== d.track.beatOffset;
      d.track = fresh;
      d.trim.gain.setTargetAtTime(fresh.gain, this.ctx.currentTime, 0.05);
      if (Math.abs(needs - d.factor) > 1e-4 || (tempoChanged && fresh.sync)) {
        void this.reload(id, fresh);
      } else if (gridChanged) {
        d.grid = gridOf(fresh, d.factor);
      }
    }
    this.retimeEchoes();
    this.emit();
  }

  private retimeEchoes() {
    const beat = 60 / (this.bpm ?? 120);
    for (const id of DECKS) this.decks[id].delay.delayTime.setTargetAtTime(Math.min(3.9, beat * 0.75), this.ctx.currentTime, 0.05);
  }

  // ---- loading ----

  /** Put a track on a deck (prepared at the mix tempo). Keeps playing if it was the same track. */
  async load(id: DeckId, track: MixTrack, at = 0): Promise<void> {
    const d = this.decks[id];
    if (d.playing && d.track?.id !== track.id) this.pause(id);
    d.loop = null;
    d.track = track;
    d.cue = at;
    d.controls = { ...DEFAULT_CONTROLS };
    d.apply(this.ctx.currentTime);
    await this.reload(id, track, at);
  }

  private async reload(id: DeckId, track: MixTrack, at?: number) {
    const d = this.decks[id];
    const token = ++d.loadToken;
    const factor = stretchFactor(track, this.bpm);
    const wasPlaying = d.playing;
    const oldPos = d.position(this.ctx.currentTime);
    const oldFactor = d.factor;
    d.status = "loading";
    d.error = null;
    this.emit();
    try {
      const path = await api.mixPrepare(track.path, factor);
      const data = await fetch(convertFileSrc(path)).then((r) => r.arrayBuffer());
      const buffer = await this.ctx.decodeAudioData(data);
      if (token !== d.loadToken) return; // superseded by a newer load
      d.buffer = buffer;
      d.peaks = peaksOf(buffer, PEAK_COLUMNS);
      d.factor = factor;
      d.grid = gridOf(track, factor);
      d.trim.gain.setValueAtTime(track.gain, this.ctx.currentTime);
      d.status = "ready";
      // Same track at a new tempo: keep its place in the music.
      const pos = at ?? Math.max(0, (oldPos * factor) / (oldFactor || 1));
      d.cue = Math.min(pos, buffer.duration - 0.01);
      if (wasPlaying) {
        d.stopSource(this.ctx.currentTime);
        this.play(id);
      }
    } catch (e) {
      if (token !== d.loadToken) return;
      d.status = "error";
      d.error = String(e);
      this.onError(e);
    }
    this.emit();
  }

  // ---- transport ----

  /** The deck that sets the beat: the loudest playing synced deck with a grid. */
  private leader(except?: DeckId): DeckId | null {
    const xf = crossfadeGains(this.crossfader());
    const cands = DECKS.filter((id) => id !== except && this.decks[id].playing && this.decks[id].grid && this.decks[id].track?.sync);
    if (!cands.length) return null;
    return cands.sort((x, y) => xf[y === "a" ? 0 : 1] - xf[x === "a" ? 0 : 1])[0];
  }

  /** Context time of grid beat 0 of a playing deck, and its beat length in context seconds. */
  private clockOf(id: DeckId): { t0: number; beat: number } | null {
    const d = this.decks[id];
    if (!d.grid || !d.playing) return null;
    const now = this.ctx.currentTime;
    const rate = d.anchor.rate;
    return { t0: now - (d.position(now) - d.grid.offset) / rate, beat: d.grid.beat / rate };
  }

  /** Start a deck. When another synced deck is playing, it lands on the same beat of the bar. */
  play(id: DeckId, opts: { at?: number } = {}) {
    const d = this.decks[id];
    if (!d.buffer || d.playing) return;
    const studio = studioEngine();
    if (studio.isPlaying()) studio.stop();
    void this.ctx.resume();
    const now = this.ctx.currentTime;
    const when = Math.max(now + LOOKAHEAD, opts.at ?? 0);
    let offset = d.cue;
    let delay = 0;
    const lead = d.track?.sync && d.grid ? this.leader(id) : null;
    if (lead && d.grid) {
      const L = this.decks[lead];
      const phase = beatPhase(L.grid!, L.position(when));
      const plan = startPlan(alignedOffset(d.grid, phase, d.cue));
      offset = plan.offset;
      delay = plan.delay;
    }
    if (offset >= d.buffer.duration) offset = 0;
    this.startSource(d, when + delay, offset);
    // A delayed start keeps a virtual (negative) position, so phase math stays right.
    d.anchor = { ctx: when + delay, pos: offset, rate: 1 };
    if (!this.current || !this.decks[this.current.deck].playing) this.current = d.track ? { deck: id, trackId: d.track.id } : null;
    this.ensureTicking();
    this.emit();
  }

  private startSource(d: Deck, when: number, offset: number) {
    const s = new AudioBufferSourceNode(this.ctx, { buffer: d.buffer });
    s.connect(d.trim);
    if (d.loop) {
      s.loop = true;
      s.loopStart = d.loop.start;
      s.loopEnd = d.loop.end;
    }
    s.onended = () => {
      if (d.src === s) {
        d.src = null;
        d.cue = 0;
        this.emit();
      }
    };
    s.start(when, Math.max(0, offset));
    d.src = s;
  }

  pause(id: DeckId) {
    const d = this.decks[id];
    if (!d.playing) return;
    const t = this.ctx.currentTime;
    d.cue = Math.max(0, d.position(t));
    d.stopSource(t);
    if (this.transition && (this.transition.from === id || this.transition.to === id)) this.cancelTransition();
    this.emit();
  }

  toggle(id: DeckId) {
    if (this.decks[id].playing) this.pause(id);
    else this.play(id);
  }

  stopAll() {
    this.cancelTransition();
    for (const id of DECKS) this.pause(id);
    this.stopPads();
  }

  /** Jump (click on the waveform). A synced deck lands on the nearest bar-aligned spot. */
  seek(id: DeckId, pos: number) {
    const d = this.decks[id];
    if (!d.buffer) return;
    d.cue = Math.max(0, Math.min(d.buffer.duration - 0.05, pos));
    d.loop = null;
    if (d.playing) {
      d.stopSource(this.ctx.currentTime);
      this.play(id);
    }
    this.emit();
  }

  /** Re-align a playing deck to the other one's beat (the "Sync" button). */
  resync(id: DeckId) {
    const d = this.decks[id];
    if (!d.playing) return;
    d.cue = Math.max(0, d.position(this.ctx.currentTime));
    d.stopSource(this.ctx.currentTime);
    this.play(id);
  }

  /** Small push to catch up or hold back, ±3 % for `ms` (a hand on the record). */
  nudge(id: DeckId, dir: 1 | -1, ms = 300) {
    const d = this.decks[id];
    if (!d.src) return;
    const t = this.ctx.currentTime;
    const setRate = (rate: number, at: number) => {
      d.anchor = { ctx: at, pos: d.position(at), rate };
      d.src?.playbackRate.setValueAtTime(rate, at);
    };
    setRate(1 + 0.03 * dir, t);
    setTimeout(() => setRate(1, this.ctx.currentTime), ms);
  }

  /** Loop `bars` bars (0 = off) on the bar the playhead is in. Needs a beat grid. */
  setLoop(id: DeckId, bars: number) {
    const d = this.decks[id];
    if (!d.grid || !d.buffer) return;
    const t = this.ctx.currentTime;
    const pos = d.position(t);
    if (bars <= 0) {
      d.loop = null;
      if (d.src) {
        d.anchor = { ctx: t, pos, rate: d.anchor.rate };
        d.src.loop = false;
      }
    } else {
      const w = loopWindow(d.grid, Math.max(0, pos), bars);
      w.end = Math.min(w.end, d.buffer.duration);
      d.loop = { ...w, bars };
      if (d.src) {
        d.anchor = { ctx: t, pos: Math.max(0, pos), rate: d.anchor.rate };
        d.src.loopStart = w.start;
        d.src.loopEnd = w.end;
        d.src.loop = true;
      }
    }
    this.emit();
  }

  // ---- knobs ----

  setControl<K extends keyof DeckControls>(id: DeckId, key: K, value: DeckControls[K]) {
    // A hand on a knob takes over from a running transition.
    if (this.transition) this.cancelTransition();
    const d = this.decks[id];
    d.controls = { ...d.controls, [key]: value };
    d.apply(this.ctx.currentTime);
    this.emit();
  }

  setCrossfader(x: number) {
    if (this.transition) this.cancelTransition();
    this.xfValue = Math.max(0, Math.min(1, x));
    this.applyCrossfader(this.ctx.currentTime);
    this.emit();
  }

  private applyCrossfader(t: number) {
    const [a, b] = crossfadeGains(this.xfValue);
    this.decks.a.xf.gain.setTargetAtTime(a, t, 0.008);
    this.decks.b.xf.gain.setTargetAtTime(b, t, 0.008);
  }

  // ---- transitions ("Pasar a…") ----

  /**
   * Move from the other deck to `to` over `t.bars` bars in style `t.style`. Starts on the next
   * bar of the outgoing deck (or `at`). The incoming deck starts beat-aligned if it isn't
   * playing yet.
   */
  startTransition(to: DeckId, t: Transition, opts: { at?: number; auto?: boolean } = {}) {
    const from: DeckId = to === "a" ? "b" : "a";
    const F = this.decks[from];
    const T = this.decks[to];
    if (!T.buffer) return;
    if (this.transition) this.cancelTransition();
    const now = this.ctx.currentTime;
    if (!F.playing) {
      // Nothing to leave: just bring the deck in.
      this.play(to);
      this.xfValue = to === "b" ? 1 : 0;
      this.applyCrossfader(now);
      this.current = T.track ? { deck: to, trackId: T.track.id } : null;
      this.emit();
      return;
    }
    const clock = this.clockOf(from);
    const bar = clock ? clock.beat * 4 : barSeconds(this.bpm ?? 120);
    const t0 = opts.at ?? (clock ? nextGridTime(clock.t0, bar, now + LOOKAHEAD) : now + LOOKAHEAD);
    const dur = t.style === "cut" ? 0.02 : t.bars * bar;
    const curves = transitionCurves(t.style, t.bars, 128);
    // Pin the outgoing side where it is, the incoming side at the curves' start.
    this.xfValue = to === "b" ? 0 : 1;
    if (!T.playing) this.play(to);
    this.transition = { from, to, t, t0, dur, curves, auto: !!opts.auto, loopStep: -1 };
    this.schedule(F, T, curves, t0, dur, to);
    this.ensureTicking();
    this.emit();
  }

  private schedule(F: Deck, T: Deck, c: Curves, t0: number, dur: number, to: DeckId) {
    const now = this.ctx.currentTime;
    const curve = (param: AudioParam, values: number[], map: (v: number) => number) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(map(values[0]), Math.max(now, t0 - 0.001));
      param.setValueCurveAtTime(Float32Array.from(values, map), t0, dur);
    };
    const [xa] = [to === "b"];
    curve(this.decks.a.xf.gain, c.xf, (v) => crossfadeGains(xa ? v : 1 - v)[0]);
    curve(this.decks.b.xf.gain, c.xf, (v) => crossfadeGains(xa ? v : 1 - v)[1]);
    curve(F.low.gain, c.outLow, (v) => F.controls.eqLow + bassDb(Math.min(F.controls.bass, v)));
    curve(T.low.gain, c.inLow, (v) => T.controls.eqLow + bassDb(Math.min(T.controls.bass, v)));
    curve(F.lp.frequency, c.outFilter, (v) => filterCutoffs(v).lp);
    curve(F.hp.frequency, c.outFilter, (v) => filterCutoffs(v).hp);
    curve(T.lp.frequency, c.inFilter, (v) => filterCutoffs(v).lp);
    curve(T.hp.frequency, c.inFilter, (v) => filterCutoffs(v).hp);
    curve(F.echoSend.gain, c.outEcho, (v) => Math.max(F.controls.echo, v));
  }

  /** Stop the automation where it is now; the knobs keep those values. */
  cancelTransition() {
    const tr = this.transition;
    if (!tr) return;
    const view = this.transitionView()!;
    const xf = this.crossfader();
    this.transition = null;
    const now = this.ctx.currentTime;
    for (const id of DECKS) {
      const d = this.decks[id];
      for (const p of d.params()) p.cancelScheduledValues(now);
      const c = tr.curves;
      if (id === tr.from) {
        d.controls = { ...d.controls, bass: at(c.outLow, view.progress), filter: at(c.outFilter, view.progress), echo: Math.max(d.controls.echo, at(c.outEcho, view.progress)) };
      } else {
        d.controls = { ...d.controls, bass: at(c.inLow, view.progress), filter: at(c.inFilter, view.progress) };
      }
      d.apply(now);
    }
    this.xfValue = xf;
    this.applyCrossfader(now);
    this.emit();
  }

  private finishTransition() {
    const tr = this.transition!;
    this.transition = null;
    const now = this.ctx.currentTime;
    const F = this.decks[tr.from];
    const T = this.decks[tr.to];
    this.pause(tr.from);
    F.loop = null;
    // The deck that left is reset for its next track; the one that came in ends at "normal".
    for (const d of [F, T]) for (const p of d.params()) p.cancelScheduledValues(now);
    F.controls = { ...DEFAULT_CONTROLS, volume: F.controls.volume };
    T.controls = { ...T.controls, bass: 1, filter: 0 };
    F.apply(now);
    T.apply(now);
    this.xfValue = tr.to === "b" ? 1 : 0;
    this.applyCrossfader(now);
    if (T.track) this.current = { deck: tr.to, trackId: T.track.id };
    if (this.autopilot) void this.preloadNext();
    this.emit();
  }

  // ---- autopilot ----

  setAutopilot(on: boolean) {
    this.autopilot = on;
    if (on) {
      const playing = DECKS.filter((id) => this.decks[id].playing);
      const deck = playing.sort((x, y) => (x === "a" ? 1 - this.crossfader() : this.crossfader()) - (y === "a" ? 1 - this.crossfader() : this.crossfader()))[playing.length - 1];
      if (deck && this.decks[deck].track) this.current = { deck, trackId: this.decks[deck].track!.id };
      void this.preloadNext();
      this.ensureTicking();
    }
    this.emit();
  }

  /** "Mezclar la lista": autopilot on, playing from the first track (or the one asked). */
  async startFromTop() {
    await this.playFrom(0);
  }

  /**
   * "Mezclar desde acá": play track `index` of the list right away (like tapping a song in a
   * playlist) with the autopilot on. The other deck stops; the next track gets preloaded.
   */
  async playFrom(index: number) {
    const mix = this.mix;
    const track = mix?.tracks[index];
    if (!track) return;
    this.cancelTransition();
    // Use the deck that isn't playing, so starting over doesn't cut the music before it's ready.
    const deck: DeckId = this.decks.a.playing && !this.decks.b.playing ? "b" : "a";
    const other: DeckId = deck === "a" ? "b" : "a";
    this.autopilot = true;
    await this.load(deck, track);
    this.pause(other);
    this.xfValue = deck === "b" ? 1 : 0;
    this.applyCrossfader(this.ctx.currentTime);
    this.current = { deck, trackId: track.id };
    this.play(deck);
    this.ensureTicking();
    await this.preloadNext();
    this.emit();
  }

  /** Index (in the list) of the track the autopilot will bring in next, if it's ready. */
  private upcomingIndex(): number | null {
    const mix = this.mix;
    if (!mix || !this.current) return null;
    const idle: DeckId = this.current.deck === "a" ? "b" : "a";
    const curIdx = mix.tracks.findIndex((t) => t.id === this.current!.trackId);
    const idleIdx = mix.tracks.findIndex((t) => t.id === this.decks[idle].track?.id);
    // The idle deck holds a later track (the next one, or one picked by "Saltar").
    if (idleIdx > curIdx && this.decks[idle].buffer && !this.decks[idle].playing) return idleIdx;
    return null;
  }

  /** What the "Ahora suena" strip shows. */
  upcoming(): { current: MixTrack; next: MixTrack | null; transition: Transition | null; secondsLeft: number | null; loading: boolean } | null {
    const mix = this.mix;
    if (!mix || !this.current) return null;
    const cur = this.decks[this.current.deck];
    const current = mix.tracks.find((t) => t.id === this.current!.trackId);
    if (!current || !cur.playing) return null;
    const idle: DeckId = this.current.deck === "a" ? "b" : "a";
    const ui = this.upcomingIndex();
    const nextIdx = ui ?? nextTrackIndex(mix.tracks, current.id);
    const next = nextIdx === null ? null : mix.tracks[nextIdx];
    const transition = next ? (mix.transitions[current.id] ?? suggestTransition(current, next, this.bpm)) : null;
    let secondsLeft: number | null = null;
    if (cur.buffer) {
      const out = next && transition ? autoOutTime(cur.buffer.duration, cur.grid, transition.style === "cut" ? 0 : transition.bars) : cur.buffer.duration;
      secondsLeft = Math.max(0, (out - cur.position(this.ctx.currentTime)) / cur.anchor.rate);
    }
    return { current, next, transition, secondsLeft, loading: !!next && ui === null && this.decks[idle].status === "loading" };
  }

  /** "Pasar ya": start the transition to the next track on the next bar. */
  passNow() {
    const mix = this.mix;
    if (!mix || !this.current || this.transition) return;
    const i = this.upcomingIndex();
    if (i === null) return;
    const idle: DeckId = this.current.deck === "a" ? "b" : "a";
    const cur = mix.tracks.find((t) => t.id === this.current!.trackId)!;
    const t = mix.transitions[cur.id] ?? suggestTransition(cur, mix.tracks[i], this.bpm);
    this.startTransition(idle, t, { auto: true });
  }

  /** "Saltar el siguiente": the track after the upcoming one comes next instead. */
  async skipNext() {
    const mix = this.mix;
    if (!mix || !this.current || this.transition) return;
    const idle: DeckId = this.current.deck === "a" ? "b" : "a";
    const from = this.upcomingIndex() ?? nextTrackIndex(mix.tracks, this.current.trackId);
    if (from === null || from + 1 >= mix.tracks.length) return;
    await this.load(idle, mix.tracks[from + 1]);
    this.emit();
  }

  private async preloadNext() {
    const mix = this.mix;
    if (!mix || !this.current) return;
    const i = nextTrackIndex(mix.tracks, this.current.trackId);
    if (i === null) return;
    const idle: DeckId = this.current.deck === "a" ? "b" : "a";
    const next = mix.tracks[i];
    if (this.decks[idle].track?.id === next.id && this.decks[idle].buffer) return;
    if (this.decks[idle].playing) return;
    await this.load(idle, next);
  }

  private tick() {
    const now = this.ctx.currentTime;
    const tr = this.transition;
    if (tr) {
      const u = (now - tr.t0) / tr.dur;
      // Loop changes ("Loop y salida") happen at quarter boundaries.
      const step = Math.min(4, Math.floor(u * 4));
      if (step !== tr.loopStep && u >= 0) {
        tr.loopStep = step;
        const bars = at(tr.curves.outLoop, Math.min(0.999, Math.max(0, u)));
        if (tr.t.style === "loop" && u < 1) this.setLoopInternal(tr.from, bars);
      }
      // "Eco y corte" stops the outgoing music at ¾; only the echo keeps ringing.
      if (tr.t.style === "echo" && u >= 0.75 && this.decks[tr.from].playing) {
        const F = this.decks[tr.from];
        F.cue = F.position(now);
        F.stopSource(now);
      }
      if (u >= 1) this.finishTransition();
    } else if (this.autopilot && this.mix && this.current) {
      const cur = this.decks[this.current.deck];
      const idle: DeckId = this.current.deck === "a" ? "b" : "a";
      const I = this.decks[idle];
      const curTrack = this.mix.tracks.find((t) => t.id === this.current!.trackId);
      const i = this.upcomingIndex();
      if (cur.playing && cur.buffer && curTrack && i !== null && I.buffer) {
        const nextTrack = this.mix.tracks[i];
        const t = this.mix.transitions[curTrack.id] ?? suggestTransition(curTrack, nextTrack, this.bpm);
        const out = autoOutTime(cur.buffer.duration, cur.grid, t.style === "cut" ? 0 : t.bars);
        const pos = cur.position(now);
        if (pos >= out - 0.25) {
          const at = now + Math.max(LOOKAHEAD, (out - pos) / cur.anchor.rate);
          this.startTransition(idle, t, { at, auto: true });
        }
      }
    }
    // Keep the UI moving; stop ticking when nothing needs it.
    if (!this.anyPlaying() && !this.transition && !this.rec && !this.anyPadPlaying()) this.worker.postMessage(0);
  }

  private setLoopInternal(id: DeckId, bars: number) {
    const d = this.decks[id];
    if (!d.grid) return;
    if (bars <= 0) return this.setLoop(id, 0);
    // Shorter loops keep the end of the current one (the music "tightens" toward the 1).
    const t = this.ctx.currentTime;
    const pos = d.position(t);
    const len = d.grid.beat * 4 * bars;
    const end = d.loop ? d.loop.end : loopWindow(d.grid, pos, bars).end;
    const start = Math.max(0, end - len);
    d.loop = { start, end, bars };
    if (d.src) {
      // Bring the playhead into the new window without a jump in phase.
      const inWin = pos >= start ? pos : start + ((pos - start) % len + len) % len;
      d.anchor = { ctx: t, pos: inWin, rate: d.anchor.rate };
      d.src.loopStart = start;
      d.src.loopEnd = end;
      d.src.loop = true;
    }
  }

  private ensureTicking() {
    this.worker.postMessage(40);
  }

  // ---- pads ----

  private padKey(p: PadSource) {
    return p.kind === "file" ? `f:${p.path}` : `p:${p.patternId}@${this.bpm ?? 0}`;
  }

  /** Forget cached pad audio (a pattern was edited, the tempo changed). */
  clearPadCache() {
    this.padBuffers.clear();
  }

  isPadLooping(i: number) {
    return [...(this.padVoices.get(i) ?? [])].some((v) => v.loop);
  }

  /** Is anything of this pad sounding (or about to, on the next beat)? */
  isPadPlaying(i: number) {
    return (this.padVoices.get(i)?.size ?? 0) > 0;
  }

  anyPadPlaying() {
    return [...this.padVoices.values()].some((v) => v.size > 0);
  }

  /**
   * Tap a pad. If it's sounding, the tap stops it (short fade, no click). Otherwise files play
   * once and patterns loop until tapped again; both start on the next beat/bar of the music
   * that's playing (or right away if nothing is).
   */
  async pad(i: number, p: PadSource, quantize: Quantize) {
    if (this.isPadPlaying(i)) {
      this.stopPad(i);
      return;
    }
    void this.ctx.resume();
    const key = this.padKey(p);
    let buf = this.padBuffers.get(key);
    if (!buf) {
      if (!this.padLoader) return;
      buf = await this.padLoader(p, this.bpm);
      this.padBuffers.set(key, buf);
    }
    const src = new AudioBufferSourceNode(this.ctx, { buffer: buf, loop: p.kind === "pattern" });
    const gain = new GainNode(this.ctx);
    src.connect(gain).connect(this.padBus);
    const when = this.quantizedTime(p.kind === "pattern" && quantize !== "off" ? "bar" : quantize);
    const voice = { src, gain, loop: p.kind === "pattern" };
    const set = this.padVoices.get(i) ?? new Set();
    set.add(voice);
    this.padVoices.set(i, set);
    src.onended = () => {
      set.delete(voice);
      gain.disconnect();
      this.emit();
    };
    src.start(when);
    this.emit();
  }

  /** Stop one pad now, with a 30 ms fade so it doesn't click. */
  stopPad(i: number) {
    const t = this.ctx.currentTime;
    for (const v of this.padVoices.get(i) ?? []) {
      v.gain.gain.setTargetAtTime(0, t, 0.01);
      try {
        v.src.stop(t + 0.06);
      } catch {
        /* not started yet */
      }
    }
    this.padVoices.get(i)?.clear();
    this.emit();
  }

  stopPads() {
    for (const i of this.padVoices.keys()) this.stopPad(i);
  }

  private quantizedTime(q: Quantize): number {
    const now = this.ctx.currentTime + 0.02;
    const lead = this.leader();
    const clock = lead ? this.clockOf(lead) : null;
    if (q === "off" || !clock) return now;
    return nextGridTime(clock.t0, q === "bar" ? clock.beat * 4 : clock.beat, now);
  }

  // ---- live recording ----

  /** Start recording everything the Mix plays into a WAV in the recordings folder. */
  async startRecording(): Promise<string> {
    if (this.rec) throw new Error("Ya está grabando");
    if (!this.tapReady) {
      const url = URL.createObjectURL(new Blob([TAP_SRC], { type: "text/javascript" }));
      this.tapReady = this.ctx.audioWorklet.addModule(url);
    }
    await this.tapReady;
    const path = await api.mixRecBegin(this.ctx.sampleRate);
    const node = new AudioWorkletNode(this.ctx, "mix-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" });
    const sink = new GainNode(this.ctx, { gain: 0 });
    this.limiter.connect(node);
    node.connect(sink).connect(this.ctx.destination);
    const rec = { node, sink, pending: [] as Float32Array[][], frames: 0, started: this.ctx.currentTime, sending: Promise.resolve() };
    node.port.onmessage = (e: MessageEvent<Float32Array[]>) => {
      rec.pending.push(e.data);
      rec.frames += e.data[0].length;
      if (rec.frames >= this.ctx.sampleRate) this.flush(rec);
    };
    this.rec = rec;
    this.ensureTicking();
    void this.ctx.resume();
    this.emit();
    return path;
  }

  private flush(rec: NonNullable<MixEngine["rec"]>) {
    const blocks = rec.pending;
    const frames = rec.frames;
    rec.pending = [];
    rec.frames = 0;
    if (!frames) return;
    const bytes = new Uint8Array(frames * 8);
    const view = new DataView(bytes.buffer);
    let o = 0;
    for (const [l, r] of blocks) {
      for (let i = 0; i < l.length; i++, o += 8) {
        view.setFloat32(o, l[i], true);
        view.setFloat32(o + 4, r[i], true);
      }
    }
    // Chunks must arrive in order.
    rec.sending = rec.sending.then(() => api.mixRecChunk(bytes)).catch((e) => this.onError(e));
  }

  async stopRecording(): Promise<string | null> {
    const rec = this.rec;
    if (!rec) return null;
    this.rec = null;
    try {
      this.limiter.disconnect(rec.node);
    } catch {
      /* */
    }
    rec.node.port.onmessage = null;
    rec.node.disconnect();
    rec.sink.disconnect();
    this.flush(rec);
    await rec.sending;
    const path = await api.mixRecEnd();
    this.emit();
    return path;
  }
}

let instance: MixEngine | null = null;
/** One Mix engine for the whole app (keeps playing while you switch tabs). */
export function mixEngine(): MixEngine {
  if (!instance) {
    instance = new MixEngine();
    // Dev only: lets the UI checks (scripts/ui) inspect the decks.
    if (import.meta.env.DEV) (window as unknown as { __mix: MixEngine }).__mix = instance;
  }
  return instance;
}
