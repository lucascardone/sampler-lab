import { describe, expect, it } from "vitest";
import { synthClick, synthDrum } from "./drums";
import { ALL_DRUMS, DRUM_KITS, type BuiltinDrum, type DrumKit } from "./song";

const EVERY = ALL_DRUMS.flatMap((id) => [undefined, ...DRUM_KITS].map((kit) => [id, kit] as const));

const SR = 48000;
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** Zero crossings per second: a rough "brightness" measure. */
const zcr = (x: Float32Array) => {
  let n = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 !== x[i] < 0) n++;
  return (n * SR) / x.length;
};

/** Seconds until it stays 30 dB under its loudest point. */
const ring = (x: Float32Array) => {
  const floor = peak(x) * 0.0316;
  let i = x.length - 1;
  while (i > 0 && Math.abs(x[i]) < floor) i--;
  return i / SR;
};

describe("built-in drums", () => {
  it.each(EVERY)("%s (%s) is audible, never clips and ends in silence", (id, kit) => {
    const sides = synthDrum(id, SR, kit);
    expect([1, 2]).toContain(sides.length);
    // Louder side; a stereo sound is 3 dB lower because the pan doesn't take them off.
    const top = Math.max(...sides.map(peak)) * (sides.length > 1 ? Math.SQRT2 : 1);
    expect(top).toBeGreaterThan(0.4);
    expect(top).toBeLessThanOrEqual(0.9 + 1e-6);
    for (const x of sides) {
      expect(x.length).toBeGreaterThan(SR * 0.05);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
      expect(x.every(Number.isFinite)).toBe(true);
    }
  });

  it("is deterministic (playback == export)", () => {
    const same = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((v, i) => v === b[i]);
    for (const [id, kit] of EVERY) {
      const [a, b] = [synthDrum(id, SR, kit), synthDrum(id, SR, kit)];
      expect(a.every((x, i) => same(x, b[i])), `${id} ${kit}`).toBe(true);
    }
  });

  it("sounds like what it is: kick is low, hats are bright, open hat is longer", () => {
    const left = (id: BuiltinDrum, kit?: DrumKit) => synthDrum(id, SR, kit)[0];
    for (const kit of [undefined, ...DRUM_KITS]) {
      expect(zcr(left("kick", kit)), kit).toBeLessThan(500);
      expect(zcr(left("hat", kit)), kit).toBeGreaterThan(5000);
      expect(ring(left("openHat", kit)), kit).toBeGreaterThan(ring(left("hat", kit)) * 3);
    }
    expect(ring(left("kick", "808"))).toBeGreaterThan(ring(left("kick", "909")) * 1.5);
    expect(zcr(left("congaHigh"))).toBeGreaterThan(zcr(left("congaLow")));
  });

  it("wide sounds don't cancel out in mono, and the low end stays in the middle", () => {
    for (const [id, kit] of EVERY) {
      const [l, r = l] = synthDrum(id, SR, kit);
      const energy = (f: (i: number) => number) => l.reduce((a, _, i) => a + f(i) ** 2, 0);
      const mid = energy((i) => (l[i] + r[i]) / 2);
      const side = energy((i) => (l[i] - r[i]) / 2);
      expect(side / mid, `${id} ${kit}`).toBeLessThan(id === "kick" || id === "tom" ? 0.05 : 0.5);
    }
  });

  it("works at 44.1 kHz too", () => {
    expect(synthDrum("kick", 44100)[0].length).toBe(26460);
  });

  it("metronome accent is higher", () => {
    expect(zcr(synthClick(SR, true))).toBeGreaterThan(zcr(synthClick(SR, false)));
  });
});
