// EQ curve math: the drawn response must match what the mixer's biquads do.
import { describe, expect, it } from "vitest";
import { EQ_BANDS, eqDb, freqOfX, snapDb, xOfFreq } from "./eqMath";

const flat = { low: 0, mid: 0, high: 0 };

describe("eq curve", () => {
  it("is flat with every band at 0", () => {
    for (const f of [20, 200, 1000, 5000, 20000]) expect(eqDb(flat, f)).toBe(0);
  });

  it("shelves reach their gain far from the corner and leave the other end alone", () => {
    expect(eqDb({ ...flat, low: 12 }, 25)).toBeCloseTo(12, 0);
    expect(Math.abs(eqDb({ ...flat, low: 12 }, 15000))).toBeLessThan(0.2);
    expect(eqDb({ ...flat, high: -9 }, 18000)).toBeCloseTo(-9, 0);
    expect(Math.abs(eqDb({ ...flat, high: -9 }, 40))).toBeLessThan(0.2);
    // A shelf is halfway at its corner frequency.
    expect(eqDb({ ...flat, low: 12 }, EQ_BANDS[0].freq)).toBeCloseTo(6, 0);
  });

  it("the mid peak hits its gain at 1 kHz", () => {
    expect(eqDb({ ...flat, mid: 6 }, 1000)).toBeCloseTo(6, 5);
    expect(eqDb({ ...flat, mid: 6 }, 60)).toBeLessThan(0.5);
  });

  it("maps the log axis both ways and snaps drags to half dB", () => {
    expect(xOfFreq(20)).toBe(0);
    expect(xOfFreq(20000)).toBeCloseTo(1, 10);
    expect(freqOfX(xOfFreq(1000))).toBeCloseTo(1000, 6);
    expect(snapDb(3.26)).toBe(3.5);
    expect(snapDb(-40)).toBe(-12);
    expect(Object.is(snapDb(-0.1), 0)).toBe(true);
  });
});
