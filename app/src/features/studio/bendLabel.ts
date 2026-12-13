// How a pitch offset reads in the UI: "+5,0 st" next to a curve point, with the note it
// lands on ("F4 +5,0 st → A#4"). Decimal mark of the UI language (lib/numfmt).
import { decimalMark } from "../../lib/numfmt";
import { noteName } from "./theory";

/** Semitones with one decimal (two below 1, so cents show): "+5,0", "−0,25", "0". */
export function formatSemis(v: number, sign = true): string {
  if (Math.abs(v) < 0.005) return "0";
  const abs = Math.abs(v);
  const s = abs < 1 ? abs.toFixed(2) : abs.toFixed(1);
  const pre = v < 0 ? "−" : sign ? "+" : "";
  return pre + decimalMark(s);
}

/** The label by a curve point: base note, offset, and the note it reaches when ≥ ½ tone. */
export function bendPointLabel(pitch: number, v: number): string {
  const base = `${noteName(pitch)} ${formatSemis(v)} st`;
  return Math.abs(v) >= 0.5 ? `${base} → ${noteName(Math.round(pitch + v))}` : base;
}
