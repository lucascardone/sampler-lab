// "Ecualizador que se ve": the channel's three EQ bands as a curve with three points you
// drag up or down (Graves / Medios / Agudos), drawn over the live spectrum of the sound
// right after the EQ, so you see what you're boosting or taking out while it plays.
// Each point is also a keyboard slider (arrows, Shift = 3 dB, Inicio = back to 0).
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

const H = 132;
const PAD_Y = 14;
/** Where each point sits on the axis: the shelves out where they reach their full gain. */
const HANDLE_FREQ: Record<EqBand, number> = { low: 70, mid: 1000, high: 12000 };
const BANDS: EqBand[] = ["low", "mid", "high"];
/** Spectrum range shown, in dBFS. */
const SPEC_MIN = -96;
const SPEC_MAX = -12;

const yOfDb = (db: number) => PAD_Y + ((EQ_MAX_DB - db) / (2 * EQ_MAX_DB)) * (H - 2 * PAD_Y);
const dbOfY = (y: number) => EQ_MAX_DB - ((y - PAD_Y) / (H - 2 * PAD_Y)) * 2 * EQ_MAX_DB;
const fmt = (db: number) => `${db > 0 ? "+" : ""}${db} dB`;

export function EqCurve({ gains, onChange, analyser }: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(280);
  const [drag, setDrag] = useState<EqBand | null>(null);
  const [silent, setSilent] = useState(true);
  const strokes = useRef(0);
  const stroke = useRef("");

  // Follow the panel's width.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(160, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Live spectrum, redrawn every frame while the panel is open.
  const getAnalyser = useRef(analyser);
  getAnalyser.current = analyser;
  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(H * dpr);
    const color = getComputedStyle(cv).getPropertyValue("--spec").trim() || "rgba(255,181,71,0.35)";
    let data = new Float32Array(0);
    let raf = 0;
    let quiet = true;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const a = getAnalyser.current();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, H);
      if (!a) return;
      if (data.length !== a.frequencyBinCount) data = new Float32Array(a.frequencyBinCount);
      a.getFloatFrequencyData(data);
      const nyquist = a.context.sampleRate / 2;
      let loud = false;
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= w; x += 2) {
        const bin = Math.min(data.length - 1, Math.round((freqOfX(x / w) / nyquist) * data.length));
        const v = Math.max(0, Math.min(1, (data[bin] - SPEC_MIN) / (SPEC_MAX - SPEC_MIN)));
        if (v > 0.02) loud = true;
        g.lineTo(x, H - v * (H - 4));
      }
      g.lineTo(w, H);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      if (loud === quiet) {
        quiet = !loud;
        setSilent(quiet);
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [w]);

  // The curve: the real response of the three filters.
  const pts: string[] = [];
  for (let x = 0; x <= w; x += 3) pts.push(`${x},${yOfDb(Math.max(-EQ_MAX_DB - 2, Math.min(EQ_MAX_DB + 2, eqDb(gains, freqOfX(x / w))))).toFixed(1)}`);
  const line = `M${pts.join(" L")}`;
  const area = `${line} L${w},${yOfDb(0)} L0,${yOfDb(0)} Z`;

  const label = (b: EqBand) => t(`fx.${b}`);
  const set = (b: EqBand, db: number, key: string) => {
    const v = snapDb(db);
    if (v !== gains[b]) onChange({ [b]: v }, key);
  };

  const onDown = (e: React.PointerEvent, b: EqBand) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as Element).closest("svg")?.setPointerCapture(e.pointerId);
    (e.currentTarget as SVGElement).focus();
    stroke.current = `eq-${b}-${++strokes.current}`;
    setDrag(b);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const r = e.currentTarget.getBoundingClientRect();
    set(drag, dbOfY(e.clientY - r.top), stroke.current);
  };
  const onKey = (e: React.KeyboardEvent, b: EqBand) => {
    const step = e.shiftKey ? 3 : 0.5;
    const key = `eq-${b}-key`;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") set(b, gains[b] + step, key);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") set(b, gains[b] - step, key);
    else if (e.key === "Home" || e.key === "Delete") set(b, 0, key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const freqTicks = [100, 1000, 10000];
  const flat = BANDS.every((b) => gains[b] === 0);
  return (
    <div className="eq-curve">
      <div className="eq-head">
        <span className="field-label">{t("fx.eq")}</span>
        {!flat && (
          <button className="link" onClick={() => onChange({ low: 0, mid: 0, high: 0 }, `eq-flat-${++strokes.current}`)} title={t("fx.eqFlatHint")}>
            {t("fx.eqFlat")}
          </button>
        )}
      </div>
      <div className="eq-box" ref={box} style={{ height: H }}>
        <canvas ref={canvas} style={{ width: w, height: H }} aria-hidden="true" />
        <svg
          width={w}
          height={H}
          onPointerMove={onMove}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          className={drag ? "dragging" : ""}
        >
          {[-6, 6].map((db) => (
            <line key={db} className="eq-grid" x1={0} x2={w} y1={yOfDb(db)} y2={yOfDb(db)} />
          ))}
          {freqTicks.map((f) => (
            <line key={f} className="eq-grid" x1={xOfFreq(f) * w} x2={xOfFreq(f) * w} y1={0} y2={H} />
          ))}
          <line className="eq-zero" x1={0} x2={w} y1={yOfDb(0)} y2={yOfDb(0)} />
          <path className="eq-area" d={area} />
          <path className="eq-line" d={line} />
          {BANDS.map((b) => {
            const x = xOfFreq(HANDLE_FREQ[b]) * w;
            const y = yOfDb(gains[b]);
            const above = gains[b] <= 0;
            return (
              <g
                key={b}
                className={`eq-handle ${drag === b ? "active" : ""} ${gains[b] !== 0 ? "moved" : ""}`}
                role="slider"
                tabIndex={0}
                aria-label={label(b)}
                aria-valuemin={-EQ_MAX_DB}
                aria-valuemax={EQ_MAX_DB}
                aria-valuenow={gains[b]}
                aria-valuetext={fmt(gains[b])}
                onPointerDown={(e) => onDown(e, b)}
                onDoubleClick={() => set(b, 0, `eq-${b}-reset`)}
                onKeyDown={(e) => onKey(e, b)}
              >
                <circle className="eq-hit" cx={x} cy={y} r={16} />
                <circle className="eq-dot" cx={x} cy={y} r={7} />
                <text className="eq-label" x={x} y={above ? y - 13 : y + 21} textAnchor={b === "low" ? "start" : b === "high" ? "end" : "middle"} dx={b === "low" ? -8 : b === "high" ? 8 : 0}>
                  {label(b)} {gains[b] !== 0 ? fmt(gains[b]) : ""}
                </text>
              </g>
            );
          })}
        </svg>
        {silent && <span className="eq-silent">{t("fx.eqSilent")}</span>}
      </div>
      <p className="insp-note muted">{t("fx.eqHint")}</p>
    </div>
  );
}
