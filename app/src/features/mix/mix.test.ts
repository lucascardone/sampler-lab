import { describe, expect, it } from "vitest";
import {
  addTrack,
  alignedOffset,
  autoOutTime,
  beatPhase,
  gridOf,
  loopWindow,
  mixTempo,
  moveTrack,
  newMix,
  nextGridTime,
  normalizeMix,
  removeTrack,
  setTransition,
  startPlan,
  stretchFactor,
  stretchLevel,
  stretchPercent,
  transitionOf,
  updateTrack,
} from "./mix";
import { suggestOrder, suggestTransition, nextTrackIndex } from "./autoMix";
import { camelot, keyCompat } from "./harmony";
import { at, crossfadeGains, transitionCurves } from "./transitions";
import { TRANSITION_STYLES } from "./mix";

describe("normalizeMix", () => {
  it("gives a valid empty mix for anything", () => {
    for (const raw of [null, 3, "x", {}, { tracks: "no" }]) {
      const m = normalizeMix(raw);
      expect(m.tracks).toEqual([]);
      expect(m.pads).toHaveLength(8);
      expect(m.quantize).toBe("beat");
    }
  });

  it("keeps good tracks, drops broken ones, clamps values and fixes ids", () => {
    const m = normalizeMix({
      bpm: 999,
      tracks: [
        { id: "t3", path: "C:/a.mp3", name: "A", bpm: 128.4, beatOffset: 0.2, key: { tonic: 14, minor: true }, gain: 9, analyzed: true },
        { id: "t3", path: "C:/dup.mp3" },
        { path: 5 },
        { id: "t7", path: "C:/b.wav", sync: false },
      ],
      transitions: { t3: { bars: 16, style: "echo" }, t7: { bars: 3, style: "nope" }, ghost: { bars: 8, style: "fade" } },
      pads: [{ kind: "file", path: "C:/kick.wav", name: "Bombo" }, { kind: "weird" }],
      nextId: 2,
    });
    expect(m.bpm).toBe(250);
    expect(m.tracks.map((t) => t.id)).toEqual(["t3", "t7"]);
    expect(m.tracks[0].key).toEqual({ tonic: 2, minor: true });
    expect(m.tracks[0].gain).toBe(2);
    expect(m.tracks[1]).toMatchObject({ name: "b.wav", sync: false, bpm: null, analyzed: false });
    expect(m.transitions).toEqual({ t3: { bars: 16, style: "echo" }, t7: { bars: 8, style: "bassSwap" } });
    expect(m.pads[0]).toEqual({ kind: "file", path: "C:/kick.wav", name: "Bombo" });
    expect(m.pads[1]).toBeNull();
    expect(m.nextId).toBe(8); // never reuses an existing id
  });

  it("round-trips a saved mix", () => {
    let m = newMix();
    [m] = addTrack(m, "C:/a.mp3", "A");
    m = setTransition(m, m.tracks[0].id, { bars: 4 });
    expect(normalizeMix(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });
});

describe("edits", () => {
  it("add, move, update, remove", () => {
    let m = newMix();
    let a: string, b: string, c: string;
    [m, a] = addTrack(m, "a", "A");
    [m, b] = addTrack(m, "b", "B");
    [m, c] = addTrack(m, "c", "C");
    m = moveTrack(m, c, -5);
    expect(m.tracks.map((t) => t.id)).toEqual([c, a, b]);
    m = updateTrack(m, a, { bpm: 120 });
    expect(mixTempo(m)).toBe(120);
    m = setTransition(m, a, { style: "cut" });
    m = removeTrack(m, a);
    expect(m.tracks.map((t) => t.id)).toEqual([c, b]);
    expect(m.transitions[a]).toBeUndefined();
    expect(transitionOf(m, b)).toEqual({ bars: 8, style: "bassSwap" });
  });
});

describe("tempo and grid", () => {
  it("stretch factor and warnings", () => {
    expect(stretchFactor({ bpm: 140, sync: true }, 128)).toBeCloseTo(140 / 128);
    expect(stretchFactor({ bpm: 140, sync: false }, 128)).toBe(1);
    expect(stretchFactor({ bpm: null, sync: true }, 128)).toBe(1);
    expect(stretchPercent({ bpm: 120, sync: true }, 126)).toBe(5);
    expect(stretchLevel(5)).toBe("ok");
    expect(stretchLevel(-12)).toBe("noticeable");
    expect(stretchLevel(35)).toBe("bad");
  });

  it("grid scales with the stretch", () => {
    const g = gridOf({ bpm: 120, beatOffset: 0.4 }, 1.1)!;
    expect(g.beat).toBeCloseTo(0.55);
    expect(g.offset).toBeCloseTo(0.44);
    expect(beatPhase(g, 0.44 + 0.55 * 6)).toBeCloseTo(6);
  });

  it("aligned offset lands on the same bar phase, nearest to the cue", () => {
    const g = { offset: 0.3, beat: 0.5 };
    // Other deck is 2.25 beats into a bar; our cue is at 10 s.
    const o = alignedOffset(g, 6.25, 10);
    const ph = beatPhase(g, o);
    expect(((ph % 4) + 4) % 4).toBeCloseTo(2.25);
    expect(Math.abs(o - 10)).toBeLessThanOrEqual(1); // within half a bar (2 beats × 0.5 s)
    // From the very start: the candidate may be negative → start later at 0.
    const o0 = alignedOffset(g, 3.5, 0);
    const plan = startPlan(o0);
    if (o0 < 0) expect(plan).toEqual({ delay: -o0, offset: 0 });
    else expect(plan.delay).toBe(0);
  });

  it("next grid time and loop windows", () => {
    expect(nextGridTime(1, 0.5, 2.1)).toBeCloseTo(2.5);
    expect(nextGridTime(1, 0.5, 2.5)).toBeCloseTo(2.5);
    expect(nextGridTime(1, 0, 3)).toBe(3);
    const g = { offset: 0.25, beat: 0.5 }; // bar = 2 s
    expect(loopWindow(g, 5.1, 1)).toEqual({ start: 4.25, end: 6.25 });
    expect(loopWindow(g, 5.1, 4)).toEqual({ start: 0.25, end: 8.25 });
  });

  it("auto out time leaves room for the transition", () => {
    const g = { offset: 0.5, beat: 0.5 }; // bar = 2 s
    // 181 s: last full bar starts at 180.5 → minus 8 bars = 164.5
    expect(autoOutTime(181, g, 8)).toBeCloseTo(164.5);
    expect(autoOutTime(10, null, 8)).toBe(5);
  });
});

describe("transitions", () => {
  it("every style starts on the outgoing deck and ends on the incoming one", () => {
    for (const s of TRANSITION_STYLES) {
      const c = transitionCurves(s, 8);
      expect(c.xf[0], s).toBe(0);
      expect(c.xf[c.xf.length - 1], s).toBe(1);
      expect(c.inLow[c.inLow.length - 1], s).toBe(1);
      expect(c.inFilter[c.inFilter.length - 1], s).toBeCloseTo(0);
      expect(c.outLoop[c.outLoop.length - 1], s).toBe(0);
      for (const k of Object.keys(c) as (keyof typeof c)[]) {
        for (const v of c[k]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it("curves have no jumps except the deliberate ones", () => {
    for (const s of ["fade", "bassSwap", "filter"] as const) {
      const c = transitionCurves(s, 8, 256);
      for (let i = 1; i < c.xf.length; i++) expect(Math.abs(c.xf[i] - c.xf[i - 1]), s).toBeLessThan(0.05);
    }
  });

  it("bass swap never has both basses at full, nor neither", () => {
    const c = transitionCurves("bassSwap", 8, 200);
    for (let i = 0; i < c.outLow.length; i++) expect(c.outLow[i] + c.inLow[i]).toBeCloseTo(1);
  });

  it("loop halves its length each quarter", () => {
    const c = transitionCurves("loop", 8, 8);
    expect(c.outLoop.slice(0, 8)).toEqual([4, 4, 2, 2, 1, 1, 0.5, 0.5]);
  });

  it("equal-power crossfade and interpolation", () => {
    for (const x of [0, 0.2, 0.5, 0.9, 1]) {
      const [a, b] = crossfadeGains(x);
      expect(a * a + b * b).toBeCloseTo(1);
    }
    expect(at([0, 1], 0.25)).toBeCloseTo(0.25);
    expect(at([0, 10, 20], 0.75)).toBeCloseTo(15);
  });
});

describe("keys", () => {
  it("camelot numbers", () => {
    expect(camelot({ tonic: 0, minor: false })).toEqual({ n: 8, minor: false }); // C = 8B
    expect(camelot({ tonic: 9, minor: true })).toEqual({ n: 8, minor: true }); // Am = 8A
    expect(camelot({ tonic: 7, minor: false })).toEqual({ n: 9, minor: false }); // G = 9B
    expect(camelot({ tonic: 5, minor: false })).toEqual({ n: 7, minor: false }); // F = 7B
  });

  it("compatibility", () => {
    const C = { tonic: 0, minor: false };
    expect(keyCompat(C, C)).toBe("good");
    expect(keyCompat(C, { tonic: 9, minor: true })).toBe("good"); // relative
    expect(keyCompat(C, { tonic: 7, minor: false })).toBe("good"); // fifth
    expect(keyCompat(C, { tonic: 2, minor: false })).toBe("ok"); // two steps
    expect(keyCompat(C, { tonic: 6, minor: false })).toBe("clash"); // tritone
    expect(keyCompat(C, null)).toBeNull();
  });
});

describe("autopilot", () => {
  const t = (id: string, bpm: number | null, tonic: number, duration = 200) => ({
    id, path: id, name: id, duration, bpm, beatOffset: 0, key: { tonic, minor: false }, sync: true, gain: 1, analyzed: true,
  });

  it("suggests bass swap when both are synced, fade otherwise, short ones get 4 bars", () => {
    expect(suggestTransition(t("a", 120, 0), t("b", 122, 0), 120)).toEqual({ bars: 8, style: "bassSwap" });
    expect(suggestTransition(t("a", 120, 0), t("b", null, 0), 120)).toEqual({ bars: 8, style: "fade" });
    expect(suggestTransition(t("a", 120, 0, 60), t("b", 120, 0), 120).bars).toBe(4);
  });

  it("orders by tempo, preferring keys that combine, untimed last", () => {
    const out = suggestOrder([t("fast", 140, 0), t("x", null, 0), t("slow", 100, 0), t("mid-clash", 120, 6), t("mid-good", 121, 7)]);
    expect(out.map((x) => x.id)).toEqual(["slow", "mid-good", "mid-clash", "fast", "x"]);
  });

  it("next track index", () => {
    const list = [t("a", 1, 0), t("b", 1, 0)];
    expect(nextTrackIndex(list, null)).toBe(0);
    expect(nextTrackIndex(list, "a")).toBe(1);
    expect(nextTrackIndex(list, "b")).toBeNull();
    expect(nextTrackIndex([], null)).toBeNull();
  });
});
