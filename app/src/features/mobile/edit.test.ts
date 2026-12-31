import { describe, expect, it } from "vitest";
import { newSong, type Note, type Song } from "../studio/song";
import { barsToShow, nudgeNote, placePattern, playedNote, putNotes, repeatClip, rollRows } from "./edit";

const drums = { kick: "a", snare: "b", clap: "c", hat: "d", openHat: "e", rim: "f" };
const note = (start: number, pitch: number, length = 1): Note => ({ start, length, pitch, velocity: 1 });

describe("phone notes", () => {
  it("shows the scale's rows, plus any note outside it", () => {
    const rows = rollRows([note(0, 61), note(0, 90)], 0, "major", true);
    expect(rows[0]).toBe(90);
    expect(rows).toContain(61);
    expect(rows).not.toContain(63);
    expect(rows[rows.length - 1]).toBe(36);
    expect(rollRows([], 0, "major", false)).toHaveLength(49);
  });

  it("adds a chord without doubling the notes already there", () => {
    const out = putNotes([note(0, 60, 4), note(4, 60)], [note(0, 60, 2), note(0, 64, 2)]);
    expect(out).toEqual([note(4, 60), note(0, 60, 2), note(0, 64, 2)]);
  });

  it("keeps a moved or longer note inside the pattern", () => {
    expect(nudgeNote([note(15, 60)], 0, { start: 1 }, 16)[0].start).toBe(15);
    expect(nudgeNote([note(14, 60, 2)], 0, { length: 2 }, 16)[0]).toEqual(note(12, 60, 4));
    expect(nudgeNote([note(3, 60)], 0, { length: -1 }, 16)[0].length).toBe(1);
  });

  it("writes what you played on the grid, also across the loop", () => {
    expect(playedNote(3.8, 6.1, 16)).toEqual({ start: 4, length: 2 });
    expect(playedNote(15.7, 1, 16)).toEqual({ start: 0, length: 1 });
    expect(playedNote(14, 3, 16)).toEqual({ start: 14, length: 2 });
    expect(playedNote(2, null, 16)).toEqual({ start: 2, length: 1 });
  });
});

describe("phone timeline", () => {
  const empty = (): Song => {
    const s = newSong(drums);
    return { ...s, clips: [] };
  };

  it("places a pattern, never on top of another", () => {
    let s = empty();
    const [p, tr] = [{ ...s.patterns[0], steps: 32 }, s.tracks[0].id];
    s = placePattern(s, p, tr, 16);
    expect(placePattern(s, p, tr, 32)).toBe(s);
    s = placePattern(s, p, tr, 0);
    expect(s.clips.map((c) => [c.start, c.length])).toEqual([[16, 32], [0, 16]]);
  });

  it("repeats a clip in the next gap where it fits", () => {
    let s = empty();
    const [p, tr] = [s.patterns[0], s.tracks[0].id];
    for (const at of [0, 16, 48]) s = placePattern(s, p, tr, at);
    s = repeatClip(s, s.clips[0].id);
    expect(s.clips[3].start).toBe(32);
    s = repeatClip(s, s.clips[0].id);
    expect(s.clips[4].start).toBe(64);
    expect(new Set(s.clips.map((c) => c.id)).size).toBe(5);
    expect(barsToShow(s)).toBe(16);
  });
});
