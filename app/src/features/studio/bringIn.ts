// Putting whole pieces of music into the song in one go (one undo step each): stems
// ("Traer"), a take sung with the microphone ("Grabar voz") and a MIDI file. Pure
// functions Song → Song; the files are read by the Rust core (bring_in.rs).

import type { MidiSong } from "./smfImport";
import {
  NO_FX,
  STEPS_PER_BAR,
  addChannel,
  addClip,
  addTrack,
  songLength,
  stepSeconds,
  updateClip,
  type BuiltinDrum,
  type Channel,
  type Note,
  type Pattern,
  type Song,
  type SoundRef,
} from "./song";

export interface AudioPart {
  sound: SoundRef;
  name: string;
  seconds: number;
}

/**
 * A recording on the timeline: a sound of its own (in no pattern) and an audio clip on a
 * new track. The clip is rounded up to a whole step so the end is never cut.
 */
export function placeAudio(song: Song, part: AudioPart, start = 0): Song {
  let s = addChannel(song, part.sound, part.name, false);
  const channelId = s.channels[s.channels.length - 1].id;
  s = addTrack(s, part.name);
  const trackId = s.tracks[s.tracks.length - 1].id;
  const length = Math.max(1, Math.ceil(part.seconds / stepSeconds(s.bpm) - 1e-6));
  return addClip(s, { kind: "audio", channelId, trackId, start, length });
}

/**
 * Stems: all from bar 1, as they are (never stretched), so they line up like they did in
 * the program they come from. `bpm` sets the song's tempo first (clip lengths depend on it).
 */
export function placeStems(song: Song, parts: AudioPart[], bpm: number | null): Song {
  return parts.reduce((s, p) => placeAudio(s, p), bpm ? { ...song, bpm } : song);
}

// ---------------------------------------------------------------------------
// Voice
// ---------------------------------------------------------------------------

/** What plays while singing: the song as it is, or its only pattern going round. */
export interface Backing {
  /** The song to play during the take: no repeats, and it never wraps to the start. */
  song: Song;
  /** The pattern that goes round, when that's all there is. */
  patternId: string | null;
  /** The song has repeats, which don't happen while recording. */
  skipsRepeats: boolean;
}

/** Longer than any take. */
const ENDLESS = STEPS_PER_BAR * 4096;

/** The one pattern a barely started song consists of (nothing placed, or placed once at bar 1). */
function onlyPattern(song: Song): string | null {
  if (song.loops.length || song.clips.length > 1) return null;
  const c = song.clips[0];
  if (!c) return song.currentPatternId;
  return c.kind === "pattern" && c.start === 0 && !c.muted ? c.patternId : null;
}

export function backingFor(song: Song): Backing {
  const patternId = onlyPattern(song);
  if (patternId === null) return { song: { ...song, loops: [] }, patternId, skipsRepeats: song.loops.length > 0 };
  const looped = song.clips.length
    ? updateClip(song, song.clips[0].id, { length: ENDLESS })
    : addClip(song.tracks.length ? song : addTrack(song, ""), { kind: "pattern", patternId, trackId: song.tracks[0]?.id ?? `trk${song.nextId}`, start: 0, length: ENDLESS });
  return { song: looped, patternId, skipsRepeats: false };
}

/**
 * Put a take in the song at `start`. If it was sung over a pattern going round, the pattern
 * is stretched to last as long as the voice: the song sounds like it did while singing.
 */
export function placeVoice(song: Song, part: AudioPart, start: number): Song {
  const patternId = onlyPattern(song);
  let s = song;
  if (patternId !== null) {
    const end = start + Math.max(1, Math.ceil(part.seconds / stepSeconds(song.bpm)));
    const bars = Math.ceil(end / STEPS_PER_BAR) * STEPS_PER_BAR;
    if (s.clips[0]) s = updateClip(s, s.clips[0].id, { length: Math.max(s.clips[0].length, bars) });
    else {
      if (!s.tracks.length) s = addTrack(s, part.name);
      s = addClip(s, { kind: "pattern", patternId, trackId: s.tracks[0].id, start: 0, length: bars });
    }
  }
  return placeAudio(s, part, start);
}

/** True if a repeat covers part of the clip, so what's sung there will repeat too. */
export function crossesRepeat(song: Song, start: number, seconds: number): boolean {
  const end = start + seconds / stepSeconds(song.bpm);
  return song.loops.some((l) => l.start < end && l.end > start);
}

/** "Voz 1", "Voz 2"…: the first number no sound or track of the song uses. */
export function freeName(song: Song, label: (n: number) => string): string {
  const taken = new Set([...song.channels, ...song.tracks].map((x) => x.name));
  let n = 1;
  while (taken.has(label(n))) n++;
  return label(n);
}

// ---------------------------------------------------------------------------
// MIDI
// ---------------------------------------------------------------------------

export interface MidiNames {
  /** The track the patterns go on, and what they are called. */
  track: string;
  pattern: (n: number) => string;
  /** A part without a name of its own. */
  part: (n: number) => string;
  drums: Record<BuiltinDrum, string>;
}

/** Longest pattern the app has (8 bars). */
const MAX_BARS = 8;

/**
 * A MIDI file as patterns: up to 8 bars each, one after the other from bar 1 on their own
 * track. Drums use the built-in kit (the song's own, if it has it) as steps; every other
 * part gets a synth. Stretches that are identical share one pattern.
 */
export function placeMidi(song: Song, midi: MidiSong, names: MidiNames, useTempo: boolean): Song {
  const totalBars = Math.max(1, Math.ceil(midi.steps / STEPS_PER_BAR));
  const bars = [1, 2, 4, MAX_BARS].find((b) => b >= totalBars) ?? MAX_BARS;
  const size = bars * STEPS_PER_BAR;
  let s = useTempo && midi.bpm ? { ...song, bpm: midi.bpm } : song;

  // One sound per part; drum parts share the kit.
  const drumIds = new Map<BuiltinDrum, string>();
  const used = new Set<string>();
  const add = (sound: SoundRef, name: string): Channel => {
    s = addChannel(s, sound, name, false);
    return s.channels[s.channels.length - 1];
  };
  const noteParts: { id: string; notes: Note[] }[] = [];
  const hitParts: { id: string; hits: { step: number; velocity: number }[] }[] = [];
  midi.parts.forEach((p, i) => {
    if (!p.drums) {
      const ch = add({ kind: "synth", preset: p.preset }, p.name || names.part(i + 1));
      used.add(ch.id);
      noteParts.push({ id: ch.id, notes: p.notes });
      return;
    }
    for (const h of p.hits) {
      let id = drumIds.get(h.drum);
      if (!id) {
        const have = s.channels.find((c) => c.sound.kind === "builtin" && c.sound.id === h.drum);
        id = (have ?? add({ kind: "builtin", id: h.drum }, names.drums[h.drum])).id;
        drumIds.set(h.drum, id);
        used.add(id);
        hitParts.push({ id, hits: [] });
      }
      hitParts.find((x) => x.id === id)!.hits.push(h);
    }
  });

  s = addTrack(s, names.track);
  const trackId = s.tracks[s.tracks.length - 1].id;
  const channels = s.channels.filter((c) => used.has(c.id)).map((c) => c.id);
  const mix = Object.fromEntries(channels.map((id) => [id, { volume: 0.8, pan: 0, fx: { ...NO_FX } }]));
  const seen = new Map<string, string>();
  let first = "";
  for (let from = 0; from < totalBars * STEPS_PER_BAR; from += size) {
    const rows: Pattern["rows"] = {};
    const notes: Pattern["notes"] = {};
    for (const { id, hits } of hitParts) {
      for (const h of hits) {
        if (h.step < from || h.step >= from + size) continue;
        const row = (rows[id] ??= new Array<number>(size).fill(0));
        row[h.step - from] = Math.max(row[h.step - from], h.velocity);
      }
    }
    for (const { id, notes: all } of noteParts) {
      const here: Note[] = [];
      for (const n of all) {
        // A note that goes past the pattern's end carries on as a new one in the next.
        const a = Math.max(n.start, from);
        const b = Math.min(n.start + n.length, from + size);
        if (b > a) here.push({ ...n, start: a - from, length: b - a });
      }
      if (here.length) notes[id] = here;
    }
    // Silence needs no pattern.
    if (!Object.keys(rows).length && !Object.keys(notes).length) continue;
    const key = JSON.stringify([rows, notes]);
    let id = seen.get(key);
    if (!id) {
      id = `pat${s.nextId}`;
      seen.set(key, id);
      const pattern: Pattern = { id, name: names.pattern(seen.size), steps: size, rows, notes, mix: structuredClone(mix), channels };
      s = { ...s, nextId: s.nextId + 1, patterns: [...s.patterns, pattern] };
      first ||= id;
    }
    s = addClip(s, { kind: "pattern", patternId: id, trackId, start: from, length: Math.min(size, totalBars * STEPS_PER_BAR - from) });
  }
  return first ? { ...s, currentPatternId: first } : s;
}

/** Bars the song lasts (for "la canción dura…"). */
export const songBars = (song: Song) => songLength(song) / STEPS_PER_BAR;
