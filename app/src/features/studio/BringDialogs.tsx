// "Traer": what the user picked, before it goes into the song. Audio files (stems) ask for
// the song's tempo; a MIDI file says what's inside and what won't come across.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { NumberField } from "../../ui/NumberField";
import type { MidiSong } from "./smfImport";

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");

export function StemsDialog({
  paths,
  bpm,
  progress,
  onAccept,
  onClose,
}: {
  paths: string[];
  /** The song's tempo now. */
  bpm: number;
  /** What it's doing ("Preparando 2 de 8…"), or null. */
  progress: string | null;
  onAccept: (bpm: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [tempo, setTempo] = useState(bpm);
  return (
    <Dialog title={t("bring.stemsTitle", { count: paths.length })} onClose={onClose} closeLabel={t("bring.cancel")}>
      <p className="dialog-lead">{t("bring.stemsLead")}</p>
      <ul className="bring-list">
        {paths.map((p) => (
          <li key={p}>
            <Icon name="wave" /> {baseName(p)}
          </li>
        ))}
      </ul>
      <label className="tb-field bring-bpm">
        {t("bring.bpm")}
        <NumberField className="bar-field" aria-label={t("bring.bpm")} value={tempo} min={20} max={300} step={0.1} disabled={!!progress} onCommit={setTempo} />
        <span>BPM</span>
      </label>
      <p className="muted small">{t("bring.bpmLead")}</p>
      <div className="bring-actions">
        <button className="primary" data-autofocus disabled={!!progress} onClick={() => onAccept(tempo)}>
          <Icon name="toSong" /> {t("bring.accept")}
        </button>
        <button onClick={onClose} disabled={!!progress}>
          {t("bring.cancel")}
        </button>
        <span className="muted" role="status">
          {progress}
        </span>
      </div>
    </Dialog>
  );
}

export function MidiFileDialog({
  name,
  midi,
  onAccept,
  onClose,
}: {
  name: string;
  midi: MidiSong;
  onAccept: (useTempo: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [useTempo, setUseTempo] = useState(true);
  const notes = [
    midi.moved > 0 && t("bring.moved", { count: midi.moved, total: midi.count }),
    midi.meter && t("bring.meter", { meter: midi.meter }),
    midi.tempoChanges && t("bring.tempoChanges"),
    midi.bends && t("bring.bends"),
  ].filter(Boolean);
  return (
    <Dialog title={t("bring.midiTitle", { name })} onClose={onClose} closeLabel={t("bring.cancel")}>
      <p className="dialog-lead">{t("bring.midiLead")}</p>
      <ul className="bring-list">
        {midi.parts.map((p, i) => (
          <li key={i}>
            <Icon name={p.drums ? "drum" : "piano"} /> {p.name || t("bring.part", { n: i + 1 })}
            <span className="muted small">{p.drums ? t("bring.drums") : t(`studio.synths.${p.preset}`)}</span>
          </li>
        ))}
      </ul>
      {midi.bpm !== null && (
        <label className="check">
          <input type="checkbox" checked={useTempo} onChange={(e) => setUseTempo(e.target.checked)} />
          {t("bring.useTempo", { bpm: midi.bpm })}
        </label>
      )}
      {notes.length > 0 && (
        <ul className="bring-notes">
          {notes.map((n) => (
            <li key={String(n)}>{n}</li>
          ))}
        </ul>
      )}
      <div className="bring-actions">
        <button className="primary" data-autofocus onClick={() => onAccept(useTempo)}>
          <Icon name="toSong" /> {t("bring.accept")}
        </button>
        <button onClick={onClose}>{t("bring.cancel")}</button>
      </div>
    </Dialog>
  );
}
