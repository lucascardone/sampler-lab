// Bar clipboard of the step grid: copy one bar of every sound, paste it, repeat it, clear it.
import { describe, expect, it } from "vitest";
import {
  barEmpty,
  copyBar,
  emptyBar,
  newSong,
  pasteBar,
  repeatBar,
  setNotes,
  setPatternLength,
  setStep,
  stepVelocity,
  channelNotes,
  type DrumNames,
  type Song,
} from "./song";

const names: DrumNames = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Hi-hat abierto", rim: "Aro" };

/** A 2-bar song: kick on 0 and 4, a note channel with one note per bar. */
function song(): { s: Song; pid: string; kick: string; keys: string } {
  let s = newSong(names);
  const pid = s.currentPatternId;
  s = setPatternLength(s, pid, 32);
  const kick = s.channels[0].id;
  const keys = s.channels[1].id;
  s = setStep(s, pid, kick, 0, 1);
  s = setStep(s, pid, kick, 4, 0.7);
  s = setNotes(s, pid, keys, [
    { start: 2, length: 20, pitch: 60, velocity: 1 },
    { start: 18, length: 2, pitch: 64, velocity: 1 },
  ]);
  return { s, pid, kick, keys };
}
const pat = (s: Song, id: string) => s.patterns.find((p) => p.id === id)!;
const row = (s: Song, pid: string, ch: string) => Array.from({ length: pat(s, pid).steps }, (_, i) => stepVelocity(pat(s, pid), ch, i));

describe("bar clipboard", () => {
  it("copies steps and notes cut at the bar end", () => {
    const { s, pid, kick, keys } = song();
    const c = copyBar(pat(s, pid), 0);
    expect(c.rows[kick].slice(0, 5)).toEqual([1, 0, 0, 0, 0.7]);
    expect(c.notes[keys]).toEqual([{ start: 2, length: 14, pitch: 60, velocity: 1 }]);
    expect(copyBar(pat(s, pid), 1).notes[keys]).toEqual([{ start: 2, length: 2, pitch: 64, velocity: 1 }]);
  });

  it("pastes a bar over another, replacing what was there", () => {
    const { s, pid, kick, keys } = song();
    const out = pasteBar(s, pid, 1, copyBar(pat(s, pid), 0));
    expect(row(out, pid, kick).slice(16, 21)).toEqual([1, 0, 0, 0, 0.7]);
    // The long note of bar 1 is cut where bar 2 starts; bar 2 gets the copy.
    expect(channelNotes(pat(out, pid), keys)).toEqual([
      { start: 2, length: 14, pitch: 60, velocity: 1 },
      { start: 18, length: 14, pitch: 60, velocity: 1 },
    ]);
  });

  it("turns pasted steps into notes for a piano-roll sound", () => {
    const { s, pid, kick, keys } = song();
    const clip = { rows: { [keys]: [1, 0, 0, 0, 0.5, ...Array(11).fill(0)] }, notes: {} };
    const out = pasteBar(s, pid, 1, clip);
    const root = s.channels.find((c) => c.id === keys)!.rootNote;
    expect(channelNotes(pat(out, pid), keys).slice(1)).toEqual([
      { start: 16, length: 1, pitch: root, velocity: 1 },
      { start: 20, length: 1, pitch: root, velocity: 0.5 },
    ]);
    expect(row(out, pid, kick)[0]).toBe(1);
  });

  it("repeats one bar over the whole pattern and clears a bar", () => {
    const { s, pid, kick } = song();
    const rep = repeatBar(s, pid, 0);
    expect(row(rep, pid, kick)[16]).toBe(1);
    const cleared = pasteBar(rep, pid, 0, emptyBar(pat(rep, pid)));
    expect(barEmpty(copyBar(pat(cleared, pid), 0))).toBe(true);
    expect(barEmpty(copyBar(pat(cleared, pid), 1))).toBe(false);
  });

  it("ignores bars outside the pattern", () => {
    const { s, pid } = song();
    expect(pasteBar(s, pid, 2, copyBar(pat(s, pid), 0))).toBe(s);
  });
});
