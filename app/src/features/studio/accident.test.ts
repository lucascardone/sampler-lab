import { describe, expect, it } from "vitest";
import { ACCIDENTS, accident } from "./accident";
import { addChannel, newSong, normalizeSong, setNotes, setStep, type Song } from "./song";
import { hash } from "../visuals/analysis";

const names = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Abierto", rim: "Aro" };
const dice = (seed: number) => {
  let i = 0;
  return () => hash(seed, i++);
};

function beat(): Song {
  let s = newSong(names);
  const p = s.currentPatternId;
  for (const i of [0, 4, 8, 12]) s = setStep(s, p, s.channels[0].id, i, 1);
  for (const i of [4, 12]) s = setStep(s, p, s.channels[1].id, i, 1);
  s = addChannel(s, { kind: "synth", preset: "pluck" }, "Pluck");
  return setNotes(s, p, s.channels[s.channels.length - 1].id, [
    { start: 0, length: 3, pitch: 60, velocity: 0.8 },
    { start: 6, length: 4, pitch: 63, velocity: 0.8 },
    { start: 12, length: 4, pitch: 67, velocity: 0.8 },
  ]);
}

describe("accident", () => {
  it("always changes the pattern, leaves a valid song and touches nothing else", () => {
    const s = beat();
    const seen = new Set<string>();
    for (let k = 0; k < 300; k++) {
      const a = accident(s, dice(k))!;
      expect(a).not.toBeNull();
      seen.add(a.what);
      expect(a.song.patterns).not.toEqual(s.patterns);
      expect(a.song.channels).toEqual(s.channels);
      expect(a.song.clips).toEqual(s.clips);
      expect(a.name).not.toBe("");
      const p = a.song.patterns[0];
      for (const row of Object.values(p.rows)) {
        expect(row.length).toBeLessThanOrEqual(p.steps);
        for (const v of row) expect(v >= 0 && v <= 1).toBe(true);
      }
      for (const n of Object.values(p.notes).flat()) {
        expect(n.start).toBeGreaterThanOrEqual(0);
        expect(n.length).toBeGreaterThanOrEqual(1);
        expect(n.start + n.length).toBeLessThanOrEqual(p.steps);
      }
      expect(normalizeSong(JSON.parse(JSON.stringify(a.song)))!.patterns[0].notes).toEqual(p.notes);
    }
    expect([...seen].sort()).toEqual([...ACCIDENTS].sort());
  });

  it("has nothing to break in an empty pattern", () => {
    expect(accident(newSong(names))).toBeNull();
  });
});
