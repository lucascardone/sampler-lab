// "Más" in the transport bar: swing, metronome and MIDI. They are set now and then, so they
// live in a panel; the button names swing and metronome when they are on, and a light tells of MIDI.
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { Dropdown } from "../../ui/Picker";
import { Slider } from "../../ui/Slider";
import { MidiButton } from "./MidiDialog";
import type { MidiStore } from "./useMidi";

interface Props {
  swing: number;
  onSwing: (v: number) => void;
  metronome: boolean;
  onMetronome: () => void;
  midi: MidiStore;
  onMidi: () => void;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function TransportMore({ swing, onSwing, metronome, onMetronome, midi, onMidi }: Props) {
  const { t } = useTranslation();
  const midiOn = midi.learning || midi.devices.some((d) => d.connected);
  const on = [
    swing > 0 && `${t("studio.swing")} ${pct(swing)}`,
    metronome && t("studio.metronome"),
  ].filter(Boolean);
  return (
    <Dropdown icon="sliders" display={<><span>{t("studio.more")}{on.length > 0 && <span className="more-on">: {on.join(", ")}</span>}</span>{midiOn && <i className="fx-dot" title={t("studio.midiShort")} />}</>} label={`${t("studio.moreHint")}${on.length || midiOn ? `: ${[...on, midiOn && t("studio.midiShort")].filter(Boolean).join(", ")}` : ""}`} className={`transport-more ${on.length ? "on" : ""}`} panelClass="transport-panel" align="end">
      {(close) => (
        <>
          <Slider label={t("studio.swing")} value={swing} min={0} max={1} step={0.01} reset={0} format={pct} onChange={onSwing} />
          <p className="muted small">{t("studio.swingHint")}</p>
          <button className={`toggle ${metronome ? "active" : ""}`} aria-pressed={metronome} onClick={onMetronome}>
            <Icon name="metronome" /> {t("studio.metronome")}
          </button>
          <MidiButton
            midi={midi}
            onClick={() => {
              close();
              onMidi();
            }}
          />
        </>
      )}
    </Dropdown>
  );
}
