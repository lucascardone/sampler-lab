// Overview of a deck's track: the waveform, a tick on every bar (stronger every 4 bars, the
// "1" marked), the loop window and the playhead. Click to jump there (the "Ir a…" buttons in
// the deck do the same without the mouse). Redraws on an animation frame while it plays.
import { useEffect, useRef } from "react";
import type { DeckView } from "./mixEngine";

interface Props {
  deck: DeckView;
  /** CSS custom property with the deck's colour, e.g. "--accent". */
  color: string;
  label: string;
  onSeek: (pos: number) => void;
  getPosition: () => number;
}

export function Waveform({ deck, color, label, onSeek, getPosition }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = ref.current;
      if (!c) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const css = getComputedStyle(c);
      const ink = css.getPropertyValue(color).trim() || "#ffb547";
      const dur = deck.duration;
      const x = (sec: number) => (dur > 0 ? (sec / dur) * w : 0);
      // Loop window.
      if (deck.loop) {
        g.fillStyle = css.getPropertyValue("--accent-soft").trim() || "rgba(255,183,77,.15)";
        g.fillRect(x(deck.loop.start), 0, Math.max(2, x(deck.loop.end) - x(deck.loop.start)), h);
      }
      // Bars.
      if (deck.grid && dur > 0) {
        const bar = deck.grid.beat * 4;
        const n = Math.ceil((dur - deck.grid.offset) / bar);
        const step = n > 400 ? 4 : 1; // don't paint a wall of lines on long tracks
        for (let i = 0; i < n; i += step) {
          const sx = Math.round(x(deck.grid.offset + i * bar)) + 0.5;
          g.fillStyle = i === 0 ? ink : i % 16 === 0 ? "rgba(255,255,255,.35)" : i % 4 === 0 ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.06)";
          g.fillRect(sx, 0, i === 0 ? 2 : 1, h);
        }
      }
      // Waveform (mirrored peaks).
      const peaks = deck.peaks;
      if (peaks) {
        g.fillStyle = ink;
        g.globalAlpha = 0.85;
        const cols = peaks.length;
        const bw = w / cols;
        for (let i = 0; i < cols; i++) {
          const a = Math.max(1, peaks[i] * (h * 0.46));
          g.fillRect(i * bw, h / 2 - a, Math.max(1, bw - 0.5), a * 2);
        }
        g.globalAlpha = 1;
      }
      // Played part dimmed, playhead on top.
      const pos = getPosition();
      const px = x(pos);
      g.fillStyle = "rgba(0,0,0,.35)";
      g.fillRect(0, 0, px, h);
      g.fillStyle = "#fff";
      g.fillRect(Math.round(px), 0, 2, h);
      if (deck.playing) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [deck, color, getPosition]);

  return (
    <canvas
      ref={ref}
      className="mix-wave"
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        if (!deck.duration) return;
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * deck.duration);
      }}
    />
  );
}
