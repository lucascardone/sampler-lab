// Phone layout of the studio. Same song, engine and pad colors as the desktop; the
// sound comes out of the phone. Built for thumbs: big pads, big steps, one sound at a time.
//
//   ┌ screen: position · BPM · play ┐
//   ├ patterns ──────────────────────┤
//   │ (content)                      │
//   │ Pads Pasos Notas Canción Sonidos
//   └────────────────────────────────┘
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, type LibrarySession, type PackInfo } from "../../lib/api";
import { Icon } from "../../ui/Icon";
import { ItemMenu, RenameInput } from "../../ui/ItemMenu";
import { NotesPreview } from "./NotesPreview";
import { NotesView } from "./NotesView";
import { PhoneAudio } from "./PhoneAudio";
import { SongTab } from "./SongTab";
import { SoundSheet } from "./SoundSheet";
import { NumberField } from "../../ui/NumberField";
import { remoteToken } from "../../remote/shim";
import { placeAudio } from "../studio/bringIn";
import { padColor } from "../studio/colors";
import { studioEngine, type Playhead } from "../studio/engine";
import {
  ALL_DRUMS,
  STEPS_PER_BAR,
  STEPS_PER_BEAT,
  SYNTH_PRESETS,
  addChannel,
  addPattern,
  channelNotes,
  clearRow,
  duplicatePattern,
  removePattern,
  mixOf,
  patternChannels,
  playIndexOf,
  setMix,
  setNotes,
  setStep,
  stepVelocity,
  updateChannel,
  type Channel,
  type Pattern,
  type PlayMode,
  type Song,
  type SoundRef,
} from "../studio/song";
import { clearPattern, patternEmpty } from "../studio/starters";
import { useSong } from "../studio/useSong";
import { MobileHelp } from "../help/HelpDialog";
import { visibleItems } from "../studio/libraryTree";
import "./mobile.css";

type Tab = "pads" | "steps" | "notes" | "song" | "sounds";
/** What Play sounds from each tab: "Canción" plays the song, the rest the pattern. */
const modeOf = (tab: Tab): PlayMode => (tab === "song" ? "song" : "pattern");
const POLL_MS = 2500;
const GUIDE_KEY = "sampler-lab.mobile-guide-seen";

export function MobileApp() {
  const { t } = useTranslation();
  /** `undo`: the last step can be taken back from here, while the song stays as it left it. */
  const [toast, setToastState] = useState<{ text: string; undo?: boolean } | null>(null);
  const setToast = useCallback((text: string) => setToastState({ text }), []);
  const showError = useCallback((e: unknown) => setToast(String(e)), [setToast]);
  // The PC's song file stamp we're in sync with (our own saves report theirs).
  const known = useRef(0);
  const { song, update, replace, undo, canUndo } = useSong(showError, (stamp) => {
    if (typeof stamp === "number") known.current = stamp;
  });
  const engine = studioEngine();
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [tab, setTab] = useState<Tab>("pads");
  const [mode, setMode] = useState<PlayMode>("pattern");
  /** "Canción": the bar where Play starts. */
  const [startBar, setStartBar] = useState(0);
  /** "Cómo suena" is open for the chosen sound. */
  const [tuning, setTuning] = useState(false);
  const [chId, setChId] = useState<string | null>(null);
  // Keep the chosen sound's chip in view (it may be off to the right).
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chipsRef.current?.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [chId, tab]);
  const [bar, setBar] = useState(0);
  /** The pattern being renamed. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  /** A whole take is one undo step. */
  const take = useRef(0);
  const [head, setHead] = useState<Playhead | null>(null);
  const [lit, setLit] = useState<Set<string>>(new Set());
  const [library, setLibrary] = useState<LibrarySession[]>([]);
  const [packs, setPacks] = useState<PackInfo[]>([]);
  // Packs from the PC: the song may use their sounds, so learn where they are right away.
  const gotPacks = useCallback(
    (list: PackInfo[]) => {
      setPacks(list);
      engine.setPacks(list);
    },
    [engine],
  );
  useEffect(() => {
    api.packsList().then(gotPacks).catch(() => {});
  }, [gotPacks]);
  const [online, setOnline] = useState(true);
  const [help, setHelp] = useState(false);
  const [guide, setGuide] = useState(() => {
    try {
      return !localStorage.getItem(GUIDE_KEY);
    } catch {
      return true;
    }
  });
  const closeGuide = () => {
    setGuide(false);
    try {
      localStorage.setItem(GUIDE_KEY, "1");
    } catch {
      /* shown again next time, no harm */
    }
  };

  useEffect(() => engine.subscribe(rerender), [engine]);
  useEffect(() => {
    if (song) engine.setSong(song, mode);
  }, [engine, song, mode]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToastState(null), toast.undo ? 8000 : 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const undoFor = useRef<Song | "next" | null>(null);
  const undoable = (text: string) => {
    undoFor.current = "next";
    setToastState({ text, undo: true });
  };
  useEffect(() => {
    if (!undoFor.current) return;
    if (undoFor.current === "next") undoFor.current = song;
    else if (undoFor.current !== song) {
      undoFor.current = null;
      setToastState((x) => (x?.undo ? null : x));
    }
  }, [song]);

  // Keep in sync with the PC: when its song file changes (edited on the desktop), load it.
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const stamp = await api.songStamp();
        if (!alive) return;
        setOnline(true);
        if (known.current === 0) known.current = stamp;
        else if (stamp > known.current) {
          known.current = stamp;
          const next = (await api.songLoad()) as Song | null;
          replace(next);
          // The PC may have used a sound from a pack that wasn't there before.
          api.packsList().then(gotPacks).catch(() => {});
        }
      } catch {
        if (alive) setOnline(false);
      }
    };
    const id = setInterval(tick, POLL_MS);
    tick();
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [replace, gotPacks]);

  // Playhead while playing.
  const playing = engine.isPlaying();
  useEffect(() => {
    if (!playing) return setHead(null);
    let raf = 0;
    const loop = () => {
      const h = engine.playhead();
      setHead((o) => (o?.songStep === h?.songStep ? o : h));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, playing]);

  if (!remoteToken) {
    return (
      <div className="m-app m-center">
        <Icon name="warning" size={32} />
        <h1>{t("mobile.noCodeTitle")}</h1>
        <p>{t("mobile.noCode")}</p>
      </div>
    );
  }
  if (!song) return <div className="m-app m-center">{t("mobile.connecting")}</div>;

  const pattern: Pattern = song.patterns.find((p) => p.id === song.currentPatternId) ?? song.patterns[0];
  const bars = pattern.steps / STEPS_PER_BAR;
  const curBar = Math.min(bar, bars - 1);
  // The pattern's own sounds (each pattern has its list).
  const shown = patternChannels(song, pattern);
  const channel: Channel | undefined = shown.find((c) => c.id === chId) ?? shown[0];
  const playStep = head?.patterns[pattern.id] ?? null;
  const pos = head ? `${Math.floor(head.songStep / STEPS_PER_BAR) + 1}.${Math.floor((head.songStep % STEPS_PER_BAR) / STEPS_PER_BEAT) + 1}` : "1.1";

  const start = (m: PlayMode) => {
    setMode(m);
    // Now, not on the next render: play() reads the mode.
    engine.setSong(song, m);
    engine.play(m === "song" ? playIndexOf(song, startBar * STEPS_PER_BAR) : 0).catch(showError);
  };
  const togglePlay = () => {
    if (engine.isPlaying()) {
      engine.stop();
      setRecording(false);
    } else start(modeOf(tab));
  };
  const goTo = (next: Tab) => {
    setTab(next);
    if (modeOf(next) !== "pattern") setRecording(false);
  };
  /** Record = play + write what you hit (like a hardware sampler's REC). */
  const toggleRecord = () => {
    if (recording) return setRecording(false);
    take.current++;
    setRecording(true);
    // Recording writes into the pattern: if the song was playing, change over.
    if (engine.isPlaying() && mode === "song") engine.stop();
    if (!engine.isPlaying()) start("pattern");
  };
  // Pads light up when the beat plays them, so you can see what's sounding.
  const seqLit = new Set<string>();
  if (playStep !== null) {
    for (const ch of shown) {
      if (stepVelocity(pattern, ch.id, playStep) > 0 || channelNotes(pattern, ch.id).some((n) => n.start === playStep)) seqLit.add(ch.id);
    }
  }

  /** A pad is hit: sound now; while recording, write it into the pattern on the grid. */
  const hit = (ch: Channel) => {
    setChId(ch.id);
    const id = engine.noteOn(ch, ch.rootNote, 1);
    setLit((s) => new Set(s).add(ch.id));
    setTimeout(() => {
      engine.noteOff(id);
      setLit((s) => {
        const n = new Set(s);
        n.delete(ch.id);
        return n;
      });
    }, 140);
    if (!recording) return;
    const at = engine.positionIn(pattern.id);
    if (at === null) return;
    const step = Math.round(at) % pattern.steps;
    update((s) => {
      const p = s.patterns.find((x) => x.id === pattern.id)!;
      const notes = channelNotes(p, ch.id);
      // A channel written with the piano roll gets a note; otherwise a step.
      return notes.length
        ? setNotes(s, p.id, ch.id, [...notes, { start: step, length: 1, pitch: ch.rootNote, velocity: 1 }])
        : setStep(s, p.id, ch.id, step, 1);
    }, `m-rec-${take.current}`);
  };

  const addSound = (sound: SoundRef, name: string) => {
    update((s) => addChannel(s, sound, name));
    undoable(t("mobile.added", { name }));
  };

  const listen = (ch: Channel) => engine.previewNote(ch, ch.rootNote).catch(showError);
  /** The sounds of this pattern, one to choose. */
  const chips = (
    <div className="m-chips" ref={chipsRef}>
      {shown.map((ch) => (
        <button key={ch.id} className={ch.id === channel?.id ? "on" : ""} style={{ "--ch": padColor(ch.id) } as React.CSSProperties} onClick={() => setChId(ch.id)}>
          {ch.name}
        </button>
      ))}
    </div>
  );
  const tuneButton = channel && (
    <button className="m-tune" onClick={() => setTuning(true)}>
      <Icon name="sliders" size={16} /> {t("mobile.tune", { name: channel.name })}
    </button>
  );

  const loadLibrary = () => api.libraryList().then(setLibrary).catch(showError);

  return (
    <div className="m-app">
      {/* ---- screen ---- */}
      <header className="m-top">
        <div className="m-screen">
          <output className="m-pos">{pos}</output>
          <div className="m-bpm">
            <button className="m-step-btn" aria-label={t("mobile.bpmDown")} onClick={() => update((s) => ({ ...s, bpm: Math.max(20, Math.round(s.bpm) - 1) }), "bpm")}>
              −
            </button>
            <span className="m-bpm-val">
              <NumberField
                aria-label={t("studio.bpm")}
                value={song.bpm}
                min={20}
                max={300}
                step={1}
                onCommit={(bpm) => update((s) => ({ ...s, bpm }), "bpm")}
              />
              <span>BPM</span>
            </span>
            <button className="m-step-btn" aria-label={t("mobile.bpmUp")} onClick={() => update((s) => ({ ...s, bpm: Math.min(300, Math.round(s.bpm) + 1) }), "bpm")}>
              +
            </button>
          </div>
          <span className={`m-link ${online ? "on" : ""}`} title={online ? t("mobile.online") : t("mobile.offline")} />
        </div>
        <button className={`m-play ${playing ? "on" : ""}`} onClick={togglePlay} aria-label={playing ? t("studio.stop") : t("studio.play")}>
          <Icon name={playing ? "stop" : "play"} size={26} />
        </button>
      </header>
      {!online && (
        <p className="m-offline" role="alert">
          {t("mobile.offlineBanner")}
        </p>
      )}

      {/* ---- patterns ---- */}
      <nav className="m-patterns" aria-label={t("studio.patterns")}>
        {song.patterns.map((p) => p.id === renaming ? (
          <RenameInput
            key={p.id}
            value={p.name}
            onDone={(name) => {
              setRenaming(null);
              if (name) update((s) => ({ ...s, patterns: s.patterns.map((x) => (x.id === p.id ? { ...x, name } : x)) }));
            }}
          />
        ) : (
          <button
            key={p.id}
            className={p.id === pattern.id ? "on" : ""}
            onClick={() => {
              update((s) => ({ ...s, currentPatternId: p.id }), undefined, { history: false });
              setBar(0);
            }}
          >
            {p.name}
          </button>
        ))}
        <button className="m-add" aria-label={t("studio.newPatternLabel")} onClick={() => update((s) => addPattern(s, t("studio.patternName", { n: s.patterns.length + 1 })))}>
          <Icon name="plus" />
        </button>
        <span className="m-spacer" />
        {/* What you can do with the open pattern. */}
        <ItemMenu
          name={pattern.name}
          actions={[
            {
              icon: "eraser",
              label: t("beat.clear"),
              onClick: () => {
                if (patternEmpty(pattern)) return;
                setRecording(false);
                update((s) => clearPattern(s, pattern.id, false));
                undoable(t("beat.cleared"));
              },
            },
            { icon: "copy", label: t("mobile.duplicate"), onClick: () => update((s) => duplicatePattern(s, pattern.id, t("studio.copyName", { name: pattern.name }))) },
          ]}
          onRename={() => setRenaming(pattern.id)}
          onDelete={() => {
            update((s) => removePattern(s, pattern.id));
            undoable(t("mobile.removedPattern", { name: pattern.name }));
          }}
          deleteDisabled={song.patterns.length < 2}
        />
        <button className="m-icon" aria-label={t("studio.undo")} onClick={undo} disabled={!canUndo}>
          <Icon name="undo" size={18} />
        </button>
        <button className="m-icon" aria-label={t("help.open")} onClick={() => setHelp(true)}>
          <Icon name="help" size={18} />
        </button>
      </nav>

      <main className="m-body">
        {tab === "pads" && (
          <section className="m-pads-view">
            {guide && (
              <div className="m-guide">
                <p>
                  <strong>{t("mobile.guideTitle")}</strong>
                </p>
                <ol>
                  <li>{t("mobile.guide1")}</li>
                  <li>{t("mobile.guide2")}</li>
                  <li>{t("mobile.guide3")}</li>
                  <li>{t("mobile.guide4")}</li>
                </ol>
                <div className="m-guide-actions">
                  <button onClick={() => setHelp(true)}>{t("mobile.guideMore")}</button>
                  <button className="primary" onClick={closeGuide}>
                    {t("mobile.guideOk")}
                  </button>
                </div>
              </div>
            )}
            <div className="m-pads">
              {shown.map((ch) => (
                <button
                  key={ch.id}
                  className={`m-pad ${lit.has(ch.id) ? "hit" : seqLit.has(ch.id) && !ch.mute ? "beat" : ""} ${ch.mute ? "muted" : ""}`}
                  style={{ "--ch": padColor(ch.id) } as React.CSSProperties}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    hit(ch);
                  }}
                >
                  <span>{ch.name}</span>
                </button>
              ))}
            </div>
            <div className="m-row">
              <button className={`m-rec ${recording ? "on" : ""}`} onClick={toggleRecord} aria-pressed={recording}>
                <Icon name="record" size={12} /> {recording ? t("mobile.recordingPads") : t("mobile.recordPads")}
              </button>
              <span className="m-hint">{recording ? t("mobile.recordHintOn") : t("mobile.recordHint")}</span>
            </div>
            {tuneButton}
          </section>
        )}

        {tab === "steps" && channel && (
          <section className="m-steps-view">
            {chips}
            {channelNotes(pattern, channel.id).length > 0 ? (
              <div className="m-notes-box">
                <NotesPreview notes={channelNotes(pattern, channel.id)} steps={pattern.steps} color={padColor(channel.id)} />
                <button className="m-wide" onClick={() => goTo("notes")}>
                  <Icon name="piano" /> {t("mobile.editNotes")}
                </button>
              </div>
            ) : (
              <div className="m-steps" style={{ "--ch": padColor(channel.id) } as React.CSSProperties}>
                {[1, 2, 3, 4].map((beat) => (
                  <span key={`b${beat}`} className="m-beat" style={{ gridRow: beat }} aria-hidden="true">
                    {beat}
                  </span>
                ))}
                {Array.from({ length: STEPS_PER_BAR }, (_, i) => {
                  const step = curBar * STEPS_PER_BAR + i;
                  const v = stepVelocity(pattern, channel.id, step);
                  return (
                    <button
                      key={i}
                      aria-label={t("mobile.step", { n: i + 1 })}
                      aria-pressed={v > 0}
                      className={`m-step ${v > 0 ? "on" : ""} ${playStep === step ? "now" : ""} ${Math.floor(i / 4) % 2 ? "alt" : ""}`}
                      style={{ gridRow: Math.floor(i / 4) + 1, gridColumn: (i % 4) + 2 }}
                      onClick={() => update((s) => setStep(s, pattern.id, channel.id, step, v > 0 ? 0 : 1))}
                    >
                    </button>
                  );
                })}
              </div>
            )}
            {bars > 1 && (
              <div className="m-bars">
                {Array.from({ length: bars }, (_, b) => (
                  <button key={b} className={b === curBar ? "on" : ""} onClick={() => setBar(b)}>
                    {t("mobile.bar", { n: b + 1 })}
                  </button>
                ))}
              </div>
            )}
            <div className="m-actions">
              <button onClick={() => listen(channel)}>
                <Icon name="play" size={14} /> {t("mobile.listen")}
              </button>
              <button className="danger" onClick={() => {
                update((s) => clearRow(s, pattern.id, channel.id));
                undoable(t("mobile.cleared", { name: channel.name }));
              }} disabled={!(pattern.rows[channel.id] ?? []).some((v) => v > 0) && !channelNotes(pattern, channel.id).length}>
                <Icon name="eraser" size={14} /> {t("mobile.clear")}
              </button>
            </div>
            <div className="m-mix">
              <button className={`m-toggle ${channel.mute ? "on" : ""}`} onClick={() => update((s) => updateChannel(s, channel.id, { mute: !channel.mute }))}>
                {t("insp.mute")}
              </button>
              <label>
                {t("studio.volume")}
                <input
                  type="range"
                  min={0}
                  max={1.25}
                  step={0.01}
                  value={mixOf(song, pattern.id, channel.id).volume}
                  onChange={(e) => update((s) => setMix(s, pattern.id, channel.id, { volume: Number(e.target.value) }), `m-vol-${channel.id}-${pattern.id}`)}
                />
              </label>
            </div>
            {tuneButton}
          </section>
        )}

        {tab === "notes" && channel && (
          <>
            {chips}
            <NotesView
              key={channel.id}
              song={song}
              pattern={pattern}
              channel={channel}
              engine={engine}
              update={update}
              playStep={playStep}
              recording={recording}
              onRecord={toggleRecord}
              onError={showError}
            />
            {tuneButton}
          </>
        )}

        {tab === "song" && (
          <SongTab song={song} pattern={pattern} update={update} playAt={playing && mode === "song" ? (head?.songStep ?? null) : null} startBar={startBar} onStartBar={setStartBar} />
        )}

        {tab === "sounds" && (
          <PhoneAudio
            engine={engine}
            onPacks={gotPacks}
            onError={showError}
            onPads={(p) => addSound(p.sound, p.name)}
            onSong={(p) => {
              update((s) => placeAudio(s, p, startBar * STEPS_PER_BAR));
              setToast(t("mobile.audioInSong", { name: p.name }));
              goTo("song");
            }}
          />
        )}
        {tab === "sounds" && (
          <SoundsView library={library} packs={packs} used={shown} onLoad={loadLibrary} onPreview={(s) => engine.preview(s).catch(showError)} onAdd={addSound} />
        )}
      </main>

      <nav className="m-tabs" role="tablist">
        {(
          [
            ["pads", "drum", t("mobile.tabPads")],
            ["steps", "steps", t("mobile.tabSteps")],
            ["notes", "piano", t("mobile.tabNotes")],
            ["song", "layers", t("mobile.tabSong")],
            ["sounds", "note", t("mobile.tabSounds")],
          ] as const
        ).map(([id, icon, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => goTo(id)}>
            <Icon name={icon} size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {tuning && channel && (
        <SoundSheet
          song={song}
          pattern={pattern}
          channel={channel}
          playing={playing}
          update={update}
          onPlay={togglePlay}
          onListen={() => listen(channel)}
          onClose={() => setTuning(false)}
          onDone={undoable}
        />
      )}
      {help && <MobileHelp onClose={() => setHelp(false)} />}

      {toast && (
        <div className="m-toast" role="status">
          <span onClick={() => setToastState(null)}>{toast.text}</span>
          {toast.undo && (
            <button
              onClick={() => {
                undo();
                setToastState(null);
              }}
            >
              {t("studio.undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SoundsView({
  library,
  packs,
  used,
  onLoad,
  onPreview,
  onAdd,
}: {
  library: LibrarySession[];
  packs: PackInfo[];
  /** The sounds this pattern already has. */
  used: Channel[];
  onLoad: () => void;
  onPreview: (s: SoundRef) => void;
  onAdd: (s: SoundRef, name: string) => void;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    onLoad();
    // Load once when the tab opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Same sound, whatever its kit. */
  const idOf = (s: SoundRef) => JSON.stringify(s.kind === "builtin" ? [s.kind, s.id] : s);
  const have = new Set(used.map((c) => idOf(c.sound)));
  const row = (key: string, sound: SoundRef, name: string) => (
    <li key={key}>
      <button className="m-sound" onClick={() => onPreview(sound)}>
        <Icon name="play" size={14} /> {name}
      </button>
      <button className="m-addsound" aria-label={`${t("mobile.add")}: ${name}`} onClick={() => onAdd(sound, name)}>
        <Icon name={have.has(idOf(sound)) ? "check" : "plus"} size={16} /> {t(have.has(idOf(sound)) ? "mobile.addAgain" : "mobile.add")}
      </button>
    </li>
  );
  return (
    <section className="m-sounds">
      <h2>{t("studio.builtinKit")}</h2>
      <ul>{ALL_DRUMS.map((d) => row(d, { kind: "builtin", id: d }, t(`studio.drums.${d}`)))}</ul>
      <h2>{t("studio.synth")}</h2>
      <ul>{SYNTH_PRESETS.map((p) => row(p, { kind: "synth", preset: p }, t(`studio.synths.${p}`)))}</ul>
      {library.map((s) => (
        <div key={s.id}>
          <h2>{s.name}</h2>
          <ul>{s.samples.map((smp) => row(smp.id, { kind: "sample", sessionId: s.id, sampleId: smp.id }, smp.name))}</ul>
        </div>
      ))}
      {library.length === 0 && <p className="m-hint">{t("studio.libraryEmpty")}</p>}
      {packs.map((pk) => (
        <div key={pk.id}>
          <h2>{pk.name}</h2>
          <ul>
            {visibleItems(pk.items).map((it) =>
              row(`${pk.id}/${it.id}`, it.kind === "instrument" ? { kind: "instrument", packId: pk.id, itemId: it.id } : { kind: "pack", packId: pk.id, itemId: it.id }, it.name),
            )}
          </ul>
        </div>
      ))}
    </section>
  );
}
