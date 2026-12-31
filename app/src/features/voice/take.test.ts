import { describe, expect, it } from "vitest";
import { SILENT_PEAK, alignTake, boostFor, peakOf, polish, type Block } from "./take";

/** A microphone running from frame `first`, whose samples are their own frame number. */
function mic(first: number, blocks: number, size = 128): Block[] {
  return Array.from({ length: blocks }, (_, i) => {
    const frame = first + i * size;
    return { frame, data: Float32Array.from({ length: size }, (_, k) => frame + k) };
  });
}

describe("alignTake", () => {
  it("starts on the sample the first step was sung on", () => {
    // Step at 1 s + 20 ms to be heard and come back, at 1000 Hz = frame 1020.
    const out = alignTake(mic(900, 4), 1000, 1, 0.02);
    expect(out[0]).toBe(1020);
    expect(out[out.length - 1]).toBe(900 + 4 * 128 - 1);
    expect(out.length).toBe(900 + 4 * 128 - 1020);
  });

  it("moves with the latency: more of it drops more from the start", () => {
    expect(alignTake(mic(900, 4), 1000, 1, 0.05)[0]).toBe(1050);
    expect(alignTake(mic(900, 4), 1000, 1, -0.03)[0]).toBe(970);
  });

  it("a gap stays silent and what follows keeps its place", () => {
    const [a, , c] = mic(1000, 3);
    const out = alignTake([a, c], 1000, 1, 0);
    expect(out[127]).toBe(1127);
    expect(out[128]).toBe(0);
    expect(out[256]).toBe(1256);
  });

  it("a microphone that started late leaves silence first", () => {
    const out = alignTake(mic(1100, 1), 1000, 1, 0);
    expect(out[99]).toBe(0);
    expect(out[100]).toBe(1100);
  });

  it("stopped during the count-in: nothing", () => {
    expect(alignTake(mic(0, 2), 1000, 1, 0).length).toBe(0);
    expect(alignTake([], 1000, 1, 0).length).toBe(0);
  });
});

describe("level", () => {
  it("raises quiet takes up to a limit and never lowers", () => {
    expect(boostFor(0.35)).toBeCloseTo(2);
    expect(boostFor(0.01)).toBe(8);
    expect(boostFor(0.95)).toBe(1);
    expect(boostFor(SILENT_PEAK / 2)).toBe(1);
  });

  it("polish keeps the length and fades the very ends", () => {
    const out = polish(new Float32Array(1000).fill(0.35), 48000);
    expect(out.length).toBe(1000);
    expect(out[0]).toBe(0);
    expect(out[999]).toBe(0);
    expect(out[500]).toBeCloseTo(0.7);
    expect(peakOf(out)).toBeCloseTo(0.7);
    expect(polish(new Float32Array(1), 48000).length).toBe(1);
  });
});
