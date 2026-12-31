// "Ecualizador que se ve": the channel EQ drawn on a recessed "screen" like the transport
// display — the live spectrum of the sound (after the EQ) as faint phosphor, the EQ response
// as an amber trace, and five LED points on it:
//   Cortar graves · Graves · Medios · Agudos · Cortar agudos
// Graves/Agudos go up and down; Medios goes anywhere (where and how much) and has a width;
// the two cuts slide in from the ends of the screen. "Agrandar" opens the same EQ big, with
// the frequency and dB scales written on it.
//
// Dragging is relative: the point follows the pointer from where you grabbed it (no jump),
// and a press anywhere grabs the closest point. While dragging, the curve is drawn from the
// unrounded value so it moves smoothly; only the stored value snaps. Shift = fine control.
// Each point is also a keyboard slider (arrows; Shift = bigger steps; Inicio/Supr = reset).
import { decimalMark } from "../../lib/numfmt";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import {
  EQ_MAX_DB,
  FLAT_EQ,
  HIGH_CUT_RANGE,
  LOW_CUT_RANGE,
  MID_RANGE,
  MID_WIDTHS,
  Q_RANGE,
  eqDb,
  eqIsFlat,
  formatHz,
  freqOfX,
  midWidthOf,
  snapDb,
  snapHz,
  xOfFreq,
  type EqHandle,
  type EqSettings,
  type MidWidth,
} from "./eqMath";
import { EQ_CUT_OFF_HIGH, EQ_CUT_OFF_LOW } from "./song";

interface Props {
  eq: EqSettings;
  /** EQ changed; `stroke` groups a drag into one undo step. */
  onChange: (patch: Partial<EqSettings>, stroke: string) => void;
  /** The live spectrum (undefined while the channel has no strip yet). */
  analyser: () => AnalyserNode | undefined;
}

const HANDLES: EqHandle[] = ["lowCut", "low", "mid", "high", "highCut"];
/** Where the shelf points sit: out where the shelves reach (almost) their full gain. */
const SHELF_X: Record<"low" | "high", number> = { low: 60, high: 12000 };
/** The curve is drawn a little past ±12 so a full boost doesn't touch the frame. */
const SHOW_DB = EQ_MAX_DB + 3;
/** Spectrum range shown, in dBFS. */
const SPEC_MIN = -100;
const SPEC_MAX = -20;
/** Frequencies written under the big screen (and the three under the small one). */
const BIG_TICKS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
const SMALL_TICKS = [100, 1000, 10000];
/** One arrow press moves a frequency by a sixth of an octave. */
const KEY_OCT = Math.pow(2, 1 / 6);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const fmtDb = (db: number) => (db === 0 ? "0" : `${db > 0 ? "+" : "−"}${decimalMark(Math.abs(db).toFixed(1).replace(/\.0$/, ""))}`);
const isCut = (h: EqHandle): h is "lowCut" | "highCut" => h === "lowCut" || h === "highCut";
const cutOn = (h: "lowCut" | "highCut", eq: EqSettings) => (h === "lowCut" ? eq.lowCut > EQ_CUT_OFF_LOW : eq.highCut < EQ_CUT_OFF_HIGH);
/** What a handle sets back to on double-click / Inicio. */
const RESET: Record<EqHandle, Partial<EqSettings>> = {
  lowCut: { lowCut: EQ_CUT_OFF_LOW },
  low: { low: 0 },
  mid: { mid: 0, midFreq: FLAT_EQ.midFreq, midQ: FLAT_EQ.midQ },
  high: { high: 0 },
  highCut: { highCut: EQ_CUT_OFF_HIGH },
};

export function EqCurve(props: Props) {
  const { t } = useTranslation();
  const [big, setBig] = useState(false);
  const flat = eqIsFlat(props.eq);
  const strokes = useRef(0);
  const reset = () => props.onChange({ ...FLAT_EQ }, `eq-flat-${++strokes.current}`);
  return (
    <div className="eq">
      <div className="eq-head">
        <span className="field-label">{t("fx.eq")}</span>
        <span className="eq-head-actions">
          {!flat && (
            <button className="link" onClick={reset} title={t("fx.eqFlatHint")}>
              {t("fx.eqFlat")}
            </button>
          )}
          <button className="eq-grow" onClick={() => setBig(true)} title={t("fx.eqBigHint")}>
            <Icon name="expand" size={13} /> {t("fx.eqBig")}
          </button>
        </span>
      </div>
      {!big && <EqPanel {...props} />}
      {big && (
        <Dialog title={t("fx.eqBigTitle")} onClose={() => setBig(false)} closeLabel={t("fx.eqBigClose")} className="eq-dialog">
          <EqPanel {...props} big />
          <div className="eq-dialog-foot">
            <button onClick={reset} disabled={flat} title={t("fx.eqFlatHint")}>
              {t("fx.eqFlat")}
            </button>
            <button className="primary" data-autofocus onClick={() => setBig(false)}>
              {t("fx.eqBigClose")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function EqPanel({ eq, onChange, analyser, big = false }: Props & { big?: boolean }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(big ? 720 : 260);
  // Height follows the width a little, so a wide panel doesn't get a flat strip.
  const h = big ? Math.round(clamp(w * 0.42, 240, 360)) : Math.round(clamp(w * 0.6, 140, 200));
  const [live, setLive] = useState<Partial<EqSettings> | null>(null);
  const [hover, setHover] = useState<EqHandle | null>(null);
  const [held, setHeld] = useState<EqHandle | null>(null);
  const [silent, setSilent] = useState(true);
  const grab = useRef<{ h: EqHandle; x: number; y: number; from: EqSettings; stroke: string; fine: boolean } | null>(null);
  const strokes = useRef(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(160, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // What's drawn: the stored EQ, with the point being dragged at its unrounded value.
  const shown: EqSettings = live ? { ...eq, ...live } : eq;
  const padTop = 10;
  const padBottom = big ? 22 : 16; // room for the frequency labels
  const pxPerDb = (h - padTop - padBottom) / (2 * SHOW_DB);
  const yOf = (db: number) => padTop + (SHOW_DB - clamp(db, -SHOW_DB, SHOW_DB)) * pxPerDb;
  const xOf = (f: number) => xOfFreq(f) * w;
  const inset = (x: number) => clamp(x, 9, w - 9);

  // Where each point is drawn.
  const pos = (hd: EqHandle, s: EqSettings): { x: number; y: number } => {
    switch (hd) {
      case "low":
        return { x: xOf(SHELF_X.low), y: yOf(s.low) };
      case "high":
        return { x: xOf(SHELF_X.high), y: yOf(s.high) };
      case "mid":
        return { x: xOf(s.midFreq), y: yOf(s.mid) };
      case "lowCut":
      case "highCut": {
        const f = s[hd];
        return { x: inset(xOf(f)), y: yOf(cutOn(hd, s) ? eqDb(s, f) : 0) };
      }
    }
  };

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
    const floor = h - padBottom;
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
      const yAt = (i: number) => floor - level[i] * (floor - top);
      g.beginPath();
      g.moveTo(0, floor);
      g.lineTo(0, yAt(0));
      for (let i = 1; i < cols; i++) g.quadraticCurveTo((i - 1) * step, yAt(i - 1), (i - 0.5) * step, (yAt(i - 1) + yAt(i)) / 2);
      g.lineTo(w, yAt(cols - 1));
      g.lineTo(w, floor);
      g.closePath();
      const grad = g.createLinearGradient(0, top, 0, floor);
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
  }, [w, h, padBottom]);

  // The curve: the real response of the five filters, sampled every 2 px.
  const pts: string[] = [];
  for (let x = 0; x <= w; x += 2) pts.push(`${x},${yOf(eqDb(shown, freqOfX(x / w))).toFixed(2)}`);
  const line = `M${pts.join("L")}`;
  const zeroY = yOf(0);
  const area = `${line}L${w},${zeroY}L0,${zeroY}Z`;

  /** Store a dragged/typed value, snapped (no-op if nothing changes). */
  const commit = (_hd: EqHandle, v: Partial<EqSettings>, key: string) => {
    const patch: Partial<EqSettings> = {};
    if (v.low !== undefined) patch.low = snapDb(v.low);
    if (v.mid !== undefined) patch.mid = snapDb(v.mid);
    if (v.high !== undefined) patch.high = snapDb(v.high);
    if (v.midFreq !== undefined) patch.midFreq = snapHz(v.midFreq, MID_RANGE);
    if (v.midQ !== undefined) patch.midQ = Math.round(clamp(v.midQ, ...Q_RANGE) * 100) / 100;
    if (v.lowCut !== undefined) patch.lowCut = snapHz(v.lowCut, LOW_CUT_RANGE);
    if (v.highCut !== undefined) patch.highCut = snapHz(v.highCut, HIGH_CUT_RANGE);
    const changed = (Object.keys(patch) as (keyof EqSettings)[]).some((k) => patch[k] !== eq[k]);
    if (changed) onChange(patch, key);
  };

  /** The point closest to the pointer (horizontal distance counts most). */
  const nearest = (x: number, y: number): EqHandle =>
    HANDLES.reduce((best, hd) => {
      const p = pos(hd, eq);
      const b = pos(best, eq);
      return Math.abs(p.x - x) + 0.35 * Math.abs(p.y - y) < Math.abs(b.x - x) + 0.35 * Math.abs(b.y - y) ? hd : best;
    });

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const hd = nearest(e.clientX - r.left, e.clientY - r.top);
    (e.currentTarget.querySelector(`[data-h="${hd}"]`) as SVGElement | null)?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { h: hd, x: e.clientX, y: e.clientY, from: eq, stroke: `eq-${hd}-${++strokes.current}`, fine: e.shiftKey };
    setHeld(hd);
    setLive({});
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const gr = grab.current;
    if (!gr) {
      const r = e.currentTarget.getBoundingClientRect();
      setHover(nearest(e.clientX - r.left, e.clientY - r.top));
      return;
    }
    // Shift = fine: a quarter of the speed, re-anchored so the point doesn't jump.
    if (gr.fine !== e.shiftKey) {
      gr.fine = e.shiftKey;
      gr.x = e.clientX;
      gr.y = e.clientY;
      gr.from = shown;
    }
    const speed = e.shiftKey ? 0.25 : 1;
    const dx = (e.clientX - gr.x) * speed;
    const dy = (gr.y - e.clientY) * speed;
    const db = (v: number) => clamp(v + dy / pxPerDb, -EQ_MAX_DB, EQ_MAX_DB);
    const hz = (f: number, range: [number, number]) => clamp(freqOfX(xOfFreq(f) + dx / w), ...range);
    let v: Partial<EqSettings>;
    switch (gr.h) {
      case "low":
        v = { low: db(gr.from.low) };
        break;
      case "high":
        v = { high: db(gr.from.high) };
        break;
      case "mid":
        v = { mid: db(gr.from.mid), midFreq: hz(gr.from.midFreq, MID_RANGE) };
        break;
      case "lowCut":
        v = { lowCut: hz(gr.from.lowCut, LOW_CUT_RANGE) };
        break;
      case "highCut":
        v = { highCut: hz(gr.from.highCut, HIGH_CUT_RANGE) };
        break;
    }
    setLive(v);
    commit(gr.h, v, gr.stroke);
  };
  const end = () => {
    grab.current = null;
    setHeld(null);
    setLive(null);
  };
  // Mouse wheel over Medios: narrower (up) or wider (down). The "Ancho" buttons do the same.
  // Native listener (not passive) so the panel doesn't scroll while the width changes.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    if ((hover ?? held) !== "mid") return;
    e.preventDefault();
    commit("mid", { midQ: eq.midQ * (e.deltaY < 0 ? 1.15 : 1 / 1.15) }, "eq-midq-wheel");
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);
  const onKey = (e: React.KeyboardEvent, hd: EqHandle) => {
    const key = `eq-${hd}-key`;
    const dbStep = e.shiftKey ? 3 : 0.5;
    const oct = e.shiftKey ? KEY_OCT * KEY_OCT * KEY_OCT : KEY_OCT;
    const up = e.key === "ArrowUp";
    const down = e.key === "ArrowDown";
    const right = e.key === "ArrowRight";
    const left = e.key === "ArrowLeft";
    if (e.key === "Home" || e.key === "Delete") commit(hd, RESET[hd], key);
    else if (isCut(hd) && (up || down || right || left)) commit(hd, { [hd]: eq[hd] * (up || right ? oct : 1 / oct) }, key);
    else if (hd === "mid" && (right || left)) commit(hd, { midFreq: eq.midFreq * (right ? oct : 1 / oct) }, key);
    else if (!isCut(hd) && (up || down || right || left)) commit(hd, { [hd]: eq[hd] + (up || right ? dbStep : -dbStep) }, key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const name = (hd: EqHandle) => t(`fx.eqBands.${hd}`);
  /** The value a readout shows (the live, snapped one while dragging). */
  const valueOf = (hd: EqHandle): { main: string; unit: string; sub?: string; moved: boolean } => {
    const s = shown;
    if (isCut(hd)) {
      const on = cutOn(hd, s);
      const f = snapHz(s[hd], hd === "lowCut" ? LOW_CUT_RANGE : HIGH_CUT_RANGE);
      if (!on || f === (hd === "lowCut" ? EQ_CUT_OFF_LOW : EQ_CUT_OFF_HIGH)) return { main: t("fx.eqCutOff"), unit: "", moved: false };
      const [num, unit] = formatHz(f).split(" ");
      // The small panel has ~40 px per readout: "6,1k" instead of "6,1 kHz".
      return big ? { main: num, unit, moved: true } : { main: unit === "kHz" ? `${num}k` : num, unit: "", moved: true };
    }
    const db = snapDb(s[hd]);
    return { main: fmtDb(db), unit: big ? "dB" : "", sub: hd === "mid" ? formatHz(snapHz(s.midFreq, MID_RANGE)) : undefined, moved: db !== 0 };
  };

  const focus = held ?? hover;
  const ticks = big ? BIG_TICKS : SMALL_TICKS;
  const midWidth = midWidthOf(eq.midQ);
  return (
    <div className={`eq-panel ${big ? "big" : ""}`}>
      <div className={`eq-screen ${held ? "dragging" : ""}`} ref={box} style={{ height: h }}>
        <canvas ref={canvas} style={{ width: w, height: h }} aria-hidden="true" />
        <svg width={w} height={h} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end} onPointerLeave={() => setHover(null)}>
          {/* Cut regions: what a cut takes away is shaded, so you see the part that's gone. */}
          {cutOn("lowCut", shown) && <rect className="eq-cut-zone" x={0} y={0} width={xOf(shown.lowCut)} height={h - padBottom} />}
          {cutOn("highCut", shown) && <rect className="eq-cut-zone" x={xOf(shown.highCut)} y={0} width={w - xOf(shown.highCut)} height={h - padBottom} />}
          {ticks.map((f) => (
            <g key={f}>
              <line className={`eq-grid ${f === 100 || f === 1000 || f === 10000 ? "strong" : ""}`} x1={xOf(f)} x2={xOf(f)} y1={0} y2={h - padBottom} />
              <text className="eq-tick" x={xOf(f)} y={h - (big ? 7 : 4)} textAnchor="middle">
                {f >= 1000 ? `${f / 1000}k` : f}
              </text>
            </g>
          ))}
          {big &&
            [12, 6, -6, -12].map((d) => (
              <g key={d}>
                <line className="eq-grid" x1={0} x2={w} y1={yOf(d)} y2={yOf(d)} />
                <text className="eq-tick db" x={6} y={yOf(d) - 3}>
                  {d > 0 ? `+${d}` : `−${-d}`} dB
                </text>
              </g>
            ))}
          <line className="eq-zero" x1={0} x2={w} y1={zeroY} y2={zeroY} />
          <path className="eq-area" d={area} />
          <path className="eq-glow" d={line} />
          <path className="eq-line" d={line} />
          {HANDLES.map((hd) => {
            const p = pos(hd, shown);
            const val = valueOf(hd);
            const moved = isCut(hd) ? cutOn(hd, eq) : val.moved || (hd === "mid" && eq.midFreq !== FLAT_EQ.midFreq);
            return (
              <g
                key={hd}
                data-h={hd}
                className={`eq-point ${isCut(hd) ? "cut" : ""} ${focus === hd ? "active" : ""} ${moved ? "moved" : ""}`}
                role="slider"
                tabIndex={0}
                aria-label={name(hd)}
                aria-valuetext={isCut(hd) ? (cutOn(hd, eq) ? formatHz(eq[hd]) : val.main) : `${val.main} dB${val.sub ? `, ${val.sub}` : ""}`}
                onDoubleClick={() => commit(hd, RESET[hd], `eq-${hd}-reset-${++strokes.current}`)}
                onKeyDown={(e) => onKey(e, hd)}
              >
                <circle className="eq-halo" cx={p.x} cy={p.y} r={big ? 15 : 12} />
                {isCut(hd) ? (
                  <rect className="eq-led" x={p.x - 4.5} y={p.y - 4.5} width={9} height={9} rx={2} transform={`rotate(45 ${p.x} ${p.y})`} />
                ) : (
                  <circle className="eq-led" cx={p.x} cy={p.y} r={big ? 6.5 : 5.5} />
                )}
                {big && (
                  <text className="eq-tag" x={clamp(p.x, 44, w - 44)} y={isCut(hd) || p.y < 40 ? p.y + 26 : p.y - 14} textAnchor="middle">
                    {name(hd)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {silent && <span className="eq-silent">{t(big ? "fx.eqSilent" : "fx.eqSilentShort")}</span>}
      </div>
      {/* One readout per point, in the same order as on the screen. */}
      <div className="eq-readouts" aria-hidden="true">
        {HANDLES.map((hd) => {
          const v = valueOf(hd);
          return (
            <div key={hd} className={`eq-readout ${isCut(hd) ? "cut" : ""} ${focus === hd ? "active" : ""} ${v.moved ? "moved" : ""}`}>
              <span className="eq-name">{big ? name(hd) : t(`fx.eqShort.${hd}`)}</span>
              <span className="eq-val">
                {v.main}
                {v.unit && <small> {v.unit}</small>}
              </span>
              {v.sub && <span className="eq-sub">{v.sub}</span>}
            </div>
          );
        })}
      </div>
      <div className="eq-width">
        <span className="muted small">{t("fx.eqWidth")}</span>
        <Segmented<MidWidth>
          label={t("fx.eqWidth")}
          value={midWidth}
          onChange={(m) => commit("mid", { midQ: MID_WIDTHS[m] }, `eq-midq-${++strokes.current}`)}
          options={(["narrow", "normal", "wide"] as MidWidth[]).map((m) => ({ value: m, label: t(`fx.eqWidths.${m}`), hint: t("fx.eqWidthHint") }))}
        />
      </div>
      <details className="eq-how">
        <summary>{t("timeline.howTo")}</summary>
        <p className="insp-note muted">{t(big ? "fx.eqHintBig" : "fx.eqHint")}</p>
      </details>
    </div>
  );
}
