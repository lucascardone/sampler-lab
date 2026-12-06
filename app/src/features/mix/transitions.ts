// Transition styles ("Pasar a…") as curves of the same controls the user moves by hand:
// crossfader, each deck's "Graves", filter and echo, plus a loop on the outgoing deck.
// Pure: sampled arrays over the transition's progress u ∈ [0, 1], used both to automate the
// audio params and to animate the knobs on screen. Tested in transitions.test.ts.
import type { TransitionStyle } from "./mix";

export interface Curves {
  /** Crossfader position, 0 = only the outgoing deck, 1 = only the incoming one. */
  xf: number[];
  /** "Graves" (bass) of each deck, 1 = normal, 0 = cut. */
  outLow: number[];
  inLow: number[];
  /** Filter knob of each deck, −1 (low-pass: dull) … 0 (off) … +1 (high-pass: thin). */
  outFilter: number[];
  inFilter: number[];
  /** Echo send of the outgoing deck, 0–1. */
  outEcho: number[];
  /** Loop length (bars) for the outgoing deck at each point; 0 = no loop. */
  outLoop: number[];
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (u: number, from: number, to: number) => clamp01((u - from) / (to - from));
/** Smooth S-curve. */
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Sample a set of functions of u at `steps` + 1 points. */
function sample(steps: number, f: Record<keyof Curves, (u: number) => number>): Curves {
  const out = {} as Curves;
  for (const k of Object.keys(f) as (keyof Curves)[]) {
    out[k] = Array.from({ length: steps + 1 }, (_, i) => f[k](i / steps));
  }
  return out;
}

/**
 * The curves for a style. `bars` only matters for "loop" (it halves the loop each quarter of
 * the transition, starting from min(bars, 4) bars).
 */
export function transitionCurves(style: TransitionStyle, bars: number, steps = 64): Curves {
  const none = () => 0;
  const one = () => 1;
  switch (style) {
    case "fade":
      return sample(steps, { xf: (u) => u, outLow: one, inLow: one, outFilter: none, inFilter: none, outEcho: none, outLoop: none });
    case "bassSwap":
      // B comes in with no bass; at the middle the basses swap in about an eighth of the way;
      // A leaves in the last quarter.
      return sample(steps, {
        xf: (u) => (u < 0.25 ? 0.5 * smooth(ramp(u, 0, 0.25)) : u < 0.75 ? 0.5 : 0.5 + 0.5 * smooth(ramp(u, 0.75, 1))),
        outLow: (u) => 1 - ramp(u, 0.47, 0.53),
        inLow: (u) => ramp(u, 0.47, 0.53),
        outFilter: none,
        inFilter: none,
        outEcho: none,
        outLoop: none,
      });
    case "filter":
      // A thins out (high-pass sweeps up), B opens from dull (low-pass) to full.
      return sample(steps, {
        xf: (u) => smooth(ramp(u, 0.35, 1)),
        outLow: one,
        inLow: one,
        outFilter: (u) => 0.85 * smooth(ramp(u, 0, 0.9)),
        inFilter: (u) => -0.85 * (1 - smooth(ramp(u, 0.1, 1))),
        outEcho: none,
        outLoop: none,
      });
    case "echo":
      // A is sent into the echo more and more, then cut on the last bar; B enters on the 1.
      return sample(steps, {
        xf: (u) => (u < 0.75 ? 0.15 * ramp(u, 0, 0.75) : 1),
        outLow: one,
        inLow: one,
        outFilter: (u) => 0.4 * ramp(u, 0.5, 0.75),
        inFilter: none,
        outEcho: (u) => (u < 0.75 ? smooth(ramp(u, 0.25, 0.75)) : 1),
        outLoop: none,
      });
    case "loop": {
      const startBars = Math.max(1, Math.min(4, bars));
      return sample(steps, {
        xf: (u) => smooth(ramp(u, 0.25, 1)),
        outLow: (u) => 1 - ramp(u, 0.5, 0.75),
        inLow: one,
        outFilter: none,
        inFilter: none,
        outEcho: none,
        // 4 → 2 → 1 → ½ bars, one length per quarter (shortest is half a bar).
        outLoop: (u) => (u >= 1 ? 0 : Math.max(0.5, startBars / 2 ** Math.min(3, Math.floor(u * 4)))),
      });
    }
    case "cut":
      return sample(steps, { xf: (u) => (u > 0 ? 1 : 0), outLow: one, inLow: one, outFilter: none, inFilter: none, outEcho: none, outLoop: none });
  }
}

/** Equal-power crossfader gains for position x (0 = A only, 1 = B only). */
export function crossfadeGains(x: number): [number, number] {
  const p = clamp01(x) * Math.PI * 0.5;
  return [Math.cos(p), Math.sin(p)];
}

/** Value of a sampled curve at progress u (linear interpolation). */
export function at(curve: number[], u: number): number {
  const n = curve.length - 1;
  if (n <= 0) return curve[0] ?? 0;
  const x = clamp01(u) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}

/** "Cut" ignores the length: its bars selector is hidden. */
export const styleUsesBars = (s: TransitionStyle) => s !== "cut";
