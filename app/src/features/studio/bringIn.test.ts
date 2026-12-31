import { describe, expect, it } from "vitest";
import { backingFor, crossesRepeat, freeName, placeAudio, placeMidi, placeStems, placeVoice, type MidiNames } from "./bringIn";
import { drumFor, presetFor, readMidi, type MidiSong } from "./smfImport";
import { songToMidi } from "./smf";
import { addChannel, addClip, addLoop, allHits, newSong, normalizeSong, setNotes, setStep, type BuiltinDrum, type Clip, type DrumNames, type Song } from "./song";

const drums: DrumNames & Record<BuiltinDrum, string> = { ride: "Ride", shaker: "Shaker", tom: "Tom", congaLow: "Conga grave", congaHigh: "Conga aguda", cowbell: "Cencerro", kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Hi-hat abierto", rim: "Aro" };
const names: MidiNames = { track: "MIDI", pattern: (n) => `Tema ${n}`, part: (n) => `Parte ${n}`, drums };
const part = (name: string, seconds: number) => ({ sound: { kind: "pack" as const, packId: "p", itemId: name }, name, seconds });
const audio = (s: Song) => s.clips.filter((c): c is Extract<Clip, { kind: "audio" }> => c.kind === "audio");
/** What a song plays, comparable between songs with different ids. */
const heard = (s: Song) =>
  allHits(s, "song")
    .map((h) => {
      const c = s.channels.find((x) => x.id === h.channelId)!;
      return [Math.round(h.time * 1000), c.sound.kind === "builtin" ? c.sound.id : `${h.note}x${h.length}`, h.velocity.toFixed(1)].join(" ");
    })
    .sort();
/** Loading a song from disk must not change anything. */
const survives = (s: Song) => expect(normalizeSong(JSON.parse(JSON.stringify(s)))).toEqual(s);

describe("stems", () => {
  it("each file gets its own sound and track, all from bar 1", () => {
    const base = newSong(drums);
    const s = placeStems(base, [part("Voz", 10), part("Bajo", 12.01)], 90);
    expect(s.bpm).toBe(90);
    expect(s.tracks.slice(-2).map((t) => t.name)).toEqual(["Voz", "Bajo"]);
    const clips = audio(s);
    expect(clips.map((c) => c.start)).toEqual([0, 0]);
    expect(new Set(clips.map((c) => c.trackId)).size).toBe(2);
    // 90 BPM: a 16th lasts 1/6 s. Rounded up, so the end is never cut.
    expect(clips.map((c) => c.length)).toEqual([60, 73]);
    // Never stretched, and in no pattern.
    for (const c of clips) {
      expect(s.channels.find((x) => x.id === c.channelId)!.warp.on).toBe(false);
      expect(s.patterns.some((p) => p.channels.includes(c.channelId))).toBe(false);
    }
    expect(s.clips[0]).toEqual(base.clips[0]);
    survives(s);
  });

  it("keeps the tempo when none is given", () => {
    expect(placeStems(newSong(drums), [part("a", 1)], null).bpm).toBe(120);
  });
});

describe("voice", () => {
  it("a barely started song goes round under the voice, and stays that long", () => {
    const base = newSong(drums); // one pattern, one bar
    const b = backingFor(base);
    expect(b.patternId).toBe(base.currentPatternId);
    expect(b.song.clips).toHaveLength(1);
    expect(b.song.clips[0].length).toBeGreaterThan(10_000);
    // 120 BPM: a bar is 2 s. From bar 2, 5 s of voice reach into bar 4.
    const s = placeVoice(base, part("Voz 1", 5), 16);
    expect(s.clips[0].length).toBe(64);
    expect(audio(s)[0]).toMatchObject({ start: 16, length: 40 });
    survives(s);
  });

  it("with nothing on the timeline, the pattern you heard is placed too", () => {
    const base = { ...newSong(drums), clips: [] };
    expect(backingFor(base).song.clips[0]).toMatchObject({ kind: "pattern", start: 0 });
    const s = placeVoice(base, part("Voz 1", 3), 0);
    expect(s.clips.find((c) => c.kind === "pattern")).toMatchObject({ start: 0, length: 32 });
    const bare = { ...base, tracks: [] };
    const t = backingFor(bare).song;
    expect(t.tracks.map((x) => x.id)).toContain(t.clips[0].trackId);
    survives(placeVoice(bare, part("Voz 1", 3), 0));
  });

  it("an arranged song plays as it is, without its repeats", () => {
    let base = newSong(drums);
    base = addClip(base, { kind: "pattern", patternId: base.currentPatternId, trackId: base.tracks[1].id, start: 16, length: 32 });
    expect(backingFor(base)).toMatchObject({ patternId: null, skipsRepeats: false });
    const looped = addLoop(base, 0, 16, 4);
    expect(backingFor(looped)).toMatchObject({ patternId: null, skipsRepeats: true });
    expect(backingFor(looped).song.loops).toEqual([]);
    const s = placeVoice(looped, part("Voz 1", 9), 16);
    expect(s.clips.slice(0, 2)).toEqual(looped.clips);
    expect(s.loops).toEqual(looped.loops);
    expect(crossesRepeat(looped, 0, 1)).toBe(true);
    expect(crossesRepeat(looped, 16, 9)).toBe(false);
  });

  it("names takes with the first free number", () => {
    const label = (n: number) => `Voz ${n}`;
    const s = placeAudio(newSong(drums), part("Voz 1", 1));
    expect(freeName(newSong(drums), label)).toBe("Voz 1");
    expect(freeName(s, label)).toBe("Voz 2");
  });
});

/** A MIDI file from raw track bytes. */
function file(tracks: number[][], division = 96, format = 1) {
  const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, format, 0, tracks.length, division >> 8, division & 255];
  return new Uint8Array([...head, ...tracks.flatMap((t) => [0x4d, 0x54, 0x72, 0x6b, ...u32(t.length), ...t])]);
}
const read = (b: Uint8Array) => {
  const m = readMidi(b);
  if (typeof m === "string") throw new Error(m);
  return m as MidiSong;
};

describe("MIDI import", () => {
  it("comes back the same as it was exported", () => {
    let s = newSong(drums);
    const p = s.currentPatternId;
    for (const i of [0, 4, 8, 12]) s = setStep(s, p, s.channels[0].id, i, 1);
    for (const i of [4, 12]) s = setStep(s, p, s.channels[1].id, i, 0.5);
    s = addChannel(s, { kind: "synth", preset: "pad" }, "Colchón");
    s = setNotes(s, p, s.channels[s.channels.length - 1].id, [
      { start: 0, length: 8, pitch: 57, velocity: 0.8 },
      { start: 0, length: 8, pitch: 64, velocity: 0.8 },
      { start: 8, length: 8, pitch: 60, velocity: 0.8 },
    ]);
    s = { ...s, bpm: 95 };
    const midi = read(songToMidi(s, "song"));
    expect(midi).toMatchObject({ bpm: 95, tempoChanges: false, meter: null, moved: 0, bends: false, count: 9 });
    const got = placeMidi({ ...newSong(drums), clips: [] }, midi, names, true);
    expect(got.bpm).toBe(95);
    expect(heard(got)).toEqual(heard(s));
    // Drums went to the kit the song already had.
    expect(got.channels.filter((c) => c.sound.kind === "builtin")).toHaveLength(6);
    expect(got.channels[got.channels.length - 1].name).toBe("Colchón");
    survives(got);
  });

  it("a curved (MPE) part is one instrument again", () => {
    let s = newSong(drums);
    s = addChannel(s, { kind: "synth", preset: "lead" }, "Lead");
    s = setNotes(s, s.currentPatternId, s.channels[6].id, [
      { start: 0, length: 4, pitch: 60, velocity: 0.8, bend: { points: [{ t: 0, v: 0 }, { t: 1, v: 2 }] } as never },
      { start: 4, length: 4, pitch: 62, velocity: 0.8 },
    ]);
    const midi = read(songToMidi(s, "song"));
    expect(midi.parts).toHaveLength(1);
    expect(midi.count).toBe(2);
  });

  it("splits long songs into patterns, shares equal ones and skips silence", () => {
    // 8 bars with a note at the start, the same again, 8 silent bars, then one long note.
    const bar8 = 128;
    const midi: MidiSong = {
      bpm: null, tempoChanges: false, meter: null, count: 3, moved: 0, bends: false, steps: bar8 * 4 + 16,
      parts: [
        {
          drums: false, name: "", preset: "keys",
          notes: [
            { start: 0, length: 4, pitch: 60, velocity: 1 },
            { start: bar8, length: 4, pitch: 60, velocity: 1 },
            { start: bar8 * 4 - 16, length: 32, pitch: 48, velocity: 1 },
          ],
        },
      ],
    };
    const base = { ...newSong(drums), clips: [] };
    const s = placeMidi(base, midi, names, true);
    expect(s.bpm).toBe(120);
    expect(s.clips.map((c) => [c.start, c.length])).toEqual([[0, 128], [128, 128], [384, 128], [512, 16]]);
    expect((s.clips[0] as { patternId: string }).patternId).toBe((s.clips[1] as { patternId: string }).patternId);
    expect(s.patterns.map((p) => p.name)).toEqual(["Patrón 1", "Tema 1", "Tema 2", "Tema 3"]);
    expect(s.patterns.every((p) => p.steps <= 128)).toBe(true);
    expect(s.channels[s.channels.length - 1].name).toBe("Parte 1");
    survives(s);
  });

  it("reads running status, note-on 0 as release, and rounds to the grid (saying so)", () => {
    // Tempo 100, 3/4, then notes at tick 0 and 10 (off the 24-tick grid), released with velocity 0.
    const us = 600_000;
    const track = [
      0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255,
      0, 0xff, 0x58, 4, 3, 2, 24, 8,
      0, 0xc2, 33,
      0, 0x92, 40, 127, 10, 43, 64, 38, 40, 0, 0, 43, 0,
      0, 0xff, 0x2f, 0,
    ];
    const m = read(file([track], 96, 0));
    expect(m).toMatchObject({ bpm: 100, meter: "3/4", count: 2, moved: 1 });
    expect(m.parts[0]).toMatchObject({ drums: false, preset: "bass" });
    expect((m.parts[0] as { notes: unknown[] }).notes).toMatchObject([
      { start: 0, length: 2, pitch: 40 },
      { start: 0, length: 2, pitch: 43 },
    ]);
  });

  it("says why a file can't be used", () => {
    expect(readMidi(new Uint8Array([1, 2, 3]))).toBe("notMidi");
    expect(readMidi(file([[0, 0xff, 0x2f, 0]], 0xe728))).toBe("timecode");
    expect(readMidi(file([[0, 0xff, 0x2f, 0]]))).toBe("empty");
  });

  it("survives any damaged file", () => {
    let s = newSong(drums);
    s = setStep(s, s.currentPatternId, s.channels[0].id, 0, 1);
    const good = songToMidi(s, "song");
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 2000; i++) {
      const bad = good.slice(0, rnd(3) ? good.length : rnd(good.length));
      for (let k = 0; k < 3 && bad.length; k++) bad[rnd(bad.length)] = rnd(256);
      const m = readMidi(bad);
      if (typeof m !== "string") expect(Number.isFinite(m.steps)).toBe(true);
    }
  });

  it("maps every GM sound to something the app has", () => {
    expect([35, 36, 38, 37, 39, 42, 46].map(drumFor)).toEqual(["kick", "kick", "snare", "rim", "clap", "hat", "openHat"]);
    expect([0, 27, 33, 48, 56, 81, 89].map(presetFor)).toEqual(["keys", "pluck", "bass", "pad", "lead", "lead", "pad"]);
  });
});
