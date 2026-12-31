import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT,
  LIMITS,
  clampSize,
  landings,
  nearest,
  normalizeLayout,
  presetOf,
  sideOf,
  withOrder,
  withPreset,
  withSide,
  type Panel,
} from "./layout";

describe("normalizeLayout", () => {
  it("falls back to the default when nothing or garbage was stored", () => {
    for (const raw of [null, undefined, 3, "x", [], { side: "wide", song: NaN, columns: "up", songAt: 1 }, { columns: ["side", "side", "main"] }, { columns: ["main"] }])
      expect(normalizeLayout(raw)).toEqual(DEFAULT_LAYOUT);
  });
  it("keeps good values and pulls sizes inside their limits", () => {
    const l = normalizeLayout({ side: 5, inspector: 9999, song: 300, columns: ["inspector", "side", "main"], songAt: "top" });
    expect(l).toEqual({ ...DEFAULT_LAYOUT, side: LIMITS.side[0], inspector: LIMITS.inspector[1], song: 300, columns: ["inspector", "side", "main"], songAt: "top" });
  });
});

describe("sizes", () => {
  it("every default and every preset is inside the limits", () => {
    for (const l of [DEFAULT_LAYOUT, ...(["small", "normal", "large"] as const).map((p) => withPreset(DEFAULT_LAYOUT, p))])
      for (const p of Object.keys(LIMITS) as Panel[]) expect(clampSize(p, l[p])).toBe(l[p]);
  });
  it("knows which ready-made size is on, and none after dragging", () => {
    expect(presetOf(DEFAULT_LAYOUT)).toBe("normal");
    const large = withPreset({ ...DEFAULT_LAYOUT, song: 400, songAt: "top" }, "large");
    expect(presetOf(large)).toBe("large");
    expect(large).toMatchObject({ song: 400, songAt: "top" });
    expect(presetOf({ ...large, side: large.side + 1 })).toBeNull();
  });
});

describe("moving panels", () => {
  const cols = [
    { id: "side", start: 0, size: 276 },
    { id: "main", start: 276, size: 900 },
    { id: "inspector", start: 1176, size: 248 },
  ];
  it("offers every place, starting where the panel would really end up", () => {
    expect(landings(cols, "side")).toEqual([
      { order: ["side", "main", "inspector"], start: 0 },
      { order: ["main", "side", "inspector"], start: 900 },
      { order: ["main", "inspector", "side"], start: 1148 },
    ]);
    expect(landings(cols.slice(0, 1), "side")).toEqual([]);
  });
  it("counts the space between panels", () => {
    const song = [
      { id: "editor", start: 127, size: 471 },
      { id: "song", start: 612, size: 240 },
    ];
    expect(landings(song, "song").map((s) => s.start)).toEqual([127, 612]);
  });
  it("picks the nearest place; staying put changes nothing", () => {
    const spots = landings(cols, "inspector");
    expect(nearest(spots, 1176)!.order).toEqual(DEFAULT_LAYOUT.columns);
    expect(nearest(spots, 100)!.order).toEqual(["inspector", "side", "main"]);
    expect(nearest([], 5)).toBeNull();
  });
  it("turns an order into a layout", () => {
    const both = withOrder(DEFAULT_LAYOUT, "studio", ["side", "inspector", "main"]);
    expect([sideOf(both, "side"), sideOf(both, "inspector")]).toEqual(["left", "left"]);
    expect(withOrder(DEFAULT_LAYOUT, "song", ["song", "editor"]).songAt).toBe("top");
    expect(withOrder(DEFAULT_LAYOUT, "samples", ["view", "samples"]).samplesOn).toBe("right");
    expect(withOrder(DEFAULT_LAYOUT, "effects", ["effects", "edit"]).effectsOn).toBe("left");
    expect(withOrder(DEFAULT_LAYOUT, "studio", ["side"])).toEqual(DEFAULT_LAYOUT);
  });
  it("sends a column to the edge of a side, and leaves it alone if it's already there", () => {
    expect(withSide(DEFAULT_LAYOUT, "side", "right").columns).toEqual(["main", "inspector", "side"]);
    expect(withSide(DEFAULT_LAYOUT, "side", "left")).toBe(DEFAULT_LAYOUT);
  });

  it("remembers whether the options panel is shown, and that you never chose", () => {
    expect(normalizeLayout({ inspectorOpen: false }).inspectorOpen).toBe(false);
    expect(normalizeLayout({ inspectorOpen: true }).inspectorOpen).toBe(true);
    expect(normalizeLayout({ inspectorOpen: "yes" }).inspectorOpen).toBeNull();
  });
});
