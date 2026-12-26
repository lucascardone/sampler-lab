// The song "Un sonido" starts with: their sound, always on the same note, over the plainest beat there is.
// It isn't an arrangement on purpose: the music is for whoever is playing. Pure; tested in
// startSong.test.ts.
import { STEPS_PER_BAR, addChannel, newSong, newSongUid, removeChannel, setNotes, setPatternLength, setStep, updateChannel, type BuiltinDrum, type DrumNames, type Song, type SoundRef } from "../studio/song";

const BARS = 2;
/** When their sound plays inside a bar, and for how long: a rhythm, never a melody. */
const THEIRS = [[0, 6], [6, 6], [12, 4]];
/** Steps inside a bar for each drum that stays. */
const BEAT: Partial<Record<BuiltinDrum, number[]>> = { kick: [0, 4, 8, 12], clap: [4, 12], openHat: [2, 6, 10, 14] };

export interface StartNames {
  drums: DrumNames;
  pattern: string;
  track: (n: number) => string;
}

/** Returns the song and the id of the channel with their sound. */
export function startSong(names: StartNames, sound: SoundRef, name: string, root: number): { song: Song; channelId: string } {
  let s: Song = { ...newSong(names.drums, names.pattern, names.track), uid: newSongUid(), title: name, bpm: 130 };
  const p = s.currentPatternId;
  s = setPatternLength(s, p, BARS * STEPS_PER_BAR);
  for (const ch of s.channels) {
    const steps = ch.sound.kind === "builtin" ? BEAT[ch.sound.id] : undefined;
    if (!steps) {
      s = removeChannel(s, ch.id);
      continue;
    }
    for (let bar = 0; bar < BARS; bar++) for (const at of steps) s = setStep(s, p, ch.id, bar * STEPS_PER_BAR + at, ch.sound.kind === "builtin" && ch.sound.id === "openHat" ? 0.5 : 0.9);
  }
  s = addChannel(s, sound, name);
  const channelId = s.channels[s.channels.length - 1].id;
  s = updateChannel(s, channelId, { rootNote: root });
  s = setNotes(
    s,
    p,
    channelId,
    Array.from({ length: BARS }, (_, bar) => THEIRS.map(([at, length]) => ({ start: bar * STEPS_PER_BAR + at, length, pitch: root, velocity: 0.9 }))).flat(),
  );
  return { song: { ...s, clips: s.clips.map((c) => (c.kind === "pattern" ? { ...c, length: BARS * STEPS_PER_BAR } : c)) }, channelId };
}
