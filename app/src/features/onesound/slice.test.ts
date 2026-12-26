import { describe, expect, it } from "vitest";
import { pickSlice } from "./slice";

const SR = 8000;
const tone = (from: number, to: number, amp: number, x: Float32Array) => {
  for (let i = Math.round(from * SR); i < to * SR; i++) x[i] += amp * Math.sin(i * 0.4);
};

describe("pickSlice", () => {
  it("starts at the strongest attack and ends when the sound does", () => {
    const x = new Float32Array(SR * 5);
    tone(1, 1.3, 0.1, x);
    tone(3, 3.5, 0.8, x);
    const s = pickSlice(x, SR);
    expect(s.start).toBeGreaterThan(2.95);
    expect(s.start).toBeLessThan(3.02);
    expect(s.end).toBeGreaterThan(3.45);
    expect(s.end).toBeLessThan(3.7);
  });

  it("keeps two seconds at most of a sound that never stops", () => {
    const x = new Float32Array(SR * 10);
    tone(0, 10, 0.5, x);
    const s = pickSlice(x, SR);
    expect(s.end - s.start).toBeLessThanOrEqual(2.02);
  });

  it("survives silence and scraps", () => {
    const s = pickSlice(new Float32Array(SR), SR);
    expect(s.end).toBeGreaterThan(s.start);
    expect(pickSlice(new Float32Array(10), SR).start).toBe(0);
  });
});
