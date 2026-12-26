// Runs a scene on a canvas, in time with the studio engine: reads the speakers' signal and
// the playhead, builds the Frame, paints, then corrupts the picture a little on hits.
// Two of these can run at once (the small monitor in the top bar and the full screen).
import { studioEngine } from "../studio/engine";
import { hitsAt } from "../studio/song";
import { FlashGuard, Onset, bandMean, hash, logBands, phraseBreak } from "./analysis";
import { makeScene, type Scene, type SceneId, type VisualHit } from "./scenes";

export interface VisualsOptions {
  scene: SceneId;
  soft: boolean;
  /** What to call a song without a title. */
  title: string;
  dialogs: string[];
  /** Called every 8 bars of playback ("Cambiar solas"). */
  onEightBars?: () => void;
}

const BANDS = 64;
const EIGHT_BARS = 128;

export class VisualsRenderer {
  private g: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private painter: Scene;
  private painting: SceneId;
  private spectrum = new Uint8Array(1024);
  private wave = new Uint8Array(2048).fill(128);
  private bands = new Float32Array(BANDS);
  private kicks = new Onset(0.1, 0.13);
  private snares = new Onset(0.09, 0.16);
  private guard = new FlashGuard();
  private punch = 0;
  /** Steps heard since playback started, and the wall clock of the last one. */
  private count = 0;
  private stepAt = 0;
  private lastStep: string | null = null;

  /**
   * `lines` is about how many internal pixels tall the picture is: fewer = chunkier.
   * `fps` caps the small monitor so it stays cheap while you work.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private opts: VisualsOptions,
    private lines: number,
    private fps = 60,
  ) {
    this.g = canvas.getContext("2d", { alpha: false })!;
    this.painting = opts.scene;
    this.painter = makeScene(opts.scene);
    this.raf = requestAnimationFrame(this.tick);
  }

  set(opts: VisualsOptions) {
    this.opts = opts;
    if (opts.scene !== this.painting) {
      this.painting = opts.scene;
      this.painter = makeScene(opts.scene);
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  /** Whole-number zoom, so every internal pixel is the same size on screen. */
  private fit() {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const pw = c.clientWidth * dpr;
    const ph = c.clientHeight * dpr;
    if (!pw || !ph) return false;
    const zoom = Math.max(1, Math.round(ph / this.lines));
    const w = Math.ceil(pw / zoom);
    const h = Math.ceil(ph / zoom);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      // Resizing wipes the canvas: scenes that paint over themselves start clean.
      this.painter = makeScene(this.painting);
    }
    return true;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (now - this.last < 1000 / this.fps - 2) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.fit()) return;

    const engine = studioEngine();
    const tap = engine.outputTap();
    tap.getByteFrequencyData(this.spectrum);
    tap.getByteTimeDomainData(this.wave);
    logBands(this.spectrum, engine.ctx.sampleRate, BANDS, this.bands);
    const bass = bandMean(this.bands, 0, 0.2);
    const mid = bandMean(this.bands, 0.3, 0.6);
    const high = bandMean(this.bands, 0.65, 0.95);
    let peak = 0;
    for (let i = 0; i < this.wave.length; i += 4) peak = Math.max(peak, Math.abs(this.wave[i] - 128));
    const level = Math.min(1, peak / 110);
    const kick = this.kicks.feed(bass, dt);
    const snare = this.snares.feed(mid, dt);
    this.punch = kick ? 1 : Math.max(0, this.punch - dt * 4.5);

    const song = engine.heardSong();
    const hits: VisualHit[] = [];
    const head = engine.playhead();
    if (!head) {
      this.lastStep = null;
      this.count = 0;
    } else if (song) {
      const key = `${head.songStep}|${Object.entries(head.patterns).join()}`;
      if (key !== this.lastStep) {
        if (this.lastStep !== null) this.count++;
        this.lastStep = key;
        this.stepAt = now;
        for (const [id, step] of Object.entries(head.patterns)) {
          const p = song.patterns.find((x) => x.id === id);
          if (!p) continue;
          for (const h of hitsAt(song, p, step)) {
            const row = song.channels.findIndex((c) => c.id === h.channelId);
            if (row < 0 || song.channels[row].mute) continue;
            hits.push({ name: song.channels[row].name, row, rows: song.channels.length, col: step % 16, velocity: h.velocity });
          }
        }
        if (this.count > 0 && this.count % EIGHT_BARS === 0) this.opts.onEightBars?.();
      }
    }
    const perStep = 60 / (song?.bpm ?? 120) / 4;
    const steps = head ? this.count + Math.min(0.99, (now - this.stepAt) / 1000 / perStep) : (now / 1000) * 2;

    const { g, canvas } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    this.painter({
      g, w: canvas.width, h: canvas.height, t: now / 1000, dt,
      bands: this.bands, wave: this.wave, level, bass, mid, high, kick, snare, punch: this.punch,
      steps: head ? steps : steps % 32, hits, song,
      title: song?.title || this.opts.title,
      dialogs: this.opts.dialogs,
      soft: this.opts.soft,
      flash: () => this.guard.allow(now / 1000, this.opts.soft),
    });
    if (!this.opts.soft) this.corrupt(now, head ? phraseBreak(steps) : 0);
  };

  /** Torn rows and misplaced blocks: on kicks, and more as the phrase breaks. */
  private corrupt(now: number, brk: number) {
    const force = Math.max(0, this.punch - 0.55) * 1.6 + brk * this.punch * 0.9;
    if (force <= 0) return;
    const { g, canvas } = this;
    const { width: w, height: h } = canvas;
    const seed = Math.floor(now / 50);
    const cuts = 1 + Math.floor(force * 6);
    for (let i = 0; i < cuts; i++) {
      const y = Math.floor(hash(seed, i) * h);
      const tall = Math.max(2, Math.floor(hash(seed, i + 40) * h * 0.09));
      const dx = Math.round((hash(seed, i + 80) - 0.5) * w * 0.16 * force);
      g.drawImage(canvas, 0, y, w, tall, dx, y, w, tall);
    }
    if (brk > 0.4) {
      const bw = Math.floor(w * 0.18);
      const bh = Math.floor(h * 0.16);
      g.drawImage(canvas, hash(seed, 7) * (w - bw), hash(seed, 8) * (h - bh), bw, bh, hash(seed, 9) * (w - bw), hash(seed, 10) * (h - bh), bw, bh);
    }
  }
}
