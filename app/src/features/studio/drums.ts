// Built-in drums, synthesized in code (no bundled samples, no license questions).
// Pure functions returning one channel (mono) or two (stereo): deterministic (seeded noise),
// so what you hear while playing is bit-identical to the exported file.
//
// How each family is made:
//   kick, sub hits   a sine whose pitch falls in two stages (tick, then thump) + beater + drive
//   snare, toms      the uneven modes of a real drum skin + wires in two bands + a small room
//   cymbals, hats    dozens of uneven partials, each dying at its own speed + shaped noise
//   808 metal, bell  square waves, rendered 4 times faster and filtered down, so the highs
//                    stay clean instead of folding back as digital grit

import type { BuiltinDrum, DrumKit } from "./song";

const TAU = 2 * Math.PI;

/** Small seeded PRNG (mulberry32), -1..1: same noise every time. */
function noise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 * 2 - 1;
  };
}

type FilterType = "highpass" | "bandpass" | "lowpass";

/** RBJ biquad filter, in place. */
function biquad(x: Float32Array, sr: number, type: FilterType, freq: number, q = 0.707): Float32Array {
  const w = (TAU * Math.min(freq, sr * 0.45)) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === "highpass") [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i];
    y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

const env = (t: number, tau: number) => Math.exp(-t / tau);
/** A short rise, so nothing starts with a digital tick. */
const attack = (t: number, seconds = 0.0006) => Math.min(1, t / seconds);
const buffer = (sr: number, seconds: number) => new Float32Array(Math.round(sr * seconds));
const noiseBuffer = (sr: number, seconds: number, seed: number) => {
  const x = buffer(sr, seconds);
  const rnd = noise(seed);
  for (let i = 0; i < x.length; i++) x[i] = rnd();
  return x;
};
const add = (to: Float32Array, from: Float32Array, gain = 1) => {
  const n = Math.min(to.length, from.length);
  for (let i = 0; i < n; i++) to[i] += from[i] * gain;
  return to;
};
/** Multiply by a function of time. */
const shape = (x: Float32Array, sr: number, f: (t: number) => number) => {
  for (let i = 0; i < x.length; i++) x[i] *= f(i / sr);
  return x;
};
/** Warm saturation: a tanh pushed a little to one side, which adds even harmonics too. */
const drive = (x: Float32Array, amount: number, bias = 0.12) => {
  const zero = Math.tanh(bias);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * amount + bias) - zero;
  return x;
};

const OVER = 4;
/** Low-pass and keep one sample of every four: how the square waves get clean highs. */
function decimate(x: Float32Array): Float32Array {
  const half = 32;
  const taps = Array.from({ length: half * 2 + 1 }, (_, i) => {
    const k = i - half;
    const c = 0.44 / OVER; // cutoff, a bit under the new Nyquist
    const sinc = k === 0 ? 2 * c : Math.sin(TAU * c * k) / (Math.PI * k);
    return sinc * (0.42 + 0.5 * Math.cos((Math.PI * k) / half) + 0.08 * Math.cos((TAU * k) / half));
  });
  const out = new Float32Array(Math.floor(x.length / OVER));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = 0; j < taps.length; j++) s += (x[i * OVER + j - half] ?? 0) * taps[j];
    out[i] = s;
  }
  return out;
}

/** Scale to `peak` (the louder side) and fade the last few ms so the end never clicks. */
function finish(channels: Float32Array[], sr: number, peak: number): Float32Array[] {
  let max = 0;
  for (const x of channels) for (const v of x) max = Math.max(max, Math.abs(v));
  // A centred mono sound loses 3 dB in the channel's pan; a stereo one doesn't.
  const g = max > 0 ? (peak * (channels.length > 1 ? Math.SQRT1_2 : 1)) / max : 0;
  for (const x of channels) {
    const fade = Math.min(x.length, Math.round(sr * 0.012));
    for (let i = 0; i < x.length; i++) x[i] *= g * (i >= x.length - fade ? (x.length - 1 - i) / fade : 1);
  }
  return channels;
}

/**
 * The air around a drum: a few early reflections and a short dense tail, different on each
 * side. Bass stays out of it, so the low end keeps mono and tight.
 */
function room(dry: Float32Array, sr: number, seconds: number, level: number, low = 350, high = 7000): [Float32Array, Float32Array] {
  const send = biquad(biquad(dry.slice(), sr, "highpass", low), sr, "lowpass", high);
  const side = (early: number[], combs: number[], passes: number[]) => {
    const wet = new Float32Array(dry.length);
    early.forEach((ms, k) => {
      const d = Math.round((ms / 1000) * sr);
      for (let i = d; i < wet.length; i++) wet[i] += send[i - d] * 0.5 * Math.pow(0.8, k);
    });
    for (const ms of combs) {
      const d = Math.round((ms / 1000) * sr);
      const fb = Math.pow(10, (-3 * ms) / 1000 / seconds);
      const line = new Float32Array(d);
      let damp = 0;
      for (let i = 0; i < wet.length; i++) {
        const y = line[i % d];
        damp += 0.55 * (y - damp); // highs die first, like in a real room
        line[i % d] = send[i] + damp * fb;
        wet[i] += y * 0.25;
      }
    }
    for (const ms of passes) {
      const d = Math.round((ms / 1000) * sr);
      const line = new Float32Array(d);
      for (let i = 0; i < wet.length; i++) {
        const y = line[i % d];
        const v = wet[i] + y * 0.6;
        line[i % d] = v;
        wet[i] = y - v * 0.6;
      }
    }
    return add(dry.slice(), wet, level);
  };
  return [
    side([3.1, 7.9, 12.7], [19.3, 23.9, 28.1, 31.7], [4.7, 1.63]),
    side([4.3, 6.7, 14.9], [20.9, 22.7, 29.3, 33.1], [5.3, 1.87]),
  ];
}

interface Mode {
  f: number;
  gain: number;
  tau: number;
}

/** Sum of ringing partials (what a struck object really is), each starting at its own phase. */
function modes(sr: number, seconds: number, list: Mode[], phase: () => number, rise = 0.0006): Float32Array {
  const x = buffer(sr, seconds);
  for (const { f, gain, tau } of list) {
    if (f >= sr * 0.45) continue;
    // A rotating pair of numbers instead of a sine per sample: same result, much faster.
    const decay = Math.exp(-1 / (tau * sr));
    const [c, s] = [Math.cos((TAU * f) / sr) * decay, Math.sin((TAU * f) / sr) * decay];
    const p = phase() * Math.PI;
    let re = Math.cos(p) * gain;
    let im = Math.sin(p) * gain;
    const n = Math.min(x.length, Math.round(tau * 14 * sr)); // after that it's silence
    for (let i = 0; i < n; i++) {
      x[i] += im;
      const next = re * c - im * s;
      im = re * s + im * c;
      re = next;
    }
  }
  const n = Math.min(x.length, Math.round(rise * sr));
  for (let i = 0; i < n; i++) x[i] *= i / n;
  return x;
}

// ---- kits --------------------------------------------------------------------------------

interface KitSpec {
  /** Loudest point of kick and snare, so the kits sit at the same level. */
  level: { kick: number; snare: number };
  kick: {
    /** Where the pitch lands (Hz), how far above it starts and how fast it falls (s). */
    f: number; sweep: number; fall: number;
    /** Level kept before it starts to fade (s), and the fade. */
    hold: number; tau: number;
    click: number; clickHz: number; drive: number; seconds: number;
    /** Skin overtones and room (a real drum has them, a machine doesn't). */
    skin: number; room: number;
  };
  snare: { tone: number; toneTau: number; snap: number; wires: number; wiresTau: number; wiresHz: number; drive: number; room: number; roomSeconds: number };
  clap: { bp: number; tau: number; room: number };
  /** `square`: the six-oscillator metal of the 808; else ringing partials. */
  hat: { square: boolean; low: number; tau: number; openTau: number; noise: number };
  tom: number;
}

const MODERN: KitSpec = {
  level: { kick: 0.8, snare: 0.68 },
  kick: { f: 47, sweep: 150, fall: 0.032, hold: 0.045, tau: 0.13, click: 0.3, clickHz: 3800, drive: 1.9, seconds: 0.6, skin: 0, room: 0 },
  snare: { tone: 188, toneTau: 0.055, snap: 0.9, wires: 1.25, wiresTau: 0.075, wiresHz: 1900, drive: 1.6, room: 0.3, roomSeconds: 0.28 },
  clap: { bp: 1150, tau: 0.07, room: 0.45 },
  hat: { square: false, low: 6500, tau: 0.024, openTau: 0.16, noise: 0.55 },
  tom: 98,
};

const KITS: Record<DrumKit, KitSpec> = {
  // Techno and house: hard, short, with a click up front.
  "909": {
    level: { kick: 0.9, snare: 0.9 },
    kick: { f: 50, sweep: 230, fall: 0.026, hold: 0.05, tau: 0.11, click: 0.5, clickHz: 4500, drive: 2.8, seconds: 0.6, skin: 0, room: 0 },
    snare: { tone: 200, toneTau: 0.04, snap: 1, wires: 0.95, wiresTau: 0.085, wiresHz: 1500, drive: 1.9, room: 0.18, roomSeconds: 0.2 },
    clap: { bp: 1300, tau: 0.06, room: 0.35 },
    hat: { square: false, low: 7600, tau: 0.02, openTau: 0.13, noise: 0.75 },
    tom: 105,
  },
  // Trap and reggaeton: a long, round boom.
  "808": {
    level: { kick: 0.9, snare: 0.9 },
    kick: { f: 44, sweep: 95, fall: 0.03, hold: 0.09, tau: 0.32, click: 0.12, clickHz: 2600, drive: 1.7, seconds: 1.5, skin: 0, room: 0 },
    snare: { tone: 182, toneTau: 0.06, snap: 0.7, wires: 1.05, wiresTau: 0.055, wiresHz: 2400, drive: 1.4, room: 0.12, roomSeconds: 0.2 },
    clap: { bp: 1050, tau: 0.085, room: 0.4 },
    hat: { square: true, low: 7200, tau: 0.018, openTau: 0.15, noise: 0.12 },
    tom: 82,
  },
  // A real kit's proportions: beater, wires, darker cymbals and the room it sits in.
  acoustic: {
    level: { kick: 0.9, snare: 0.9 },
    kick: { f: 58, sweep: 60, fall: 0.018, hold: 0.012, tau: 0.075, click: 0.6, clickHz: 3000, drive: 1.3, seconds: 0.5, skin: 0.4, room: 0.3 },
    snare: { tone: 205, toneTau: 0.05, snap: 0.8, wires: 0.6, wiresTau: 0.07, wiresHz: 1200, drive: 1.2, room: 0.5, roomSeconds: 0.36 },
    clap: { bp: 1500, tau: 0.045, room: 0.55 },
    hat: { square: false, low: 4600, tau: 0.032, openTau: 0.2, noise: 0.4 },
    tom: 118,
  },
};

/** How a round skin rings: modes that don't line up with its lowest note. */
const SKIN: [ratio: number, gain: number, tau: number][] = [
  [1.593, 0.55, 0.7], [2.136, 0.35, 0.5], [2.296, 0.3, 0.45], [2.653, 0.2, 0.4], [2.918, 0.16, 0.32], [3.156, 0.12, 0.3], [3.6, 0.08, 0.25],
];

function kick(sr: number, k: KitSpec["kick"], peak: number): Float32Array[] {
  const x = buffer(sr, k.seconds);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    // Two falls: a very fast one you hear as the hit, and the thump.
    phase += (TAU * (k.f + k.sweep * env(t, k.fall) + k.sweep * 2.2 * env(t, 0.0035))) / sr;
    x[i] = Math.sin(phase) * (t < k.hold ? 1 : env(t - k.hold, k.tau)) * attack(t, 0.0004);
  }
  // Drive gives the low note overtones, so it's still there on a phone's speaker.
  drive(x, k.drive);
  if (k.skin) {
    const phases = noise(31);
    add(x, modes(sr, k.seconds, SKIN.map(([r, g, d]) => ({ f: k.f * 1.25 * r, gain: g, tau: 0.06 * d })), phases), k.skin);
  }
  const beater = biquad(biquad(noiseBuffer(sr, 0.03, 11), sr, "bandpass", k.clickHz, 0.8), sr, "highpass", 900);
  add(x, shape(beater, sr, (t) => attack(t, 0.0002) * env(t, 0.0022)), k.click * 2);
  biquad(x, sr, "highpass", 24);
  return finish(k.room ? room(x, sr, 0.25, k.room, 180, 4500) : [x], sr, peak);
}

function snare(sr: number, k: KitSpec["snare"], peak: number): Float32Array[] {
  const seconds = 0.55;
  const shell = buffer(sr, seconds);
  let phase = 0;
  for (let i = 0; i < shell.length; i++) {
    const t = i / sr;
    phase += (TAU * k.tone * (1 + 0.9 * env(t, 0.006))) / sr;
    shell[i] = attack(t, 0.0004) * (Math.sin(phase) * env(t, k.toneTau) + Math.sin(phase * 1.72) * 0.5 * env(t, k.toneTau * 0.55));
  }
  add(shell, modes(sr, seconds, SKIN.slice(2).map(([r, g, d]) => ({ f: k.tone * r, gain: g * 0.6, tau: k.toneTau * d })), noise(32)));
  const crack = biquad(biquad(noiseBuffer(sr, 0.06, 33), sr, "bandpass", 3200, 0.6), sr, "highpass", 1000);
  add(shell, shape(crack, sr, (t) => attack(t, 0.0002) * env(t, 0.005)), k.snap * 1.6);
  // The wires: body and air die at different speeds, and each side rattles on its own.
  const wires = (seed: number) => {
    const body = shape(biquad(biquad(noiseBuffer(sr, seconds, seed), sr, "highpass", k.wiresHz), sr, "lowpass", 7500), sr, (t) => attack(t, 0.001) * (0.55 * env(t, 0.02) + 0.6 * env(t, k.wiresTau)));
    const air = shape(biquad(noiseBuffer(sr, seconds, seed + 50), sr, "highpass", 7000), sr, (t) => attack(t, 0.0005) * env(t, k.wiresTau * 0.6));
    return add(body, air, 0.6);
  };
  const [mid, left, right] = [wires(12), wires(41), wires(42)];
  const sides = [left, right].map((own) => {
    const x = shell.slice();
    add(x, mid, k.wires * 0.85);
    add(x, own, k.wires * 0.45);
    return drive(x, k.drive);
  });
  const tail = room(add(sides[0].slice(), sides[1]), sr, k.roomSeconds, 1, 500);
  const centre = add(sides[0].slice(), sides[1]);
  return finish(sides.map((x, i) => biquad(add(x, add(tail[i], centre, -1), k.room * 0.5), sr, "highpass", 90)), sr, peak);
}

function clap(sr: number, k: KitSpec["clap"]): Float32Array[] {
  const seconds = 0.6;
  // Several pairs of hands: every one with its own moment, tone and place.
  const hands = [
    { at: 0, bp: 1, l: 1, r: 0.7 },
    { at: 0.0095, bp: 1.18, l: 0.65, r: 1 },
    { at: 0.0205, bp: 0.9, l: 1, r: 0.8 },
    { at: 0.031, bp: 1.05, l: 0.9, r: 1 },
  ];
  const out = [buffer(sr, seconds), buffer(sr, seconds)];
  hands.forEach((h, i) => {
    const last = i === hands.length - 1;
    const n = noiseBuffer(sr, seconds, 60 + i);
    const x = add(biquad(n.slice(), sr, "bandpass", k.bp * h.bp, 1.3), biquad(n, sr, "bandpass", k.bp * h.bp * 2.3, 1), 0.45);
    shape(x, sr, (t) => {
      const u = t - h.at;
      return u < 0 ? 0 : attack(u, 0.0004) * (env(u, 0.0035) + (last ? 0.55 * env(u, k.tau) : 0));
    });
    add(out[0], x, h.l);
    add(out[1], x, h.r);
  });
  const mono = add(out[0].slice(), out[1]);
  const wet = room(mono, sr, 0.3, 1, 500, 8000);
  return finish(out.map((x, i) => biquad(drive(add(x, add(wet[i], mono, -1), k.room * 0.4), 1.8), sr, "highpass", 350)), sr, 0.9);
}

/** Uneven partials spread like a cymbal's: denser and shorter-lived the higher they are. */
function cymbal(sr: number, seconds: number, seed: number, count: number, from: number, to: number, tau: number, tilt: number): Float32Array {
  const rnd = noise(seed);
  const list = Array.from({ length: count }, (_, i) => {
    const f = from * Math.pow(to / from, (i + 0.5 + rnd() * 0.5) / count);
    return { f, gain: Math.pow(f / from, tilt) * (0.55 + 0.45 * rnd()), tau: tau * Math.pow(from / f, 0.45) * (1 + 0.45 * rnd()) };
  });
  return modes(sr, seconds, list, rnd, 0.0003);
}

/** The 808's six out-of-tune square waves. */
function squares(sr: number, seconds: number): Float32Array {
  const hi = sr * OVER;
  const x = buffer(hi, seconds);
  for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
    for (let i = 0; i < x.length; i++) x[i] += ((f * i) / hi) % 1 < 0.5 ? 1 / 6 : -1 / 6;
  }
  // The highs of a square reach far past hearing: out before slowing it down.
  return decimate(x);
}

function hat(sr: number, k: KitSpec["hat"], open: boolean): Float32Array[] {
  const seconds = open ? 0.75 : 0.14;
  const tau = open ? k.openTau : k.tau;
  const metal = k.square ? biquad(squares(sr, seconds), sr, "highpass", k.low) : null;
  const out = [0, 1].map((side) => {
    // Closed and open are the same pair of cymbals: same partials, let ring or not.
    const x = metal
      ? shape(add(biquad(metal.slice(), sr, "bandpass", 8200, 0.7), biquad(metal.slice(), sr, "highpass", 9500), 0.8), sr, (t) => env(t, tau) * 2.2)
      : shape(cymbal(sr, seconds, 70 + side, 64, k.low * 0.62, 17500, tau * 2.2, 0.35), sr, (t) => 0.12 * env(t, tau * 1.6));
    // The stick: a very short bright hit; then the sizzle under the metal.
    const sizzle = biquad(noiseBuffer(sr, seconds, 80 + side), sr, "highpass", k.low * 1.15);
    add(x, shape(sizzle, sr, (t) => 0.8 * env(t, 0.0025) + k.noise * env(t, tau)), 0.8);
    return biquad(biquad(x, sr, "highpass", k.low), sr, "lowpass", 16500);
  });
  // Mostly the same on both sides: wide, but it doesn't fall apart in mono.
  const mid = add(out[0].slice(), out[1]);
  return finish(out.map((x) => shape(add(x, mid, 0.6), sr, (t) => attack(t, 0.0003))), sr, open ? 0.8 : 0.9);
}

function ride(sr: number): Float32Array[] {
  const seconds = 2;
  const ping = modes(sr, seconds, [
    { f: 2890, gain: 0.5, tau: 0.16 }, { f: 3410, gain: 0.45, tau: 0.13 }, { f: 4275, gain: 0.35, tau: 0.1 }, { f: 5630, gain: 0.3, tau: 0.07 },
  ], noise(90), 0.0003);
  const out = [0, 1].map((side) => {
    const x = shape(cymbal(sr, seconds, 91 + side, 90, 420, 15500, 0.75, 0.25), sr, (t) => 0.035 * (0.55 + 0.45 * attack(t, 0.03)));
    const stick = biquad(noiseBuffer(sr, 0.05, 95 + side), sr, "highpass", 4500);
    add(x, shape(stick, sr, (t) => env(t, 0.003)), 0.5);
    return biquad(add(x, ping, 0.6), sr, "highpass", 420);
  });
  const mid = add(out[0].slice(), out[1]);
  return finish(out.map((x) => add(x, mid, 0.5)), sr, 0.7);
}

function shaker(sr: number): Float32Array[] {
  const seconds = 0.2;
  const rnd = noise(17);
  // Beads: hundreds of tiny hits that crowd together and thin out.
  const crowd = (t: number) => (t < 0.028 ? Math.pow(t / 0.028, 2) : env(t - 0.028, 0.026));
  const out = [0, 1].map(() => {
    const x = buffer(sr, seconds);
    for (let i = 0; i < x.length; i++) {
      const e = crowd(i / sr);
      if (Math.abs(rnd()) < 0.12) x[i] = rnd() * e;
      x[i] += rnd() * 0.12 * e;
    }
    return biquad(add(biquad(x.slice(), sr, "bandpass", 6200, 1.2), biquad(x, sr, "bandpass", 10500, 1), 0.7), sr, "highpass", 3500);
  });
  const mid = add(out[0].slice(), out[1]);
  return finish(out.map((x) => add(x, mid, 0.7)), sr, 0.7);
}

/** A skin played with a stick or a hand: its modes, sliding a little in pitch, and the hit. */
function skin(sr: number, o: { f: number; bend: number; fall: number; tau: number; slap: number; slapHz: number; tone: number; room: number; seed: number }): Float32Array[] {
  const seconds = Math.max(0.35, o.tau * 8);
  const x = buffer(sr, seconds);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    phase += (TAU * o.f * (1 + o.bend * env(t, o.fall))) / sr;
    let v = Math.sin(phase) * env(t, o.tau);
    for (const [r, g, d] of SKIN) v += Math.sin(phase * r) * g * o.tone * env(t, o.tau * d * 0.6);
    x[i] = v * attack(t, 0.0005);
  }
  const hit = biquad(noiseBuffer(sr, 0.05, o.seed), sr, "bandpass", o.slapHz, 0.8);
  add(x, shape(hit, sr, (t) => attack(t, 0.0003) * env(t, 0.005)), o.slap * 2);
  drive(x, 1.3);
  return finish(room(biquad(x, sr, "highpass", o.f * 0.5), sr, 0.28, o.room, 200, 6000), sr, 0.72);
}

function rim(sr: number): Float32Array[] {
  const seconds = 0.22;
  const x = modes(sr, seconds, [
    { f: 482, gain: 0.8, tau: 0.012 }, { f: 1690, gain: 1, tau: 0.01 }, { f: 2470, gain: 0.6, tau: 0.007 }, { f: 3850, gain: 0.3, tau: 0.004 },
  ], () => 0, 0.0002);
  const tick = biquad(noiseBuffer(sr, 0.02, 21), sr, "highpass", 2500);
  add(x, shape(tick, sr, (t) => env(t, 0.0012)), 0.5);
  return finish(room(drive(x, 1.6), sr, 0.2, 0.3, 500), sr, 0.62);
}

function cowbell(sr: number): Float32Array[] {
  const hi = sr * OVER;
  const x = buffer(hi, 0.5);
  for (const f of [562, 845]) for (let i = 0; i < x.length; i++) x[i] += ((f * i) / hi) % 1 < 0.5 ? 0.5 : -0.5;
  const y = decimate(x);
  const bell = add(biquad(y.slice(), sr, "bandpass", 880, 1.4), biquad(y, sr, "bandpass", 2650, 1.6), 0.6);
  shape(bell, sr, (t) => attack(t, 0.0004) * (0.6 * env(t, 0.014) + 0.4 * env(t, 0.075)));
  return finish(room(drive(bell, 1.6), sr, 0.22, 0.18, 500), sr, 0.45);
}

/** One built-in drum: [mono] or [left, right]. */
export function synthDrum(id: BuiltinDrum, sampleRate: number, kit?: DrumKit): Float32Array[] {
  const k = kit ? KITS[kit] : MODERN;
  switch (id) {
    case "kick": return kick(sampleRate, k.kick, k.level.kick);
    case "snare": return snare(sampleRate, k.snare, k.level.snare);
    case "clap": return clap(sampleRate, k.clap);
    case "hat": return hat(sampleRate, k.hat, false);
    case "openHat": return hat(sampleRate, k.hat, true);
    case "rim": return rim(sampleRate);
    case "ride": return ride(sampleRate);
    case "shaker": return shaker(sampleRate);
    case "tom": return skin(sampleRate, { f: k.tom, bend: 0.5, fall: 0.045, tau: 0.13, slap: 0.5, slapHz: 2600, tone: 0.5, room: 0.25, seed: 18 });
    case "congaLow": return skin(sampleRate, { f: 196, bend: 0.12, fall: 0.015, tau: 0.09, slap: 0.55, slapHz: 1500, tone: 0.6, room: 0.25, seed: 19 });
    case "congaHigh": return skin(sampleRate, { f: 318, bend: 0.12, fall: 0.012, tau: 0.065, slap: 0.75, slapHz: 2300, tone: 0.75, room: 0.25, seed: 20 });
    case "cowbell": return cowbell(sampleRate);
  }
}

/** Metronome tick (higher on the first beat of the bar). Never exported. */
export function synthClick(sampleRate: number, accent: boolean): Float32Array {
  const x = buffer(sampleRate, 0.03);
  const f = accent ? 1600 : 1100;
  for (let i = 0; i < x.length; i++) x[i] = Math.sin((TAU * f * i) / sampleRate) * env(i / sampleRate, 0.006);
  return finish([x], sampleRate, 0.5)[0];
}
