// Runs a scene on a canvas, in time with the studio engine: reads the speakers' signal and
// the playhead, asks the director where the song is, builds the Frame, paints, then adds
// what lives above every scene: the arrow, the cuts, the silence and the pigeons.
// It runs in two places: the full screen (`stage`) and, quietly, behind the studio.
import { studioEngine } from "../studio/engine";
import type { PlayMode, Song } from "../studio/song";
import { FlashGuard, Onset, bandMean, hash, logBands } from "./analysis";
import { actAt, isKick, isMinor, isSnare, planSong, restsFor, soundingHits, type Plan } from "./director";
import { ARROW, INK, PIGEON, VOID, sprite } from "./draw";
import { Post } from "./post";
import { TRAILS, bird, bootScene, calmScene, holdScene, idleScene, makeScene, type Frame, type Scene, type SceneId, type VisualHit, type VisualWords } from "./scenes";

export interface VisualsOptions {
  scene: SceneId;
  soft: boolean;
  /** What to call a song without a title. */
  title: string;
  words: VisualWords;
  /** Grows by one each time the user asks for a drop by hand. */
  drops?: number;
  /** Called on a drop, 8 bars or more after the last change ("Cambiar solas"). */
  onCut?: () => void;
}

const BANDS = 64;
const EIGHT_BARS = 128;
/** Playing for this long brings visitors. */
const PIGEONS_AFTER = 150;
/** Steps of darkness right before a drop, and of the start-up after Play. */
const HOLD = 2;
const BOOT = 16;
/**
 * Silence this long (seconds), with nothing coming, turns the picture off. It can't come
 * back to dark right away either: a sparse beat must never make the screen blink.
 */
const QUIET = 1.5;
const LIT = 2;

interface Pigeon {
  /** 0..1 across the bottom of the screen. */
  x: number;
  lands: number;
  leaves: number;
}

export class VisualsRenderer {
  /** Where scenes paint: the canvas itself, or a hidden one behind the glass. */
  private paper: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private post: Post | null = null;
  private raf = 0;
  private due = 0;
  private last = 0;
  private painter: Scene;
  private painting: SceneId;
  private idle: Scene | null = null;
  private boot: Scene | null = null;
  private startedAt = 0;
  private spectrum = new Uint8Array(1024);
  private wave = new Uint8Array(2048).fill(128);
  private bands = new Float32Array(BANDS);
  private kicks = new Onset(0.1, 0.13);
  private snares = new Onset(0.09, 0.16);
  private guard = new FlashGuard();
  private punch = 0;
  private plan: Plan = { total: 0, drops: [], calm: [] };
  private planned: { song: Song | null; mode: PlayMode; kick: Set<string>; snare: Set<string> } = { song: null, mode: "pattern", kick: new Set(), snare: new Set() };
  /** Step inside the pass (-1 = stopped), passes so far, and when the step started. */
  private index = -1;
  private pass = 0;
  private stepAt = 0;
  /** Hits that swing pushed a little later. */
  private pending: { at: number; hit: VisualHit }[] = [];
  private wasDrop = 0;
  private drops = 0;
  private dropAt = -Infinity;
  private handAt = -Infinity;
  private handDue = false;
  private cutAt = 0;
  private quiet = 0;
  private darkSince = 0;
  private litAt = -Infinity;
  private playedFor = 0;
  private arrow = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
  private pigeons: Pigeon[] = [];
  /** The scene that is leaving. */
  private old: { pic: HTMLCanvasElement; at: number } | null = null;

  /**
   * `lines` is about how many internal pixels tall the picture is: fewer = chunkier.
   * `fps` caps the one behind the studio so it stays cheap while you work. `stage` = the full
   * screen, with everything on.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private opts: VisualsOptions,
    private lines: number,
    private fps = 60,
    private stage = false,
  ) {
    this.post = stage ? Post.on(canvas) : null;
    this.paper = this.post ? document.createElement("canvas") : canvas;
    this.g = this.paper.getContext("2d", { alpha: false })!;
    this.painting = opts.scene;
    this.painter = makeScene(opts.scene);
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.found);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** The graphics driver restarted (sleep, a new screen): start the glass again. */
  private lost = (e: Event) => e.preventDefault();
  private found = () => {
    if (this.post) this.post = new Post(this.canvas.getContext("webgl2") as WebGL2RenderingContext);
  };

  set(opts: VisualsOptions) {
    if ((opts.drops ?? 0) > (this.opts.drops ?? 0)) this.handDue = true;
    this.opts = opts;
    if (opts.scene === this.painting) return;
    // On a drop it cuts, like a VJ would; any other time the old scene is dragged away.
    const now = performance.now();
    if (this.stage && this.index >= 0 && this.paper.width && (opts.soft || now - this.dropAt > 300)) {
      const pic = document.createElement("canvas");
      pic.width = this.paper.width;
      pic.height = this.paper.height;
      pic.getContext("2d")!.drawImage(this.paper, 0, 0);
      this.old = { pic, at: now };
    }
    this.painting = opts.scene;
    this.painter = makeScene(opts.scene);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.canvas.removeEventListener("webglcontextrestored", this.found);
    this.post?.dispose();
  }

  /** A click on the picture (0..1): pigeons don't like it. */
  poke(x: number, y: number) {
    if (y < 0.8) return;
    const now = performance.now() / 1000;
    for (const p of this.pigeons) if (Math.abs(p.x - x) < 0.12 && now > p.lands) p.leaves = Math.min(p.leaves, now + Math.abs(p.x - x));
  }

  /** Whole-number zoom, so every internal pixel is the same size on screen. */
  private fit(): { coverX: number; coverY: number } | null {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(c.clientWidth * dpr);
    const ph = Math.round(c.clientHeight * dpr);
    if (!pw || !ph) return null;
    const zoom = Math.max(1, Math.round(ph / this.lines));
    const w = Math.ceil(pw / zoom);
    const h = Math.ceil(ph / zoom);
    if (this.paper.width !== w || this.paper.height !== h) {
      this.paper.width = w;
      this.paper.height = h;
      // Resizing wipes the canvas: scenes that paint over themselves start clean.
      this.painter = makeScene(this.painting);
      this.idle = null;
    }
    if (this.post && (c.width !== pw || c.height !== ph)) {
      c.width = pw;
      c.height = ph;
    }
    return { coverX: pw / (w * zoom), coverY: ph / (h * zoom) };
  }

  private study(song: Song | null, mode: PlayMode) {
    if (song === this.planned.song && mode === this.planned.mode) return;
    const ids = (test: typeof isKick) => new Set(song?.channels.filter(test).map((c) => c.id));
    this.planned = { song, mode, kick: ids(isKick), snare: ids(isSnare) };
    this.plan = song ? planSong(song, mode) : { total: 0, drops: [], calm: [] };
  }

  /** What starts now. Follows the engine step by step. */
  private listen(now: number, song: Song | null, mode: PlayMode, index: number): VisualHit[] {
    if (index !== this.index && song) {
      if (this.index < 0) {
        this.pass = 0;
        this.cutAt = this.startedAt = index;
        this.boot = this.stage ? bootScene() : null;
      } else if (index < this.index) this.pass++;
      this.index = index;
      this.stepAt = now;
      for (const h of soundingHits(song, mode, index)) {
        const row = song.channels.findIndex((c) => c.id === h.channelId);
        if (row < 0) continue;
        this.pending.push({
          at: now + h.offset * 1000,
          hit: { name: song.channels[row].name, row, rows: song.channels.length, col: index % 16, velocity: h.velocity, kick: this.planned.kick.has(h.channelId), snare: this.planned.snare.has(h.channelId), minor: isMinor(song.channels[row]) },
        });
      }
    }
    const out = this.pending.filter((p) => p.at <= now).map((p) => p.hit);
    this.pending = this.pending.filter((p) => p.at > now);
    return out;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    // Keep the remainder: on a 75 or 144 Hz screen the cap still averages out right.
    const gap = 1000 / this.fps;
    if (now < this.due - 1) return;
    this.due = Math.max(this.due + gap, now);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const cover = this.fit();
    if (!cover) return;

    const engine = studioEngine();
    const tap = engine.outputTap();
    tap.getByteFrequencyData(this.spectrum);
    tap.getByteTimeDomainData(this.wave);
    logBands(this.spectrum, engine.ctx.sampleRate, BANDS, this.bands);
    const bass = bandMean(this.bands, 0, 0.2);
    let peak = 0;
    for (let i = 0; i < this.wave.length; i += 4) peak = Math.max(peak, Math.abs(this.wave[i] - 128));
    const level = Math.min(1, peak / 110);
    const heardKick = this.kicks.feed(bass, dt);
    const heardSnare = this.snares.feed(bandMean(this.bands, 0.3, 0.6), dt);

    const song = engine.heardSong();
    const mode = engine.heardMode();
    const head = engine.playhead();
    this.study(song, mode);
    const { g, paper } = this;
    const { soft } = this.opts;
    const base = {
      g, w: paper.width, h: paper.height, t: now / 1000, dt, bands: this.bands, wave: this.wave, level, bass, song,
      title: song?.title || this.opts.title, words: this.opts.words, soft, bare: !this.stage,
      flash: () => this.guard.allow(now / 1000, soft),
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;

    if (!head) {
      // Behind the studio the place just goes on, with nobody playing.
      if (!this.stage) this.idle = this.painter;
      else if (this.index >= 0 || !this.idle) this.idle = idleScene();
      this.index = -1;
      this.pending = [];
      this.punch = this.wasDrop = this.quiet = this.playedFor = this.darkSince = 0;
      this.dropAt = -Infinity;
      this.pigeons = [];
      this.old = null;
      this.idle({ ...base, kick: false, snare: false, punch: 0, steps: 0, build: 0, drop: 0, progress: 0, calm: false, drops: 0, dropAge: Infinity, hits: [], aim: () => {} });
      this.post?.draw(paper, { dt, trail: 0, punch: 0, build: 0, drop: 0, soft, ...cover });
      return;
    }

    const hits = this.listen(now, song, mode, head.index ?? head.songStep);
    // The song knows its own drums; when it has none (a loop, a recording), listen.
    const strike = hits.reduce((m, h) => (h.kick ? Math.max(m, h.velocity) : m), 0);
    const kick = this.planned.kick.size ? strike > 0 : heardKick;
    const snare = this.planned.snare.size ? hits.some((h) => h.snare) : heardSnare;
    this.punch = kick ? Math.max(this.punch, this.planned.kick.size ? strike : 1) : this.punch * Math.exp(-dt / 0.09);

    const perStep = 60 / (song?.bpm ?? 120) / 4;
    const steps = this.pass * this.plan.total + this.index + Math.min(0.99, (now - this.stepAt) / 1000 / perStep);
    const act = actAt(this.plan, steps);
    // A drop by hand: the same shape, in seconds.
    // One at a time, however fast the button is pressed: a string of them would flicker.
    const asked = this.handDue && now - this.handAt > 900;
    if (asked) this.handAt = now;
    this.handDue = false;
    const hand = (now - this.handAt) / 1000;
    if (hand < 4) {
      act.drop = Math.max(act.drop, hand < 1 ? 1 : 1 - (hand - 1) / 3);
      act.build = 0;
      act.calm = false;
    }
    if ((act.drop === 1 && this.wasDrop < 1) || asked) {
      this.drops++;
      this.dropAt = now;
      if (steps - this.cutAt >= EIGHT_BARS - 1 && hand > 4) {
        this.cutAt = steps;
        this.opts.onCut?.();
      }
    }
    this.wasDrop = act.drop;
    if (soft) act.drop *= 0.5;

    const frame: Frame = {
      ...base, kick, snare, punch: this.punch, steps, ...act, drops: this.drops, dropAge: (now - this.dropAt) / 1000, hits,
      aim: (x: number, y: number) => {
        this.arrow.tx = x;
        this.arrow.ty = y;
      },
    };
    this.quiet = level < 0.04 ? this.quiet + dt : 0;
    this.playedFor += dt;
    const since = steps - this.startedAt;
    // The light only lingers at full on the drop itself; the rest of the time blacks stay black.
    let trail = TRAILS[this.painting] * (act.drop === 1 ? 1 : 0.55);
    if (!this.stage) {
      this.painter(frame);
    } else if (this.boot && since < BOOT && hand > 4) {
      trail = 0;
      this.boot({ ...frame, steps: since });
    } else if (this.darkSince || (this.quiet > QUIET && now - this.litAt > LIT * 1000 && !!song && restsFor(song, mode, this.index, 8))) {
      this.darkSince ||= now;
      this.dark(now, (now - this.darkSince) / 1000, frame);
      if (this.quiet === 0) {
        this.darkSince = 0;
        this.litAt = now;
      }
    } else if (!soft && act.build > 1 - HOLD / 16) {
      trail = 0;
      holdScene(frame);
    } else if (act.calm) {
      trail = 0;
      calmScene(frame);
    } else {
      this.boot = null;
      this.painter(frame);
      this.leave(now);
      if (!soft) this.corrupt(now, act.drop);
      this.point(dt);
      this.visit(now / 1000);
    }
    this.post?.draw(paper, { dt, trail, punch: this.punch, build: act.build, drop: act.drop, soft, ...cover });
  };

  /** Silence: the picture closes into a line, and then only a cursor is left. */
  private dark(now: number, since: number, frame: Frame) {
    const { g, paper } = this;
    const { width: w, height: h } = paper;
    if (this.opts.soft && since < 0.6) {
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(0, 0, w, h);
      return;
    }
    if (since < 0.3) {
      const tall = Math.max(2, Math.round(h * 0.5 * (1 - since / 0.3) ** 2));
      g.fillStyle = VOID;
      g.fillRect(0, 0, w, h);
      g.fillStyle = INK;
      g.fillRect(0, Math.round((h - tall) / 2), w, Math.max(2, Math.min(tall, 3)));
      return;
    }
    g.fillStyle = VOID;
    g.fillRect(0, 0, w, h);
    if (Math.floor(now / 530) % 2 === 0) {
      g.fillStyle = INK;
      g.fillRect(Math.round(w * 0.06), Math.round(h * 0.08), Math.round(h * 0.022), Math.round(h * 0.045));
    }
    if (since > 2) bird(frame, w / 2, Math.round(h * 0.6), Math.max(1, Math.round(h / 190)));
  }

  /** The scene that is leaving shrinks into a window and gets thrown off the desk. */
  private leave(now: number) {
    if (!this.old) return;
    const { g, paper } = this;
    const { pic, at } = this.old;
    const age = (now - at) / 1000;
    const { width: w, height: h } = paper;
    if (age > (this.opts.soft ? 0.6 : 0.5)) {
      this.old = null;
      return;
    }
    if (this.opts.soft) {
      g.globalAlpha = 1 - age / 0.6;
      g.drawImage(pic, 0, 0, w, h);
      g.globalAlpha = 1;
      return;
    }
    const k = 1 - 0.4 * Math.min(1, age / 0.18);
    const off = Math.max(0, (age - 0.18) / 0.32) ** 2;
    const x = ((1 - k) / 2) * w + off * w * 1.1;
    const y = ((1 - k) / 2) * h + off * h * 0.4;
    g.fillStyle = INK;
    g.fillRect(x - 2, y - 13, w * k + 4, h * k + 15);
    g.imageSmoothingEnabled = false;
    g.drawImage(pic, x, y, w * k, h * k);
    this.arrow.tx = x + w * k * 0.7;
    this.arrow.ty = y - 6;
  }

  /** The arrow: somebody seems to be using this computer. */
  private point(dt: number) {
    const a = this.arrow;
    a.vx += ((a.tx - a.x) * 260 - a.vx * 26) * dt;
    a.vy += ((a.ty - a.y) * 260 - a.vy * 26) * dt;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    sprite(this.g, ARROW, a.x, a.y + this.punch * 3, Math.max(1, Math.round(this.lines / 200)), VOID, INK);
  }

  /** Nobody announces them. */
  private visit(t: number) {
    if (this.playedFor > PIGEONS_AFTER && !this.pigeons.length)
      this.pigeons = [0.22, 0.31, 0.74].map((x, i) => ({ x, lands: t + 1 + i * 1.7, leaves: t + 60 + i * 0.4 }));
    const { width: w, height: h } = this.paper;
    const k = 3;
    for (const [i, p] of this.pigeons.entries()) {
      const coming = clamp01((p.lands - t) / 1.6);
      const going = clamp01((t - p.leaves) / 1.8);
      if (coming >= 1 || going >= 1) continue;
      const away = coming || going;
      const x = p.x * w + (coming ? 1 : -1) * away * w * 0.5;
      const y = h - 10 * k - away * h * 0.9;
      const pose = away ? (Math.floor(t * 12) % 2 ? PIGEON.fly : PIGEON.up) : this.punch > 0.4 || hash(Math.floor(t * 1.5), i) > 0.82 ? PIGEON.down : PIGEON.up;
      sprite(this.g, pose, x - 6 * k, y, k, "#8c8c8c", INK, i === 2 && !away);
    }
    if (this.pigeons.length && this.pigeons.every((p) => t > p.leaves + 2)) {
      this.pigeons = [];
      this.playedFor = 0;
    }
  }

  /** Torn rows and misplaced blocks: a little on kicks, a lot on the drop. */
  private corrupt(now: number, drop: number) {
    const force = Math.max(0, this.punch - 0.55) * (0.7 + drop * 2);
    if (force <= 0) return;
    const { g, paper } = this;
    const { width: w, height: h } = paper;
    const seed = Math.floor(now / 50);
    const cuts = 1 + Math.floor(force * 6);
    for (let i = 0; i < cuts; i++) {
      const y = Math.floor(hash(seed, i) * h);
      const tall = Math.max(2, Math.floor(hash(seed, i + 40) * h * 0.09));
      const dx = Math.round((hash(seed, i + 80) - 0.5) * w * 0.16 * force);
      g.drawImage(paper, 0, y, w, tall, dx, y, w, tall);
    }
    if (drop > 0.6) {
      const bw = Math.floor(w * 0.18);
      const bh = Math.floor(h * 0.16);
      g.drawImage(paper, hash(seed, 7) * (w - bw), hash(seed, 8) * (h - bh), bw, bh, hash(seed, 9) * (w - bw), hash(seed, 10) * (h - bh), bw, bh);
    }
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
