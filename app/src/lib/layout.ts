// How the owner of this PC arranged the screen: the size of each panel, which side the
// library is on and whether the song goes above or below the editor. Kept on this PC
// (localStorage), never in the song. Changed by dragging the lines between panels
// (ui/Splitter.tsx) or a panel's handle (ui/Grip.tsx), or in Ajustes.
import { useSyncExternalStore } from "react";

/** Panel sizes in px: widths, except `song` (the height of the song pane). */
export interface Sizes {
  side: number;
  inspector: number;
  song: number;
  samples: number;
  effects: number;
}
export type Panel = keyof Sizes;
export type Preset = "small" | "normal" | "large";

export type Side = "left" | "right";
/** The Studio's columns: the library, the middle (editor + song) and the options. */
export type Column = "side" | "main" | "inspector";

export interface Layout extends Sizes {
  /** The Studio's columns, left to right. */
  columns: Column[];
  songAt: "bottom" | "top";
  /** Samples tab: where the sample list and the effects are. */
  samplesOn: Side;
  effectsOn: Side;
  /** The Studio's options panel shows. null = you never chose: hidden until you pick a sound (in a roomy window). */
  inspectorOpen: boolean | null;
}

export const DEFAULT_LAYOUT: Layout = { side: 212, inspector: 248, song: 240, samples: 248, effects: 270, columns: ["side", "main", "inspector"], songAt: "bottom", samplesOn: "left", effectsOn: "right", inspectorOpen: null };

/** Narrower than this, the options panel doesn't open by itself. */
export const ROOMY = 1200;

/** Smallest and largest of each panel; the window can lower the largest (see App.css). */
export const LIMITS: Record<Panel, [number, number]> = {
  side: [204, 560],
  inspector: [230, 560],
  song: [120, 1200],
  samples: [180, 560],
  effects: [230, 560],
};

const PRESETS: Record<Preset, Pick<Sizes, "side" | "inspector" | "samples" | "effects">> = {
  small: { side: 204, inspector: 230, samples: 200, effects: 240 },
  normal: { side: 212, inspector: 248, samples: 248, effects: 270 },
  large: { side: 300, inspector: 330, samples: 330, effects: 340 },
};

export function clampSize(panel: Panel, px: number): number {
  const [min, max] = LIMITS[panel];
  return Math.round(Math.max(min, Math.min(max, px)));
}

/** Whatever was stored → a layout that works (missing or broken values fall back). */
export function normalizeLayout(raw: unknown): Layout {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Layout, unknown>>;
  const out: Layout = { ...DEFAULT_LAYOUT };
  for (const p of Object.keys(LIMITS) as Panel[]) {
    const v = r[p];
    if (typeof v === "number" && Number.isFinite(v)) out[p] = clampSize(p, v);
  }
  const cols = r.columns;
  if (Array.isArray(cols) && cols.length === 3 && DEFAULT_LAYOUT.columns.every((c) => cols.includes(c))) out.columns = [...cols];
  if (r.songAt === "top") out.songAt = "top";
  if (r.samplesOn === "right") out.samplesOn = "right";
  if (r.effectsOn === "left") out.effectsOn = "left";
  out.inspectorOpen = typeof r.inspectorOpen === "boolean" ? r.inspectorOpen : null;
  return out;
}

/** The ready-made size the side panels are at, or null when they were dragged. */
export function presetOf(l: Layout): Preset | null {
  const names = Object.keys(PRESETS) as Preset[];
  return names.find((n) => Object.entries(PRESETS[n]).every(([k, v]) => l[k as Panel] === v)) ?? null;
}

export const withPreset = (l: Layout, p: Preset): Layout => ({ ...l, ...PRESETS[p] });

// ---- moving panels ----

/** Which side of the middle a column is on. */
export const sideOf = (l: Layout, c: Column): Side => (l.columns.indexOf(c) < l.columns.indexOf("main") ? "left" : "right");

/** Put a column at the outer edge of one side. */
export function withSide(l: Layout, c: Column, side: Side): Layout {
  if (sideOf(l, c) === side) return l;
  const rest = l.columns.filter((x) => x !== c);
  return { ...l, columns: side === "left" ? [c, ...rest] : [...rest, c] };
}

/** A group of panels that can swap places: `data-dock` in the page. */
export type Dock = "studio" | "song" | "samples" | "effects";

/** The layout after the panels of a group were left in this order (left to right, or top to bottom). */
export function withOrder(l: Layout, dock: Dock, order: string[]): Layout {
  switch (dock) {
    case "studio":
      return normalizeLayout({ ...l, columns: order });
    case "song":
      return { ...l, songAt: order[0] === "song" ? "top" : "bottom" };
    case "samples":
      return { ...l, samplesOn: order[0] === "samples" ? "left" : "right" };
    case "effects":
      return { ...l, effectsOn: order[0] === "effects" ? "left" : "right" };
  }
}

export interface Placed {
  id: string;
  start: number;
  size: number;
}

/** Every place panel `id` can go: the resulting order and where it would start. */
export function landings(panels: Placed[], id: string): { order: string[]; start: number }[] {
  const all = [...panels].sort((a, b) => a.start - b.start);
  if (all.length < 2) return [];
  const gap = Math.max(0, all[1].start - all[0].start - all[0].size);
  const others = all.filter((p) => p.id !== id);
  return all.map((_, i) => ({
    order: [...others.slice(0, i), { id }, ...others.slice(i)].map((p) => p.id),
    start: others.slice(0, i).reduce((x, p) => x + p.size + gap, all[0].start),
  }));
}

/** The place nearest to where the panel is being held. */
export function nearest<T extends { start: number }>(spots: T[], start: number): T | null {
  return spots.reduce<T | null>((best, s) => (!best || Math.abs(s.start - start) < Math.abs(best.start - start) ? s : best), null);
}

// ---- the one live copy ----

const KEY = "layout";
const listeners = new Set<() => void>();
let current: Layout = (() => {
  try {
    return normalizeLayout(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_LAYOUT;
  }
})();

export const getLayout = () => current;

export function setLayout(next: Layout) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* not remembered, that's all */
  }
  listeners.forEach((f) => f());
}

export function useLayout(): Layout {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getLayout,
  );
}
