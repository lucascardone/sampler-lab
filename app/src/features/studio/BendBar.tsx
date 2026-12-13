// The bar under the piano roll while the "Curva" tool is on: what the picked note's pitch
// curve does and the few things to change about it. Ready-made shapes are one click
// ("Formas listas"); the picked point's segment (smooth / straight / jump); and under
// "Onda" the periodic wobble (shape, how much, how fast, how it grows in and fades out).
// Everything here is also reachable without gestures (rule: discoverable).
import { decimal } from "../../lib/numfmt";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { Dropdown } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import { Slider } from "../../ui/Slider";
import {
  BEND_PRESETS,
  DEFAULT_WAVE,
  WAVE_DEPTH_MAX,
  WAVE_RATE_MAX,
  WAVE_RATE_MIN,
  WAVE_SHAPES,
  bendIsFlat,
  setBendCurve,
  setBendWave,
  type BendCurve,
  type BendWave,
  type NoteBend,
} from "./bend";
import { formatSemis } from "./bendLabel";
import { noteName } from "./theory";
import type { Note } from "./song";

interface Props {
  /** The note whose curve is being edited (null = none picked yet). */
  note: Note | null;
  /** Index of the picked point on that curve (null = none). */
  point: number | null;
  /** Replace the note's curve (undefined = no curve); `key` groups slider drags. */
  onBend: (bend: NoteBend | undefined, key?: string) => void;
  onRemovePoint: () => void;
  onListen: () => void;
  snap: boolean;
  onSnap: (on: boolean) => void;
}

const CURVES: BendCurve[] = ["smooth", "linear", "hold"];
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function BendBar({ note, point, onBend, onRemovePoint, onListen, snap, onSnap }: Props) {
  const { t } = useTranslation();
  if (!note) {
    return (
      <div className="pr-help bend-bar">
        <p className="muted small">{t("roll.bend.pickNote")}</p>
      </div>
    );
  }
  const bend = note.bend;
  const wave = bend?.wave;
  const pt = point !== null ? bend?.points[point] : undefined;
  const setWave = (patch: Partial<BendWave>, key: string) => onBend(setBendWave(bend, { ...(wave ?? DEFAULT_WAVE), ...patch }), key);
  return (
    <div className="pr-help bend-bar" role="group" aria-label={t("roll.bend.barLabel")}>
      <strong className="bend-note">{t("roll.bend.noteLabel", { note: noteName(note.pitch) })}</strong>
      <Dropdown icon="sparkle" display={t("roll.bend.presets")} label={t("roll.bend.presetsHint")} title={t("roll.bend.presets")} panelClass="bend-presets">
        {(close) => (
          <div className="picker-grid bend-preset-grid">
            {BEND_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="picker-opt"
                onClick={() => {
                  onBend(structuredClone(p.bend));
                  close();
                }}
              >
                <strong>{t(`roll.bend.preset.${p.id}.name`)}</strong>
                <span className="picker-desc">{t(`roll.bend.preset.${p.id}.desc`)}</span>
              </button>
            ))}
          </div>
        )}
      </Dropdown>
      <Dropdown icon="wave" display={wave ? t("roll.bend.waveOn", { shape: t(`roll.bend.shapes.${wave.shape}`) }) : t("roll.bend.wave")} label={t("roll.bend.waveHint")} title={t("roll.bend.wave")} panelClass="bend-wave-panel">
        {() => (
          <div className="bend-wave">
            <p className="muted small picker-note">{t("roll.bend.waveIntro")}</p>
            {!wave && (
              <button className="primary" onClick={() => onBend(setBendWave(bend, { ...DEFAULT_WAVE }))}>
                <Icon name="plus" /> {t("roll.bend.addWave")}
              </button>
            )}
            {wave && (
              <>
                <Segmented
                  label={t("roll.bend.shape")}
                  value={wave.shape}
                  onChange={(v) => setWave({ shape: v }, "bend-shape")}
                  options={WAVE_SHAPES.map((s) => ({ value: s, label: t(`roll.bend.shapes.${s}`), hint: t(`roll.bend.shapeHints.${s}`) }))}
                />
                <Slider
                  label={t("roll.bend.depth")}
                  hint={t("roll.bend.depthHint")}
                  value={wave.depth}
                  min={0}
                  max={WAVE_DEPTH_MAX}
                  step={0.05}
                  reset={DEFAULT_WAVE.depth}
                  format={(v) => t("roll.bend.semis", { value: formatSemis(v, false) })}
                  onChange={(v) => setWave({ depth: v }, "bend-depth")}
                />
                <Slider
                  label={t("roll.bend.rate")}
                  hint={t("roll.bend.rateHint")}
                  value={wave.rate}
                  min={WAVE_RATE_MIN}
                  max={WAVE_RATE_MAX}
                  step={0.1}
                  reset={DEFAULT_WAVE.rate}
                  format={(v) => t("roll.bend.perSecond", { value: decimal(v) })}
                  onChange={(v) => setWave({ rate: v }, "bend-rate")}
                />
                <Slider
                  label={t("roll.bend.fadeIn")}
                  hint={t("roll.bend.fadeInHint")}
                  value={wave.fadeIn}
                  min={0}
                  max={1}
                  step={0.01}
                  reset={0}
                  format={pct}
                  onChange={(v) => setWave({ fadeIn: v }, "bend-fadein")}
                />
                <Slider
                  label={t("roll.bend.fadeOut")}
                  hint={t("roll.bend.fadeOutHint")}
                  value={wave.fadeOut}
                  min={0}
                  max={1}
                  step={0.01}
                  reset={0}
                  format={pct}
                  onChange={(v) => setWave({ fadeOut: v }, "bend-fadeout")}
                />
                <button className="link" onClick={() => onBend(setBendWave(bend, undefined))}>
                  {t("roll.bend.removeWave")}
                </button>
              </>
            )}
          </div>
        )}
      </Dropdown>
      {bend && pt && point !== null && (
        <span className="bend-point">
          <span className="muted small">{t("roll.bend.segment")}</span>
          <Segmented
            label={t("roll.bend.segment")}
            value={pt.curve}
            onChange={(c) => onBend(setBendCurve(bend, point, c))}
            options={CURVES.map((c) => ({ value: c, label: t(`roll.bend.curves.${c}`), hint: t(`roll.bend.curveHints.${c}`) }))}
          />
          <button onClick={onRemovePoint} title={t("roll.bend.removePointHint")}>
            <Icon name="trash" /> {t("roll.bend.removePoint")}
          </button>
        </span>
      )}
      <label className="check" title={t("roll.bend.snapHint")}>
        <input type="checkbox" checked={snap} onChange={(e) => onSnap(e.target.checked)} />
        {t("roll.bend.snap")}
      </label>
      <div className="spacer" />
      <button onClick={onListen} title={t("roll.bend.listenHint")}>
        <Icon name="play" /> {t("roll.bend.listen")}
      </button>
      <button className="danger" disabled={!bend} onClick={() => onBend(undefined)} title={t("roll.bend.clearHint")}>
        <Icon name="eraser" /> {t("roll.bend.clear")}
      </button>
      {bend && bendIsFlat(bend) && <span className="muted small">{t("roll.bend.flat")}</span>}
    </div>
  );
}
