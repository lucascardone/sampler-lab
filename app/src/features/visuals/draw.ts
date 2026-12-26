// Drawing helpers shared by the scenes: stretched type, desktop windows, wireframes, sprites.
// Everything is plain Canvas 2D at a low internal resolution (renderer.ts), scaled up with
// hard pixels: that is where the lo-fi look comes from.

export const INK = "#fff";
export const VOID = "#000";
export const RED = "#ff2a1c";
export const BLUE = "#2b45ff";
export const PINK = "#ffd7e2";
export const SERIF = '"Times New Roman", Times, serif';
export const SYS = 'Tahoma, "Segoe UI", sans-serif';
export const MONO = '"Lucida Console", Consolas, monospace';

type G = CanvasRenderingContext2D;

/** Big serif words squeezed or pulled to fill a box exactly. */
export function stretched(g: G, text: string, x: number, y: number, w: number, h: number, color: string, face = SERIF) {
  if (!text.trim() || w <= 0 || h <= 0) return;
  g.save();
  g.font = `700 100px ${face}`;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const m = g.measureText(text);
  const top = m.actualBoundingBoxAscent;
  const tall = Math.max(1, top + m.actualBoundingBoxDescent);
  const wide = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  g.translate(x, y);
  g.scale(w / wide, h / tall);
  g.fillStyle = color;
  g.fillText(text, m.actualBoundingBoxLeft, top);
  g.restore();
}

/** A desktop window; returns its inner box. */
export function windowBox(g: G, x: number, y: number, w: number, h: number, title: string, bar = INK, paper = VOID) {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  const head = 13;
  g.fillStyle = INK;
  g.fillRect(x, y, w, h);
  g.fillStyle = bar;
  g.fillRect(x + 1, y + 1, w - 2, head);
  g.fillStyle = paper;
  g.fillRect(x + 1, y + head + 1, w - 2, h - head - 2);
  g.fillStyle = bar === INK ? VOID : INK;
  g.font = `700 9px ${SYS}`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.save();
  g.beginPath();
  g.rect(x + 2, y, w - 18, head + 2);
  g.clip();
  g.fillText(title, x + 5, y + 8);
  g.restore();
  // Close box.
  g.strokeStyle = bar === INK ? VOID : INK;
  g.lineWidth = 1;
  const cx = x + w - 11;
  g.beginPath();
  g.moveTo(cx, y + 4);
  g.lineTo(cx + 6, y + 10);
  g.moveTo(cx + 6, y + 4);
  g.lineTo(cx, y + 10);
  g.stroke();
  return { x: x + 1, y: y + head + 1, w: w - 2, h: h - head - 2 };
}

export type Vec = [number, number, number];
export interface Mesh {
  points: Vec[];
  edges: [number, number][];
}

function box(cx: number, cy: number, cz: number, w: number, h: number, d: number): Mesh {
  const points: Vec[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) points.push([cx + (x * w) / 2, cy + (y * h) / 2, cz + (z * d) / 2]);
  return { points, edges: [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]] };
}

function ring(r: number, z: number, n = 28): Mesh {
  return {
    points: Array.from({ length: n }, (_, i): Vec => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r, z]),
    edges: Array.from({ length: n }, (_, i): [number, number] => [i, (i + 1) % n]),
  };
}

function join(...parts: Mesh[]): Mesh {
  const out: Mesh = { points: [], edges: [] };
  for (const p of parts) {
    const at = out.points.length;
    out.points.push(...p.points);
    out.edges.push(...p.edges.map(([a, b]): [number, number] => [a + at, b + at]));
  }
  return out;
}

/** Old hardware as line drawings: computer, disc, cassette, speaker, joypad. */
export const MESHES: Mesh[] = [
  join(box(0, -0.35, 0, 1.5, 1.15, 1), box(0, -0.35, 0.52, 1.2, 0.85, 0.02), box(0, 0.35, 0, 0.5, 0.25, 0.5), box(0, 0.62, 0.55, 1.6, 0.1, 0.55)),
  join(ring(1, 0), ring(0.93, 0), ring(0.36, 0), ring(0.14, 0)),
  join(box(0, 0, 0, 1.8, 1.1, 0.22), box(0, -0.05, 0.12, 1.1, 0.38, 0.02), box(0, 0.42, 0.12, 1.1, 0.24, 0.05)),
  join(box(0, 0, 0, 1.1, 1.8, 0.9), ...[ring(0.42, 0.46), ring(0.14, 0.4)].map((m) => ({ ...m, points: m.points.map(([x, y, z]): Vec => [x, y + 0.35, z]) })), {
    ...ring(0.2, 0.46, 16),
    points: ring(0.2, 0.46, 16).points.map(([x, y, z]): Vec => [x, y - 0.5, z]),
  }),
  join(box(0, 0, 0, 1.9, 0.9, 0.25), box(-0.55, 0, 0.14, 0.42, 0.14, 0.05), box(-0.55, 0, 0.14, 0.14, 0.42, 0.05), box(0.45, 0.1, 0.14, 0.16, 0.16, 0.05), box(0.7, -0.1, 0.14, 0.16, 0.16, 0.05)),
];

/** Draw a mesh turned by (ax, ay) with a touch of perspective. */
export function wire(g: G, m: Mesh, x: number, y: number, size: number, ax: number, ay: number, dx = 0) {
  const [ca, sa, cb, sb] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
  const flat = m.points.map(([px, py, pz]) => {
    const qx = px * cb + pz * sb;
    const qz = -px * sb + pz * cb;
    const qy = py * ca - qz * sa;
    const k = 3.4 / (3.4 + py * sa + qz * ca);
    return [x + dx + qx * size * k, y + qy * size * k] as const;
  });
  g.beginPath();
  for (const [a, b] of m.edges) {
    g.moveTo(flat[a][0], flat[a][1]);
    g.lineTo(flat[b][0], flat[b][1]);
  }
  g.stroke();
}

/** A sprite drawn as text: "#" ink, "o" paper, "r" red, anything else is a hole. */
export function sprite(g: G, rows: readonly string[], x: number, y: number, k: number, ink: string, paper: string, mirror = false) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = row[mirror ? row.length - 1 - i : i];
      if (c !== "#" && c !== "o" && c !== "r") continue;
      g.fillStyle = c === "#" ? ink : c === "o" ? paper : RED;
      g.fillRect(Math.round(x) + i * k, Math.round(y) + j * k, k, k);
    }
  });
}

export const ARROW = [
  "#",
  "##",
  "#o#",
  "#oo#",
  "#ooo#",
  "#oooo#",
  "#ooooo#",
  "#oooooo#",
  "#ooooooo#",
  "#oooooooo#",
  "#ooooo####",
  "#oo#oo#",
  "#o# #oo#",
  "##  #oo#",
  "#    #oo#",
  "      ##",
];

export const PIGEON = {
  up: ["   ##        ", "  #o##       ", " r####       ", "   ###       ", "   #######   ", "   ##ooo#### ", "    #####oo##", "     ######  ", "      r r    ", "      r r    "],
  down: ["             ", "             ", "             ", "  ##         ", " #o########  ", " r###ooo#### ", "   ######oo##", "     ######  ", "      r r    ", "      r r    "],
  fly: ["       ##    ", "      ###    ", "  ## ####    ", " #o########  ", " r###########", "    #######  ", "             ", "             ", "             ", "             "],
};
