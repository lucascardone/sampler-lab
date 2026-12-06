// One deck of the Mix: what's loaded, its tempo/key, the waveform, and four controls in
// sight (Volumen, Filtro, Graves, Loop) plus Play and Sync. The rest (EQ, Eco, moving "el 1",
// nudging) lives behind "Más" — rule 1 of AGENTS.md: few visible controls.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Icon } from "../../ui/Icon";
import { Dropdown } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import { Slider } from "../../ui/Slider";
import { NumberField } from "../../ui/NumberField";
import { LATIN_NAMES, NOTE_NAMES } from "../studio/theory";
import { stretchLevel, stretchPercent, type MixTrack } from "./mix";
import { mixEngine, type DeckId, type DeckView } from "./mixEngine";
import { Waveform } from "./Waveform";

interface Props {
  id: DeckId;
  deck: DeckView;
  track: MixTrack | null;
  mixBpm: number | null;
  analyzing: boolean;
  onFixTrack: (patch: Partial<MixTrack>) => void;
}

const LOOP_OPTIONS = [1, 2, 4, 8];

export function keyLabel(t: TFunction, key: { tonic: number; minor: boolean } | null) {
  if (!key) return null;
  return t("analysis.key", { note: LATIN_NAMES[key.tonic], letter: NOTE_NAMES[key.tonic], mode: t(key.minor ? "analysis.minor" : "analysis.major") });
}

export function DeckCard({ id, deck, track, mixBpm, analyzing, onFixTrack }: Props) {
  const { t } = useTranslation();
  const engine = mixEngine();
  const name = t(`mix.deck.${id}`);
  const getPosition = useCallback(() => engine.deckView(id).position, [engine, id]);
  const c = deck.controls;
  const pct = track ? stretchPercent(track, mixBpm) : 0;
  const level = stretchLevel(pct);
  const empty = deck.status === "empty";
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const barOf = (pos: number) => (deck.grid ? Math.floor((pos - deck.grid.offset) / (deck.grid.beat * 4)) + 1 : null);
  const bar = barOf(deck.position);

  return (
    <section className={`mix-deck deck-${id} ${deck.playing ? "is-playing" : ""}`} aria-label={name}>
      <header className="mix-deck-head">
        <span className="deck-badge" aria-hidden="true">
          {id.toUpperCase()}
        </span>
        <div className="deck-title">
          <strong title={deck.name}>{empty ? t("mix.deck.empty") : deck.name}</strong>
          {track && (
            <span className="deck-meta">
              {analyzing ? (
                <span className="muted">{t("mix.analyzing")}</span>
              ) : (
                <>
                  <span className="chip-info" title={t("mix.tempoHint")}>
                    {track.bpm ? t("mix.bpm", { bpm: Math.round(track.bpm * 10) / 10 }) : t("mix.noBeat")}
                  </span>
                  {track.key && <span className="chip-info" title={t("analysis.keyHint")}>{keyLabel(t, track.key)}</span>}
                  {track.sync && track.bpm && mixBpm && Math.abs(pct) >= 0.1 && (
                    <span className={`chip-info stretch-${level}`} title={t(`mix.stretch.${level}`)}>
                      {pct > 0 ? "+" : ""}
                      {pct}%
                    </span>
                  )}
                </>
              )}
            </span>
          )}
        </div>
        {!empty && (
          <span className="deck-time muted small">
            {bar !== null && bar > 0 && <span>{t("mix.barN", { n: bar })} · </span>}
            {fmt(deck.position)} / {fmt(deck.duration)}
          </span>
        )}
      </header>

      {empty ? (
        <p className="mix-deck-empty muted">{t("mix.deck.emptyHint", { deck: id.toUpperCase() })}</p>
      ) : (
        <>
          {deck.status === "loading" && <p className="muted small mix-deck-status">{t("mix.preparing")}</p>}
          {deck.status === "error" && <p className="small mix-deck-status error-text">{deck.error}</p>}
          <Waveform deck={deck} color={id === "a" ? "--accent" : "--info"} label={t("mix.waveLabel", { deck: name })} onSeek={(p) => engine.seek(id, p)} getPosition={getPosition} />

          <div className="mix-deck-row">
            <button className={`deck-play ${deck.playing ? "" : "primary"}`} disabled={deck.status !== "ready"} onClick={() => engine.toggle(id)} aria-pressed={deck.playing}>
              <Icon name={deck.playing ? "pause" : "play"} /> {deck.playing ? t("mix.pause") : t("mix.play")}
            </button>
            <button
              className={track?.sync ? "toggle active" : "toggle"}
              disabled={!track?.bpm}
              aria-pressed={!!track?.sync}
              title={t("mix.syncHint")}
              onClick={() => {
                if (!track) return;
                if (!track.sync) onFixTrack({ sync: true });
                else engine.resync(id);
              }}
            >
              <Icon name="refresh" /> {t("mix.sync")}
            </button>
            <span className="tb-field" title={deck.grid ? undefined : t("mix.loopNeedsBeat")}>
              {t("mix.loop")}
              <Segmented
                label={t("mix.loop")}
                value={deck.loopBars}
                options={LOOP_OPTIONS.map((n) => ({ value: n, label: String(n), hint: t("mix.loopHint", { count: n }) }))}
                onChange={(n) => engine.setLoop(id, n === deck.loopBars ? 0 : n)}
              />
              {deck.loopBars > 0 && (
                <button onClick={() => engine.setLoop(id, 0)} title={t("mix.loopOffHint")}>
                  {t("mix.loopOff")}
                </button>
              )}
            </span>
          </div>

          <div className="mix-deck-knobs">
            <Slider label={t("mix.volume")} value={c.volume} min={0} max={1.2} step={0.01} reset={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => engine.setControl(id, "volume", v)} />
            <Slider
              label={t("mix.filter")}
              hint={t("mix.filterHint")}
              value={c.filter}
              min={-1}
              max={1}
              step={0.01}
              reset={0}
              format={(v) => (Math.abs(v) < 0.02 ? t("mix.filterOff") : v < 0 ? t("mix.filterLow", { n: Math.round(-v * 100) }) : t("mix.filterHigh", { n: Math.round(v * 100) }))}
              onChange={(v) => engine.setControl(id, "filter", v)}
            />
            <div className="mix-deck-row">
              <button className={c.bass < 0.5 ? "toggle active danger-toggle" : "toggle"} aria-pressed={c.bass < 0.5} title={t("mix.bassHint")} onClick={() => engine.setControl(id, "bass", c.bass < 0.5 ? 1 : 0)}>
                {c.bass < 0.5 ? t("mix.bassOff") : t("mix.bassOn")}
              </button>
              <DeckMore id={id} deck={deck} track={track} onFixTrack={onFixTrack} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function DeckMore({ id, deck, track, onFixTrack }: { id: DeckId; deck: DeckView; track: MixTrack | null; onFixTrack: (p: Partial<MixTrack>) => void }) {
  const { t } = useTranslation();
  const engine = mixEngine();
  const c = deck.controls;
  const db = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v)} dB`;
  // "Mover el 1" works on the track's original time (beatOffset is unstretched seconds).
  const beat = track?.bpm ? 60 / track.bpm : null;
  const moveOne = (beats: number) => {
    if (!track || !beat) return;
    const bar = beat * 4;
    onFixTrack({ beatOffset: (((track.beatOffset + beats * beat) % bar) + bar) % bar });
  };
  return (
    <Dropdown display={t("mix.more")} icon="sliders" label={t("mix.moreHint", { deck: id.toUpperCase() })} title={t("mix.moreTitle", { deck: id.toUpperCase() })} panelClass="mix-more" align={id === "a" ? "start" : "end"}>
      {() => (
        <div className="mix-more-body">
          <h4>{t("mix.eq")}</h4>
          <Slider label={t("mix.eqLow")} value={c.eqLow} min={-24} max={6} step={0.5} reset={0} format={db} onChange={(v) => engine.setControl(id, "eqLow", v)} />
          <Slider label={t("mix.eqMid")} value={c.eqMid} min={-24} max={6} step={0.5} reset={0} format={db} onChange={(v) => engine.setControl(id, "eqMid", v)} />
          <Slider label={t("mix.eqHigh")} value={c.eqHigh} min={-24} max={6} step={0.5} reset={0} format={db} onChange={(v) => engine.setControl(id, "eqHigh", v)} />
          <Slider label={t("mix.echo")} hint={t("mix.echoHint")} value={c.echo} min={0} max={1} step={0.01} reset={0} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => engine.setControl(id, "echo", v)} />
          {track && (
            <>
              <h4>{t("mix.rhythm")}</h4>
              <p className="muted small">{t("mix.rhythmLead")}</p>
              <div className="mix-more-row">
                <span className="field-label">{t("mix.tempo")}</span>
                <NumberField aria-label={t("mix.tempo")} value={track.bpm ?? 120} min={40} max={250} step={0.01} onCommit={(bpm) => onFixTrack({ bpm, sync: true })} />
                <button disabled={!track.bpm} onClick={() => track.bpm && onFixTrack({ bpm: Math.max(40, track.bpm / 2) })}>
                  {t("mix.half")}
                </button>
                <button disabled={!track.bpm} onClick={() => track.bpm && onFixTrack({ bpm: Math.min(250, track.bpm * 2) })}>
                  {t("mix.double")}
                </button>
              </div>
              <div className="mix-more-row">
                <span className="field-label">{t("mix.moveOne")}</span>
                <button disabled={!beat} onClick={() => moveOne(-1)} title={t("mix.moveBeatHint")}>
                  {t("mix.beatBack")}
                </button>
                <button disabled={!beat} onClick={() => moveOne(-1 / 16)} title={t("mix.moveFineHint")}>
                  {t("mix.fineBack")}
                </button>
                <button disabled={!beat} onClick={() => moveOne(1 / 16)} title={t("mix.moveFineHint")}>
                  {t("mix.fineFwd")}
                </button>
                <button disabled={!beat} onClick={() => moveOne(1)} title={t("mix.moveBeatHint")}>
                  {t("mix.beatFwd")}
                </button>
              </div>
              <div className="mix-more-row">
                <span className="field-label">{t("mix.nudge")}</span>
                <button disabled={!deck.playing} onClick={() => engine.nudge(id, -1)} title={t("mix.nudgeHint")}>
                  {t("mix.nudgeBack")}
                </button>
                <button disabled={!deck.playing} onClick={() => engine.nudge(id, 1)} title={t("mix.nudgeHint")}>
                  {t("mix.nudgeFwd")}
                </button>
              </div>
              <label className="check">
                <input type="checkbox" checked={!track.sync} onChange={(e) => onFixTrack({ sync: !e.target.checked })} />
                {t("mix.noSync")}
              </label>
              <p className="muted small">{t("mix.noSyncHint")}</p>
            </>
          )}
        </div>
      )}
    </Dropdown>
  );
}
