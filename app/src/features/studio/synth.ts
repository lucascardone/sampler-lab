// Built-in synthesizer: presets made of Web Audio oscillators, a steep low-pass filter with
// its own envelope, warmth (saturation) and an ADSR amp envelope. Works the same in a live
// AudioContext and an OfflineAudioContext (export), so playback == file.
//
// What makes them sound finished: several slightly detuned voices spread left and right,
// each starting at its own phase (a real section never starts together); playing harder makes
// them brighter, not just louder; and small movements while a note is held. "Teclas" is an
// FM electric piano: a round body plus the metal "tine" you hear at the start of each note.

import type { SynthPreset } from "./song";

interface Osc {
  wave: "sine" | "triangle" | "saw" | "square";
  /** Octave offset. */
  octave: number;
  /** Cents (detuned voices make it wide and warm). */
  detune: number;
  gain: number;
  /** Place, -1 (left) to 1 (right). The bass voices stay in the middle. */
  pan?: number;
  /** FM: a second oscillator (`ratio` × this one) bends it; from `from` to `to` in `decay` s. */
  fm?: { ratio: number; from: number; to: number; decay: number };
}

interface Preset {
  oscs: Osc[];
  /** Low-pass: base cutoff (Hz), resonance, extra cutoff at the attack, how fast it falls (s) and stages (2 = twice as steep). */
  filter: { freq: number; q: number; env: number; decay: number; stages: 1 | 2; /** Slow drift: speed (Hz) and depth (cents). */ drift?: { hz: number; cents: number } };
  /** Warmth: 0 = clean. */
  drive: number;
  /** Attack, decay (s), sustain level (0–1), release (s). */
  amp: { a: number; d: number; s: number; r: number };
  /** High notes die sooner, like in a real piano. */
  keyDecay?: boolean;
  /** How hard you play → brightness (0 = always the same). */
  touch: number;
  /** Starts this many cents higher and falls at once: the punch of an 808. */
  punch?: { cents: number; tau: number };
  /** Pitch vibrato that comes in on held notes. */
  vibrato?: { hz: number; cents: number; delay: number };
  /** Slow side-to-side movement (the suitcase electric piano). */
  sway?: { hz: number; depth: number };
  /** The pick: a tiny noise at the start. */
  tick?: number;
  gain: number;
}

/** `n` detuned saws from left to right, the outer ones quieter. */
const section = (n: number, cents: number, width: number, gain: number): Osc[] =>
  Array.from({ length: n }, (_, i) => {
    const x = n === 1 ? 0 : (2 * i) / (n - 1) - 1;
    // Neighbours in pitch go to opposite sides, so neither side sounds out of tune.
    return { wave: "saw", octave: 0, detune: x * cents, pan: (i % 2 ? 1 : -1) * Math.abs(x || 0.15) * width, gain: gain * (1 - 0.35 * Math.abs(x)) };
  });

const PRESETS: Record<SynthPreset, Preset> = {
  // 808-style sub bass: a sine with a punch, warmed up so small speakers can play it too.
  sub: {
    oscs: [{ wave: "sine", octave: 0, detune: 0, gain: 1 }],
    filter: { freq: 900, q: 0.6, env: 1800, decay: 0.08, stages: 1 },
    drive: 2,
    amp: { a: 0.003, d: 1.6, s: 0.35, r: 0.25 },
    touch: 0.4,
    punch: { cents: 1500, tau: 0.011 },
    gain: 0.94,
  },
  bass: {
    oscs: [
      { wave: "saw", octave: 0, detune: -6, gain: 0.34, pan: -0.35 },
      { wave: "saw", octave: 0, detune: 6, gain: 0.34, pan: 0.35 },
      { wave: "square", octave: -1, detune: 0, gain: 0.28 },
      { wave: "sine", octave: -1, detune: 0, gain: 0.5 },
    ],
    filter: { freq: 420, q: 3, env: 2600, decay: 0.2, stages: 2 },
    drive: 2.4,
    amp: { a: 0.003, d: 0.3, s: 0.65, r: 0.09 },
    touch: 0.6,
    gain: 0.38,
  },
  pad: {
    oscs: [...section(6, 17, 0.95, 0.24), { wave: "triangle", octave: -1, detune: 0, gain: 0.3 }, { wave: "sine", octave: 1, detune: 3, gain: 0.08, pan: 0.3 }],
    filter: { freq: 1500, q: 0.7, env: 700, decay: 2.4, stages: 2, drift: { hz: 0.19, cents: 380 } },
    drive: 0,
    amp: { a: 0.32, d: 0.8, s: 0.8, r: 1.3 },
    touch: 0.35,
    gain: 0.18,
  },
  keys: {
    oscs: [
      { wave: "sine", octave: 0, detune: -2.5, gain: 0.5, pan: -0.4, fm: { ratio: 1, from: 1.5, to: 0.35, decay: 0.9 } },
      { wave: "sine", octave: 0, detune: 2.5, gain: 0.5, pan: 0.4, fm: { ratio: 1, from: 1.2, to: 0.3, decay: 1.1 } },
      { wave: "sine", octave: 0, detune: 0, gain: 0.3, fm: { ratio: 14, from: 0.9, to: 0, decay: 0.16 } },
    ],
    filter: { freq: 4200, q: 0.5, env: 2500, decay: 0.4, stages: 1 },
    drive: 1.3,
    amp: { a: 0.002, d: 5.5, s: 0, r: 0.35 },
    keyDecay: true,
    touch: 0.75,
    sway: { hz: 4.2, depth: 0.22 },
    gain: 0.22,
  },
  pluck: {
    oscs: [...section(4, 11, 0.8, 0.34), { wave: "triangle", octave: 0, detune: 0, gain: 0.35 }],
    filter: { freq: 420, q: 1.1, env: 6500, decay: 0.16, stages: 2 },
    drive: 0,
    amp: { a: 0.0015, d: 0.55, s: 0, r: 0.3 },
    touch: 0.65,
    tick: 0.14,
    gain: 0.41,
  },
  lead: {
    oscs: [...section(5, 16, 0.75, 0.3), { wave: "square", octave: -1, detune: 0, gain: 0.16 }],
    filter: { freq: 3000, q: 2, env: 2800, decay: 0.35, stages: 2 },
    drive: 1.8,
    amp: { a: 0.006, d: 0.25, s: 0.75, r: 0.2 },
    touch: 0.5,
    vibrato: { hz: 5.3, cents: 9, delay: 0.35 },
    gain: 0.25,
  },
};

/** Seconds a note keeps sounding after its end (for export tails). */
export function synthRelease(preset: SynthPreset): number {
  return PRESETS[preset].amp.r * 1.5;
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Harmonics of a saw or square that starts `turn` (0–1) of the way into its cycle. Without
 * this every voice of a section starts at zero together: a hard "zap" on each note.
 */
export function waveHarmonics(wave: "saw" | "square", turn: number, count = 1024): { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> } {
  const real = new Float32Array(count);
  const imag = new Float32Array(count);
  for (let k = 1; k < count; k++) {
    if (wave === "square" && k % 2 === 0) continue;
    const a = (wave === "saw" ? 2 / Math.PI : 4 / Math.PI) / k;
    real[k] = a * Math.sin(2 * Math.PI * k * turn);
    imag[k] = a * Math.cos(2 * Math.PI * k * turn);
  }
  return { real, imag };
}

const waves = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
function waveFor(ctx: BaseAudioContext, wave: "saw" | "square", voice: number): PeriodicWave {
  let mine = waves.get(ctx);
  if (!mine) waves.set(ctx, (mine = new Map()));
  const key = `${wave}${voice}`;
  let w = mine.get(key);
  if (!w) {
    // Golden-ratio steps: phases spread evenly however many voices there are.
    const { real, imag } = waveHarmonics(wave, (voice * 0.618034) % 1);
    mine.set(key, (w = ctx.createPeriodicWave(real, imag, { disableNormalization: true })));
  }
  return w;
}

const curves = new Map<number, Float32Array<ArrayBuffer>>();
/** Soft saturation, a little to one side (adds even harmonics, the "warm" ones). Peaks at 1. */
export function warmth(amount: number): Float32Array<ArrayBuffer> {
  let c = curves.get(amount);
  if (!c) {
    c = new Float32Array(2049);
    const zero = Math.tanh(0.15);
    const top = Math.tanh(amount - 0.15) + zero; // the louder side
    for (let i = 0; i < c.length; i++) c[i] = (Math.tanh((i / 1024 - 1) * amount + 0.15) - zero) / top;
    curves.set(amount, c);
  }
  return c;
}

const ticks = new WeakMap<BaseAudioContext, AudioBuffer>();
/** 8 ms of fading noise, the same every time. */
function tickFor(ctx: BaseAudioContext): AudioBuffer {
  let b = ticks.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.008), ctx.sampleRate);
    const x = b.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < x.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      x[i] = (seed / 2147483648 - 1) * Math.pow(1 - i / x.length, 3);
    }
    ticks.set(ctx, b);
  }
  return b;
}

/** Slide into the note: start at MIDI note `from` and arrive after `seconds`. */
export interface Glide {
  from: number;
  seconds: number;
}

export interface SynthNote {
  /** What carries the pitch: bends and the pitch wheel move the detune of all of these. */
  oscs: OscillatorNode[];
  /** Everything that sounds or moves, to stop it early (transport stop). */
  sources: AudioScheduledSourceNode[];
  /** Let go of the key at time `at` (the release starts there). */
  release: (at: number) => void;
}

/** Play one note. `duration` is how long the key is held (s). */
export function synthVoice(
  ctx: BaseAudioContext,
  preset: SynthPreset,
  dest: AudioNode,
  when: number,
  duration: number,
  midi: number,
  velocity: number,
  glide?: Glide,
): SynthNote {
  const v = synthNoteOn(ctx, preset, dest, when, midi, velocity, glide);
  v.release(when + duration);
  return v;
}

/** Start a note that holds until `release` is called (live playing). */
export function synthNoteOn(
  ctx: BaseAudioContext,
  preset: SynthPreset,
  dest: AudioNode,
  when: number,
  midi: number,
  velocity: number,
  glide?: Glide,
): SynthNote {
  const p = PRESETS[preset];
  const { a, s, r } = p.amp;
  const d = p.keyDecay ? p.amp.d * Math.pow(2, (60 - midi) / 24) : p.amp.d;
  const peak = velocity * p.gain;
  const hz = midiToHz(midi);
  /** 1 at full force, less for a soft touch. */
  const touch = 1 - p.touch * (1 - Math.min(1, velocity));
  const top = Math.min(18000, ctx.sampleRate * 0.45);
  const oscs: OscillatorNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const start = <T extends AudioScheduledSourceNode>(n: T): T => {
    n.start(when);
    sources.push(n);
    return n;
  };

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(peak, when + a);
  amp.gain.setTargetAtTime(peak * s, when + a, d / 3);

  // Filter: higher notes open it a bit (keyboard tracking) so they don't sound muffled.
  const base = Math.min(top, p.filter.freq * Math.pow(2, (midi - 48) / 24) * (0.6 + 0.4 * touch));
  const filters = Array.from({ length: p.filter.stages }, () => {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = p.filter.q;
    f.frequency.setValueAtTime(Math.min(top, base + p.filter.env * touch), when);
    f.frequency.setTargetAtTime(base, when, p.filter.decay / 3);
    return f;
  });
  let end: AudioNode = filters[0];
  for (const f of filters.slice(1)) end = end.connect(f);
  if (p.drive) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = warmth(p.drive);
    shaper.oversample = "2x";
    end = end.connect(shaper);
  }
  end = end.connect(amp);
  if (p.sway) {
    const place = ctx.createStereoPanner();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = p.sway.hz;
    const depth = ctx.createGain();
    depth.gain.value = p.sway.depth;
    start(lfo).connect(depth).connect(place.pan);
    end = end.connect(place);
  }
  end.connect(dest);

  if (p.filter.drift) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = p.filter.drift.hz;
    const depth = ctx.createGain();
    depth.gain.value = p.filter.drift.cents;
    start(lfo).connect(depth);
    for (const f of filters) depth.connect(f.detune);
  }

  // What moves the pitch of every voice at once.
  const movers: AudioNode[] = [];
  if (p.punch) {
    const c = ctx.createConstantSource();
    c.offset.setValueAtTime(p.punch.cents, when);
    c.offset.setTargetAtTime(0, when, p.punch.tau);
    movers.push(start(c));
  }
  if (p.vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = p.vibrato.hz;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, when);
    depth.gain.setTargetAtTime(p.vibrato.cents, when + p.vibrato.delay, 0.25);
    movers.push(start(lfo).connect(depth));
  }

  const oscillator = (ratio: number, detune: number) => {
    const osc = ctx.createOscillator();
    const f = hz * ratio;
    if (glide && glide.seconds > 0) {
      // Exponential in Hz = a straight line in pitch, like a real glide.
      osc.frequency.setValueAtTime(midiToHz(glide.from) * ratio, when);
      osc.frequency.exponentialRampToValueAtTime(f, when + glide.seconds);
    } else osc.frequency.value = f;
    osc.detune.value = detune;
    for (const m of movers) m.connect(osc.detune);
    oscs.push(start(osc));
    return osc;
  };
  // The warmth stage only takes up to 1: leave room for all the voices at once.
  const trim = p.drive ? 0.85 / p.oscs.reduce((a, o) => a + o.gain, 0) : 1;
  p.oscs.forEach((o, i) => {
    const ratio = Math.pow(2, o.octave);
    const osc = oscillator(ratio, o.detune);
    if (o.wave === "saw" || o.wave === "square") osc.setPeriodicWave(waveFor(ctx, o.wave, i));
    else osc.type = o.wave;
    if (o.fm) {
      const mod = oscillator(ratio * o.fm.ratio, o.detune);
      const depth = ctx.createGain();
      // Up high the overtones would leave the hearing range: less of them.
      const room = Math.min(1, 7000 / (hz * ratio * o.fm.ratio));
      const swing = hz * ratio * o.fm.ratio * room * touch * touch;
      depth.gain.setValueAtTime(o.fm.from * swing, when);
      depth.gain.setTargetAtTime(o.fm.to * swing, when, o.fm.decay / 3);
      mod.connect(depth).connect(osc.frequency);
    }
    const g = ctx.createGain();
    g.gain.value = o.gain * trim;
    osc.connect(g);
    if (o.pan) {
      const place = ctx.createStereoPanner();
      place.pan.value = o.pan;
      // The panner takes 3 dB off a mono voice; the centre ones lose them at the channel's.
      g.gain.value = o.gain * trim * Math.SQRT2;
      g.connect(place).connect(filters[0]);
    } else g.connect(filters[0]);
  });
  if (p.tick) {
    const src = ctx.createBufferSource();
    src.buffer = tickFor(ctx);
    const g = ctx.createGain();
    g.gain.value = p.tick * velocity * touch;
    start(src).connect(g).connect(dest);
  }

  let released = false;
  return {
    oscs,
    sources,
    release: (at: number) => {
      if (released) return;
      released = true;
      const off = Math.max(at, when + a);
      amp.gain.setTargetAtTime(0, off, r / 4);
      for (const n of sources) n.stop(off + r * 1.5);
    },
  };
}
