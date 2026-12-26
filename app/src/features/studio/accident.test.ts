import { describe, expect, it } from "vitest";
import { ACCIDENTS, breakAudio, nextAccident, victim } from "./accident";
import { addChannel, newSong, normalizeSong, updateChannel } from "./song";

const RATE = 8000;
const names = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Abierto", rim: "Aro" };
const loud = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const energy = (a: Float32Array) => a.reduce((s, v) => s + v * v, 0);

/** Five very different sounds: a tone, noise, a chord, a long one that swells and a click. */
const sounds: Record<string, Float32Array> = {
  tone: Float32Array.from({ length: RATE }, (_, i) => Math.sin(i * 0.3) * Math.exp(-i / 3000)),
  noise: Float32Array.from({ length: RATE / 2 }, (_, i) => Math.sin(i * i * 12.9898) * 0.8),
  chord: Float32Array.from({ length: RATE }, (_, i) => (Math.sin(i * 0.2) + Math.sin(i * 0.25) + Math.sin(i * 0.3)) / 3),
  long: Float32Array.from({ length: RATE * 2 }, (_, i) => Math.sin(i * 0.2) * Math.min(1, i / 4000)),
  click: Float32Array.from({ length: 200 }, (_, i) => Math.exp(-i / 30)),
};

describe("breakAudio", () => {
  for (const [name, src] of Object.entries(sounds))
    it(`changes a ${name}, keeps it audible and never louder`, () => {
      const before = src.slice();
      for (const what of ACCIDENTS) {
        const out = breakAudio(src, RATE, what);
        expect(out.every(Number.isFinite)).toBe(true);
        expect(Array.from(out)).not.toEqual(Array.from(src));
        expect(loud(out)).toBeLessThanOrEqual(loud(src) + 1e-6);
        // Heard inside one short note, not after it.
        const held = out.subarray(0, Math.round(0.7 * RATE));
        expect(energy(held)).toBeGreaterThan(energy(src.subarray(0, held.length)) * 0.1);
      }
      expect(src).toEqual(before);
    });

  it("survives a sound of a single sample", () => {
    for (const what of ACCIDENTS) expect(breakAudio(Float32Array.of(0.5), RATE, what).every(Number.isFinite)).toBe(true);
  });
});

describe("who and what", () => {
  const s = addChannel(newSong(names), { kind: "synth", preset: "pluck" }, "Pluck");
  const mine = s.channels[s.channels.length - 1];

  it("happens to your sound, not to the app's drums", () => {
    expect(victim(s, [null, undefined])?.id).toBe(mine.id);
    expect(victim(s, [null, s.channels[0].id])?.id).toBe(s.channels[0].id);
    expect(victim(newSong(names), [])?.name).toBe("Bombo");
  });

  it("never repeats the same accident", () => {
    for (const now of ACCIDENTS) for (const d of [0, 0.4, 0.999]) expect(nextAccident(now, () => d)).not.toBe(now);
  });

  it("is saved with the song, and a made-up one is ignored", () => {
    const load = (accident: unknown) => normalizeSong(JSON.parse(JSON.stringify(updateChannel(s, mine.id, { accident: accident as never }))))!.channels.find((c) => c.id === mine.id)!;
    expect(load("tape").accident).toBe("tape");
    expect(load("explode").accident ?? null).toBeNull();
    expect(load(null).accident ?? null).toBeNull();
  });
});
