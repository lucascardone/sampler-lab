// Standard MIDI File import: reads a .mid into parts the song can hold (`placeMidi` in
// bringIn.ts puts them there). The song's grid is the 16th note, so everything is rounded
// to it; what doesn't fit is counted, for the UI to say so instead of changing it silently.

import type { BuiltinDrum, Note, SynthPreset } from "./song";

export type MidiPart =
  | { drums: false; name: string; preset: SynthPreset; notes: Note[] }
  | { drums: true; name: string; hits: { step: number; velocity: number; drum: BuiltinDrum }[] };

export interface MidiSong {
  /** The file's first tempo (null = it doesn't say). */
  bpm: number | null;
  /** The tempo changes along the way (only the first is used). */
  tempoChanges: boolean;
  /** Time signature other than 4/4 ("3/4"), or null. */
  meter: string | null;
  parts: MidiPart[];
  /** Notes (and drum hits) read. */
  count: number;
  /** Of those, the ones that weren't on a 16th and were moved to the nearest. */
  moved: number;
  /** The file bends notes (not imported). */
  bends: boolean;
  /** Where the last note ends, in steps. */
  steps: number;
}

export type MidiError = "notMidi" | "timecode" | "empty";

/** The closest built-in drum for each General MIDI percussion note. */
export function drumFor(note: number): BuiltinDrum {
  if (note <= 36) return "kick";
  if (note === 38 || note === 40) return "snare";
  if (note === 39) return "clap";
  if (note === 42 || note === 44) return "hat";
  if (note === 51 || note === 53 || note === 59) return "ride";
  if (note === 54 || note === 69 || note === 70 || note === 82) return "shaker";
  if (note === 46 || note === 49 || note === 52 || note === 55 || note === 57) return "openHat";
  if (note === 41 || note === 43 || note === 45 || note === 47 || note === 48 || note === 50) return "tom";
  if (note === 61 || note === 64) return "congaLow";
  if (note === 60 || note === 62 || note === 63) return "congaHigh";
  if (note === 56) return "cowbell";
  return "rim"; // side stick, woodblocks…
}

/** The closest synth preset for a General MIDI instrument (0–127). */
export function presetFor(program: number): SynthPreset {
  if (program < 24) return "keys";
  if (program < 32) return "pluck"; // guitars
  if (program < 40) return "bass";
  if (program < 56) return program >= 45 && program <= 47 ? "pluck" : "pad"; // strings, choirs
  if (program < 88) return "lead"; // brass, reeds, flutes, synth leads
  if (program < 104) return "pad";
  if (program < 112) return "pluck"; // sitar, koto…
  return "keys";
}

interface RawNote {
  tick: number;
  end: number;
  pitch: number;
  velocity: number;
}

/** Further than this from a 16th (in steps) counts as moved. */
const ON_GRID = 0.08;

export function readMidi(data: ArrayBuffer | Uint8Array): MidiSong | MidiError {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (bytes.length < 14 || tag(0) !== "MThd") return "notMidi";
  const division = view.getUint16(12);
  if (division & 0x8000) return "timecode";
  if (!division) return "notMidi";
  const perStep = division / 4;

  const tempos: { tick: number; bpm: number }[] = [];
  let meter: string | null = null;
  let bends = false;
  const found: { name: string; channel: number; program: number; notes: RawNote[] }[] = [];

  let at = 8 + view.getUint32(4);
  while (at + 8 <= bytes.length) {
    const type = tag(at);
    const start = at + 8;
    // A cut-off file: read what's there.
    const end = Math.min(bytes.length, start + view.getUint32(at + 4));
    at = end;
    if (type !== "MTrk") continue;

    let p = start;
    const vlq = () => {
      let v = 0;
      for (let i = 0; i < 4 && p < end; i++) {
        const b = bytes[p++];
        v = v * 128 + (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      return v;
    };
    let tick = 0;
    let status = 0;
    let name = "";
    let mpe = false;
    const programs = new Map<number, number>();
    const notes = new Map<number, RawNote[]>();
    // Notes still held, by channel and pitch (first in, first out).
    const held = new Map<number, RawNote[]>();
    while (p < end) {
      tick += vlq();
      if (p >= end) break;
      if (bytes[p] & 0x80) status = bytes[p++];
      else if (status < 0x80 || status >= 0xf0) break; // data without a command: damaged
      if (status === 0xff) {
        const kind = bytes[p++];
        const len = vlq();
        const body = bytes.subarray(p, Math.min(end, p + len));
        p += len;
        if (kind === 0x03 && !name) name = decodeText(body);
        else if (kind === 0x51 && body.length === 3) {
          const us = (body[0] << 16) | (body[1] << 8) | body[2];
          if (us) tempos.push({ tick, bpm: 60_000_000 / us });
        } else if (kind === 0x58 && body.length >= 2 && !meter) meter = `${body[0]}/${2 ** body[1]}`;
        else if (kind === 0x2f) break;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        p += vlq();
        continue;
      }
      if (status > 0xf0) break;
      const cmd = status & 0xf0;
      const ch = status & 0x0f;
      const d1 = bytes[p++];
      const d2 = cmd === 0xc0 || cmd === 0xd0 ? 0 : bytes[p++];
      if (p > end) break;
      const key = ch * 128 + d1;
      if (cmd === 0x90 && d2 > 0) {
        const n: RawNote = { tick, end: -1, pitch: d1, velocity: d2 / 127 };
        held.set(key, [...(held.get(key) ?? []), n]);
        if (!notes.has(ch)) notes.set(ch, []);
        notes.get(ch)!.push(n);
      } else if (cmd === 0x80 || cmd === 0x90) {
        const n = held.get(key)?.shift();
        if (n) n.end = tick;
      } else if (cmd === 0xb0 && ch === 0 && d1 === 100 && d2 === 6) {
        mpe = true; // MPE configuration message (what this app's own "Curva" export sends)
      } else if (cmd === 0xc0) {
        if (!programs.has(ch)) programs.set(ch, d1);
      } else if (cmd === 0xe0 && (d2 << 7 | d1) !== 8192) bends = true;
    }
    // Never released: up to the end of the track.
    for (const list of held.values()) for (const n of list) n.end = tick;
    // MPE spreads one instrument over many channels, one per note: put it back together.
    if (mpe) {
      const all = [...notes.values()].flat().sort((a, b) => a.tick - b.tick);
      notes.clear();
      if (all.length) notes.set(1, all);
    }
    for (const [channel, list] of [...notes].sort((a, b) => a[0] - b[0])) {
      found.push({ name, channel, program: programs.get(channel) ?? 0, notes: list });
    }
  }

  let count = 0;
  let moved = 0;
  let steps = 0;
  const grid = (tick: number) => Math.round(tick / perStep);
  const parts = found.map((f): MidiPart => {
    const taken = new Set<string>();
    const notes: Note[] = [];
    for (const n of f.notes) {
      const start = grid(n.tick);
      const length = Math.max(1, Math.round((n.end - n.tick) / perStep));
      count++;
      if (Math.abs(n.tick / perStep - start) > ON_GRID) moved++;
      if (taken.has(`${start}/${n.pitch}`)) continue; // two that landed on the same spot
      taken.add(`${start}/${n.pitch}`);
      notes.push({ start, length, pitch: n.pitch, velocity: n.velocity });
      steps = Math.max(steps, start + (f.channel === 9 ? 1 : length));
    }
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    return f.channel === 9
      ? { drums: true, name: f.name, hits: notes.map((n) => ({ step: n.start, velocity: n.velocity, drum: drumFor(n.pitch) })) }
      : { drums: false, name: f.name, preset: presetFor(f.program), notes };
  });
  if (!count) return "empty";
  tempos.sort((a, b) => a.tick - b.tick);
  const bpm = tempos[0] ? Math.max(20, Math.min(300, Math.round(tempos[0].bpm * 10) / 10)) : null;
  return {
    bpm,
    tempoChanges: tempos.some((t) => Math.abs(t.bpm - tempos[0].bpm) > 0.1),
    meter: meter === "4/4" ? null : meter,
    parts,
    count,
    moved,
    bends,
    steps,
  };
}

function decodeText(b: Uint8Array): string {
  let s: string;
  try {
    s = new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    s = new TextDecoder("latin1").decode(b);
  }
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
}
