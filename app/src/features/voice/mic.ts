// The microphone, straight into the studio's own AudioContext: every block arrives stamped
// with the context's sample count, the same clock the song is scheduled on, so a take can be
// placed on the exact step (take.ts). It is never sent to the speakers.
import type { Block } from "./take";

/** Mixes the input to mono and posts it in batches with the frame each one starts at. */
const WORKLET = `registerProcessor("sl-mic", class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; this.from = 0; }
  flush() {
    if (!this.n) return;
    const data = this.buf.slice(0, this.n);
    this.n = 0;
    this.port.postMessage({ frame: this.from, data }, [data.buffer]);
  }
  process(inputs) {
    const inp = inputs[0];
    if (!inp || !inp.length) { this.flush(); return true; }
    if (!this.n) this.from = currentFrame;
    const len = inp[0].length;
    for (let i = 0; i < len; i++) {
      let v = 0;
      for (const ch of inp) v += ch[i];
      this.buf[this.n + i] = v / inp.length;
    }
    this.n += len;
    if (this.n + len > this.buf.length) this.flush();
    return true;
  }
});`;

export type MicProblem = "denied" | "none" | "busy" | "unsupported";

/** Why the microphone couldn't be opened, for the message to show. */
export function micProblem(e: unknown): MicProblem {
  const name = (e as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "unsupported";
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
function loadWorklet(ctx: AudioContext): Promise<void> {
  let job = loaded.get(ctx);
  if (!job) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    job = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    loaded.set(ctx, job);
    job.catch(() => loaded.delete(ctx));
  }
  return job;
}

export class Mic {
  /** Id and name of the device in use. */
  readonly deviceId: string;
  /** What the system says the input takes to arrive (seconds; 0 if it doesn't say). */
  readonly latency: number;
  /** Called with the peak of every batch (~20 ms), recording or not. */
  onPeak: (peak: number) => void = () => {};
  /** The device went away (unplugged). */
  onLost: () => void = () => {};
  private blocks: Block[] | null = null;

  private constructor(
    private stream: MediaStream,
    private nodes: AudioNode[],
    port: MessagePort,
  ) {
    const track = stream.getAudioTracks()[0];
    const s = track.getSettings() as MediaTrackSettings & { latency?: number };
    this.deviceId = s.deviceId ?? "";
    this.latency = s.latency && s.latency < 0.5 ? s.latency : 0;
    track.onended = () => this.onLost();
    port.onmessage = (e: MessageEvent<Block>) => {
      const { data } = e.data;
      let peak = 0;
      for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
      this.blocks?.push(e.data);
      this.onPeak(peak);
    };
  }

  /** Open a microphone ("" = the system's). Asks for permission the first time. */
  static async open(ctx: AudioContext, deviceId: string): Promise<Mic> {
    if (!navigator.mediaDevices?.getUserMedia || !ctx.audioWorklet) throw new Error("no getUserMedia");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId && { deviceId: { ideal: deviceId } }),
        channelCount: { ideal: 1 },
        // Made for calls: they cut consonants, pump the volume and add delay.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    try {
      await ctx.resume();
      await loadWorklet(ctx);
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "sl-mic", { numberOfInputs: 1, numberOfOutputs: 1 });
      // The browser only runs nodes that lead to the output: this one arrives there silent.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(node).connect(mute).connect(ctx.destination);
      return new Mic(stream, [src, node, mute], node.port);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }

  start() {
    this.blocks = [];
  }

  /** Stop keeping audio and hand over what came in. */
  stop(): Block[] {
    const b = this.blocks ?? [];
    this.blocks = null;
    return b;
  }

  close() {
    this.blocks = null;
    this.onPeak = this.onLost = () => {};
    this.nodes.forEach((n) => n.disconnect());
    this.stream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
  }
}

export async function listMics(): Promise<{ id: string; label: string }[]> {
  const all = await navigator.mediaDevices.enumerateDevices();
  // "default" and "communications" are Windows' aliases of a device already in the list.
  return all.filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "communications").map((d) => ({ id: d.deviceId, label: d.label }));
}
