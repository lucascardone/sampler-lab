// Drawing helpers shared by the scenes: stretched type, desktop windows, wireframes, eyes.
// Everything is plain Canvas 2D at a low internal resolution (renderer.ts), scaled up with
// hard pixels: that is where the lo-fi look comes from.

export const INK = "#fff";
export const VOID = "#000";
export const RED = "#ff2a1c";
export const BLUE = "#2b45ff";
export const SERIF = '"Times New Roman", Times, serif';
export const SYS = 'Tahoma, "Segoe UI", sans-serif';
export const MONO = '"Lucida Console", Consolas, monospace';

type G = CanvasRenderingContext2D;

/** Big serif words squeezed or pulled to fill a box exactly. */
export function stretched(g: G, text: string, x: number, y: number, w: number, h: number, color: string) {
  if (!text.trim() || w <= 0 || h <= 0) return;
  g.save();
  g.font = `700 100px ${SERIF}`;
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

/**
 * One big drawn eye, ink on paper. `open` 0..1 is the lid, `pupil` 0..1 its size, look
 * -1..1 where it looks, `side` mirrors it.
 */
export function eye(g: G, x: number, y: number, s: number, open: number, pupil: number, lookX: number, lookY: number, side: 1 | -1, ink: string, paper: string) {
  g.save();
  g.translate(x, y);
  g.scale(s * side, s);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = ink;
  g.fillStyle = ink;
  const top = -0.62 * open;
  const low = 0.42 * open;
  const outline = () => {
    g.beginPath();
    g.moveTo(-0.95, 0.14);
    g.bezierCurveTo(-0.7, top * 1.25, 0.25, top * 1.5, 0.92, 0.02);
    g.bezierCurveTo(0.6, low * 1.15, -0.45, low * 1.35, -0.95, 0.14);
    g.closePath();
  };
  if (open > 0.12) {
    g.save();
    outline();
    g.clip();
    const ix = lookX * 0.28 * side;
    const iy = lookY * 0.12 - 0.05;
    g.beginPath();
    g.ellipse(ix, iy, 0.4, 0.52, 0, 0, 6.2832);
    g.fill();
    // Iris: a ring of fine strokes, lighter toward the bottom, like inked manga eyes.
    g.strokeStyle = paper;
    g.lineWidth = 0.018;
    g.beginPath();
    for (let i = 0; i < 26; i++) {
      const a = 0.25 + (i / 25) * 2.65;
      g.moveTo(ix + Math.cos(a) * 0.36, iy + Math.sin(a) * 0.47);
      g.lineTo(ix + Math.cos(a) * (0.17 + pupil * 0.12), iy + Math.sin(a) * (0.22 + pupil * 0.17));
    }
    g.stroke();
    g.fillStyle = paper;
    g.beginPath();
    g.ellipse(ix - 0.15 * side, iy - 0.25, 0.12, 0.15, -0.3, 0, 6.2832);
    g.ellipse(ix + 0.17 * side, iy + 0.2, 0.05, 0.07, 0, 0, 6.2832);
    g.fill();
    // Shadow of the lid.
    g.fillStyle = ink;
    g.globalAlpha = 0.35;
    g.fillRect(-1, top * 1.3, 2, 0.13);
    g.restore();
  }
  // Upper lid: heavy, tapering; lashes flick outward.
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(-0.97, 0.17);
  g.bezierCurveTo(-0.7, top * 1.25, 0.25, top * 1.5, 0.95, 0.02);
  g.lineTo(1.16, -0.1);
  g.bezierCurveTo(0.4, top * 1.5 - 0.2, -0.65, top * 1.25 - 0.13, -0.97, 0.17);
  g.fill();
  g.lineWidth = 0.035;
  g.beginPath();
  for (const [a, b, c, d] of [[0.72, -0.1, 1.08, -0.38], [0.5, -0.2, 0.78, -0.55], [0.86, 0.0, 1.22, -0.2], [-0.78, -0.02, -1.0, -0.2]] as const) {
    g.moveTo(a, b + top * 0.32);
    g.quadraticCurveTo((a + c) / 2, b + top * 0.35, c, d + top * 0.32);
  }
  // Lower lid, only its outer half; crease and brow.
  g.moveTo(0.86, 0.12);
  g.quadraticCurveTo(0.45, low * 1.05 + 0.03, 0.05, low * 1.05 + 0.03);
  g.moveTo(-0.6, top * 1.12 - 0.2);
  g.quadraticCurveTo(0.2, top * 1.35 - 0.33, 0.9, top * 0.4 - 0.32);
  g.stroke();
  g.lineWidth = 0.06;
  g.beginPath();
  g.moveTo(-0.85, -0.98 - open * 0.08);
  g.quadraticCurveTo(0.1, -1.32 - open * 0.08, 1.0, -0.95);
  g.stroke();
  g.restore();
}
