// "Ecualizador que se ve": the channel's three EQ bands drawn on a recessed "screen" like the
// transport display — the live spectrum of the sound (after the EQ) as faint phosphor, the
// EQ response as an amber trace, and three LED points (Graves / Medios / Agudos) on it.
//
// Dragging is relative: the point follows the pointer from where you grabbed it (no jump),
// and a press anywhere in a band's zone grabs that band. While dragging, the curve is drawn
// from the unrounded value so it moves smoothly; only the stored value snaps to half dB.
// Shift while dragging = fine control. Each point is also a keyboard slider (arrows, Shift = 3 dB, Inicio/Supr = back to 0).
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EQ_MAX_DB, eqDb, freqOfX, snapDb, xOfFreq, type EqBand } from "./eqMath";

type Gains = Record<EqBand, number>;

interface Props {
  gains: Gains;
  /** Bands changed; `stroke` groups a drag into one undo step. */
  onChange: (patch: Partial<Gains>, stroke: string) => void;
  /** The live spectrum (undefined while the channel has no strip yet). */
  analyser: () => AnalyserNode | undefined;
}

const BANDS: EqBand[] = ["low", "mid", "high"];
/** Where each point sits: the shelves out where they reach (almost) their full gain. */
const HANDLE_FREQ: Record<EqBand, number> = { low: 60, mid: 1000, high: 12000 };
/** A press left of 300 Hz grabs Graves, right of 3 kHz Agudos, else Medios. */
const ZONE_EDGES = [300, 3000];
/** The curve is drawn a little past ±12 so a full boost doesn't touch the frame. */
const SHOW_DB = EQ_MAX_DB + 3;
/** Spectrum range shown, in dBFS. */
const SPEC_MIN = -100;
const SPEC_MAX = -20;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const fmt = (db: number) => (db === 0 ? "0" : `${db > 0 ? "+" : "−"}${Math.abs(db).toFixed(1).replace(/\.0$/, "")}`);
const bandAt = (f: number): EqBand => (f < ZONE_EDGES[0] ? "low" : f > ZONE_EDGES[1] ? "high" : "mid");

export function EqCurve({ gains, onChange, analyser }: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(260);
  // Height follows the width a little, so a wide panel doesn't get a flat strip.
  const h = Math.round(clamp(w * 0.5, 116, 168));
  const [live, setLive] = useState<{ band: EqBand; db: number } | null>(null);
  const [hover, setHover] = useState<EqBand | null>(null);
  const [silent, setSilent] = useState(true);
  const grab = useRef<{ band: EqBand; y: number; db: number; stroke: string; fine: boolean } | null>(null);
  const strokes = useRef(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(160, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // What's drawn: the stored gains, with the band being dragged at its unrounded value.
  const shown: Gains = live ? { ...gains, [live.band]: live.db } : gains;
  const padY = 10;
  const pxPerDb = (h - 2 * padY) / (2 * SHOW_DB);
  const yOf = (db: number) => padY + (SHOW_DB - clamp(db, -SHOW_DB, SHOW_DB)) * pxPerDb;
  const xOf = (f: number) => xOfFreq(f) * w;

  // Live spectrum: each pixel column takes the loudest bin of its frequency range, rises
  // fast and falls slowly (no flicker), drawn as a soft filled curve.
  const getAnalyser = useRef(analyser);
  getAnalyser.current = analyser;
  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ink = getComputedStyle(cv).getPropertyValue("--eq-spec").trim() || "rgba(235,231,223,0.22)";
    const step = 3;
    const cols = Math.floor(w / step) + 1;
    const level = new Float32Array(cols);
    let data = new Float32Array(0);
    let raf = 0;
    let quiet = true;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const a = getAnalyser.current();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!a) return;
      if (data.length !== a.frequencyBinCount) data = new Float32Array(a.frequencyBinCount);
      a.getFloatFrequencyData(data);
      const binHz = a.context.sampleRate / 2 / data.length;
      let loud = false;
      for (let i = 0; i < cols; i++) {
        const b0 = Math.min(data.length - 1, Math.floor(freqOfX((i * step) / w) / binHz));
        const b1 = Math.max(b0, Math.min(data.length - 1, Math.floor(freqOfX(((i + 1) * step) / w) / binHz)));
        let peak = -Infinity;
        for (let b = b0; b <= b1; b++) peak = Math.max(peak, data[b]);
        const v = clamp((peak - SPEC_MIN) / (SPEC_MAX - SPEC_MIN), 0, 1);
        level[i] = v > level[i] ? v : Math.max(v, level[i] - 0.02);
        if (level[i] > 0.03) loud = true;
      }
      const top = 6;
      const yAt = (i: number) => h - level[i] * (h - top);
      g.beginPath();
      g.moveTo(0, h);
      g.lineTo(0, yAt(0));
      for (let i = 1; i < cols; i++) g.quadraticCurveTo((i - 1) * step, yAt(i - 1), (i - 0.5) * step, (yAt(i - 1) + yAt(i)) / 2);
      g.lineTo(w, yAt(cols - 1));
      g.lineTo(w, h);
      g.closePath();
      const grad = g.createLinearGradient(0, top, 0, h);
      grad.addColorStop(0, ink);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fill();
      if (loud === quiet) {
        quiet = !loud;
        setSilent(quiet);
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [w, h]);

  // The curve: the real response of the three filters, sampled every 2 px.
  const pts: string[] = [];
  for (let x = 0; x <= w; x += 2) pts.push(`${x},${yOf(eqDb(shown, freqOfX(x / w))).toFixed(2)}`);
  const line = `M${pts.join("L")}`;
  const zeroY = yOf(0);
  const area = `${line}L${w},${zeroY}L0,${zeroY}Z`;

  const label = (b: EqBand) => t(`fx.${b}`);
  const commit = (b: EqBand, db: number, key: string) => {
    const v = snapDb(db);
    if (v !== gains[b]) onChange({ [b]: v }, key);
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const band = bandAt(freqOfX((e.clientX - r.left) / r.width));
    (e.currentTarget.querySelector(`[data-band="${band}"]`) as SVGElement | null)?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { band, y: e.clientY, db: gains[band], stroke: `eq-${band}-${++strokes.current}`, fine: e.shiftKey };
    setLive({ band, db: gains[band] });
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const gr = grab.current;
    if (!gr) {
      const r = e.currentTarget.getBoundingClientRect();
      setHover(bandAt(freqOfX((e.clientX - r.left) / r.width)));
      return;
    }
    // Shift = fine: a quarter of the speed, re-anchored so the point doesn't jump.
    const speed = e.shiftKey ? 0.25 : 1;
    if (gr.fine !== e.shiftKey) {
      gr.fine = e.shiftKey;
      gr.y = e.clientY;
      gr.db = live?.db ?? gr.db;
    }
    const db = clamp(gr.db + ((gr.y - e.clientY) * speed) / pxPerDb, -EQ_MAX_DB, EQ_MAX_DB);
    setLive({ band: gr.band, db });
    commit(gr.band, db, gr.stroke);
  };
  const end = () => {
    grab.current = null;
    setLive(null);
  };
  const onKey = (e: React.KeyboardEvent, b: EqBand) => {
    const step = e.shiftKey ? 3 : 0.5;
    const key = `eq-${b}-key`;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") commit(b, gains[b] + step, key);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") commit(b, gains[b] - step, key);
    else if (e.key === "Home" || e.key === "Delete") commit(b, 0, key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const flat = BANDS.every((b) => gains[b] === 0);
  const focus = live?.band ?? hover;
  return (
    <div className="eq">
      <div className="eq-head">
        <span className="field-label">{t("fx.eq")}</span>
        {!flat && (
          <button className="link" onClick={() => onChange({ low: 0, mid: 0, high: 0 }, `eq-flat-${++strokes.current}`)} title={t("fx.eqFlatHint")}>
            {t("fx.eqFlat")}
          </button>
        )}
      </div>
      <div className={`eq-screen ${live ? "dragging" : ""}`} ref={box} style={{ height: h }}>
        <canvas ref={canvas} style={{ width: w, height: h }} aria-hidden="true" />
        <svg
          width={w}
          height={h}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={() => setHover(null)}
        >
          {/* The band zones: the one under the pointer (or being dragged) lights up a little. */}
          {BANDS.map((b, i) => {
            const x0 = i === 0 ? 0 : xOf(ZONE_EDGES[i - 1]);
            const x1 = i === 2 ? w : xOf(ZONE_EDGES[i]);
            return <rect key={b} className={`eq-zone ${focus === b ? "lit" : ""}`} x={x0} y={0} width={x1 - x0} height={h} />;
          })}
          {[100, 1000, 10000].map((f) => (
            <line key={f} className="eq-grid" x1={xOf(f)} x2={xOf(f)} y1={0} y2={h} />
          ))}
          <line className="eq-zero" x1={0} x2={w} y1={zeroY} y2={zeroY} />
          <path className="eq-area" d={area} />
          <path className="eq-glow" d={line} />
          <path className="eq-line" d={line} />
          {BANDS.map((b) => {
            const x = xOf(HANDLE_FREQ[b]);
            const y = yOf(eqDb(shown, HANDLE_FREQ[b]));
            return (
              <g
                key={b}
                data-band={b}
                className={`eq-point ${focus === b ? "active" : ""} ${gains[b] !== 0 ? "moved" : ""}`}
                role="slider"
                tabIndex={0}
                aria-label={label(b)}
                aria-valuemin={-EQ_MAX_DB}
                aria-valuemax={EQ_MAX_DB}
                aria-valuenow={gains[b]}
                aria-valuetext={`${fmt(gains[b])} dB`}
                onDoubleClick={() => commit(b, 0, `eq-${b}-reset-${++strokes.current}`)}
                onKeyDown={(e) => onKey(e, b)}
              >
                <circle className="eq-halo" cx={x} cy={y} r={12} />
                <circle className="eq-led" cx={x} cy={y} r={5.5} />
              </g>
            );
          })}
        </svg>
        {silent && <span className="eq-silent">{t("fx.eqSilent")}</span>}
      </div>
      {/* Readouts under each point, like the labels under a hardware unit's knobs. */}
      <div className="eq-readouts" aria-hidden="true">
        {BANDS.map((b) => {
          const align = b === "low" ? "start" : b === "high" ? "end" : "center";
          const v = live?.band === b ? snapDb(live.db) : gains[b];
          return (
            <div
              key={b}
              className={`eq-readout ${align} ${focus === b ? "active" : ""} ${v !== 0 ? "moved" : ""}`}
              style={align === "center" ? { left: xOf(HANDLE_FREQ[b]) } : undefined}
            >
              <span className="eq-name">{label(b)}</span>
              <span className="eq-val">
                {fmt(v)}
                <small> dB</small>
              </span>
            </div>
          );
        })}
      </div>
      <p className="insp-note muted">{t("fx.eqHint")}</p>
    </div>
  );
}
