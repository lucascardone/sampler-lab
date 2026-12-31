// The maths of a recorded take: from what the microphone delivered to a recording that
// starts exactly on the song's step. Pure, so it can be tested without a microphone.

/** A piece of audio and the context frame (sample number) its first sample arrived at. */
export interface Block {
  frame: number;
  data: Float32Array;
}

/** Quieter than this at its loudest: the microphone gave nothing useful. */
export const SILENT_PEAK = 0.003;
/** At or above this the input was too loud and distorted. */
export const CLIP_PEAK = 0.99;
const TARGET_PEAK = 0.7; // about -3 dB
const MAX_BOOST = 8; // +18 dB: more would mostly raise the room's noise

/**
 * The take from the moment the song's first step was *heard* and sung.
 *
 * The step scheduled at `startTime` (context seconds) reaches the ears `outputLatency`
 * later, and the voice sung on it takes `inputLatency` to come back. `nudge` is the user's
 * correction (positive = my voice sounds late, move it earlier). Everything before is
 * dropped; gaps the system left stay silent, so what follows doesn't slide.
 */
export function alignTake(blocks: Block[], sampleRate: number, startTime: number, latency: number): Float32Array {
  const from = Math.round((startTime + latency) * sampleRate);
  const end = blocks.reduce((m, b) => Math.max(m, b.frame + b.data.length), from);
  const out = new Float32Array(end - from);
  for (const b of blocks) {
    const at = b.frame - from;
    if (at + b.data.length <= 0) continue;
    if (at >= 0) out.set(b.data, at);
    else out.set(b.data.subarray(-at), 0);
  }
  return out;
}

export function peakOf(samples: Float32Array): number {
  let p = 0;
  for (let i = 0; i < samples.length; i++) p = Math.max(p, Math.abs(samples[i]));
  return p;
}

/** How much to raise a take so it sits with the music (never lowers it). */
export function boostFor(peak: number): number {
  if (peak < SILENT_PEAK) return 1;
  return Math.max(1, Math.min(MAX_BOOST, TARGET_PEAK / peak));
}

/** The take at a good level, with a few ms of fade at the ends so it doesn't click. */
export function polish(samples: Float32Array, sampleRate: number): Float32Array {
  const gain = boostFor(peakOf(samples));
  const out = samples.map((v) => v * gain);
  const n = Math.min(Math.round(sampleRate * 0.004), out.length >> 1);
  for (let i = 0; i < n; i++) {
    out[i] *= i / n;
    out[out.length - 1 - i] *= i / n;
  }
  return out;
}
