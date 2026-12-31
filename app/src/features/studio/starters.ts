// The rhythms to start from: a style and one of its rhythms (rhythms.ts, by Andrés) become a
// two-bar pattern of ordinary steps with the built-in drums. Only drums, on purpose: the
// music is for the person to make. Pure: nothing here plays or saves.
import { addChannelTo, addChannel, addPattern, ALL_DRUMS, BUILTIN_DRUMS, removeChannelFrom, setMix, STEPS_PER_BAR, type BuiltinDrum, type Channel, type DrumKit, type Pattern, type Song, type SoundRef } from "./song";
import { STYLES, type RhythmStyle } from "./rhythms";

export const styleOf = (id: string): RhythmStyle => STYLES.find((s) => s.id === id) ?? STYLES[0];

const played = (r: RhythmStyle["rhythms"][number]) => ALL_DRUMS.filter((d) => /[^. ]/.test(r[d] ?? ""));

/** The rhythm a style starts with: enough of it to dance to, with more left to add. */
export const firstRhythm = (id: string): number => (styleOf(id).build ? 2 : 0);

/** What comes after a rhythm: one more instrument (`adds`), or another variation (nothing in it). */
export function nextRhythm(id: string, at: number): { at: number; adds: BuiltinDrum[] } {
  const { build, rhythms } = styleOf(id);
  const next = (at + 1) % rhythms.length;
  const [now, then] = [played(rhythms[at]), played(rhythms[next])];
  return { at: next, adds: build && now.every((d) => then.includes(d)) ? then.filter((d) => !now.includes(d)) : [] };
}

export const BEAT_STEPS = 32;

export interface Beat {
  style: string;
  kit: DrumKit;
  bpm: number;
  swing: number;
  drums: Partial<Record<BuiltinDrum, number[]>>;
}

/** A roll can't be written in one step, so it's a single firm hit. */
const LOUD: Record<string, number> = { X: 1, x: 0.75, o: 0.42, r: 0.85, t: 0.9 };

/** "x...|x..x" as velocities, one or two bars → two. */
function row(text: string): number[] {
  const bars = [...text.replace(/\s/g, "")].map((c) => LOUD[c] ?? 0);
  return Array.from({ length: BEAT_STEPS }, (_, i) => bars[i % bars.length]);
}

export function makeBeat(style: string, at: number): Beat {
  const st = styleOf(style);
  const rhythm = st.rhythms[at] ?? st.rhythms[0];
  return {
    style: st.id,
    kit: st.kit,
    bpm: st.bpm,
    swing: Math.round(Math.min(1, (st.swing / 50 - 1) * 3) * 100) / 100,
    drums: Object.fromEntries(played(rhythm).map((d) => [d, row(rhythm[d]!)])),
  };
}

/** What a beat left in the song, to know later if it's still untouched. */
export interface Placed {
  patternId: string;
  /** Channels made for the beat (drums a new song doesn't have). */
  made: string[];
  /** `music(pattern)` right after placing it. */
  print: string;
}

export interface BeatNames {
  drums: Record<BuiltinDrum, string>;
  pattern: string;
}

/** Everything you hear in a pattern except its mix, as text. */
const music = (p: Pattern) => JSON.stringify([p.steps, p.rows, p.notes]);

export const patternEmpty = (p: Pattern): boolean =>
  !Object.values(p.rows).some((r) => r.some((v) => v > 0)) && !Object.values(p.notes).some((n) => n.length > 0);

/** True if the song has nothing in it but `except`'s pattern (so its tempo can change). */
const free = (song: Song, except: string) =>
  song.patterns.every((p) => p.id === except || patternEmpty(p)) && !song.clips.some((c) => c.kind === "audio");

export const beatUntouched = (song: Song, last: Placed | null): boolean => {
  const p = last && song.patterns.find((x) => x.id === last.patternId);
  return !!p && music(p) === last.print;
};

/**
 * Put a beat in the song. It replaces the pattern being edited only if that one is empty
 * or still is the last beat as it came; anything you made yourself stays, and the beat
 * goes to a new pattern. The tempo only changes while there's no other music.
 */
export function placeBeat(song: Song, beat: Beat, names: BeatNames, last: Placed | null): { song: Song; placed: Placed } {
  let s = song;
  const current = s.patterns.find((p) => p.id === s.currentPatternId) ?? s.patterns[0];
  const again = last && last.patternId === current.id && beatUntouched(s, last) ? last : null;
  if (!again && !patternEmpty(current)) s = addPattern(s, names.pattern);
  const pid = s.currentPatternId;
  // The style's drum kit too: with no other music, nobody else is using these sounds.
  if (free(s, pid)) {
    const kit = (x: SoundRef): SoundRef => (x.kind === "builtin" ? { ...x, kit: beat.kit } : x);
    s = { ...s, bpm: beat.bpm, swing: beat.swing, channels: s.channels.map((c) => ({ ...c, sound: kit(c.sound) })) };
  }
  for (const id of again?.made ?? []) s = removeChannelFrom(s, pid, id);
  const before = new Set(s.channels.map((c) => c.id));
  s = { ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, steps: BEAT_STEPS, rows: {}, notes: {} } : p)) };
  s = {
    ...s,
    clips: s.clips.map((c) => (c.kind === "pattern" && c.patternId === pid && c.length < BEAT_STEPS && !s.clips.some((o) => o !== c && o.trackId === c.trackId && o.start < c.start + BEAT_STEPS && o.start + o.length > c.start) ? { ...c, length: BEAT_STEPS } : c)),
  };

  const ensure = (sound: SoundRef, name: string, isIt: (x: SoundRef) => boolean): string => {
    const has = s.channels.find((c) => isIt(c.sound));
    if (has) {
      s = addChannelTo(s, pid, has.id);
      return has.id;
    }
    s = addChannel(s, sound, name);
    return s.channels[s.channels.length - 1].id;
  };
  const rows: Record<string, number[]> = {};
  for (const d of ALL_DRUMS) {
    const r = beat.drums[d];
    if (!r) continue;
    const id = ensure({ kind: "builtin", id: d, kit: beat.kit }, names.drums[d], (x) => x.kind === "builtin" && x.id === d);
    rows[id] = r;
    s = setMix(s, pid, id, { volume: DRUM_LEVEL[d] });
  }
  s = { ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, rows } : p)) };

  // Only what plays is on show: the drums this rhythm doesn't use wait in the song.
  const quiet = new Set(s.channels.filter((c) => c.sound.kind === "builtin" && !rows[c.id]).map((c) => c.id));
  s = { ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, channels: p.channels.filter((c) => !quiet.has(c)) } : p)) };
  const made = s.channels.filter((c) => !before.has(c.id)).map((c) => c.id);
  return { song: s, placed: { patternId: pid, made, print: music(s.patterns.find((p) => p.id === pid)!) } };
}

/** The sounds of the pattern that aren't the app's drums and have something to play. */
const yours = (song: Song, p: Pattern) =>
  p.channels.filter((id) => song.channels.find((c) => c.id === id)?.sound.kind !== "builtin" && (p.notes[id]?.length || p.rows[id]?.some((v) => v > 0)));

/**
 * The beat changes under your sound: what you play in the pattern being edited goes along
 * with the new drums, repeated until it fills them. Nothing is written for you: these are
 * your own notes, and if the beat went to a new pattern the old one stays as it was.
 */
export function placeBeatUnder(song: Song, beat: Beat, names: BeatNames, last: Placed | null): { song: Song; placed: Placed; kept: boolean } {
  const src = song.patterns.find((p) => p.id === song.currentPatternId) ?? song.patterns[0];
  const mine = yours(song, src);
  const r = placeBeat(song, beat, names, last);
  if (!mine.length) return { ...r, kept: false };
  const pid = r.placed.patternId;
  const steps = Math.max(BEAT_STEPS, src.steps);
  const again = <T,>(row: T[], length: number) => Array.from({ length: steps }, (_, i) => row[i % length]);
  let s = r.song;
  for (const id of mine) s = addChannelTo(s, pid, id);
  s = {
    ...s,
    patterns: s.patterns.map((p) => {
      if (p.id !== pid) return p;
      const [rows, notes, mix] = [Object.fromEntries(Object.entries(p.rows).map(([id, row]) => [id, again(row, BEAT_STEPS)])), { ...p.notes }, { ...p.mix }];
      for (const id of mine) {
        if (src.rows[id]?.some((v) => v > 0)) rows[id] = again(Array.from({ length: src.steps }, (_, i) => src.rows[id][i] ?? 0), src.steps);
        if (src.notes[id]?.length) {
          notes[id] = Array.from({ length: Math.ceil(steps / src.steps) }, (_, k) => src.notes[id].map((n) => ({ ...n, start: n.start + k * src.steps }))).flat().filter((n) => n.start < steps);
        }
        if (src.mix[id]) mix[id] = src.mix[id];
      }
      return { ...p, steps, rows, notes, mix };
    }),
  };
  return { song: s, placed: { ...r.placed, print: music(s.patterns.find((p) => p.id === pid)!) }, kept: true };
}

/**
 * "Sumar algo" on a beat you already changed: only the instruments that are new in `beat`
 * go in, and everything you did stays as it is.
 */
export function addLayer(song: Song, beat: Beat, names: BeatNames, last: Placed): { song: Song; placed: Placed } {
  const pid = last.patternId;
  let s = song;
  const silent = (id: string) => !s.patterns.find((p) => p.id === pid)?.rows[id]?.some((v) => v > 0);
  for (const d of ALL_DRUMS) {
    const r = beat.drums[d];
    if (!r) continue;
    let ch = s.channels.find((c) => c.sound.kind === "builtin" && c.sound.id === d);
    if (ch && !silent(ch.id)) continue;
    if (ch) s = addChannelTo(s, pid, ch.id);
    else {
      s = addChannel(s, { kind: "builtin", id: d, kit: beat.kit }, names.drums[d]);
      ch = s.channels[s.channels.length - 1];
    }
    const id = ch.id;
    s = setMix(s, pid, id, { volume: DRUM_LEVEL[d] });
    s = { ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, rows: { ...p.rows, [id]: Array.from({ length: p.steps }, (_, i) => r[i % r.length]) } } : p)) };
  }
  // No print: this beat has something of yours, so nothing may replace it.
  return { song: s, placed: { patternId: pid, made: [], print: "" } };
}

const DRUM_LEVEL: Record<BuiltinDrum, number> = {
  kick: 0.76, snare: 0.8, clap: 0.74, hat: 0.36, openHat: 0.34, rim: 0.48,
  ride: 0.3, shaker: 0.3, tom: 0.62, congaLow: 0.52, congaHigh: 0.46, cowbell: 0.28,
};

/**
 * "Empezar de cero": the pattern, empty. `beat`: it came from a style, so it also goes back
 * to how a new song has it: the basic drums and, if there was nothing else, the tempo, the
 * swing and the drum kit.
 */
export function clearPattern(song: Song, pid: string, beat: boolean): Song {
  // From zero is also without accidents, unless the sound still plays somewhere else.
  const elsewhere = (id: string) =>
    song.clips.some((c) => c.kind === "audio" && c.channelId === id) || song.patterns.some((p) => p.id !== pid && (p.notes[id]?.length || p.rows[id]?.some((v) => v > 0)));
  const here = song.patterns.find((p) => p.id === pid)?.channels ?? [];
  song = { ...song, channels: song.channels.map((c) => (c.accident && here.includes(c.id) && !elsewhere(c.id) ? { ...c, accident: null } : c)) };
  const empty = (s: Song, steps?: number): Song => ({ ...s, patterns: s.patterns.map((p) => (p.id === pid ? { ...p, steps: steps ?? p.steps, rows: {}, notes: {} } : p)) });
  if (!beat) return empty(song);
  const basic = (c?: Channel) => c?.sound.kind === "builtin" && (BUILTIN_DRUMS as BuiltinDrum[]).includes(c.sound.id);
  let s = song;
  for (const id of s.patterns.find((p) => p.id === pid)?.channels ?? []) {
    const c = s.channels.find((x) => x.id === id);
    if (c?.sound.kind === "builtin" && !basic(c)) s = removeChannelFrom(s, pid, id);
  }
  s = empty(s, STEPS_PER_BAR);
  s = {
    ...s,
    ...(free(song, pid) && { bpm: 120, swing: 0, channels: s.channels.map((c) => (c.sound.kind === "builtin" ? { ...c, sound: { kind: "builtin" as const, id: c.sound.id } } : c)) }),
    clips: s.clips.map((c) => (c.kind === "pattern" && c.patternId === pid && c.length === BEAT_STEPS ? { ...c, length: STEPS_PER_BAR } : c)),
  };
  for (const c of s.channels.filter(basic)) s = setMix(addChannelTo(s, pid, c.id), pid, c.id, { volume: 0.8 });
  return s;
}
