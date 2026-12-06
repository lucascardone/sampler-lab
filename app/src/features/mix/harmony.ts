// Do two keys sound good one after the other? Camelot wheel: same key, the relative
// major/minor, or one step around the circle of fifths "combinan"; two steps is "más o
// menos"; the rest "chocan". Only a hint: key detection mixes up relative keys, so this never
// blocks anything. Tested in harmony.test.ts.

export type KeyCompat = "good" | "ok" | "clash";
export interface MusicKey {
  tonic: number;
  minor: boolean;
}

/** Camelot number 1–12 (A = minor, B = major). */
export function camelot(k: MusicKey): { n: number; minor: boolean } {
  // Position on the circle of fifths: C=0, G=1, D=2…
  const fifths = (((k.tonic * 7) % 12) + 12) % 12;
  // Major: C = 8B. Minor: A minor = 8A (A = 9 → fifths 3), so shift by 3.
  const base = k.minor ? (fifths - 3 + 12) % 12 : fifths;
  return { n: ((base + 7) % 12) + 1, minor: k.minor };
}

export function keyCompat(a: MusicKey | null, b: MusicKey | null): KeyCompat | null {
  if (!a || !b) return null;
  const ca = camelot(a);
  const cb = camelot(b);
  const d = Math.min((ca.n - cb.n + 12) % 12, (cb.n - ca.n + 12) % 12);
  if (ca.minor === cb.minor) return d <= 1 ? "good" : d === 2 ? "ok" : "clash";
  // Relative major/minor share the number; ±1 across modes is still close.
  return d === 0 ? "good" : d === 1 ? "ok" : "clash";
}
