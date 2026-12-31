import { describe, expect, it } from "vitest";
import { warmth, waveHarmonics } from "./synth";
import { REVERB_LENGTH, reverbChannels } from "./mixer";

describe("synth voices", () => {
  it("a voice that starts later in its cycle keeps the same harmonics", () => {
    const loud = (w: ReturnType<typeof waveHarmonics>, k: number) => Math.hypot(w.real[k], w.imag[k]);
    const [a, b] = [waveHarmonics("saw", 0, 64), waveHarmonics("saw", 0.37, 64)];
    for (let k = 1; k < 64; k++) expect(loud(b, k)).toBeCloseTo(loud(a, k), 6);
    expect(b.real[1]).not.toBeCloseTo(a.real[1], 2);
    expect(loud(waveHarmonics("square", 0.2, 64), 2)).toBe(0);
  });

  it("warmth keeps silence silent and never goes over 1", () => {
    for (const amount of [0.8, 1.8]) {
      const c = warmth(amount);
      expect(c[1024]).toBeCloseTo(0, 6);
      expect(Math.max(...c)).toBeGreaterThan(0.7);
      expect(Math.max(...c.map(Math.abs))).toBeCloseTo(1, 5);
      expect(c.every((v, i) => i === 0 || v > c[i - 1])).toBe(true);
    }
  });
});

describe("reverb", () => {
  it("dies away, ends in silence and is different on each side", () => {
    for (const seconds of Object.values(REVERB_LENGTH)) {
      const [l, r] = reverbChannels(48000, seconds);
      const level = (x: Float32Array, from: number, to: number) => Math.sqrt(x.slice(from * x.length, to * x.length).reduce((a, v) => a + v * v, 0) / (x.length * (to - from)));
      expect(level(l, 0.8, 0.9)).toBeLessThan(level(l, 0.05, 0.15) * 0.05);
      expect(Math.abs(l[l.length - 1])).toBeLessThan(1e-4);
      let dot = 0;
      for (let i = 0; i < l.length; i++) dot += l[i] * r[i];
      expect(Math.abs(dot) / (level(l, 0, 1) * level(r, 0, 1) * l.length)).toBeLessThan(0.3);
    }
  });
});
