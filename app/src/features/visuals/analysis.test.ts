import { describe, expect, it } from "vitest";
import { FlashGuard, hash, logBands, nextOf, Onset, phraseBreak } from "./analysis";
import { songListing } from "./listing";
import { newSong, setStep } from "../studio/song";
import { parseEdition } from "../../lib/edition";

describe("visuals analysis", () => {
  it("puts a low tone in the low bands", () => {
    const bytes = new Uint8Array(1024);
    bytes[3] = 255; // ~70 Hz at 48 kHz
    const b = logBands(bytes, 48000, 32);
    expect(Math.max(...b.slice(0, 8))).toBe(1);
    expect(Math.max(...b.slice(12))).toBe(0);
  });

  it("hears a jump once, not a steady sound", () => {
    const o = new Onset();
    let hits = 0;
    for (let i = 0; i < 60; i++) if (o.feed(i < 20 ? 0 : 0.8, 1 / 60)) hits++;
    expect(hits).toBeGreaterThanOrEqual(1);
    expect(hits).toBeLessThanOrEqual(2);
    for (let i = 0; i < 120; i++) o.feed(0.8, 1 / 60);
    expect(o.feed(0.8, 1 / 60)).toBe(false);
  });

  it("never flashes more than twice per second, and never in soft mode", () => {
    const g = new FlashGuard();
    let n = 0;
    for (let i = 0; i < 600; i++) if (g.allow(i / 60, false)) n++;
    expect(n).toBeLessThanOrEqual(20);
    expect(new FlashGuard().allow(0, true)).toBe(false);
  });

  it("breaks the picture only in the last bar of four", () => {
    expect(phraseBreak(0)).toBe(0);
    expect(phraseBreak(47)).toBe(0);
    expect(phraseBreak(48)).toBeGreaterThan(0);
    expect(phraseBreak(63)).toBe(1);
    expect(phraseBreak(64)).toBe(0);
  });

  it("walks the scenes in a circle and repeats its noise", () => {
    expect(nextOf(["a", "b"], "b")).toBe("a");
    expect(hash(3, 4)).toBe(hash(3, 4));
    expect(hash(3, 4)).not.toBe(hash(4, 3));
  });

  it("writes the real song as code", () => {
    let s = newSong({ kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Abierto", rim: "Aro" });
    s = setStep(s, s.currentPatternId, s.channels[0].id, 0, 1);
    const text = songListing(s).join("\n");
    expect(text).toContain("bombo");
    expect(text).toContain("x...............");
    expect(text).toContain(`bpm = ${s.bpm}`);
  });

  it("falls back to the classic look for anything unknown", () => {
    expect(parseEdition("exe")).toBe("exe");
    expect(parseEdition(null)).toBe("classic");
    expect(parseEdition("??")).toBe("classic");
  });
});
