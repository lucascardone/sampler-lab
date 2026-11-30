// Knobs, faders and buttons of a MIDI controller → things in the song.
//
// The user picks a target ("Tempo", "Eco de Bombo"…), moves a knob and they're linked
// ("Aprender"). Links are per device + controller number and live on this PC (they
// describe the hardware, not the song). Pure: the hook in useMidi.ts does the I/O.
import { mixOf, setMix, type ChannelFx, type ChannelMix, type Song } from "./song";

/**
 * What a knob can move on one sound, in the order the dialog lists them. Each maps to a
 * value of the sound's mix in the pattern being edited, with its range.
 */
export const CHANNEL_KNOBS = {
  volume: { min: 0, max: 1, step: 0.01 },
  pan: { min: -1, max: 1, step: 0.02 },
  low: { min: -12, max: 12, step: 0.5 },
  mid: { min: -12, max: 12, step: 0.5 },
  high: { min: -12, max: 12, step: 0.5 },
  cutoff: { min: 0, max: 1, step: 0.005 },
  resonance: { min: 0, max: 1, step: 0.01 },
  move: { min: 0, max: 1, step: 0.01 },
  driveAmount: { min: 0, max: 1, step: 0.01 },
  modAmount: { min: 0, max: 1, step: 0.01 },
  comp: { min: 0, max: 1, step: 0.01 },
  width: { min: 0, max: 2, step: 0.02 },
  reverb: { min: 0, max: 1, step: 0.01 },
  delay: { min: 0, max: 1, step: 0.01 },
} as const;
export type ChannelKnob = keyof typeof CHANNEL_KNOBS;
export const CHANNEL_KNOB_KINDS = Object.keys(CHANNEL_KNOBS) as ChannelKnob[];
const isChannelKnob = (k: string): k is ChannelKnob => k in CHANNEL_KNOBS;

export type MidiTarget =
  | { kind: "bpm" }
  | { kind: "swing" }
  | { kind: "master" }
  | { kind: ChannelKnob; channelId: string }
  | { kind: "play" }
  | { kind: "record" };

export interface MidiBinding {
  device: string;
  cc: number;
  target: MidiTarget;
}

export const BPM_RANGE = [60, 180] as const;

/** Buttons fire on press; knobs follow the value. */
export function isButton(t: MidiTarget): boolean {
  return t.kind === "play" || t.kind === "record";
}

export function sameTarget(a: MidiTarget, b: MidiTarget): boolean {
  return a.kind === b.kind && ("channelId" in a ? a.channelId : "") === ("channelId" in b ? b.channelId : "");
}

export function targetKey(t: MidiTarget): string {
  return "channelId" in t ? `${t.kind}:${t.channelId}` : t.kind;
}

export function parseTargetKey(key: string): MidiTarget | null {
  const [kind, channelId] = key.split(":");
  if (isChannelKnob(kind)) return channelId ? { kind, channelId } : null;
  if (kind === "bpm" || kind === "swing" || kind === "master" || kind === "play" || kind === "record") return { kind };
  return null;
}

export function findBinding(list: MidiBinding[], device: string, cc: number): MidiBinding | undefined {
  return list.find((b) => b.device === device && b.cc === cc);
}

/** Link a control to a target. A control drives one target, a target one control. */
export function bind(list: MidiBinding[], device: string, cc: number, target: MidiTarget): MidiBinding[] {
  const rest = list.filter((b) => !(b.device === device && b.cc === cc) && !sameTarget(b.target, target));
  return [...rest, { device, cc, target }];
}

export function unbind(list: MidiBinding[], target: MidiTarget): MidiBinding[] {
  return list.filter((b) => !sameTarget(b.target, target));
}

/** Read saved links, dropping anything malformed. */
export function normalizeBindings(raw: unknown): MidiBinding[] {
  if (!Array.isArray(raw)) return [];
  const out: MidiBinding[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { device, cc, target } = r as Record<string, unknown>;
    if (typeof device !== "string" || typeof cc !== "number" || !Number.isInteger(cc) || cc < 0 || cc > 127) continue;
    const t = target && typeof target === "object" ? parseTargetKey(targetKey(target as MidiTarget)) : null;
    if (t) out.push({ device, cc, target: t });
  }
  return out;
}

/** True if the target still exists in this song (its channel wasn't deleted). */
export function targetExists(song: Song, t: MidiTarget): boolean {
  return !("channelId" in t) || song.channels.some((c) => c.id === t.channelId);
}

const round = (x: number, step: number) => Math.round(x / step) * step;

/**
 * The song with a knob at `value` (0..127) applied to `target`. Channel targets change
 * the mix of the pattern being edited. Null if nothing changes (button, missing channel,
 * same value).
 */
export function applyKnob(song: Song, target: MidiTarget, value: number): Song | null {
  const v = Math.max(0, Math.min(127, value)) / 127;
  switch (target.kind) {
    case "bpm": {
      const bpm = Math.round(BPM_RANGE[0] + v * (BPM_RANGE[1] - BPM_RANGE[0]));
      return bpm === song.bpm ? null : { ...song, bpm };
    }
    case "swing": {
      const swing = round(v, 0.01);
      return swing === song.swing ? null : { ...song, swing };
    }
    case "master": {
      const masterVolume = round(v, 0.01);
      return masterVolume === song.masterVolume ? null : { ...song, masterVolume };
    }
    case "play":
    case "record":
      return null;
    default: {
      if (!targetExists(song, target)) return null;
      const scope = song.currentPatternId || null;
      const patch = knobPatch(mixOf(song, scope, target.channelId), target.kind, v);
      return patch ? setMix(song, scope, target.channelId, patch) : null;
    }
  }
}

/**
 * The mix change for a sound knob at `v` (0..1), or null if nothing changes. Moving an
 * effect that's switched off turns it on with the usual type (Corte → pasa-bajos,
 * Distorsión → saturación, Modulación → chorus), so the knob is always heard.
 */
export function knobPatch(m: ChannelMix, kind: ChannelKnob, v: number): Partial<ChannelMix> | null {
  const r = CHANNEL_KNOBS[kind];
  const x = Math.max(r.min, Math.min(r.max, round(r.min + v * (r.max - r.min), r.step)));
  // Tidy floats (0.1 + 0.2 …) so equal positions compare equal.
  const val = Math.round(x * 1000) / 1000;
  if (kind === "volume") return val === m.volume ? null : { volume: val };
  if (kind === "pan") return val === m.pan ? null : { pan: val };
  const fx: ChannelFx = { ...m.fx, [kind]: val };
  if ((kind === "cutoff" || kind === "resonance" || kind === "move") && fx.filter === "off") fx.filter = "low";
  if (kind === "driveAmount" && fx.drive === "off") fx.drive = "soft";
  if (kind === "modAmount" && fx.mod === "off") fx.mod = "chorus";
  const same = (Object.keys(fx) as (keyof ChannelFx)[]).every((k) => fx[k] === m.fx[k]);
  return same ? null : { fx };
}
