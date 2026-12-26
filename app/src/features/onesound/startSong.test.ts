import { describe, expect, it } from "vitest";
import { startSong } from "./startSong";
import { allHits, normalizeSong } from "../studio/song";
import { planSong } from "../visuals/director";

const names = {
  drums: { kick: "Kick", snare: "Snare", clap: "Clap", hat: "Hat", openHat: "Open hat", rim: "Rim" },
  pattern: "Pattern 1",
  track: (n: number) => `Track ${n}`,
};

describe("startSong", () => {
  const { song, channelId } = startSong(names, { kind: "sample", sessionId: "a", sampleId: "b" }, "door", 57);

  it("puts their sound over a plain beat, tuned to its own note", () => {
    expect(song.title).toBe("door");
    expect(song.channels.map((c) => c.name)).toEqual(["Kick", "Clap", "Open hat", "door"]);
    expect(song.channels.find((c) => c.id === channelId)!.rootNote).toBe(57);
    const mine = allHits(song, "pattern").filter((h) => h.channelId === channelId);
    expect(mine.map((h) => h.time / (60 / 130 / 4)).map(Math.round)).toEqual([0, 6, 12, 16, 22, 28]);
    // One note only: the melody is theirs to write.
    expect(new Set(mine.map((h) => h.note))).toEqual(new Set([57]));
  });

  it("is a valid song that sounds the same as a song or as a pattern", () => {
    expect(normalizeSong(JSON.parse(JSON.stringify(song)))).toEqual(song);
    expect(planSong(song, "song").total).toBe(32);
    expect(allHits(song, "song")).toHaveLength(allHits(song, "pattern").length);
  });
});
