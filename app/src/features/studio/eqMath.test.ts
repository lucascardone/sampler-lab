// EQ curve math: the drawn response must match what the mixer's biquads do.
import { describe, expect, it } from "vitest";
import { FLAT_EQ, LOW_SHELF_HZ, eqDb, eqIsFlat, formatHz, freqOfX, midWidthOf, snapDb, snapHz, xOfFreq } from "./eqMath";
import { cutHz } from "./mixer";

const flat = FLAT_EQ;

describe("eq curve", () => {
  it("is flat with every band at 0 and the cuts off", () => {
    for (const f of [20, 200, 1000, 5000, 20000]) expect(eqDb(flat, f)).toBe(0);
    expect(eqIsFlat(flat)).toBe(true);
  });

  it("shelves reach their gain far from the corner and leave the other end alone", () => {
    expect(eqDb({ ...flat, low: 12 }, 25)).toBeCloseTo(12, 0);
    expect(Math.abs(eqDb({ ...flat, low: 12 }, 15000))).toBeLessThan(0.2);
    expect(eqDb({ ...flat, high: -9 }, 18000)).toBeCloseTo(-9, 0);
    expect(Math.abs(eqDb({ ...flat, high: -9 }, 40))).toBeLessThan(0.2);
    // A shelf is halfway at its corner frequency.
    expect(eqDb({ ...flat, low: 12 }, LOW_SHELF_HZ)).toBeCloseTo(6, 0);
  });

  it("the mid peak hits its gain where it is put, narrower with a higher Q", () => {
    expect(eqDb({ ...flat, mid: 6 }, 1000)).toBeCloseTo(6, 5);
    expect(eqDb({ ...flat, mid: 6 }, 60)).toBeLessThan(0.5);
    expect(eqDb({ ...flat, mid: -8, midFreq: 400 }, 400)).toBeCloseTo(-8, 5);
    const wide = eqDb({ ...flat, mid: 6, midQ: 0.35 }, 2000);
    const narrow = eqDb({ ...flat, mid: 6, midQ: 2.5 }, 2000);
    expect(wide).toBeGreaterThan(narrow + 2);
  });

  it("cuts take away below / above their corner (−3 dB at it) and leave the rest", () => {
    const lc = { ...flat, lowCut: 200 };
    expect(eqDb(lc, 200)).toBeCloseTo(-3, 0);
    expect(eqDb(lc, 50)).toBeLessThan(-20);
    expect(Math.abs(eqDb(lc, 5000))).toBeLessThan(0.1);
    const hc = { ...flat, highCut: 4000 };
    expect(eqDb(hc, 4000)).toBeCloseTo(-3, 0);
    expect(eqDb(hc, 16000)).toBeLessThan(-20);
    expect(eqIsFlat(lc)).toBe(false);
  });

  it("off cuts leave the mixer's filters transparent", () => {
    expect(cutHz(20, 48000)).toBeLessThan(10);
    expect(cutHz(20000, 48000)).toBe(24000);
    expect(cutHz(300, 48000)).toBe(300);
  });

  it("maps the log axis both ways and snaps drags", () => {
    expect(xOfFreq(20)).toBe(0);
    expect(xOfFreq(20000)).toBeCloseTo(1, 10);
    expect(freqOfX(xOfFreq(1000))).toBeCloseTo(1000, 6);
    expect(snapDb(3.26)).toBe(3.5);
    expect(snapDb(-40)).toBe(-12);
    expect(Object.is(snapDb(-0.1), 0)).toBe(true);
    expect(snapHz(123, [20, 1000])).toBe(120);
    expect(snapHz(22, [20, 1000])).toBe(20);
    expect(snapHz(1234, [150, 8000])).toBe(1200);
    expect(snapHz(19000, [1000, 20000])).toBe(20000);
  });

  it("names frequencies and widths for the readouts", () => {
    expect(formatHz(120)).toBe("120 Hz");
    expect(formatHz(1200)).toBe("1,2 kHz");
    expect(formatHz(12000)).toBe("12 kHz");
    expect(midWidthOf(0.8)).toBe("normal");
    expect(midWidthOf(3)).toBe("narrow");
    expect(midWidthOf(0.3)).toBe("wide");
  });
});
