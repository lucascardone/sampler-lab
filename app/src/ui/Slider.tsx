// Labelled range slider with its value and a visible "back to normal" button.
//
// The reset button only shows when the value differs from `reset` (its space is kept so
// the row doesn't jump). The track lights up only for what you changed, from the normal value
// when that's in the middle (pan, pitch, EQ), so a glance tells what is touched. Double-click on the slider still
// resets too, as an extra. `plain`: a level like the volume, which isn't "on" or "off": it stays grey.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "./Icon";

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  /** The normal value: shows a reset button when the slider is elsewhere. */
  reset?: number;
  format: (v: number) => string;
  hint?: string;
  plain?: boolean;
}

export function Slider({ label, value, min, max, step, onChange, reset, format, hint, plain }: SliderProps) {
  const { t } = useTranslation();
  const id = useId();
  const changed = reset !== undefined && Math.abs(value - reset) > step / 2;
  const at = (v: number) => (max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0);
  const from = reset !== undefined && min < 0 && max > 0 ? at(reset) : 0;
  const [a, b] = [Math.min(from, at(value)), Math.max(from, at(value))];
  return (
    <div className={`field slider ${changed && !plain ? "changed" : ""}`} style={{ "--a": a, "--b": b } as React.CSSProperties} title={hint}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
      />
      <output htmlFor={id}>{format(value)}</output>
      {changed && !plain ? (
        <IconButton
          icon="undo"
          tone="ghost"
          className="slider-reset"
          label={t("ui.resetTo", { name: label, value: format(reset) })}
          onClick={() => onChange(reset)}
        />
      ) : (
        <span className="slider-reset" aria-hidden />
      )}
    </div>
  );
}
