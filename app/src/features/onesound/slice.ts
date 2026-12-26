// "Un sonido": out of whatever the person gave us, keep the moment where something
// happens — the strongest attack, until it fades or two seconds pass. Pure; tested in
// slice.test.ts. The rest of the recording stays in the session to cut by hand.

const FRAME = 0.01;
const MAX = 2;
const MIN = 0.15;

export function pickSlice(data: Float32Array, sampleRate: number): { start: number; end: number } {
  const size = Math.max(1, Math.round(sampleRate * FRAME));
  const n = Math.floor(data.length / size);
  const total = data.length / sampleRate;
  if (n < 3) return { start: 0, end: total };
  const loud = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = i * size; k < (i + 1) * size; k++) sum += data[k] * data[k];
    loud[i] = Math.sqrt(sum / size);
  }
  // The attack: where it grows most against the 50 ms before it.
  let at = 0;
  let best = 0;
  for (let i = 0; i < n; i++) {
    let before = 0;
    for (let k = 1; k <= 5; k++) before += (loud[i - k] ?? 0) / 5;
    const jump = Math.max(loud[i], loud[i + 1] ?? 0) - before;
    if (jump > best) {
      best = jump;
      at = i;
    }
  }
  const last = Math.min(n, at + Math.round(MAX / FRAME));
  let peak = 0;
  for (let i = at; i < last; i++) peak = Math.max(peak, loud[i]);
  let end = last;
  // Stop once it has faded for good (120 ms under 4 % of its peak).
  for (let i = at, quiet = 0; i < last; i++) {
    quiet = loud[i] < peak * 0.04 ? quiet + 1 : 0;
    if (quiet >= 12) {
      end = i - 6;
      break;
    }
  }
  const start = Math.max(0, at * FRAME - FRAME);
  return { start, end: Math.min(total, Math.max(start + MIN, end * FRAME)) };
}
