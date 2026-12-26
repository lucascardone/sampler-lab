// The scenes of the visuals screen. Each is a small painter with its own memory: it gets a
// Frame (what the music is doing right now) and paints one picture. They draw the user's
// real song: its sounds, steps, notes and title. No scene may flash the whole screen
// without asking `f.flash()` (analysis.ts FlashGuard).
import type { Song } from "../studio/song";
import { hash, phraseBreak } from "./analysis";
import { BLUE, INK, MESHES, MONO, RED, SERIF, SYS, VOID, eye, stretched, windowBox, wire } from "./draw";
import { songListing } from "./listing";

export const SCENES = ["windows", "code", "signal", "blueprint", "gaze", "sky"] as const;
export type SceneId = (typeof SCENES)[number];

export interface VisualHit {
  name: string;
  /** Row of the sound in the song, and how many there are. */
  row: number;
  rows: number;
  /** Column 0..15 inside the bar. */
  col: number;
  velocity: number;
}

export interface Frame {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Seconds, and seconds since the last frame. */
  t: number;
  dt: number;
  bands: Float32Array;
  wave: Uint8Array;
  level: number;
  bass: number;
  mid: number;
  high: number;
  kick: boolean;
  snare: boolean;
  /** 1 at a kick, falling to 0. */
  punch: number;
  /** Position in steps since playback started, fractional. */
  steps: number;
  /** Sounds that start in this frame. */
  hits: VisualHit[];
  song: Song | null;
  title: string;
  /** Text for the pop-ups. */
  dialogs: string[];
  soft: boolean;
  /** May the whole screen change its light now? */
  flash: () => boolean;
}

export type Scene = (f: Frame) => void;

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function clear(f: Frame, color = VOID) {
  f.g.fillStyle = color;
  f.g.fillRect(0, 0, f.w, f.h);
}

// ---- Ventanas: the pattern is a desktop; every sound opens a window ------------------------

interface Win {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  title: string;
  kind: number;
  born: number;
  falling: boolean;
}

function windowsScene(): Scene {
  let wins: Win[] = [];
  let count = 0;
  let first = true;
  return (f) => {
    const { g, w, h } = f;
    if (first) clear(f);
    first = false;
    // Old frames stay and sink into black: that is the trail.
    g.fillStyle = "rgba(0,0,0,0.07)";
    g.fillRect(0, 0, w, h);
    for (const hit of f.hits) {
      const ww = Math.min(w * 0.4, 70 + hit.velocity * 60 + hash(count, 1) * 50);
      const hh = Math.min(h * 0.4, 50 + hash(count, 2) * 45);
      wins.push({
        x: ((hit.col + 0.5) / 16) * w - ww / 2 + (hash(count, 6) - 0.5) * w * 0.14,
        y: ((hit.row + 0.5) / Math.max(1, hit.rows)) * (h - hh) - hh * 0.1 + (hash(count, 3) - 0.5) * 24,
        vx: (hash(count, 4) - 0.5) * 160,
        vy: -60 - hash(count, 5) * 90,
        w: ww,
        h: hh,
        title: `${hit.name}.wav`,
        kind: count % 7 === 6 ? 3 : (hit.row + Math.floor(hit.col / 4)) % 3,
        born: f.t,
        falling: false,
      });
      count++;
    }
    // A kick knocks the oldest window off the desktop: it bounces away, leaving copies.
    if (f.kick) {
      const old = wins.find((v) => !v.falling && f.t - v.born > 0.35);
      if (old) old.falling = true;
    }
    if (wins.length > 18) wins = wins.slice(-18);
    wins = wins.filter((v) => v.x < w + 20 && v.x + v.w > -20 && f.t - v.born < 7);
    const shake = f.soft ? 0 : phraseBreak(f.steps) * f.punch * 14;
    for (const v of wins) {
      if (v.falling) {
        v.vy += 420 * f.dt;
        v.x += v.vx * f.dt;
        v.y += v.vy * f.dt;
        if (v.y + v.h > h) {
          v.y = h - v.h;
          v.vy *= -0.78;
        }
      }
      const jx = shake ? (hash(Math.floor(f.t * 30), Math.round(v.born * 99)) - 0.5) * shake : 0;
      const alert = v.kind === 3;
      const b = windowBox(g, v.x + jx, v.y, v.w, v.h, v.title, alert ? RED : v.kind === 1 ? BLUE : INK, alert ? INK : VOID);
      g.save();
      g.beginPath();
      g.rect(b.x, b.y, b.w, b.h);
      g.clip();
      if (v.kind === 0) {
        g.strokeStyle = INK;
        g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i <= b.w; i += 2) {
          const s = (f.wave[Math.floor((i / b.w) * 600)] - 128) / 128;
          g.lineTo(b.x + i, b.y + b.h / 2 + s * b.h * 0.9);
        }
        g.stroke();
      } else if (v.kind === 1) {
        g.fillStyle = INK;
        for (let i = 0; i < b.w / 5; i++) {
          const e = Math.round((f.bands[Math.floor((i / (b.w / 5)) * 50)] * b.h) / 4) * 4;
          g.fillRect(b.x + 1 + i * 5, b.y + b.h - e, 4, e);
        }
      } else if (v.kind === 2) {
        const s = Math.min(b.w * 0.36, b.h * 0.5);
        eye(g, b.x + b.w / 2, b.y + b.h * 0.6, s, f.t - v.born < 0.12 ? 0.1 : 1, f.bass, Math.sin(f.t * 2 + v.born), 0, v.w % 2 > 1 ? 1 : -1, INK, VOID);
      } else {
        g.fillStyle = VOID;
        g.font = `9px ${SYS}`;
        g.textBaseline = "top";
        g.fillText(f.dialogs[Math.floor(v.born * 7) % f.dialogs.length] ?? "", b.x + 6, b.y + 8);
        g.strokeStyle = VOID;
        g.lineWidth = 1;
        g.strokeRect(b.x + b.w / 2 - 17.5, b.y + b.h - 17.5, 35, 12);
        g.textAlign = "center";
        g.fillText("OK", b.x + b.w / 2, b.y + b.h - 16);
        g.textAlign = "left";
      }
      g.restore();
    }
  };
}

// ---- Código: the song as source code, sucked into a vortex when the phrase breaks -----------

function codeScene(): Scene {
  let lines: string[] = [];
  let from: Song | null = null;
  let scroll = 0;
  let swirl = 0;
  const atlas = document.createElement("canvas");
  const CW = 7;
  const CH = 12;
  atlas.width = CW * 96;
  atlas.height = CH * 2;
  const a = atlas.getContext("2d")!;
  a.font = `11px ${MONO}`;
  a.textBaseline = "top";
  for (let row = 0; row < 2; row++) {
    a.fillStyle = row ? RED : INK;
    for (let i = 0; i < 96; i++) a.fillText(String.fromCharCode(32 + i), i * CW, row * CH + 1);
  }
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    if (f.song && f.song !== from) {
      from = f.song;
      // The atlas is plain ASCII: accents lose their mark instead of leaving a hole.
      lines = songListing(f.song).map((l) => l.normalize("NFD").replace(/[^\x20-\x7e]/g, ""));
    }
    if (!lines.length) lines = ["while (true) { dance(); }"];
    scroll += f.dt * (14 + f.level * 60);
    const brk = f.soft ? 0 : phraseBreak(f.steps);
    swirl += ((brk > 0 ? 0.35 + brk * 0.65 : 0) - swirl) * Math.min(1, f.dt * (brk > 0 ? 3 : 7));
    const cx = w / 2;
    const cy = h / 2;
    const reach = Math.hypot(cx, cy);
    const rows = Math.ceil(h / CH) + 2;
    const cols = Math.ceil(w / CW);
    const base = Math.floor(scroll / CH);
    const push = f.punch * 10 * (f.soft ? 0.3 : 1);
    for (let r = 0; r < rows; r++) {
      const n = base + r;
      const line = lines[((n % lines.length) + lines.length) % lines.length];
      // The listing repeats across wide screens, each column out of step with the last.
      const other = lines[(n * 3 + 11) % lines.length];
      const y0 = r * CH - (scroll % CH);
      for (let c = 0; c < cols; c++) {
        const half = Math.floor(cols / 2);
        const code = (c < half ? line.charCodeAt(c - 2) : other.charCodeAt(c - half - 2)) || 32;
        if (code <= 32) continue;
        let x = c * CW;
        let y = y0;
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy) + 1;
        if (swirl > 0.01) {
          const near = 1 - d / reach;
          const ang = Math.atan2(dy, dx) + swirl * (1.2 + near * near * 9) + f.t * swirl * 0.8;
          const rr = d * (1 - swirl * 0.35) + Math.sin(d * 0.06 - f.t * 9) * 12 * swirl;
          x += (cx + Math.cos(ang) * rr - x) * clamp(swirl * 1.6);
          y += (cy + Math.sin(ang) * rr - y) * clamp(swirl * 1.6);
        }
        // A kick pushes the letters away from the middle, like a stone in water.
        x += (dx / d) * push * Math.exp(-d / 160) * 3;
        y += (dy / d) * push * Math.exp(-d / 160) * 3;
        const lit = code === 120; // the "x" of a step that sounds
        g.drawImage(atlas, (code - 32) * CW, lit ? CH : 0, CW, CH, x | 0, y | 0, CW, CH);
      }
    }
    // The hole itself.
    if (swirl > 0.05) {
      g.fillStyle = VOID;
      g.beginPath();
      g.arc(cx, cy, swirl * (16 + f.punch * 26), 0, 6.2832);
      g.fill();
      g.strokeStyle = INK;
      g.stroke();
    }
  };
}

// ---- Señal: the sound as barcodes ------------------------------------------------------------

function signalScene(): Scene {
  const pos = new Float64Array(12);
  let flip = false;
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    const n = 9;
    if (f.snare) flip = !flip;
    for (let i = 0; i < n; i++) {
      const e = f.bands[Math.floor((i / n) * 52) + 2];
      const dir = i % 2 ? -1 : 1;
      pos[i] += f.dt * dir * (18 + e * (f.soft ? 90 : 260)) * (1 + (i % 3) * 0.7);
      const y = Math.round((i / n) * h);
      const tall = Math.round(((i + 1) / n) * h) - y;
      const cell = [3, 11, 5, 23, 2, 7, 37, 4, 13][i];
      const start = Math.floor(pos[i] / cell);
      const shift = pos[i] - start * cell;
      g.fillStyle = INK;
      for (let c = -1; c <= w / cell + 1; c++) {
        const r = hash(start + c, i * 7);
        if (r < 0.1 + e * 0.62) g.fillRect(Math.round(c * cell - shift), y, Math.max(1, Math.round(cell * (0.3 + 0.7 * hash(start + c, i * 7 + 1)))), tall - 2);
      }
    }
    // The middle slab: the wave itself, swapping ink and paper with each snare.
    const bh = Math.round(h * 0.26);
    const by = Math.round((h - bh) / 2);
    const bx = Math.round(w * 0.12);
    const bw = Math.round(w * 0.76);
    g.fillStyle = flip ? INK : VOID;
    g.fillRect(bx, by, bw, bh);
    g.fillStyle = flip ? VOID : INK;
    for (let x = 0; x < bw; x += 2) {
      const s = Math.abs(f.wave[Math.floor((x / bw) * 1000)] - 128) / 128;
      const tall = Math.max(1, s * bh * 1.5);
      g.fillRect(bx + x, by + bh / 2 - tall / 2, 1, tall);
    }
    g.fillStyle = RED;
    g.fillRect(Math.round(((f.steps % 16) / 16) * w), 0, 2, h);
    g.fillStyle = VOID;
    g.fillRect(6, 6, 92, 14);
    g.fillStyle = INK;
    g.font = `9px ${MONO}`;
    g.textBaseline = "top";
    g.fillText(`${f.song?.bpm ?? 0} ${Math.floor(f.steps).toString(16).padStart(4, "0")} ${f.level.toFixed(3)}`, 10, 9);
  };
}

// ---- Plano: line drawings of old machines on alarm red ----------------------------------------

function blueprintScene(): Scene {
  let night = false;
  let turn = 0;
  const lit = new Float32Array(16);
  return (f) => {
    const { g, w, h } = f;
    if (f.snare && f.flash()) night = !night;
    clear(f, night ? VOID : RED);
    const ink = night ? RED : VOID;
    turn += f.dt * (0.25 + f.level * 0.9) + f.punch * f.dt * 3;
    const chans = f.song?.channels ?? [];
    const n = Math.max(5, Math.min(9, chans.length));
    for (const hit of f.hits) lit[hit.row % n] = 1;
    const at = Array.from({ length: n }, (_, i) => {
      const a = i * 2.39996 + turn * 0.06;
      const r = i === 0 ? 0 : 0.2 + 0.3 * Math.sqrt(i / n);
      return [w / 2 + Math.cos(a) * r * w, h / 2 + Math.sin(a) * r * h * 0.95] as const;
    });
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineWidth = 1;
    // Dimension lines between the machines, with travelling dashes.
    g.setLineDash([5, 4]);
    g.lineDashOffset = -f.steps * 3;
    g.beginPath();
    for (let i = 1; i < n; i++) {
      g.moveTo(at[i][0], at[i][1]);
      g.lineTo(at[(i * 2) % n][0], at[(i * 2) % n][1]);
    }
    g.stroke();
    g.setLineDash([]);
    g.font = `9px ${SYS}`;
    g.textBaseline = "top";
    for (let i = 0; i < n; i++) {
      lit[i] = Math.max(0, lit[i] - f.dt * 3.2);
      const size = (i === 0 ? h * 0.24 : h * (0.07 + 0.05 * hash(i, 5))) * (1 + lit[i] * 0.45);
      const mesh = MESHES[i % MESHES.length];
      const ax = 0.45 + Math.sin(turn * 0.7 + i) * 0.35;
      const ay = turn * (i % 2 ? -1 : 1) + i;
      // Echoes slide out sideways when the sound plays, like a stuck print.
      const echoes = 1 + Math.round(lit[i] * 5);
      for (let k = echoes; k >= 0; k--) {
        g.globalAlpha = k ? 0.45 : 1;
        g.lineWidth = k ? 1 : i === 0 ? 2 : 1.5;
        wire(g, mesh, at[i][0], at[i][1], size, ax, ay - k * 0.03, k * (5 + lit[i] * 8) * (i % 2 ? -1 : 1));
      }
      g.globalAlpha = 1;
      const lx = Math.round(at[i][0] + size * 1.25);
      const ly = Math.round(at[i][1] - size * 0.5);
      g.fillRect(lx, ly + 11, 38, 1);
      g.fillText(chans[i]?.name ?? "sampler", lx, ly);
      for (let k = 0; k < 5; k++) if (hash(Math.floor(f.steps), i * 9 + k) > 0.4) g.fillRect(lx + k * 8, ly + 14, 6, 3);
    }
  };
}

// ---- Mirada: a face scattered over the screens of old gadgets -----------------------------------

function gazeScene(): Scene {
  let seed = 1;
  let blink = 0;
  let look = [0, 0];
  const flipped = new Set<number>();
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    blink = Math.max(0, blink - f.dt * 7);
    if (f.snare) blink = 1;
    if (f.kick) {
      look = [hash(seed, 1) * 2 - 1, hash(seed, 2) * 2 - 1];
      const k = Math.floor(hash(seed, 3) * 12);
      if (flipped.has(k)) flipped.delete(k);
      else flipped.add(k);
      if (flipped.size > 4) flipped.delete(flipped.values().next().value!);
      seed++;
    }
    const cols = w > h * 1.3 ? 4 : 2;
    const rows = cols === 4 ? 3 : 5;
    const pad = 7;
    for (let i = 0; i < cols * rows; i++) {
      const cw = w / cols;
      const ch = h / rows;
      const x = (i % cols) * cw + pad;
      const y = Math.floor(i / cols) * ch + pad;
      const bw = cw - pad * 2;
      const bh = ch - pad * 2;
      const dark = flipped.has(i);
      const paper = dark ? VOID : INK;
      const ink = dark ? INK : VOID;
      // The gadget: a shell, its screen, a button or two.
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(bw), Math.round(bh));
      const wide = i % 3 !== 1;
      const sx = x + 5;
      const sy = y + 5;
      const sw = bw - (wide ? 20 : 10);
      const sh = bh - (wide ? 10 : 20);
      g.fillStyle = INK;
      if (wide) for (let k = 0; k < 3; k++) g.fillRect(Math.round(x + bw - 10), Math.round(y + 8 + k * 9), 5, 5);
      else g.fillRect(Math.round(x + bw / 2 - 9), Math.round(y + bh - 11), 18, 5);
      g.save();
      g.beginPath();
      g.rect(sx, sy, sw, sh);
      g.clip();
      g.fillStyle = i === 7 % (cols * rows) ? RED : paper;
      g.fillRect(sx, sy, sw, sh);
      const kind = i % 5;
      const drift = Math.sin(f.t * 0.5 + i) * 6;
      if (kind === 3) {
        // The mouth sings with the level.
        const mx = sx + sw / 2 + drift;
        const my = sy + sh / 2;
        const mw = sw * 0.24;
        const mo = 2 + f.level * sh * 0.55;
        g.fillStyle = ink;
        g.beginPath();
        g.moveTo(mx - mw, my);
        g.quadraticCurveTo(mx, my - mo * 0.35, mx + mw, my);
        g.quadraticCurveTo(mx, my + mo * 1.6, mx - mw, my);
        g.fill();
        g.strokeStyle = ink;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(mx - mw * 0.35, my + mo + 9);
        g.quadraticCurveTo(mx, my + mo + 12, mx + mw * 0.35, my + mo + 9);
        g.stroke();
      } else if (kind === 4) {
        // Hair, combed by the spectrum.
        g.strokeStyle = ink;
        g.lineWidth = 1.5;
        g.beginPath();
        for (let k = 0; k < 22; k++) {
          const hx = sx + (k / 21) * sw;
          g.moveTo(sx + sw * 0.5 + (hx - sx - sw / 2) * 0.4, sy - 4);
          g.quadraticCurveTo(hx + f.bands[k * 2] * 26, sy + sh * 0.5, hx + Math.sin(f.t * 1.4 + k * 0.5) * 9, sy + sh * (0.75 + 0.35 * hash(k, i)));
        }
        g.stroke();
      } else {
        const side = i % 2 ? 1 : -1;
        const zoom = [0.4, 0.62, 0.95][(i + Math.floor(f.steps / 32)) % 3];
        const open = 1 - blink * 0.95;
        eye(g, sx + sw / 2 + drift, sy + sh * 0.6, Math.min(sw * 0.5, sh) * (0.45 + zoom), open, f.bass, look[0], look[1], side, ink, i === 7 % (cols * rows) ? RED : paper);
      }
      g.restore();
    }
  };
}

// ---- Cielo: a desktop wallpaper sky with words too big for it -----------------------------------

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SKY = [
  [38, 92, 214],
  [96, 158, 246],
  [184, 216, 255],
  [255, 255, 255],
];

function skyScene(): Scene {
  const CELL = 3;
  const small = document.createElement("canvas");
  let img: ImageData | null = null;
  let word = "";
  let wordAt = -9;
  let flip = 0;
  let drift = 0;
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = x - xi;
    const v = y - yi;
    const s = u * u * (3 - 2 * u);
    const r = v * v * (3 - 2 * v);
    const top = hash(xi, yi) * (1 - s) + hash(xi + 1, yi) * s;
    const low = hash(xi, yi + 1) * (1 - s) + hash(xi + 1, yi + 1) * s;
    return top * (1 - r) + low * r;
  };
  return (f) => {
    const { g, w, h } = f;
    const sw = Math.ceil(w / CELL);
    const sh = Math.ceil(h / CELL);
    const sg = small.getContext("2d")!;
    if (!img || small.width !== sw || small.height !== sh) {
      small.width = sw;
      small.height = sh;
      img = sg.createImageData(sw, sh);
    }
    drift += f.dt * (1.2 + f.level * 5);
    const px = img.data;
    for (let y = 0; y < sh; y++) {
      const low = y / sh;
      for (let x = 0; x < sw; x++) {
        const c = noise((x + drift) / 34, y / 17) * 0.6 + noise((x + drift * 1.6) / 13, y / 8) * 0.28 + noise(x / 5 + drift * 0.3, y / 4) * 0.12;
        const v = clamp((c - 0.42 + low * 0.1 + f.bass * 0.08) * 3.6) * 3;
        const i = Math.min(3, Math.floor(v + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16));
        const o = (y * sw + x) * 4;
        px[o] = SKY[i][0];
        px[o + 1] = SKY[i][1];
        px[o + 2] = SKY[i][2];
        px[o + 3] = 255;
      }
    }
    sg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(small, 0, 0, sw * CELL, sh * CELL);
    // The last sound's name, pulled up by the bass; the song's title lives below.
    const hit = f.hits[f.hits.length - 1];
    if (hit && f.t - wordAt > 0.22) {
      word = hit.name.toUpperCase();
      wordAt = f.t;
      flip = (flip + 1) % 4;
    }
    const title = f.title.toUpperCase();
    const grow = 1 + f.punch * 0.22;
    const th = h * (0.4 + f.bass * 0.22);
    stretched(g, title, w * 0.05, h - th - h * 0.05, w * 0.9, th, "#0a0a0a");
    if (word && f.t - wordAt < 1.4) {
      const ww = w * (0.24 + 0.09 * flip) * (flip % 2 ? 1 : grow);
      const wh = h * (0.3 - 0.04 * flip) * grow;
      stretched(g, word, [w * 0.05, w * 0.5, w * 0.24, w * 0.4][flip], h * 0.07, ww, wh, flip === 3 ? INK : "#0a0a0a");
    }
    // A selected label, as if somebody had just clicked it.
    g.font = `10px ${SERIF}`;
    g.textBaseline = "top";
    const label = `${f.song?.bpm ?? 120} bpm - ${title.toLowerCase()}`;
    const lw = g.measureText(label).width + 6;
    const lx = Math.round(w * 0.62 + Math.sin(f.t * 0.4) * w * 0.08);
    const ly = Math.round(h * 0.46);
    g.fillStyle = "#1b1bff";
    g.fillRect(lx, ly, lw, 13);
    g.fillStyle = INK;
    g.fillText(label, lx + 3, ly + 1);
  };
}

export function makeScene(id: SceneId): Scene {
  switch (id) {
    case "windows":
      return windowsScene();
    case "code":
      return codeScene();
    case "signal":
      return signalScene();
    case "blueprint":
      return blueprintScene();
    case "gaze":
      return gazeScene();
    case "sky":
      return skyScene();
  }
}
