// The open song written as if it were source code, for the "Código" scene: what scrolls by
// on screen is really the user's beat. Pure; tested in analysis.test.ts.
import type { Song } from "../studio/song";

const NOTES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const noteName = (n: number) => `${NOTES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;

export function songListing(song: Song): string[] {
  const out = [`#include <sampler_lab>`, ``, `bpm = ${song.bpm}`, `swing = ${song.swing.toFixed(2)}`, ``];
  const names = new Map(song.channels.map((c) => [c.id, c.name.toLowerCase().slice(0, 14)]));
  for (const p of song.patterns) {
    out.push(`pattern "${p.name.toLowerCase()}" {`);
    for (const id of p.channels) {
      const name = (names.get(id) ?? "?").padEnd(15);
      const row = p.rows[id];
      if (row?.some((v) => v > 0)) {
        for (let at = 0; at < p.steps; at += 32)
          out.push(`  ${at ? " ".repeat(15) : name}|${Array.from({ length: Math.min(32, p.steps - at) }, (_, i) => ((row[at + i] ?? 0) > 0 ? "x" : ".")).join("")}|`);
      }
      for (const n of (p.notes[id] ?? []).slice(0, 12))
        out.push(`  ${name}play(${noteName(n.pitch)}, at=${n.start}, len=${n.length}, vel=${n.velocity.toFixed(2)})`);
    }
    out.push(`}`, ``);
  }
  out.push(`while (true) { dance(); }`, ``);
  return out;
}
