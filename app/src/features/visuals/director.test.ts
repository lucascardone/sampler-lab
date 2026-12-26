import { describe, expect, it } from "vitest";
import { actAt, findCalm, findDrops, planSong, restsFor, soundingHits } from "./director";
import { newSong, setStep, updateChannel } from "../studio/song";

const names = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Abierto", rim: "Aro" };

describe("director", () => {
  it("finds the kick that comes back after a bar of silence", () => {
    const kicks = Array.from({ length: 64 }, (_, i) => i % 4 === 0 && !(i >= 32 && i < 48));
    expect(findDrops(kicks)).toEqual([48]);
  });

  it("finds none in a steady loop, and falls back to every four bars", () => {
    const kicks = Array.from({ length: 64 }, (_, i) => i % 4 === 0);
    expect(findDrops(kicks)).toEqual([]);
    const plan = { total: 16, drops: [], calm: [] };
    expect(actAt(plan, 0)).toEqual({ build: 0, drop: 0, progress: 0, calm: false });
    expect(actAt(plan, 40).build).toBe(0);
    expect(actAt(plan, 60).build).toBeGreaterThan(0.7);
    expect(actAt(plan, 60).drop).toBe(0);
    expect(actAt(plan, 64)).toEqual({ build: 0, drop: 1, progress: 0, calm: false });
    expect(actAt(plan, 100).drop).toBe(0);
  });

  it("is strongest right on the drop, not before it", () => {
    const plan = { total: 64, drops: [48], calm: [] };
    expect(actAt(plan, 47.9).drop).toBe(0);
    expect(actAt(plan, 48).drop).toBe(1);
    expect(actAt(plan, 47.9).build).toBeGreaterThan(0.95);
    // Before the first drop nothing has dropped yet, even though the loop has one.
    expect(actAt(plan, 4).drop).toBe(0);
    expect(actAt(plan, 64 + 4).drop).toBeGreaterThan(0);
  });

  it("measures the way to the next drop", () => {
    expect(actAt({ total: 16, drops: [], calm: [] }, 48).progress).toBe(0.75);
    expect(actAt({ total: 64, drops: [48], calm: [] }, 24).progress).toBeCloseTo(40 / 64);
    expect(actAt({ total: 64, drops: [48], calm: [] }, 64 + 16).progress).toBeCloseTo(0.5);
  });

  it("knows a breakdown from a bar that is only waiting", () => {
    const kicks = Array.from({ length: 128 }, (_, i) => i % 4 === 0 && !(i >= 32 && i < 96));
    const calm = findCalm(kicks);
    expect(calm[31]).toBe(false);
    expect(calm[40]).toBe(true);
    expect(calm[96]).toBe(false);
    const plan = { total: 128, drops: findDrops(kicks), calm };
    expect(actAt(plan, 50).calm).toBe(true);
    // The last bar before the drop is the build.
    expect(actAt(plan, 90).calm).toBe(false);
    // One empty bar is all build: no time to calm down.
    expect(findCalm(Array.from({ length: 32 }, (_, i) => i < 16 && i % 4 === 0))).not.toContain(true);
    expect(findCalm(Array(32).fill(false))).not.toContain(true);
  });

  it("tells a gap in the beat from the end of the music", () => {
    const base = newSong(names);
    const s = setStep(base, base.currentPatternId, base.channels[0].id, 0, 1);
    expect(restsFor(s, "pattern", 2, 8)).toBe(true);
    expect(restsFor(s, "pattern", 10, 8)).toBe(false);
  });

  it("ignores what can't be heard", () => {
    let s = newSong(names);
    const [kick, snare] = s.channels;
    s = setStep(setStep(s, s.currentPatternId, kick.id, 0, 1), s.currentPatternId, snare.id, 0, 1);
    expect(soundingHits(s, "pattern", 0)).toHaveLength(2);
    expect(soundingHits(updateChannel(s, snare.id, { solo: true }), "pattern", 0).map((h) => h.channelId)).toEqual([snare.id]);
    expect(planSong(s, "pattern").total).toBe(16);
  });
});
