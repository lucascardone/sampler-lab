// The scenes of the visuals screen. Each is a small painter with its own memory: it gets a
// Frame (what the music is doing right now) and paints one picture. They draw the user's
// real song: its sounds, steps, notes and title. All of them hold back while the song
// builds and give everything on the drop (director.ts). No scene may flash the whole
// screen without asking `f.flash()` (analysis.ts FlashGuard).
import type { Song } from "../studio/song";
import { hash } from "./analysis";
import { BLUE, INK, MESHES, MONO, PIGEON, PINK, RED, SYS, VOID, sprite, stretched, windowBox, wire } from "./draw";
import { songListing } from "./listing";

export const SCENES = ["windows", "code", "copy", "machine", "pipes", "sky"] as const;
export type SceneId = (typeof SCENES)[number];

/** How much the glow keeps of the past in each one (post.ts); bright pictures keep none. */
export const TRAILS: Record<SceneId, number> = { windows: 0.85, code: 0.9, copy: 0.5, machine: 0, pipes: 0.6, sky: 0 };

export interface VisualHit {
  name: string;
  /** Row of the sound in the song, and how many there are. */
  row: number;
  rows: number;
  /** Column 0..15 inside the bar. */
  col: number;
  velocity: number;
  kick: boolean;
  snare: boolean;
  /** A hat or a rim. */
  minor: boolean;
}

/** The few words the scenes write that aren't the user's ("%s" = a sound or the title). */
export interface VisualWords {
  idle: string;
  back: string;
  copying: string;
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
  kick: boolean;
  snare: boolean;
  /** 1 at a kick, falling to 0. */
  punch: number;
  /** Position in steps since playback started, fractional. */
  steps: number;
  /** 0..1 along the bar before a drop. */
  build: number;
  /** 1 on the drop, letting go over the next two bars. */
  drop: number;
  /** 0..1 from one drop to the next. */
  progress: number;
  calm: boolean;
  /** How many drops so far, and seconds since the last one. */
  drops: number;
  dropAge: number;
  /** Sounds that start in this frame. */
  hits: VisualHit[];
  song: Song | null;
  title: string;
  words: VisualWords;
  soft: boolean;
  /** May the whole screen change its light now? */
  flash: () => boolean;
  /** Send the arrow somewhere. */
  aim: (x: number, y: number) => void;
}

export type Scene = (f: Frame) => void;

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function clear(f: Frame, color = VOID) {
  f.g.fillStyle = color;
  f.g.fillRect(0, 0, f.w, f.h);
}

/** Whole beats since the drop. */
const dropBeat = (f: Frame) => Math.floor((f.dropAge * (f.song?.bpm ?? 120)) / 60);

/** True once per drop, also for a scene that has just come in on it. */
function dropWatch() {
  let seen = -1;
  return (f: Frame) => {
    if (f.drops === seen) return false;
    seen = f.drops;
    return f.drops > 0 && f.dropAge < 0.4;
  };
}

/** Text that shrinks to fit a width. */
function fitText(f: Frame, text: string, x: number, y: number, w: number, size: number, font = SYS) {
  const { g } = f;
  g.font = `700 ${size}px ${font}`;
  const wide = g.measureText(text).width;
  if (wide > w) g.font = `700 ${Math.max(7, Math.floor((size * w) / wide))}px ${font}`;
  g.fillText(text, x, y);
}

function waveLine(f: Frame, x: number, y: number, w: number, h: number, thick = 1) {
  const { g } = f;
  g.strokeStyle = INK;
  g.lineWidth = thick;
  g.beginPath();
  for (let i = 0; i <= w; i += 2) g.lineTo(x + i, y + h / 2 + ((f.wave[Math.floor((i / w) * 700)] - 128) / 128) * h * 0.9);
  g.stroke();
}

// ---- Quieta: nobody pressed Play yet -------------------------------------------------------

/** A tidy desktop with the song's sounds on it, waiting. */
export function idleScene(): Scene {
  let since = 0;
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    since += f.dt;
    const chans = f.song?.channels.slice(0, 5) ?? [];
    chans.forEach((c, i) => {
      const ww = w * 0.2;
      const b = windowBox(g, w * (0.05 + i * 0.155), h * (0.08 + (i % 2) * 0.14 + i * 0.05), ww, h * 0.22, `${c.name}.wav`, i % 3 === 1 ? BLUE : INK);
      g.fillStyle = INK;
      g.fillRect(b.x + 4, Math.round(b.y + b.h / 2), b.w - 8, 1);
    });
    const ww = Math.min(w * 0.62, 360);
    const hh = Math.min(h * 0.36, 130);
    const b = windowBox(g, (w - ww) / 2, h * 0.44, ww, hh, `${f.title}.exe`, RED);
    g.fillStyle = INK;
    g.textBaseline = "top";
    // Typed, one letter at a time.
    const text = f.words.idle.slice(0, Math.floor(since * 22));
    fitText(f, text, b.x + 12, b.y + hh * 0.24, b.w - 34, Math.max(8, Math.round(hh * 0.17)));
    bird(f, w * 0.5 + ww * 0.36, b.y + b.h, Math.max(1, Math.round(h / 190)));
    g.fillStyle = INK;
    if (Math.floor(f.t * 1.6) % 2 === 0) g.fillRect(Math.round(b.x + 14 + g.measureText(text).width), Math.round(b.y + hh * 0.24), 5, Math.max(8, Math.round(hh * 0.17)));
  };
}

// ---- Moments: what every scene gives way to -------------------------------------------------

/** The pigeon, standing on a point. It lives in here. */
export function bird(f: Frame, x: number, y: number, k: number) {
  const pose = f.punch > 0.4 || hash(Math.floor(f.t * 1.5), 3) > 0.85 ? PIGEON.down : PIGEON.up;
  sprite(f.g, pose, x - 6 * k, y - 10 * k, k, INK, VOID);
}

/** The breath before the drop: black, one thin outline, somebody waiting in it. */
export function holdScene(f: Frame) {
  const { g, w, h } = f;
  clear(f);
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.strokeRect(Math.round(w * 0.36) + 0.5, Math.round(h * 0.33) + 0.5, Math.round(w * 0.28), Math.round(h * 0.34));
  bird(f, w / 2, Math.round(h * 0.67), Math.max(1, Math.round(h / 100)));
}

/** Pressing Play turns the computer on: a mark, the song as code, its name. One bar. */
export function bootScene(): Scene {
  let lines: string[] = [];
  let from: Song | null = null;
  return (f) => {
    const { g, w, h } = f;
    if (f.song !== from && f.song) {
      from = f.song;
      lines = songListing(f.song).filter(Boolean);
    }
    const at = f.steps;
    if (at >= 11) {
      clear(f, BLUE);
      stretched(g, f.title.toUpperCase(), w * 0.03, h * 0.08, w * 0.94, h * 0.84, INK);
      return;
    }
    clear(f);
    g.fillStyle = INK;
    if (at < 3) {
      g.fillRect(Math.round(w * 0.5 - 8), Math.round(h * 0.5), Math.round(4 + at * 6), 3);
      return;
    }
    g.font = `11px ${MONO}`;
    g.textBaseline = "top";
    const rows = Math.floor((h * 0.84) / 13);
    const shown = Math.floor((at - 3) * 6);
    for (let i = Math.max(0, shown - rows); i < shown; i++) g.fillText(lines[i % lines.length] ?? "", w * 0.05, h * 0.08 + (i - Math.max(0, shown - rows)) * 13);
  };
}

/** A stretch with no kick: one flat pink picture, held. The sea is the sound. */
export function calmScene(f: Frame) {
  const { g, w, h } = f;
  clear(f, PINK);
  const sea = Math.round(h * 0.62);
  const r = h * 0.21;
  // It sets as the drop gets closer: this is the progress bar of the calm.
  const up = r * (1.9 - f.progress * 1.9);
  const sun = sea - up;
  g.fillStyle = VOID;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, sea);
  g.clip();
  g.beginPath();
  g.arc(w / 2, sun, r, 0, 6.2832);
  g.fill();
  g.restore();
  g.fillRect(0, sea, w, 1);
  // Its reflection, cut into strips that the wave pushes around.
  for (let y = sea + 5; y < h; y += 7) {
    const d = y - sea;
    const half = Math.sqrt(Math.max(0, r * r - (d - up) ** 2));
    const push = ((f.wave[(d * 9) % 1000] - 128) / 128) * w * 0.12 * (0.3 + d / h);
    g.fillRect(Math.round(w / 2 - half + push), y, Math.round(half * 2), 3);
    g.fillRect(Math.round(w * hash(d, 1) + push), y + 2, Math.round(w * 0.05 * hash(d, 2)), 1);
  }
}

// ---- Ventanas: the pattern is a desktop; the kick owns the big window -----------------------

interface Win {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  kind: number;
  born: number;
}

function windowsScene(): Scene {
  let wins: Win[] = [];
  let count = 0;
  let first = true;
  let fade = 0;
  let bigName = "";
  let pop = -9;
  let stamp = 0;
  const big = { x: 0, y: 0, vx: 0, vy: 0, loose: false };
  const dropped = dropWatch();
  return (f) => {
    const { g, w, h } = f;
    if (first) clear(f);
    first = false;
    // Old frames stay and sink into black: that is the trail. In fixed ticks, so it looks
    // the same at any frame rate.
    fade += f.dt;
    if (fade > 1 / 30) {
      fade %= 1 / 30;
      g.fillStyle = `rgba(0,0,0,${f.drop > 0.9 ? 0.06 : 0.16})`;
      g.fillRect(0, 0, w, h);
    }
    const bw = w * 0.55;
    const bh = h * 0.56;
    const home = { x: (w - bw) / 2, y: (h - bh) / 2 };
    for (const hit of f.hits) {
      if (hit.kick) {
        // The kick moves it, but the window is about the song's own sound, not the app's drum.
        bigName = f.song?.channels.find((c) => c.sound.kind !== "builtin" && !c.mute)?.name ?? hit.name;
        f.aim(home.x + bw - 8, home.y + 7);
        continue;
      }
      const ww = w * (0.13 + hit.velocity * 0.05);
      const hh = h * 0.17;
      const x = ((hit.col + 0.5) / 16) * (w - ww);
      const y = ((hit.row + 0.5) / Math.max(1, hit.rows)) * (h - hh) + (hash(count, 3) - 0.5) * 20;
      wins.push({ x, y, w: ww, h: hh, title: `${hit.name}.wav`, kind: hit.row % 3, born: f.t });
      f.aim(x + ww / 2, y + 8);
      count++;
    }
    // The desktop empties as the drop gets near.
    wins = wins.filter((v) => f.t - v.born < 3.2).slice(-Math.round(7 - f.build * 5));

    if (dropped(f)) {
      pop = f.t;
      if (!f.soft) Object.assign(big, { x: home.x, y: home.y, vx: (f.drops % 2 ? 1 : -1) * w * 0.55, vy: -h * 0.5, loose: true });
    }
    if (big.loose && f.drop < 0.55) big.loose = false;

    const small = (v: Win) => {
      const b = windowBox(g, v.x, v.y, v.w, v.h, v.title, v.kind === 1 ? BLUE : INK);
      g.save();
      g.beginPath();
      g.rect(b.x, b.y, b.w, b.h);
      g.clip();
      g.strokeStyle = INK;
      g.fillStyle = INK;
      if (v.kind === 0) waveLine(f, b.x, b.y, b.w, b.h);
      else if (v.kind === 1) {
        for (let i = 0; i < b.w / 5; i++) {
          const e = Math.round((f.bands[Math.floor((i / (b.w / 5)) * 50)] * b.h) / 4) * 4;
          g.fillRect(b.x + 1 + i * 5, b.y + b.h - e, 4, e);
        }
      } else {
        g.lineWidth = 1;
        wire(g, MESHES[Math.floor(v.born * 7) % MESHES.length], b.x + b.w / 2, b.y + b.h / 2, b.h * 0.34, 0.4, f.t * 1.5);
      }
      g.restore();
    };
    const main = (x: number, y: number, k: number) => {
      const b = windowBox(g, x - (bw * (k - 1)) / 2, y - (bh * (k - 1)) / 2, bw * k, bh * k, `${bigName || f.title}.wav`, f.drop > 0.5 ? RED : INK);
      g.save();
      g.beginPath();
      g.rect(b.x, b.y, b.w, b.h);
      g.clip();
      waveLine(f, b.x, b.y, b.w, b.h, 2 + Math.round(f.punch * 3));
      g.restore();
    };

    if (big.loose) {
      // Thrown across the desktop, stamping itself like a card game that has been won.
      big.vy += h * 1.9 * f.dt;
      big.x += big.vx * f.dt;
      big.y += big.vy * f.dt;
      if (big.y + bh > h) {
        big.y = h - bh;
        big.vy = -Math.abs(big.vy) * 0.86;
      }
      if (big.x < 0 || big.x + bw > w) {
        big.x = Math.max(0, Math.min(w - bw, big.x));
        big.vx *= -1;
      }
      stamp += f.dt;
      if (stamp > 0.04) {
        stamp = 0;
        main(big.x, big.y, 1);
      }
    } else {
      for (const v of wins) small(v);
      main(home.x, home.y, (1 - f.build * 0.35) * (1 + f.punch * 0.07));
    }
    // Said once the first bar has landed, so it never covers it.
    const said = f.t - pop - (4 * 60) / (f.song?.bpm ?? 120);
    if (said > 0 && said < 0.7) {
      const pw = w * 0.45;
      const ph = h * 0.3;
      const b = windowBox(g, (w - pw) / 2, (h - ph) / 2, pw, ph, f.title, RED, INK);
      g.fillStyle = VOID;
      g.textBaseline = "middle";
      fitText(f, f.words.back.replace("%s", bigName || f.title), b.x + 14, b.y + b.h / 2, b.w - 28, 28);
    }
  };
}

// ---- Código: the song as source code; the drop opens a hole in it ---------------------------

const CW = 7;
const CH = 12;

function codeScene(): Scene {
  let lines: string[] = [];
  let from: Song | null = null;
  let scroll = 0;
  let shout = "";
  let spin = 0;
  const dropped = dropWatch();
  const atlas = document.createElement("canvas");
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
    // The scroll runs out of breath before the drop.
    scroll += f.dt * (14 + f.level * 60) * (1 - f.build * 0.9);
    if (dropped(f)) {
      spin = 0;
      const real = lines.filter((l) => l.includes("|") && l.includes("x"));
      shout = (real.length ? real[(f.drops - 1) % real.length] : lines[0]).trim().replace(/\s+/g, " ").slice(0, 26);
    }
    const swirl = f.soft ? 0 : f.drop;
    spin += f.dt * swirl * 0.8;
    const cx = w / 2;
    const cy = h / 2;
    const reach = Math.hypot(cx, cy);
    const rows = Math.ceil(h / CH) + 2;
    const cols = Math.ceil(w / CW);
    const base = Math.floor(scroll / CH);
    const push = f.punch * 10 * (f.soft ? 0.3 : 1);
    const pull = 1 - f.build * f.build * 0.25;
    for (let r = 0; r < rows; r++) {
      const n = base + r;
      const line = lines[((n % lines.length) + lines.length) % lines.length];
      // The listing repeats across wide screens, each column out of step with the last.
      const other = lines[(n * 3 + 11) % lines.length];
      const y0 = r * CH - (scroll % CH);
      const half = Math.floor(cols / 2);
      for (let c = 0; c < cols; c++) {
        const code = (c < half ? line.charCodeAt(c - 2) : other.charCodeAt(c - half - 2)) || 32;
        if (code <= 32 || code > 126) continue;
        let x = cx + (c * CW - cx) * pull;
        let y = cy + (y0 - cy) * pull;
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy) + 1;
        if (swirl > 0.01) {
          const near = 1 - d / reach;
          const ang = Math.atan2(dy, dx) + swirl * (1.2 + near * near * 9 + spin);
          const rr = d * (1 - swirl * 0.35) + Math.sin(d * 0.06 - f.t * 9) * 12 * swirl;
          x = cx + Math.cos(ang) * rr;
          y = cy + Math.sin(ang) * rr;
        }
        // A kick pushes the letters away from the middle, like a stone in water.
        const far = push * Math.exp(-d / 160) * 3;
        x += (dx / d) * far;
        y += (dy / d) * far;
        // The "x" of a step that sounds.
        g.drawImage(atlas, (code - 32) * CW, code === 120 ? CH : 0, CW, CH, x | 0, y | 0, CW, CH);
      }
    }
    if (swirl > 0.05) {
      g.fillStyle = VOID;
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(cx, cy, swirl * (16 + f.punch * 26), 0, 6.2832);
      g.fill();
      g.stroke();
    }
    // One real line of the song, too big to be code any more.
    if (shout && f.drop > 0.72) {
      const k = Math.max(1, Math.floor((w * 0.94) / (shout.length * CW)));
      const x = Math.round((w - shout.length * CW * k) / 2);
      const y = Math.round(cy - (CH * k) / 2);
      g.fillStyle = VOID;
      g.fillRect(0, y - 4, w, CH * k + 8);
      g.imageSmoothingEnabled = false;
      for (let i = 0; i < shout.length; i++) {
        const code = shout.charCodeAt(i);
        g.drawImage(atlas, (code - 32) * CW, code === 120 ? CH : 0, CW, CH, x + i * CW * k, y, CW * k, CH * k);
      }
    }
  };
}

// ---- Copiando: the wait for the drop is a progress bar ----------------------------------------

function copyScene(): Scene {
  interface Sheet {
    born: number;
    name: string;
    kick: boolean;
  }
  let sheets: Sheet[] = [];
  let current = "";
  const paper = (g: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string) => {
    g.fillStyle = ink;
    g.fillRect(x, y, s * 0.78, s);
    g.fillStyle = VOID;
    g.fillRect(x + s * 0.54, y, s * 0.24, s * 0.24);
    for (let i = 0; i < 4; i++) g.fillRect(x + s * 0.12, y + s * (0.36 + i * 0.14), s * (i % 2 ? 0.36 : 0.52), Math.max(1, s * 0.05));
  };
  const folder = (g: CanvasRenderingContext2D, x: number, y: number, s: number) => {
    g.fillStyle = INK;
    g.fillRect(x, y, s * 0.42, s * 0.14);
    g.fillRect(x, y + s * 0.12, s, s * 0.66);
    g.fillStyle = VOID;
    g.fillRect(x + s * 0.06, y + s * 0.24, s * 0.88, Math.max(1, s * 0.03));
  };
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    for (const hit of f.hits) {
      sheets.push({ born: f.t, name: hit.name, kick: hit.kick });
      current = hit.name;
    }
    sheets = sheets.filter((s) => f.t - s.born < 0.75).slice(-14);
    // It gets to 99 % and stays there until the drop lets it go.
    const done = f.drop > 0.72 ? 1 : Math.min(0.99, (f.progress * 1.06) ** 0.9);
    const dialog = (x: number, y: number, bw: number, bh: number, full: boolean) => {
      const b = windowBox(g, x, y, bw, bh, `${Math.floor(done * 100)}% - ${f.title}`, done === 1 ? RED : INK);
      const s = bh * 0.26;
      const fx = b.x + b.w * 0.07;
      const tx = b.x + b.w * 0.93 - s;
      const top = b.y + b.h * 0.14;
      folder(g, fx, top, s);
      folder(g, tx, top, s);
      if (full) {
        for (const p of sheets) {
          const k = (f.t - p.born) / 0.75;
          const px = fx + (tx - fx) * k + s * 0.1;
          const py = top - Math.sin(k * Math.PI) * s * 0.32 + s * 0.05;
          paper(g, px, py, s * 0.62, p.kick ? RED : INK);
        }
        g.fillStyle = INK;
        g.textBaseline = "top";
        fitText(f, `${f.words.copying.replace("%s", `${current || f.title}.wav`)}`, b.x + b.w * 0.07, b.y + b.h * 0.54, b.w * 0.86, Math.max(8, Math.round(bh * 0.085)));
      }
      const px = b.x + b.w * 0.07;
      const py = b.y + b.h * 0.72;
      const pw = b.w * 0.86;
      const ph = b.h * 0.15;
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, Math.round(pw), Math.round(ph));
      const cells = full ? 28 : 8;
      g.fillStyle = done === 1 ? RED : f.build ? INK : BLUE;
      for (let i = 0; i < Math.floor(cells * done); i++) g.fillRect(px + 3 + (i * (pw - 6)) / cells, py + 3, (pw - 6) / cells - (full ? 2 : 1), ph - 5);
    };
    if (f.drop > 0.35 && !f.soft) {
      // Done: the dialog copies itself all over the desktop.
      const n = Math.min(6, 1 + Math.floor(f.dropAge * 14));
      const lean = f.punch * 5;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) dialog((i / n) * w + 3 + (j % 2 ? lean : -lean), (j / n) * h + 3, w / n - 6, h / n - 6, n === 1);
      return;
    }
    const k = 1 + f.punch * 0.03;
    const shiver = f.soft ? 0 : f.build * f.build * 5;
    const bw = w * 0.78 * k;
    const bh = h * 0.7 * k;
    dialog((w - bw) / 2 + (hash(Math.floor(f.t * 30), 1) - 0.5) * shiver, (h - bh) / 2 + (hash(Math.floor(f.t * 30), 2) - 0.5) * shiver, bw, bh, true);
  };
}

// ---- Plano: one enormous machine on alarm red ---------------------------------------------------

function machineScene(): Scene {
  let turn = 0;
  let shape = 0;
  let night = false;
  const lit = new Float32Array(16);
  const dropped = dropWatch();
  return (f) => {
    const { g, w, h } = f;
    if (dropped(f)) {
      shape++;
      if (f.flash()) night = !night;
    }
    clear(f, night ? VOID : RED);
    turn += f.dt * (0.3 + f.level * 0.7) + f.punch * f.dt * 2.4;
    // One machine, then four, then sixteen: the build cuts it into pieces, the drop puts
    // it back together.
    // At the top it flips through the same few machines, one per beat.
    const mesh = MESHES[(shape + (f.drop > 0.6 && !f.soft ? dropBeat(f) : 0)) % MESHES.length];
    const n = f.drop > 0.3 || f.progress < 0.5 ? 1 : f.build > 0 ? 4 : 2;
    for (const hit of f.hits) {
      lit[hit.row % 16] = 1;
      f.aim(w * (0.5 + 0.28 * Math.cos(hit.row * 2.4)), h * (0.5 + 0.28 * Math.sin(hit.row * 2.4)));
    }
    g.strokeStyle = night ? RED : VOID;
    g.lineJoin = "round";
    let any = 0;
    for (let i = 0; i < 16; i++) {
      lit[i] = Math.max(0, lit[i] - f.dt * 8);
      any = Math.max(any, lit[i]);
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const glow = n === 1 ? any : lit[k % Math.max(1, Math.min(16, f.song?.channels.length ?? 1))];
        const size = (h / n) * 0.36 * (1 + f.punch * 0.08 + (n === 1 ? f.drop * 0.35 : 0));
        const x = ((i + 0.5) / n) * w;
        const y = ((j + 0.5) / n) * h;
        const ax = 0.42 + Math.sin(turn * 0.6) * 0.3 + k * 0.105;
        const ay = turn + k * 0.105;
        // The last positions, thin, behind it: a print that didn't advance.
        if (n === 1 && !f.soft) {
          g.lineWidth = 1;
          for (let e = 1; e <= 5; e++) wire(g, mesh, x, y, size, ax, ay - e * 0.07, -e * (4 + f.punch * 16));
        }
        g.lineWidth = (n === 1 ? 3 : 2) + glow * 2;
        wire(g, mesh, x, y, size, ax, ay);
      }
    g.fillStyle = g.strokeStyle;
    g.textBaseline = "bottom";
    g.font = `700 11px ${SYS}`;
    g.fillText(f.hits[0]?.name ?? f.title, 10, h - 8);
  };
}

// ---- Tuberías: every sound lays its own pipe; the drop turns the room -----------------------------

const DIRS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;
const ROOM = [4, 2, 3] as const;

function pipesScene(): Scene {
  interface Head {
    at: [number, number, number];
    dir: number;
    last?: Bit;
  }
  interface Bit {
    a: readonly number[];
    /** Where it reached before it last grew. */
    grown: readonly number[];
    b: readonly number[];
    color: string;
    born: number;
  }
  let bits: Bit[] = [];
  const heads = new Map<number, Head>();
  const kinds = new Map<number, VisualHit>();
  let rush = 0;
  let burst = 0;
  let seed = 1;
  let angle = 0.5;
  let goal = 0.5;
  const dropped = dropWatch();
  return (f) => {
    const { g, w, h } = f;
    clear(f);
    if (dropped(f)) {
      goal += Math.PI / 2;
      rush = f.soft ? 0 : 7;
      bits = bits.slice(-40);
    }
    goal += f.dt * 0.06;
    angle += (goal - angle) * Math.min(1, f.dt * (f.soft ? 1.5 : 7));
    const scale = Math.min(w / 10.5, h / 6.6) * (1 - f.build * 0.12 + f.drop * 0.2);
    const [ca, sa] = [Math.cos(angle), Math.sin(angle)];
    const spot = (p: readonly number[]) => {
      const x = p[0] * ca + p[2] * sa;
      const z = -p[0] * sa + p[2] * ca;
      const y = p[1] * 0.94 - z * 0.34;
      const k = 15 / (15 + z);
      return [w / 2 + x * scale * k, h / 2 + y * scale * k, z, k] as const;
    };
    const grow = (hit: Pick<VisualHit, "row" | "kick" | "snare">, cells: number) => {
      let head = heads.get(hit.row);
      if (!head) {
        head = { at: [0, 1, 2].map((i) => Math.round((hash(hit.row * 3 + 1, i) * 2 - 1) * ROOM[i] * 0.7)) as Head["at"], dir: Math.floor(hash(hit.row, 9) * 6) };
        heads.set(hit.row, head);
      }
      for (let c = 0; c < cells; c++) {
        const inside = (d: number) => DIRS[d].every((v, i) => Math.abs(head.at[i] + v) <= ROOM[i]);
        const before = head.dir;
        if (!inside(head.dir) || hash(seed, 1) < 0.35) {
          const options = [0, 1, 2, 3, 4, 5].filter((d) => d !== (before ^ 1) && d !== before && inside(d));
          head.dir = options[Math.floor(hash(seed, 2) * options.length)] ?? before ^ 1;
        }
        seed++;
        const next = head.at.map((v, i) => v + DIRS[head.dir][i]) as Head["at"];
        // Straight on: the same pipe gets longer. A turn starts another one at an elbow.
        if (before === head.dir && head.last && bits.includes(head.last)) Object.assign(head.last, { grown: head.last.b, b: next, born: f.t });
        else {
          head.last = { a: head.at, grown: head.at, b: next, color: hit.kick ? RED : hit.snare ? BLUE : INK, born: f.t };
          bits.push(head.last);
        }
        head.at = next;
      }
      return head.at;
    };
    for (const hit of f.hits) {
      kinds.set(hit.row, hit);
      const [x, y] = spot(grow(hit, hit.kick ? 2 : 1));
      f.aim(x, y);
    }
    // The drop: every pipe in the room runs at once.
    if (!f.soft) burst += f.dt;
    for (; burst > 0.06 && rush > 0; burst -= 0.06, rush--) for (const kind of kinds.values()) grow(kind, 1);
    if (!rush) burst = 0;
    if (bits.length > 110) bits = bits.slice(-110);
    const fat = scale * 0.42 * (1 + f.punch * 0.18);
    const drawn = bits
      .map((b) => {
        const p = spot(b.a);
        const grow = Math.min(1, (f.t - b.born) / 0.09);
        const end = b.grown.map((v, i) => v + (b.b[i] - v) * grow);
        const q = spot(end);
        return { p, q, z: (p[2] + q[2]) / 2, b };
      })
      .sort((m, n) => n.z - m.z);
    for (const { p, q, b } of drawn) {
      const t = fat * p[3];
      const line = (width: number, color: string, off = 0) => {
        g.strokeStyle = color;
        g.lineWidth = Math.max(1, width);
        g.beginPath();
        g.moveTo(p[0] - off, p[1] - off);
        g.lineTo(q[0] - off, q[1] - off);
        g.stroke();
      };
      g.lineCap = "round";
      line(t + 3, VOID);
      line(t, b.color);
      line(t * 0.12, VOID, -t * 0.24);
      for (const [r, color] of [[t * 0.76, VOID], [t * 0.76 - 1.5, b.color]] as const) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(p[0], p[1], Math.max(0, r), 0, 6.2832);
        g.fill();
      }
    }
    g.lineCap = "butt";
  };
}

// ---- Cielo: a desktop wallpaper sky, one word at a time -----------------------------------------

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
  let place = 0;
  let loudAt = -9;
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
    // The wind holds its breath, then blows.
    drift += f.dt * (1.2 + f.level * 5) * (1 - f.build * 0.85) * (1 + f.drop * (f.soft ? 0.5 : 5));
    const px = img.data;
    for (let y = 0; y < sh; y++) {
      const low = y / sh;
      for (let x = 0; x < sw; x++) {
        const c = noise((x + drift) / 34, y / 17) * 0.6 + noise((x + drift * 1.6) / 13, y / 8) * 0.28 + noise(x / 5 + drift * 0.3, y / 4) * 0.12;
        const v = clamp((c - 0.4 + low * 0.1) * 3.6) * 3;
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
    const loud = f.hits.find((x) => x.kick) ?? f.hits.find((x) => !x.minor);
    if (loud) loudAt = f.t;
    // Hats only get the sky when nothing else has played for a while.
    const hit = loud ?? (f.t - loudAt > 2 ? f.hits[0] : undefined);
    if (hit && f.t - wordAt > 0.22) {
      word = hit.name.toUpperCase();
      wordAt = f.t;
      place = (place + 1) % 4;
    }
    const black = "#0a0a0a";
    const title = f.title.toUpperCase();
    if (f.drop > (f.soft ? 0.49 : 0.6) && word) {
      // Its name spelled out, one letter per beat, each bigger than the screen.
      const letters = title.replace(/[^\p{L}\p{N}]/gu, "") || word;
      const letter = letters[(f.soft ? f.drops : dropBeat(f)) % letters.length];
      stretched(g, letter, w * 0.14, -h * 0.2, w * 0.72, h * 1.4, black);
      return;
    }
    if (Math.floor(f.steps / 16) % 8 === 0) {
      stretched(g, title, w * 0.05, h * 0.12, w * 0.9, h * (0.76 + f.punch * 0.12), black);
      return;
    }
    if (word && f.t - wordAt < 1.2) {
      const grow = 1 + f.punch * 0.14;
      const ww = w * [0.62, 0.86, 0.44, 0.74][place] * (1 - f.build * 0.5);
      const wh = h * [0.72, 0.4, 0.86, 0.54][place] * grow * (1 - f.build * 0.5);
      const x = (w - ww) * [0.1, 0.5, 0.9, 0.35][place];
      const y = (h - wh) * [0.5, 0.2, 0.5, 0.85][place];
      stretched(g, word, x, y, ww, wh, black);
      f.aim(x + ww, y + wh);
    }
  };
}

export function makeScene(id: SceneId): Scene {
  switch (id) {
    case "windows":
      return windowsScene();
    case "code":
      return codeScene();
    case "copy":
      return copyScene();
    case "machine":
      return machineScene();
    case "pipes":
      return pipesScene();
    case "sky":
      return skyScene();
  }
}
