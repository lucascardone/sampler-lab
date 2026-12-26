// Places instead of screens: a sky, a sea, a hill and a night full of cables, painted pixel
// by pixel at low resolution and dithered, like a photo from a cheap camera set as wallpaper.
// They are the backdrop of the studio while you work (`f.bare`: only the place, no words) and
// scenes of their own on the full screen. Everything that moves is the song: a kick is a
// wave, a sound is a flower or a cable.
import { hash } from "./analysis";
import { stretched, SERIF } from "./draw";
import type { Frame, Scene } from "./scenes";

type RGB = [number, number, number];
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Smooth noise from a table: these painters ask for it hundreds of thousands of times a frame. */
const GRID = 256;
const table = Float32Array.from({ length: GRID * GRID }, (_, i) => hash(i % GRID, Math.floor(i / GRID)));
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = x - xi;
  const v = y - yi;
  const s = u * u * (3 - 2 * u);
  const r = v * v * (3 - 2 * v);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) * GRID;
  const y1 = ((yi + 1) & 255) * GRID;
  const top = table[y0 + x0] * (1 - s) + table[y0 + x1] * s;
  return top * (1 - r) + (table[y1 + x0] * (1 - s) + table[y1 + x1] * s) * r;
}

const CELL = 2;
/** Shades of each colour channel: few, so the dither shows. */
const SHADES = 9;

/** A small picture filled by a function, then blown up with hard pixels. */
function picture() {
  const small = document.createElement("canvas");
  let img: ImageData | null = null;
  return (f: Frame, shade: (y: number, w: number, h: number) => (x: number, out: Float32Array) => void) => {
    const w = Math.ceil(f.w / CELL);
    const h = Math.ceil(f.h / CELL);
    const sg = small.getContext("2d")!;
    if (!img || small.width !== w || small.height !== h) {
      small.width = w;
      small.height = h;
      img = sg.createImageData(w, h);
    }
    const px = img.data;
    const c = new Float32Array(3);
    for (let y = 0; y < h; y++) {
      const at = shade(y, w, h);
      for (let x = 0; x < w; x++) {
        at(x, c);
        const o = (y * w + x) * 4;
        const d = BAYER[(y & 3) * 4 + (x & 3)];
        for (let k = 0; k < 3; k++) px[o + k] = (Math.min(SHADES, Math.floor((c[k] / 255) * SHADES + d)) * 255) / SHADES;
        px[o + 3] = 255;
      }
    }
    sg.putImageData(img, 0, 0);
    f.g.imageSmoothingEnabled = false;
    f.g.drawImage(small, 0, 0, w * CELL, h * CELL);
  };
}

const put = (out: Float32Array, c: RGB, k = 1) => {
  out[0] = c[0] * k;
  out[1] = c[1] * k;
  out[2] = c[2] * k;
};

/**
 * What the place remembers: the same clouds, waves and flowers are there when you go full
 * screen, come back or resize the window. Only one picture runs at a time.
 */
const place = { drift: 0, waves: [0.15, 0.4, 0.7].map((at, i) => ({ at, size: 0.7, seed: i * 17 })) as Wave[], flowers: [] as Flower[], planted: 0 };

/** How far the wind has blown: it holds its breath in the build and lets go on the drop. */
const wind = (f: Frame) => f.dt * (1.2 + f.level * 5) * (1 - f.build * 0.85) * (1 + f.drop * (f.soft || f.bare ? 0.6 : 5));

/** 0 = clear sky, 1 = cloud. Sizes are in parts of the picture's height, so it looks the same at any size. */
const cloud = (x: number, y: number, h: number, drift: number) => {
  const k = 133 / h;
  const c = noise((x * k + drift) / 34, (y * k) / 17) * 0.6 + noise((x * k + drift * 1.6) / 13, (y * k) / 8) * 0.28 + noise((x * k) / 5 + drift * 0.3, (y * k) / 4) * 0.12;
  return clamp((c - 0.4 + (y / h) * 0.1) * 3.6);
};

// ---- Words left on the picture, each in a different voice ----------------------------------------

const VOICES = [SERIF, 'Impact, "Arial Black", sans-serif', '"Courier New", monospace', "Georgia, serif", '"Arial Black", Impact, sans-serif', '"Comic Sans MS", cursive'];

interface Word {
  text: string;
  born: number;
  x: number;
  y: number;
  w: number;
  h: number;
  voice: string;
  ink: string;
}

/** The sounds' names, scattered. They never land on one that is still there. */
function words(inks: string[]) {
  let live: Word[] = [];
  let count = 0;
  return (f: Frame) => {
    if (f.bare) return;
    const { g, w, h } = f;
    live = live.filter((v) => f.t - v.born < 1.5);
    const say = (text: string, big: boolean) => {
      count++;
      for (let tries = 0; tries < 8; tries++) {
        const r = (k: number) => hash(count * 9 + tries, k);
        const ww = w * (big ? 0.62 + r(1) * 0.3 : 0.18 + r(1) * 0.26);
        const wh = h * (big ? 0.3 + r(2) * 0.3 : 0.07 + r(2) * 0.16);
        const x = w * 0.03 + r(3) * (w * 0.94 - ww);
        const y = h * 0.04 + r(4) * (h * 0.92 - wh);
        if (live.some((v) => x < v.x + v.w && x + ww > v.x && y < v.y + v.h && y + wh > v.y)) continue;
        live.push({ text, born: f.t, x, y, w: ww, h: wh, voice: VOICES[Math.floor(r(5) * VOICES.length)], ink: inks[Math.floor(r(6) * inks.length)] });
        f.aim(x + ww, y + wh);
        return;
      }
    };
    for (const hit of f.hits) if (!hit.minor && (hit.kick ? hash(count, 11) > 0.55 : true)) say(hit.name, false);
    if (f.drop === 1 && f.kick) for (const word of f.title.split(/\s+/).slice(0, 3)) say(word, true);
    for (const v of live) stretched(g, v.text, v.x, v.y, v.w, v.h, v.ink, v.voice);
  };
}

// ---- Cielo ----------------------------------------------------------------------------------------

const SKY: RGB[] = [[36, 92, 214], [92, 154, 240], [186, 216, 255], [255, 255, 255]];

export function skyPainter(): Scene {
  const paint = picture();
  return (f) => {
    const drift = (place.drift += wind(f));
    paint(f, (y, _w, h) => (x, out) => {
      const v = cloud(x, y, h, drift) * 3;
      const i = Math.min(2, Math.floor(v));
      const [a, b] = [SKY[i], SKY[i + 1]];
      const k = v - i;
      for (let n = 0; n < 3; n++) out[n] = a[n] + (b[n] - a[n]) * k;
    });
  };
}

// ---- Mar: every kick is a wave ----------------------------------------------------------------------

interface Wave {
  /** 0 at the horizon, 1 at your feet. */
  at: number;
  size: number;
  seed: number;
}

export function seaScene(): Scene {
  const paint = picture();
  const say = words(["#0a0a0a"]);
  let last = 0;
  let drops = 0;
  let n = 5;
  return (f) => {
    const drift = (place.drift += wind(f));
    const add = (size: number) => {
      place.waves.push({ at: 0.02, size, seed: ++n * 17 });
      last = f.t;
    };
    if (f.kick && f.t - last > 0.3) add(0.8 + f.punch * 0.5);
    else if (f.t - last > 3.2) add(0.6);
    if (f.drops !== drops) {
      if (f.drops > drops && !f.bare) add(f.soft ? 1.6 : 4);
      drops = f.drops;
    }
    for (const v of place.waves) v.at += f.dt * (0.05 + v.at * 0.42) * (1 - f.build * 0.8);
    const waves = (place.waves = place.waves.filter((v) => v.at < 1.15).slice(-9));
    const tide = Math.sin(f.t * 0.55) * 0.025;
    paint(f, (y, w, h) => {
      const line = h * 0.36;
      if (y < line) {
        const high = 1 - y / line;
        return (x, out) => {
          const u = x / w;
          // A headland far away, washed out by the light.
          const land = (0.1 + noise(u * 7, 3) * 0.16) * clamp((u - 0.42) * 3.2) * line;
          if (line - y < land) return put(out, [150, 172, 184], 0.92 + noise(x * 0.3, y * 0.4) * 0.14);
          const c = 0.35 + cloud(x, y * 1.6, h, drift * 0.4) * 0.65;
          put(out, mix(mix([232, 244, 250], [150, 196, 232], high), [255, 255, 255], c));
        };
      }
      const d = (y - line) / (h - line);
      const z = 1 / (d + 0.07);
      const base = d < 0.5 ? mix([128, 178, 196], [30, 120, 146], d * 2) : mix([30, 120, 146], [104, 196, 184], (d - 0.5) * 2);
      const near = waves.filter((v) => Math.abs(d - v.at) < 0.05 + 0.13 * v.size * (v.at + 0.15));
      return (x, out) => {
        const u = (x / w - 0.5) * z;
        const chop = noise(u * 22, z * 5 + f.t * 0.9) * 0.65 + noise(u * 55, z * 13 - f.t * 1.3) * 0.35;
        const shore = 0.84 + tide + (noise(x / w * 5, f.t * 0.12) - 0.5) * 0.14;
        if (d > shore) {
          const wet = clamp((d - shore) * 9);
          if (wet < 0.16) return put(out, [250, 252, 248]);
          return put(out, mix([142, 112, 74], [226, 192, 134], wet), 0.92 + noise(x * 0.9, y * 0.9) * 0.16);
        }
        put(out, base, 0.72 + chop * 0.62);
        if (chop > 0.74 && d < 0.6) put(out, [236, 250, 252]);
        for (const v of near) {
          const thick = (0.008 + 0.06 * v.at) * v.size;
          const off = d - v.at - (noise(x / w * 9, v.seed) - 0.5) * 0.09 * (v.at + 0.1);
          // White on top, a dark wall of water in front of it.
          if (off <= 0 && off > -thick * (0.6 + noise(x * 0.35, y * 0.5 + v.seed) * 1.1)) put(out, [255, 255, 255]);
          else if (off > 0 && off < thick * 0.9) put(out, [16, 92, 118], 0.8 + chop * 0.4);
        }
      };
    });
    say(f);
  };
}

// ---- Pasto: the song plants flowers ---------------------------------------------------------------------

interface Flower {
  x: number;
  /** 0 on the ridge, 1 at the front. */
  d: number;
  ink: string;
  born: number;
}
const PETALS = ["#ffffff", "#ffd84a", "#ff4a3d", "#ffb3d1", "#8ea2ff"];
const ridge = (u: number) => 0.58 + 0.06 * Math.sin(u * 3.3 + 0.5) + 0.012 * Math.sin(u * 11);

/** The hill. At dusk the same place turns violet. */
function hill(dusk = false) {
  const paint = picture();
  const [far, front] = dusk ? ([[92, 96, 120], [26, 46, 52]] as RGB[]) : ([[158, 204, 78], [48, 128, 32]] as RGB[]);
  const [high, low] = dusk ? ([[70, 66, 150], [250, 176, 150]] as RGB[]) : ([[34, 98, 218], [150, 200, 250]] as RGB[]);
  const puff: RGB = dusk ? [255, 214, 200] : [255, 255, 255];
  return (f: Frame) => {
    const drift = (place.drift += wind(f));
    paint(f, (y, w, h) => {
      const v = y / h;
      const air = mix(high, low, clamp(v / 0.6));
      return (x, out) => {
        const u = x / w;
        const top = ridge(u);
        if (v < top) {
          const c = cloud(x, y, h, drift * 0.6) * 0.95;
          for (let n = 0; n < 3; n++) out[n] = air[n] + (puff[n] - air[n]) * c;
          return;
        }
        const d = (v - top) / (1 - top);
        const gust = noise(u * 5 - drift * 0.09, d * 3 + drift * 0.02);
        const blade = noise((x * 1.7) / (0.35 + d * 1.5), (y * 0.5) / (0.35 + d));
        put(out, mix(far, front, d ** 0.7), 0.62 + blade * 0.38 + gust * 0.42);
      };
    });
  };
}

export function grassScene(): Scene {
  const paint = hill();
  const say = words(["#ffffff", "#0a0a0a"]);
  let drops = 0;
  const plant = (f: Frame, row: number) => {
    const n = ++place.planted;
    place.flowers.push({ x: hash(n, 1), d: hash(n, 2) ** 0.8 * 0.96 + 0.03, ink: PETALS[row % PETALS.length], born: f.t });
  };
  return (f) => {
    paint(f);
    const { g, w, h } = f;
    for (const hit of f.hits) plant(f, hit.row);
    if (f.drops !== drops) {
      if (f.drops > drops) for (let i = 0; i < 70; i++) plant(f, i);
      drops = f.drops;
    }
    const flowers = (place.flowers = place.flowers.slice(-320));
    // Behind the app they are small and few: the clips on top have to win.
    const k = (h / 200) * (f.bare ? 0.55 : 1);
    for (const v of flowers.slice(f.bare ? -90 : 0).sort((a, b) => a.d - b.d)) {
      const top = ridge(v.x);
      const grown = clamp((f.t - v.born) * 5);
      const size = (1 + v.d * 3.2) * k * grown;
      const sway = Math.sin(f.t * 2.2 + v.x * 18) * (0.6 + f.level * 2 + f.drop * 3) * v.d * k;
      const x = v.x * w + sway;
      const y = (top + (1 - top) * v.d) * h - size * 2.6 - f.punch * v.d * 2 * k;
      g.fillStyle = "#1f5c18";
      g.fillRect(Math.round(v.x * w + sway * 0.4), Math.round(y + size), Math.max(1, Math.round(size * 0.3)), Math.round(size * 1.8));
      const s = Math.max(1, Math.round(size));
      g.fillStyle = v.ink;
      g.fillRect(Math.round(x - s), Math.round(y - s / 3), s * 2, Math.max(1, Math.round(s * 0.8)));
      g.fillRect(Math.round(x - s / 3), Math.round(y - s), Math.max(1, Math.round(s * 0.8)), s * 2);
      if (s > 1) {
        g.fillStyle = v.ink === PETALS[1] ? "#c8641e" : "#ffd84a";
        g.fillRect(Math.round(x - s / 4), Math.round(y - s / 4), Math.max(1, Math.round(s * 0.6)), Math.max(1, Math.round(s * 0.6)));
      }
    }
    say(f);
  };
}
export const duskHill = () => hill(true);

// ---- Cables: the back of the desk, at night, seen by a camera that sees in the dark --------------------------

const glow = (l: number) => `rgb(${Math.round(150 * l * l)},${Math.round(255 * l)},${Math.round(170 * l)})`;

export function cablesScene(): Scene {
  const paint = picture();
  const say = words(["#f4fff6"]);
  const struck = new Float32Array(24).fill(9);
  let drift = 0;
  let drops = 0;
  return (f) => {
    drift += wind(f) * 0.5;
    const { g, w, h } = f;
    const grain = Math.floor(f.t * 12) * 7;
    paint(f, (y, pw, ph) => (x, out) => {
      const dx = (x - pw * 0.24) / ph;
      const dy = (y - ph * 0.2) / ph;
      const r = Math.hypot(dx, dy);
      const haze = cloud(x, y, ph, drift);
      let l = 0.03 + haze * 0.1 + Math.max(0, 0.34 - r * 0.42);
      if (r < 0.4) l = (0.62 + noise(dx * 9 + 40, dy * 9 + 40) * 0.42) * (0.75 + 0.25 * Math.sqrt(1 - (r / 0.4) ** 2)) * (1 - haze * 0.45);
      l = clamp(l * (0.86 + table[((y * 7 + grain) & 255) * GRID + ((x * 13 + grain) & 255)] * 0.28));
      out[0] = 150 * l * l;
      out[1] = 255 * l;
      out[2] = 170 * l;
    });
    for (let i = 0; i < struck.length; i++) struck[i] += f.dt;
    for (const hit of f.hits) struck[hit.row % 12] = 0;
    if (f.drops !== drops) {
      if (f.drops > drops) struck.fill(0);
      drops = f.drops;
    }
    const k = h / 400;
    g.lineCap = "round";
    // The first twelve belong to the song's sounds; the rest are just there, as always.
    for (let i = struck.length - 1; i >= 0; i--) {
      const mine = i < 12;
      // Both ends are always out of the picture: from above, or from the sides.
      const [ax, ay] = hash(i, 23) < 0.6 ? [hash(i, 21) * w, -12] : [-12, hash(i, 24) * h * 0.7];
      const [bx, by] = hash(i, 25) < 0.6 ? [hash(i, 22) * w, i % 3 ? -12 : h + 12] : [w + 12, hash(i, 26) * h * 0.8];
      const shake = Math.exp(-struck[i] * 2.6) * Math.sin(struck[i] * 34) * (f.soft || f.bare ? 10 : 26) * k;
      const sag = Math.max(ay, by) * 0.4 + h * (0.3 + hash(i, 27) * 0.9) + Math.sin(f.t * 0.7 + i) * 5 * k;
      const cx = (ax + bx) / 2 + shake * 1.6;
      const thick = (mine ? 7 : 3 + hash(i, 28) * 6) * k;
      const lit = mine ? Math.exp(-struck[i] * 3) : 0;
      const draw = (width: number, color: string, up: number) => {
        g.strokeStyle = color;
        g.lineWidth = Math.max(1, width);
        g.beginPath();
        g.moveTo(ax, ay - up);
        g.quadraticCurveTo(cx, sag + shake - up, bx, by - up);
        g.stroke();
      };
      draw(thick + 2 * k, "#010502", 0);
      draw(thick, glow(0.1 + lit * 0.75), 0);
      draw(thick * 0.25, glow(0.34 + lit * 0.66), thick * 0.24);
      if (mine && struck[i] < 0.7) {
        // The sound itself, running along its cable.
        const p = struck[i] / 0.7;
        const q = 1 - p;
        const x = q * q * ax + 2 * q * p * cx + p * p * bx;
        const y = q * q * ay + 2 * q * p * (sag + shake) + p * p * by;
        g.fillStyle = "#f4fff6";
        g.beginPath();
        g.arc(x, y, thick * 0.9, 0, 6.2832);
        g.fill();
        f.aim(x, y);
      }
    }
    say(f);
  };
}
