// The "Mix" tab: two decks with a crossfader and "Pasar a…" in the middle, the track list
// (with the autopilot) and 8 pads underneath. Layout:
//
//   [ tempo · Piloto automático · Ordenar · ● Grabar · Parar todo ]
//   [ Bandeja A ][ crossfader / Pasar a… ][ Bandeja B ]
//   [ Lista de temas                     ][ Pads       ]
//
// Always mounted (hidden on other tabs) so the music keeps playing while you cut samples.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { open } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { api, AUDIO_EXTENSIONS, type LibrarySession, type RecordingFile } from "../../lib/api";
import { Icon } from "../../ui/Icon";
import { Dropdown, Picker } from "../../ui/Picker";
import { NumberField } from "../../ui/NumberField";
import { Segmented } from "../../ui/Segmented";
import { studioEngine } from "../studio/engine";
import type { Song } from "../studio/song";
import { suggestOrder } from "./autoMix";
import { DeckCard, keyLabel } from "./DeckCard";
import { keyCompat } from "./harmony";
import {
  addTrack,
  mixTempo,
  moveTrack,
  removeTrack,
  setPad,
  setTransition,
  transitionOf,
  TRANSITION_BARS,
  TRANSITION_STYLES,
  updateTrack,
  type Mix,
  type MixTrack,
  type PadSource,
  type Transition,
} from "./mix";
import { DECKS, mixEngine, type DeckId } from "./mixEngine";
import { styleUsesBars } from "./transitions";
import { useMix } from "./useMix";

export interface MixHandle {
  /** Files dropped on the window while the Mix tab is open. */
  addFiles: (paths: string[]) => void;
}

interface Props {
  active: boolean;
  getSong: () => Song | null;
  recordings: RecordingFile[];
  onError: (e: unknown) => void;
  onInfo: (text: string) => void;
}

const baseName = (p: string) => (p.split(/[\\/]/).pop() ?? p).replace(/\.[^.]+$/, "");

export const MixView = forwardRef<MixHandle, Props>(function MixView({ active, getSong, recordings, onError, onInfo }, ref) {
  const { t } = useTranslation();
  const engine = mixEngine();
  const { mix, update, analyzing } = useMix(onError);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const bpm = mixTempo(mix);

  useEffect(() => engine.subscribe(rerender), [engine]);
  useEffect(() => {
    engine.onError = onError;
  }, [engine, onError]);
  // Clock, crossfader animation and recording time: refresh while something moves.
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      if (engine.anyPlaying() || engine.transitionView() || engine.isRecording()) rerender();
    }, 120);
    return () => clearInterval(id);
  }, [active, engine]);

  // Pads: files are prepared like tracks; patterns are rendered by the Studio at the mix tempo.
  useEffect(() => {
    engine.padLoader = async (pad, tempo) => {
      if (pad.kind === "file") {
        const path = await api.mixPrepare(pad.path, 1);
        const data = await fetch(convertFileSrc(path)).then((r) => r.arrayBuffer());
        return engine.ctx.decodeAudioData(data);
      }
      const song = getSong();
      if (!song || !song.patterns.some((p) => p.id === pad.patternId)) throw new Error(t("mix.pads.patternGone"));
      return studioEngine().render({ ...song, bpm: tempo ?? song.bpm, currentPatternId: pad.patternId }, "pattern", { tail: false });
    };
  }, [engine, getSong, t]);

  const addPaths = useCallback(
    (paths: string[]) => {
      const ok = paths.filter((p) => AUDIO_EXTENSIONS.includes(p.split(".").pop()?.toLowerCase() ?? ""));
      if (!ok.length) return onError(t("errors.unsupportedFile"));
      update((m) => ok.reduce((acc, p) => addTrack(acc, p, baseName(p))[0], m));
    },
    [update, onError, t],
  );
  useImperativeHandle(ref, () => ({ addFiles: addPaths }), [addPaths]);

  const pickFiles = async () => {
    const picked = await open({ multiple: true, filters: [{ name: "Audio", extensions: AUDIO_EXTENSIONS }] });
    if (picked) addPaths(Array.isArray(picked) ? picked : [picked]);
  };

  const addStudioSong = async () => {
    const song = getSong();
    if (!song) return;
    try {
      onInfo(t("mix.songRendering"));
      const buf = await studioEngine().render(song, "song", { tail: true });
      const path = await api.mixSongPath();
      const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
      await api.exportSong(path, { sampleRate: buf.sampleRate, channels }, "pcm16", "stereo");
      update((m) => addTrack(m, path, song.title || t("songs.untitled"))[0]);
      onInfo(t("mix.songAdded"));
    } catch (e) {
      onError(e);
    }
  };

  const fixTrack = (id: string, patch: Partial<MixTrack>) => update((m) => updateTrack(m, id, patch));
  const trackOn = (d: DeckId) => {
    const id = engine.deckView(d).trackId;
    return id ? (mix.tracks.find((x) => x.id === id) ?? null) : null;
  };

  const loadTo = (d: DeckId, track: MixTrack) => {
    engine.load(d, track).catch(onError);
  };

  const [recBusy, setRecBusy] = useState(false);
  const toggleRec = async () => {
    setRecBusy(true);
    try {
      if (engine.isRecording()) {
        const path = await engine.stopRecording();
        if (path) onInfo(t("mix.recSaved", { name: baseName(path) }));
      } else {
        await engine.startRecording();
      }
    } catch (e) {
      onError(e);
    } finally {
      setRecBusy(false);
    }
  };

  const xf = engine.crossfader();
  const tr = engine.transitionView();
  // "Pasar a" goes toward the side the crossfader is NOT on.
  const target: DeckId = tr ? tr.to : xf < 0.5 ? "b" : "a";
  const source: DeckId = target === "a" ? "b" : "a";
  const sourceTrack = trackOn(source);
  const transition: Transition = sourceTrack ? transitionOf(mix, sourceTrack.id) : { bars: 8, style: "bassSwap" };
  const editTransition = (patch: Partial<Transition>) => sourceTrack && update((m) => setTransition(m, sourceTrack.id, patch));
  const targetReady = engine.deckView(target).status === "ready";
  const recSecs = engine.recordingSeconds();
  const nothingPlaying = !engine.anyPlaying();

  return (
    <div className="mix-view">
      <div className="mix-bar" role="toolbar" aria-label={t("mix.toolbar")}>
        <label className="tb-field" title={t("mix.mixTempoHint")}>
          {t("mix.mixTempo")}
          <NumberField aria-label={t("mix.mixTempo")} value={bpm ?? 120} min={40} max={250} step={0.1} onCommit={(v) => update((m) => ({ ...m, bpm: v }))} />
          <span className="muted small">BPM</span>
        </label>
        {mix.bpm !== null && (
          <button className="link" onClick={() => update((m) => ({ ...m, bpm: null }))} title={t("mix.tempoAutoHint")}>
            {t("mix.tempoAuto")}
          </button>
        )}
        <span className="topbar-sep" aria-hidden="true" />
        {/* The Spotify-like way: one button and the list mixes itself. */}
        {nothingPlaying && (
          <button className="primary mix-go" disabled={!mix.tracks.length} onClick={() => engine.startFromTop().catch(onError)} title={t("mix.mixListHint")}>
            <Icon name="play" /> {t("mix.mixList")}
          </button>
        )}
        <button className={engine.autopilot ? "toggle active" : "toggle"} aria-pressed={engine.autopilot} title={t("mix.autopilotHint")} onClick={() => engine.setAutopilot(!engine.autopilot)}>
          <Icon name="sparkle" /> {t("mix.autopilot")}
        </button>
        <div className="spacer" />
        <button className={engine.isRecording() ? "rec-on" : ""} disabled={recBusy} onClick={toggleRec} title={t("mix.recHint")} aria-pressed={engine.isRecording()}>
          <Icon name={engine.isRecording() ? "stop" : "record"} />{" "}
          {engine.isRecording() ? t("mix.recStop", { time: `${Math.floor(recSecs / 60)}:${String(Math.floor(recSecs % 60)).padStart(2, "0")}` }) : t("mix.rec")}
        </button>
        <button disabled={nothingPlaying} onClick={() => engine.stopAll()}>
          <Icon name="stop" /> {t("mix.stopAll")}
        </button>
      </div>

      <NowPlaying />

      <div className="mix-decks">
        <DeckCard id="a" deck={engine.deckView("a")} track={trackOn("a")} mixBpm={bpm} analyzing={!!trackOn("a") && analyzing.has(trackOn("a")!.id)} onFixTrack={(p) => trackOn("a") && fixTrack(trackOn("a")!.id, p)} />

        <section className="mix-center" aria-label={t("mix.centerLabel")}>
          <div className="xfader">
            <span className="xf-end deck-a-ink">A</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={xf}
              aria-label={t("mix.crossfader")}
              aria-valuetext={xf < 0.03 ? t("mix.xfOnlyA") : xf > 0.97 ? t("mix.xfOnlyB") : t("mix.xfBoth")}
              onChange={(e) => engine.setCrossfader(Number(e.target.value))}
              onDoubleClick={() => engine.setCrossfader(0.5)}
            />
            <span className="xf-end deck-b-ink">B</span>
          </div>
          <div className="xf-quick">
            <button onClick={() => engine.setCrossfader(0)}>{t("mix.xfToA")}</button>
            <button onClick={() => engine.setCrossfader(0.5)}>{t("mix.xfMiddle")}</button>
            <button onClick={() => engine.setCrossfader(1)}>{t("mix.xfToB")}</button>
          </div>

          {tr ? (
            <div className="mix-transition-run">
              <strong>
                {t("mix.passingTo", { deck: tr.to.toUpperCase() })} · {t(`mix.styles.${tr.transition.style}.name`)}
              </strong>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tr.progress * 100)}>
                <span style={{ width: `${tr.progress * 100}%`, transition: "none" }} />
              </div>
              <button onClick={() => engine.cancelTransition()} title={t("mix.takeOverHint")}>
                {t("mix.takeOver")}
              </button>
            </div>
          ) : (
            <>
              <button className="primary pass-btn" disabled={!targetReady} onClick={() => engine.startTransition(target, transition)} title={targetReady ? t("mix.passHint") : t("mix.passNeedsTrack", { deck: target.toUpperCase() })}>
                {t("mix.passTo", { deck: target.toUpperCase() })}
              </button>
              <TransitionEditor value={transition} onChange={editTransition} disabled={!sourceTrack} />
            </>
          )}
        </section>

        <DeckCard id="b" deck={engine.deckView("b")} track={trackOn("b")} mixBpm={bpm} analyzing={!!trackOn("b") && analyzing.has(trackOn("b")!.id)} onFixTrack={(p) => trackOn("b") && fixTrack(trackOn("b")!.id, p)} />
      </div>

      <div className="mix-bottom">
        <TrackList mix={mix} update={update} analyzing={analyzing} onLoad={loadTo} onPlayFrom={(i) => engine.playFrom(i).catch(onError)} onAddFiles={pickFiles} onAddSong={addStudioSong} onAddPath={(p, n) => update((m) => addTrack(m, p, n)[0])} recordings={recordings} onError={onError} />
        <PadsPanel mix={mix} update={update} getSong={getSong} onError={onError} />
      </div>
    </div>
  );
});

/** "Ahora suena": what's playing, what comes next and when — with "Pasar ya" and "Saltar". */
function NowPlaying() {
  const { t } = useTranslation();
  const engine = mixEngine();
  const up = engine.upcoming();
  if (!up) return null;
  const tr = engine.transitionView();
  const secs = up.secondsLeft === null ? null : Math.ceil(up.secondsLeft);
  const clock = secs === null ? "" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return (
    <section className="now-playing" aria-label={t("mix.now.label")} aria-live="polite">
      <Icon name="play" />
      <div className="now-text">
        <span>
          <span className="muted">{t("mix.now.playing")}</span> <strong>{up.current.name}</strong>
        </span>
        <span className="muted small">
          {tr
            ? t("mix.now.passing", { name: up.next?.name ?? "" })
            : up.next
              ? up.loading
                ? t("mix.now.preparingNext", { name: up.next.name })
                : engine.autopilot
                  ? t("mix.now.nextIn", { name: up.next.name, time: clock, style: t(`mix.styles.${up.transition!.style}.name`) })
                  : t("mix.now.nextManual", { name: up.next.name })
              : t("mix.now.last", { time: clock })}
        </span>
      </div>
      <div className="spacer" />
      {up.next && !tr && (
        <>
          <button onClick={() => engine.skipNext().catch(() => {})} title={t("mix.now.skipHint")}>
            {t("mix.now.skip")}
          </button>
          <button className="primary" disabled={up.loading} onClick={() => engine.passNow()} title={t("mix.now.passNowHint")}>
            {t("mix.now.passNow")}
          </button>
        </>
      )}
    </section>
  );
}

function TransitionEditor({ value, onChange, disabled }: { value: Transition; onChange: (p: Partial<Transition>) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="transition-editor">
      <Picker
        label={t("mix.styleLabel")}
        prefix={t("mix.style")}
        value={value.style}
        columns={2}
        disabled={disabled}
        groups={[{ options: TRANSITION_STYLES.map((s) => ({ value: s, label: t(`mix.styles.${s}.name`), desc: t(`mix.styles.${s}.desc`) })) }]}
        onPick={(style) => onChange({ style })}
      />
      {styleUsesBars(value.style) && (
        <Picker
          label={t("mix.barsLabel")}
          prefix={t("mix.length")}
          value={value.bars}
          columns={3}
          disabled={disabled}
          display={t("mix.bars", { count: value.bars })}
          groups={[{ options: TRANSITION_BARS.map((b) => ({ value: b, label: t("mix.bars", { count: b }) })) }]}
          onPick={(bars) => onChange({ bars })}
        />
      )}
    </div>
  );
}

function TrackList(props: {
  mix: Mix;
  update: (fn: (m: Mix) => Mix) => void;
  analyzing: Set<string>;
  onLoad: (d: DeckId, t: MixTrack) => void;
  onPlayFrom: (index: number) => void;
  onAddFiles: () => void;
  onAddSong: () => void;
  onAddPath: (path: string, name: string) => void;
  recordings: RecordingFile[];
  onError: (e: unknown) => void;
}) {
  const { t } = useTranslation();
  const { mix, update, analyzing, onLoad } = props;
  const engine = mixEngine();
  const onDeck = new Map(DECKS.map((d) => [engine.deckView(d).trackId, d]));
  return (
    <section className="mix-list pane" aria-label={t("mix.list")}>
      <header className="pane-head">
        <strong>{t("mix.list")}</strong>
        <span className="muted small">{t("mix.listCount", { count: mix.tracks.length })}</span>
        <div className="spacer" />
        <button disabled={mix.tracks.length < 3} onClick={() => update((m) => ({ ...m, tracks: suggestOrder(m.tracks) }))} title={t("mix.sortHint")}>
          {t("mix.sort")}
        </button>
        <AddFromApp onAddSong={props.onAddSong} onAddPath={props.onAddPath} recordings={props.recordings} onError={props.onError} />
        <button className="primary" onClick={props.onAddFiles}>
          <Icon name="plus" /> {t("mix.addTracks")}
        </button>
      </header>
      <div className="pane-body">
        {mix.tracks.length === 0 ? (
          <div className="mix-empty">
            <p>{t("mix.emptyTitle")}</p>
            <p className="muted small">{t("mix.emptyHint")}</p>
            <p className="legal muted small">{t("app.legal")}</p>
          </div>
        ) : (
          <ol className="mix-tracks">
            {mix.tracks.map((tr, i) => {
              const next = mix.tracks[i + 1];
              const compat = next ? keyCompat(tr.key, next.key) : null;
              const where = onDeck.get(tr.id);
              const tx = transitionOf(mix, tr.id);
              return (
                <li key={tr.id} className={where ? `on-deck deck-${where}` : ""}>
                  <div className="mix-track">
                    <button className="mix-track-play" onClick={() => props.onPlayFrom(i)} aria-label={t("mix.playFrom", { name: tr.name })} title={t("mix.playFrom", { name: tr.name })}>
                      <span className="mix-track-n">{i + 1}</span>
                      <Icon name="play" size={12} />
                    </button>
                    <span className="mix-track-name" title={tr.path}>
                      {tr.name}
                    </span>
                    <span className="muted small mix-track-info">
                      {analyzing.has(tr.id) || !tr.analyzed ? t("mix.analyzing") : [tr.bpm ? `${Math.round(tr.bpm * 10) / 10} BPM` : t("mix.noBeat"), keyLabel(t, tr.key)].filter(Boolean).join(" · ")}
                      {!tr.sync && tr.analyzed && ` · ${t("mix.unsynced")}`}
                    </span>
                    {where && <span className={`deck-tag deck-${where}`}>{t("mix.onDeck", { deck: where.toUpperCase() })}</span>}
                    <button className="deck-load deck-a-ink" onClick={() => onLoad("a", tr)} aria-label={t("mix.loadTo", { deck: "A", name: tr.name })} title={t("mix.loadTo", { deck: "A", name: tr.name })}>
                      A
                    </button>
                    <button className="deck-load deck-b-ink" onClick={() => onLoad("b", tr)} aria-label={t("mix.loadTo", { deck: "B", name: tr.name })} title={t("mix.loadTo", { deck: "B", name: tr.name })}>
                      B
                    </button>
                    <Dropdown display="" icon="more" label={t("mix.trackMenu", { name: tr.name })} align="end" className="icon-dropdown">
                      {(close) => (
                        <div className="menu-list">
                          <button disabled={i === 0} onClick={() => (update((m) => moveTrack(m, tr.id, -1)), close())}>
                            <Icon name="arrowUp" /> {t("mix.moveUp")}
                          </button>
                          <button disabled={i === mix.tracks.length - 1} onClick={() => (update((m) => moveTrack(m, tr.id, 1)), close())}>
                            <Icon name="arrowDown" /> {t("mix.moveDown")}
                          </button>
                          <button disabled={!tr.bpm} onClick={() => (update((m) => updateTrack(m, tr.id, { sync: !tr.sync })), close())}>
                            <Icon name="refresh" /> {tr.sync ? t("mix.noSync") : t("mix.syncOn")}
                          </button>
                          <button className="danger" onClick={() => (update((m) => removeTrack(m, tr.id)), close())}>
                            <Icon name="x" /> {t("mix.remove")}
                          </button>
                        </div>
                      )}
                    </Dropdown>
                  </div>
                  {next && (
                    <div className="mix-join">
                      <span className={`compat compat-${compat ?? "unknown"}`} title={t("mix.compatHint")}>
                        <i /> {compat ? t(`mix.compat.${compat}`) : t("mix.compat.unknown")}
                      </span>
                      <Dropdown
                        display={styleUsesBarsLabel(t, tx)}
                        label={t("mix.transitionTo", { name: next.name })}
                        title={t("mix.transitionTo", { name: next.name })}
                        className="mix-join-btn"
                      >
                        {() => <TransitionEditor value={tx} onChange={(p) => update((m) => setTransition(m, tr.id, p))} />}
                      </Dropdown>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

function styleUsesBarsLabel(t: TFunction, tx: Transition) {
  const name = t(`mix.styles.${tx.style}.name`);
  return styleUsesBars(tx.style) ? `${t("mix.bars", { count: tx.bars })} · ${name}` : name;
}

/** The library (sessions and their samples), fetched the first time a menu needs it. */
function useLibrary(onError: (e: unknown) => void) {
  const [list, setList] = useState<LibrarySession[] | null>(null);
  const asked = useRef(false);
  const request = () => {
    if (asked.current) return;
    asked.current = true;
    // Deferred: this runs while a menu renders.
    queueMicrotask(() => api.libraryList().then(setList).catch((e) => ((asked.current = false), onError(e))));
  };
  return { list, request };
}

/** "Desde la app": the Studio song, recordings and cut samples. */
function AddFromApp({ onAddSong, onAddPath, recordings, onError }: { onAddSong: () => void; onAddPath: (p: string, n: string) => void; recordings: RecordingFile[]; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const library = useLibrary(onError);
  const addSample = async (sessionId: string, sampleId: string, name: string) => {
    try {
      const a = await api.librarySampleAudio(sessionId, sampleId);
      onAddPath(a.path, name);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Dropdown display={t("mix.fromApp")} icon="layers" label={t("mix.fromAppHint")} title={t("mix.fromAppHint")} align="end" panelClass="mix-from-app">
      {(close) => {
        library.request();
        return (
          <div className="menu-list">
            <button onClick={() => (onAddSong(), close())}>
              <Icon name="toSong" /> {t("mix.addStudioSong")}
            </button>
            <h4>{t("recording.title")}</h4>
            {recordings.length === 0 && <p className="muted small">{t("mix.noRecordings")}</p>}
            {recordings.slice(0, 12).map((r) => (
              <button key={r.path} onClick={() => (onAddPath(r.path, baseName(r.path)), close())}>
                <Icon name="record" /> {baseName(r.path)}
              </button>
            ))}
            <h4>{t("mix.samples")}</h4>
            {library.list === null && <p className="muted small">{t("status.loading")}</p>}
            {library.list?.every((s) => s.samples.length === 0) && <p className="muted small">{t("mix.noSamples")}</p>}
            {library.list?.map((s) =>
              s.samples.map((x) => (
                <button key={`${s.id}/${x.id}`} onClick={() => (void addSample(s.id, x.id, x.name), close())}>
                  <Icon name="scissors" /> {x.name} <span className="muted small">· {s.name}</span>
                </button>
              )),
            )}
          </div>
        );
      }}
    </Dropdown>
  );
}

function PadsPanel({ mix, update, getSong, onError }: { mix: Mix; update: (fn: (m: Mix) => Mix) => void; getSong: () => Song | null; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const engine = mixEngine();
  const library = useLibrary(onError);
  const song = getSong();
  const assign = async (i: number, pad: PadSource | null) => {
    engine.clearPadCache();
    update((m) => setPad(m, i, pad));
  };
  const pickFile = async (i: number) => {
    const p = await open({ multiple: false, filters: [{ name: "Audio", extensions: AUDIO_EXTENSIONS }] });
    if (typeof p === "string") void assign(i, { kind: "file", path: p, name: baseName(p) });
  };
  return (
    <section className="mix-pads pane" aria-label={t("mix.pads.title")}>
      <header className="pane-head">
        <strong>{t("mix.pads.title")}</strong>
        <button disabled={!engine.anyPadPlaying()} onClick={() => engine.stopPads()} title={t("mix.pads.stopAllHint")}>
          <Icon name="stop" /> {t("mix.pads.stopAll")}
        </button>
        <div className="spacer" />
        <span className="tb-field" title={t("mix.pads.quantizeHint")}>
          {t("mix.pads.quantize")}
          <Segmented
            label={t("mix.pads.quantize")}
            value={mix.quantize}
            options={(["beat", "bar", "off"] as const).map((q) => ({ value: q, label: t(`mix.pads.q.${q}`) }))}
            onChange={(q) => update((m) => ({ ...m, quantize: q }))}
          />
        </span>
      </header>
      <div className="pane-body">
      <div className="pads-grid">
        {mix.pads.map((pad, i) => (
          <div key={i} className={`mix-pad ${pad ? "" : "pad-empty"} ${engine.isPadPlaying(i) ? "sounding" : ""} ${engine.isPadLooping(i) ? "looping" : ""}`}>
            {pad ? (
              <button className="pad-hit" onClick={() => engine.pad(i, pad, mix.quantize).catch(onError)} title={engine.isPadPlaying(i) ? t("mix.pads.stopHint") : pad.kind === "pattern" ? t("mix.pads.loopHint") : t("mix.pads.hitHint")} aria-pressed={engine.isPadPlaying(i)}>
                <Icon name={pad.kind === "pattern" ? "repeat" : "note"} />
                <span>{pad.name}</span>
              </button>
            ) : (
              <span className="pad-hit muted small">{t("mix.pads.empty")}</span>
            )}
            <Dropdown display={pad ? t("mix.pads.change") : t("mix.pads.choose")} label={t("mix.pads.chooseHint", { n: i + 1 })} title={t("mix.pads.chooseHint", { n: i + 1 })} className="pad-choose" panelClass="mix-from-app">
              {(close) => {
                library.request();
                return (
                  <div className="menu-list">
                    <button onClick={() => (void pickFile(i), close())}>
                      <Icon name="folder" /> {t("mix.pads.file")}
                    </button>
                    <h4>{t("mix.pads.patterns")}</h4>
                    {(song?.patterns ?? []).map((p) => (
                      <button key={p.id} onClick={() => (void assign(i, { kind: "pattern", patternId: p.id, name: p.name }), close())}>
                        <Icon name="repeat" /> {p.name}
                      </button>
                    ))}
                    <h4>{t("mix.samples")}</h4>
                    {library.list?.map((s) =>
                      s.samples.map((x) => (
                        <button
                          key={`${s.id}/${x.id}`}
                          onClick={() => {
                            close();
                            api
                              .librarySampleAudio(s.id, x.id)
                              .then((a) => assign(i, { kind: "file", path: a.path, name: x.name }))
                              .catch(onError);
                          }}
                        >
                          <Icon name="scissors" /> {x.name}
                        </button>
                      )),
                    )}
                    {pad && (
                      <button className="danger" onClick={() => (void assign(i, null), close())}>
                        <Icon name="x" /> {t("mix.pads.clear")}
                      </button>
                    )}
                  </div>
                );
              }}
            </Dropdown>
          </div>
        ))}
      </div>
      <p className="muted small pads-hint">{t("mix.pads.lead")}</p>
      </div>
    </section>
  );
}
