import { describe, expect, it } from "vitest";
import { STYLES } from "./rhythms";
import { addLayer, beatUntouched, clearPattern, firstRhythm, makeBeat, nextRhythm, patternEmpty, placeBeat, placeBeatUnder, type BeatNames } from "./starters";
import { addChannel, addClip, ALL_DRUMS, allHits, newSong, normalizeSong, setStep, type DrumNames, type Song } from "./song";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";

const drums: DrumNames = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Hi-hat abierto", rim: "Aro" };
const names: BeatNames = { drums: Object.fromEntries(ALL_DRUMS.map((d) => [d, d])) as BeatNames["drums"], pattern: "Patrón 2" };
const ids = STYLES.map((s) => s.id);
const current = (s: Song) => s.patterns.find((p) => p.id === s.currentPatternId)!;
const beat = (style: string, at = firstRhythm(style)) => makeBeat(style, at);

describe("rhythms", () => {
  it("are one or two bars, only use known signs, and have a name in both languages", () => {
    expect(STYLES).toHaveLength(21);
    expect(new Set(ids).size).toBe(21);
    for (const st of STYLES) {
      for (const r of st.rhythms)
        for (const [d, text] of Object.entries(r)) {
          expect(ALL_DRUMS).toContain(d);
          const steps = text.replace(/\s/g, "");
          expect([16, 32], `${st.id} ${d}`).toContain(steps.length);
          expect(steps).toMatch(/^[.oxXrt]+$/);
        }
      for (const lang of [es, en]) {
        const beat = lang.beat as unknown as Record<"styles" | "styleDesc", Record<string, string>> & { rhythms: Record<string, Record<string, string>> };
        expect(beat.styles[st.id], st.id).toBeTruthy();
        expect(beat.styleDesc[st.id], st.id).toBeTruthy();
        expect(Object.keys(beat.rhythms[st.id])).toHaveLength(st.rhythms.length);
      }
    }
  });
  it("start with several instruments, and going on always comes back round", () => {
    for (const id of ids) {
      expect(Object.keys(beat(id).drums).length, id).toBeGreaterThan(1);
      const seen = new Set<number>();
      for (let at = firstRhythm(id); !seen.has(at); at = nextRhythm(id, at).at) seen.add(at);
      expect(seen.size).toBe(STYLES.find((s) => s.id === id)!.rhythms.length);
    }
    expect(nextRhythm("house", 2)).toEqual({ at: 3, adds: ["hat"] });
    expect(nextRhythm("house", 6)).toEqual({ at: 7, adds: [] }); // "Sin bombo" takes away
    expect(nextRhythm("rock", 0).adds).toEqual([]);
  });
});

describe("placeBeat", () => {
  const fresh = () => newSong(drums);
  it("fills an empty song: sounds and tempo, and it survives saving", () => {
    const b = beat("house");
    const { song } = placeBeat(fresh(), b, names, null);
    expect(song.patterns).toHaveLength(1);
    expect(song.bpm).toBe(b.bpm);
    expect(allHits(song, "pattern").length).toBe(20);
    expect(song.clips[0].length).toBe(32);
    expect(normalizeSong(JSON.parse(JSON.stringify(song)))).toEqual(song);
  });
  it("trying another one replaces the beat without piling up sounds", () => {
    let r = placeBeat(fresh(), beat("lofi"), names, null);
    const count = r.song.channels.length;
    for (let i = 2; i < 8; i++) r = placeBeat(r.song, beat("cumbia", i % 6), names, r.placed);
    expect(r.song.patterns).toHaveLength(1);
    r = placeBeat(r.song, beat("lofi"), names, r.placed);
    expect(r.song.channels.length).toBe(count);
    expect(beatUntouched(r.song, r.placed)).toBe(true);
  });
  it("never overwrites something you changed: it goes to a new pattern", () => {
    const first = placeBeat(fresh(), beat("reggaeton"), names, null);
    const kick = first.song.channels[0].id;
    const edited = setStep(first.song, first.placed.patternId, kick, 1, 1);
    expect(beatUntouched(edited, first.placed)).toBe(false);
    const next = placeBeat(edited, beat("house"), names, first.placed);
    expect(next.song.patterns).toHaveLength(2);
    expect(next.song.patterns[0].rows).toEqual(current(edited).rows);
    expect(next.song.bpm).toBe(edited.bpm);
    expect(next.song.key).toBe(edited.key);
  });
  it("keeps the tempo when there's audio on the timeline", () => {
    const s = fresh();
    const withAudio = addClip({ ...s, bpm: 101 }, { kind: "audio", channelId: s.channels[0].id, trackId: s.tracks[1].id, start: 0, length: 16 });
    expect(placeBeat(withAudio, beat("lofi"), names, null).song.bpm).toBe(101);
  });
  it("a new song gets the style's drum kit; one with other music keeps its own", () => {
    const { song } = placeBeat(fresh(), beat("trap"), names, null);
    expect(song.channels.every((c) => c.sound.kind === "builtin" && c.sound.kit === "808")).toBe(true);
    const busy = setStep(song, song.currentPatternId, song.channels[0].id, 1, 1);
    const next = placeBeat(busy, beat("rock"), names, null).song;
    expect(next.channels.slice(0, 6).map((c) => c.sound)).toEqual(song.channels.slice(0, 6).map((c) => c.sound));
  });
  it("only shows the sounds that play, and nothing is lost from the song", () => {
    const { song } = placeBeat(fresh(), beat("house"), names, null);
    const p = current(song);
    expect(p.channels.map((id) => song.channels.find((c) => c.id === id)!.name)).toEqual(["Bombo", "Palmas", "Hi-hat abierto"]);
    expect(song.channels).toHaveLength(6);
  });
  it("adding to a beat you changed keeps your steps and only brings the new instrument", () => {
    const a = placeBeat(fresh(), beat("house"), names, null);
    const kick = a.song.channels[0].id;
    const mine = setStep(a.song, a.placed.patternId, kick, 1, 1);
    const { song, placed } = addLayer(mine, makeBeat("house", 3), names, a.placed);
    expect(song.patterns).toHaveLength(1);
    expect(current(song).rows[kick]).toEqual(current(mine).rows[kick]);
    const hat = song.channels.find((c) => c.sound.kind === "builtin" && c.sound.id === "hat")!.id;
    expect(current(song).rows[hat].some((v) => v > 0)).toBe(true);
    expect(beatUntouched(song, placed)).toBe(false);
  });
  it("starting from zero leaves the pattern as in a new song, even if you had changed the beat", () => {
    const was = fresh();
    const a = placeBeat(was, beat("cumbia", 4), names, null);
    const mine = setStep(a.song, a.placed.patternId, a.song.channels[0].id, 1, 1);
    for (const from of [a.song, mine]) {
      const s = clearPattern(from, a.placed.patternId, true);
      // Same thing but for the counter of ids and the mix, which is written out.
      const plain = (x: Song) => ({ ...x, nextId: 0, patterns: x.patterns.map((p) => ({ ...p, mix: {} })) });
      expect(plain(s)).toEqual(plain(was));
      expect(Object.values(current(s).mix).every((m) => m.volume === 0.8)).toBe(true);
    }
  });
  it("starting from zero doesn't touch the rest of the song", () => {
    const first = placeBeat(fresh(), beat("rock"), names, null);
    const mine = setStep(first.song, first.placed.patternId, first.song.channels[0].id, 1, 1);
    const second = placeBeat(mine, beat("house"), names, first.placed);
    const s = clearPattern(second.song, second.placed.patternId, true);
    expect(s.patterns[0]).toEqual(second.song.patterns[0]);
    expect(patternEmpty(s.patterns[1])).toBe(true);
    expect(s.bpm).toBe(mine.bpm);
  });
  it("starting a pattern made by hand from zero only takes the notes out", () => {
    const s = { ...setStep(fresh(), fresh().currentPatternId, fresh().channels[0].id, 0, 1), bpm: 97 };
    const out = clearPattern(s, s.currentPatternId, false);
    expect(patternEmpty(current(out))).toBe(true);
    expect(out.bpm).toBe(97);
    expect(current(out).channels).toEqual(current(s).channels);
  });
  it("an empty pattern is empty", () => expect(patternEmpty(current(fresh()))).toBe(true));
});

describe("placeBeatUnder", () => {
  const withSound = () => {
    const s = addChannel(newSong(drums), { kind: "synth", preset: "pluck" } as never, "Pluck");
    const id = s.channels[s.channels.length - 1].id;
    const pid = s.currentPatternId;
    const note = { id: "n1", pitch: 60, start: 4, length: 4, velocity: 1 };
    return { id, pid, song: { ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, steps: 16, notes: { [id]: [note] } } : p)) } as Song };
  };

  it("takes your notes along to the new pattern, repeated, and leaves the old one alone", () => {
    const { id, pid, song } = withSound();
    const r = placeBeatUnder(song, beat("reggaeton"), names, null);
    const p = current(r.song);
    expect(r.kept).toBe(true);
    expect(p.id).not.toBe(pid);
    expect(p.notes[id].map((n) => n.start)).toEqual([4, 20]);
    expect(p.channels).toContain(id);
    expect(r.song.patterns.find((x) => x.id === pid)).toEqual(song.patterns[0]);
  });

  it("changes the drums in place while you keep trying styles", () => {
    const { id, song } = withSound();
    const a = placeBeatUnder(song, beat("reggaeton"), names, null);
    const b = placeBeatUnder(a.song, beat("house"), names, a.placed);
    expect(b.song.patterns).toHaveLength(a.song.patterns.length);
    expect(current(b.song).notes[id].map((n) => n.start)).toEqual([4, 20]);
    expect(normalizeSong(JSON.parse(JSON.stringify(b.song)))).not.toBeNull();
  });

  it("is a plain beat when there's nothing of yours", () => {
    const r = placeBeatUnder(newSong(drums), beat("house"), names, null);
    expect(r.kept).toBe(false);
    expect(r.song).toEqual(placeBeat(newSong(drums), beat("house"), names, null).song);
  });
});
