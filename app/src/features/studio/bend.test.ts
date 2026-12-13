// Pitch curves ("Curva"): the math that the engine plays, the roll draws and MIDI exports.
import { describe, expect, it } from "vitest";
import {
  BEND_PRESETS,
  addBendPoint,
  bendAt,
  bendCents,
  bendIsFlat,
  moveBendPoint,
  normalizeBend,
  pointsAt,
  removeBendPoint,
  setBendCurve,
  waveEnvelope,
  waveShape,
  type NoteBend,
} from "./bend";

const two = (curve: "smooth" | "linear" | "hold"): NoteBend => ({
  points: [
    { t: 0, v: 0, curve },
    { t: 1, v: 4, curve },
  ],
});

describe("pitch curves", () => {
  it("joins points straight, smoothly or holding", () => {
    expect(pointsAt(two("linear").points, 0.25)).toBeCloseTo(1, 6);
    // Smooth starts slower than straight, meets it halfway, and ends flat.
    expect(pointsAt(two("smooth").points, 0.25)).toBeLessThan(1);
    expect(pointsAt(two("smooth").points, 0.5)).toBeCloseTo(2, 6);
    expect(pointsAt(two("hold").points, 0.99)).toBe(0);
    expect(pointsAt(two("hold").points, 1)).toBe(4);
  });

  it("stays at the first/last point outside them, and at 0 with no points", () => {
    const b: NoteBend = { points: [{ t: 0.4, v: -2, curve: "linear" }, { t: 0.6, v: 3, curve: "linear" }] };
    expect(pointsAt(b.points, 0)).toBe(-2);
    expect(pointsAt(b.points, 1)).toBe(3);
    expect(pointsAt([], 0.5)).toBe(0);
  });

  it("wave shapes start at 0 and swing ±1", () => {
    for (const s of ["sine", "triangle", "saw"] as const) expect(waveShape(s, 0)).toBeCloseTo(0, 6);
    expect(waveShape("sine", 0.25)).toBeCloseTo(1, 6);
    expect(waveShape("triangle", 0.25)).toBeCloseTo(1, 6);
    expect(waveShape("triangle", 0.75)).toBeCloseTo(-1, 6);
    expect(waveShape("square", 0.1)).toBe(1);
    expect(waveShape("square", 0.6)).toBe(-1);
  });

  it("a growing wave starts flat and reaches full depth", () => {
    const w = { shape: "sine" as const, depth: 1, rate: 4, fadeIn: 0.5, fadeOut: 0.2 };
    expect(waveEnvelope(w, 0)).toBe(0);
    expect(waveEnvelope(w, 0.25)).toBeCloseTo(0.5, 6);
    expect(waveEnvelope(w, 0.6)).toBe(1);
    expect(waveEnvelope(w, 0.9)).toBeCloseTo(0.5, 6);
    // 4 Hz over 1 s: at x = 1/16 the sine is at its peak, scaled by the envelope (1/8).
    expect(bendAt({ points: [], wave: w }, 1 / 16, 1)).toBeCloseTo(0.125, 6);
  });

  it("samples to cents for Web Audio", () => {
    const c = bendCents(two("linear"), 1, 10);
    expect(c.length).toBe(11);
    expect(c[0]).toBe(0);
    expect(c[10]).toBeCloseTo(400, 3);
    expect(c[5]).toBeCloseTo(200, 3);
  });

  it("edits: add keeps order and segment shape, move stays between neighbours, remove, set curve", () => {
    const { bend, index } = addBendPoint(two("hold"), 0.5, 1.234);
    expect(index).toBe(1);
    expect(bend.points.map((p) => p.t)).toEqual([0, 0.5, 1]);
    expect(bend.points[1]).toEqual({ t: 0.5, v: 1.23, curve: "hold" });
    const moved = moveBendPoint(bend, 1, 2, 99);
    expect(moved.points[1].t).toBe(1);
    expect(moved.points[1].v).toBe(12);
    expect(removeBendPoint(bend, 1).points.length).toBe(2);
    expect(setBendCurve(bend, 0, "smooth").points[0].curve).toBe("smooth");
    expect(addBendPoint(undefined, 0.3, 0).bend.points).toHaveLength(1);
  });

  it("flat curves are skipped; presets all move the pitch", () => {
    expect(bendIsFlat(undefined)).toBe(true);
    expect(bendIsFlat({ points: [{ t: 0, v: 0, curve: "smooth" }] })).toBe(true);
    expect(bendIsFlat({ points: [], wave: { shape: "sine", depth: 0, rate: 5, fadeIn: 0, fadeOut: 0 } })).toBe(true);
    for (const p of BEND_PRESETS) expect(bendIsFlat(p.bend)).toBe(false);
  });

  it("loading sorts, clamps and drops junk", () => {
    expect(normalizeBend(null)).toBeUndefined();
    expect(normalizeBend({ points: [] })).toBeUndefined();
    const b = normalizeBend({
      points: [{ t: 0.9, v: 40, curve: "zig" }, { t: -1, v: -1.23456 }, "x"],
      wave: { shape: "square", depth: 99, rate: 0, fadeIn: 2 },
    })!;
    expect(b.points).toEqual([
      { t: 0, v: -1.23, curve: "smooth" },
      { t: 0.9, v: 12, curve: "smooth" },
    ]);
    expect(b.wave).toEqual({ shape: "square", depth: 3, rate: 0.5, fadeIn: 1, fadeOut: 0 });
  });
});
