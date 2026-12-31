// "Grabar voz": pick the microphone, sing over the song, listen, keep it or go again.
// The song plays from the chosen bar (backingFor: its repeats don't happen, and a song that
// is just one pattern goes round); the take lands on its own track at that bar.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ask } from "@tauri-apps/plugin-dialog";
import { api, type PackInfo } from "../../lib/api";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { NumberField } from "../../ui/NumberField";
import { Picker } from "../../ui/Picker";
import { Slider } from "../../ui/Slider";
import { isTextEntry } from "../../ui/keys";
import { backingFor, crossesRepeat, freeName, placeVoice, songBars } from "../studio/bringIn";
import type { StudioEngine } from "../studio/engine";
import { STEPS_PER_BAR, STEPS_PER_BEAT, stepSeconds, type Song } from "../studio/song";
import type { SongStore } from "../studio/useSong";
import { Mic, listMics, micProblem, type MicProblem } from "./mic";
import { CLIP_PEAK, SILENT_PEAK, alignTake, peakOf, polish, type Block } from "./take";

interface Props {
  song: Song;
  engine: StudioEngine;
  /** The song's start marker: where the take begins unless changed here. */
  startStep: number;
  update: SongStore["update"];
  onPacks: (list: PackInfo[]) => void;
  /** Saved: the new clip and where it starts. */
  onSaved: (clipId: string, start: number) => void;
  onInfo: (text: string) => void;
  onError: (e: unknown) => void;
  onClose: () => void;
}

/** What came in, before lining it up (so "suena corrida" can be corrected afterwards). */
interface Take {
  blocks: Block[];
  startTime: number;
  latency: number;
  start: number;
  peak: number;
}

type Stage = "ready" | "recording" | "review";

const MAX_SECONDS = 600;
const NUDGE_MS = 300;
const MIC_KEY = "voice.mic";
const COUNT_KEY = "voice.countIn";
const nudgeKey = (mic: string) => `voice.nudge.${mic}`;
const recall = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const remember = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* not remembered, nothing else */
  }
};

export function VoiceDialog({ song, engine, startStep, update, onPacks, onSaved, onInfo, onError, onClose }: Props) {
  const { t } = useTranslation();
  const [mics, setMics] = useState<{ id: string; label: string }[]>([]);
  const [micId, setMicId] = useState(() => recall(MIC_KEY) ?? "");
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<MicProblem | null>(null);
  const [tries, setTries] = useState(0);
  const [stage, setStage] = useState<Stage>("ready");
  const [bar, setBar] = useState(Math.floor(startStep / STEPS_PER_BAR) + 1);
  const [countIn, setCountIn] = useState(() => recall(COUNT_KEY) !== "0");
  const [nudge, setNudge] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  /** "3" while counting in, "0:07" while recording. */
  const [clock, setClock] = useState("");
  const [counting, setCounting] = useState(false);
  const mic = useRef<Mic | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  /** The take under way (null while it is being set up). */
  const live = useRef<{ startTime: number; latency: number; start: number } | null>(null);
  const busy = useRef(false);

  const backing = backingFor(song);
  const start = (bar - 1) * STEPS_PER_BAR;

  // ---- microphone ----
  useEffect(() => {
    let gone = false;
    setOpen(false);
    setProblem(null);
    (async () => {
      try {
        const m = await Mic.open(engine.ctx, micId);
        if (gone) return m.close();
        mic.current = m;
        let shown = 0;
        m.onPeak = (p) => {
          shown = Math.max(p, shown * 0.85); // falls slowly, so it can be read
          if (meter.current) {
            meter.current.style.width = `${Math.min(100, Math.sqrt(shown) * 100)}%`;
            meter.current.classList.toggle("hot", shown >= CLIP_PEAK);
          }
        };
        m.onLost = () => {
          setOpen(false);
          setProblem("none");
          finish.current();
        };
        setOpen(true);
        setNudge(Number(recall(nudgeKey(m.deviceId))) || 0);
        // Names are only given once there's permission.
        const list = await listMics();
        if (!gone) setMics(list);
      } catch (e) {
        if (!gone) setProblem(micProblem(e));
      }
    })();
    return () => {
      gone = true;
      mic.current?.close();
      mic.current = null;
    };
  }, [engine, micId, tries]);

  useEffect(() => {
    const again = () => void listMics().then(setMics, () => {});
    navigator.mediaDevices?.addEventListener?.("devicechange", again);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", again);
  }, []);

  // Leaving the dialog, however it happens, stops the music.
  useEffect(() => () => engine.stop(), [engine]);

  // ---- recording ----
  const record = async () => {
    const m = mic.current;
    if (!m || busy.current) return;
    busy.current = true;
    setTake(null);
    setListening(false);
    try {
      m.start();
      const startTime = await engine.playTake(backing.song, start, countIn);
      live.current = { startTime, start, latency: (engine.ctx.outputLatency || engine.ctx.baseLatency || 0) + m.latency };
      setCounting(countIn);
      setClock("");
      setStage("recording");
    } catch (e) {
      m.stop();
      onError(e);
    } finally {
      busy.current = false;
    }
  };

  const stop = () => {
    const l = live.current;
    if (!l) return;
    live.current = null;
    // Some systems only know the output delay once sound has been going out for a while.
    const latency = Math.max(l.latency, (engine.ctx.outputLatency || 0) + (mic.current?.latency ?? 0));
    engine.stop();
    const blocks = mic.current?.stop() ?? [];
    const sung = alignTake(blocks, engine.ctx.sampleRate, l.startTime, latency);
    if (sung.length < engine.ctx.sampleRate * 0.2) {
      // Stopped while counting in.
      setStage("ready");
      return;
    }
    setTake({ blocks, startTime: l.startTime, latency, start: l.start, peak: peakOf(sung) });
    setStage("review");
  };
  const finish = useRef(stop);
  finish.current = stop;

  // Count-in and clock, on the audio clock.
  useEffect(() => {
    if (stage !== "recording") return;
    const beat = stepSeconds(song.bpm) * STEPS_PER_BEAT;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const l = live.current;
      if (!l) return;
      const at = engine.ctx.currentTime - (engine.ctx.outputLatency || 0) - l.startTime;
      setCounting(at < 0);
      setClock(at < 0 ? String(Math.min(STEPS_PER_BAR / STEPS_PER_BEAT, Math.ceil(-at / beat))) : `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, "0")}`);
      if (at >= MAX_SECONDS) finish.current();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage, engine, song.bpm]);

  // ---- review ----
  const finished = (tk: Take, ms: number) => polish(alignTake(tk.blocks, engine.ctx.sampleRate, tk.startTime, tk.latency + ms / 1000), engine.ctx.sampleRate);

  const listen = async (ms = nudge) => {
    if (!take || busy.current) return;
    busy.current = true;
    try {
      const samples = finished(take, ms);
      if (!samples.length) return;
      const buffer = new AudioBuffer({ length: samples.length, sampleRate: engine.ctx.sampleRate, numberOfChannels: 1 });
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      await engine.playTake(backing.song, take.start, false, buffer);
      setListening(true);
    } catch (e) {
      onError(e);
    } finally {
      busy.current = false;
    }
  };
  const hush = () => {
    engine.stop();
    setListening(false);
  };
  // The music goes on after the voice ends: stop with it.
  useEffect(() => {
    if (!listening || !take) return;
    const seconds = finished(take, nudge).length / engine.ctx.sampleRate;
    const id = setTimeout(hush, seconds * 1000 + 400);
    return () => clearTimeout(id);
    // Started again on every "Escuchar" and every correction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, take, nudge]);

  const save = async () => {
    if (!take || saving) return;
    hush();
    setSaving(true);
    try {
      const samples = finished(take, nudge);
      const name = freeName(song, (n) => t("voice.name", { n }));
      const got = await api.voiceSave(name, engine.ctx.sampleRate, samples);
      onPacks(got.packs);
      const part = { sound: { kind: "pack" as const, packId: got.packId, itemId: got.items[0].id }, name, seconds: samples.length / engine.ctx.sampleRate };
      let clipId = "";
      update((s) => {
        const next = placeVoice(s, part, take.start);
        clipId = next.clips[next.clips.length - 1].id;
        return next;
      });
      onInfo(crossesRepeat(song, take.start, part.seconds) ? t("voice.savedRepeats", { name }) : t("voice.saved", { name, bar: take.start / STEPS_PER_BAR + 1 }));
      onSaved(clipId, take.start);
    } catch (e) {
      onError(e);
      setSaving(false);
    }
  };

  // ---- closing and keys ----
  const unsaved = useRef(false);
  unsaved.current = stage === "recording" || (stage === "review" && !!take && take.peak >= SILENT_PEAK);
  const closing = useRef(false);
  // Kept the same between renders: Dialog moves the focus every time it changes.
  const close = useCallback(async () => {
    if (closing.current) return;
    if (live.current) return finish.current(); // first stop; the take isn't lost
    closing.current = true;
    if (!unsaved.current || (await ask(t("voice.discard"), { kind: "warning", title: t("app.title"), okLabel: t("voice.discardYes"), cancelLabel: t("items.cancel") }))) onClose();
    closing.current = false;
  }, [onClose, t]);

  const space = useRef(() => {});
  space.current = () => {
    if (stage === "recording") stop();
    else if (stage === "review") listening ? hush() : void listen();
    else void record();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || isTextEntry(e.target)) return;
      e.preventDefault();
      space.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const micName = mics.find((m) => m.id === (micId || mic.current?.deviceId))?.label || t("voice.systemMic");
  const bars = songBars(song);

  return (
    <Dialog title={t("voice.title")} onClose={close} closeLabel={t("voice.close")} className="voice">
      <p className="dialog-lead">{t("voice.lead")}</p>

      <div className="voice-mic">
        <Picker
          prefix={t("voice.mic")}
          label={t("voice.micHint")}
          title={t("voice.mic")}
          columns={1}
          value={micId || (mic.current?.deviceId ?? "")}
          display={micName}
          disabled={stage === "recording" || !mics.length}
          groups={[{ options: mics.map((m) => ({ value: m.id, label: m.label || t("voice.systemMic") })) }]}
          onPick={(id) => {
            remember(MIC_KEY, id);
            setMicId(id);
          }}
        />
        <span className="voice-meter" role="img" aria-label={t("voice.level")} title={t("voice.level")}>
          <span ref={meter} />
        </span>
      </div>
      {problem ? (
        <p className="voice-warn" role="alert">
          <Icon name="warning" /> {t(`voice.problem.${problem}`)}{" "}
          <button className="link" onClick={() => setTries((n) => n + 1)}>
            {t("voice.retry")}
          </button>
        </p>
      ) : (
        <p className="muted small">{open ? t("voice.levelLead") : t("voice.opening")}</p>
      )}

      {stage !== "review" && (
        <>
          <div className="voice-stage" aria-live="polite">
            {stage === "recording" ? (
              <>
                <button className="voice-main on" data-autofocus onClick={stop}>
                  <Icon name="stop" size={20} /> {t("voice.stop")}
                </button>
                <strong className={`voice-clock ${counting ? "counting" : ""}`}>{clock}</strong>
                <span className="muted">{counting ? t("voice.getReady") : t("voice.recording")}</span>
              </>
            ) : (
              <>
                <button className="voice-main" data-autofocus onClick={record} disabled={!open}>
                  <Icon name="record" size={20} /> {t("voice.record")}
                </button>
                <label className="tb-field">
                  {t("voice.fromBar")}
                  <NumberField className="bar-field" aria-label={t("voice.fromBar")} value={bar} min={1} max={999} onCommit={setBar} />
                </label>
              </>
            )}
          </div>
          <p className="muted small">
            {backing.patternId !== null
              ? t("voice.overPattern", { name: song.patterns.find((p) => p.id === backing.patternId)?.name ?? "" })
              : t("voice.overSong", { count: bars })}
            {backing.skipsRepeats && ` ${t("voice.noRepeats")}`}
          </p>
          <p className="voice-tip">
            <Icon name="volume" /> {t("voice.headphones")}
          </p>
        </>
      )}

      {stage === "review" && take && (
        <>
          {take.peak < SILENT_PEAK ? (
            <p className="voice-warn" role="alert">
              <Icon name="warning" /> {t("voice.silent")}
            </p>
          ) : (
            take.peak >= CLIP_PEAK && (
              <p className="voice-warn" role="alert">
                <Icon name="warning" /> {t("voice.clipped")}
              </p>
            )
          )}
          <div className="voice-review">
            <button data-autofocus onClick={() => (listening ? hush() : listen())} aria-pressed={listening}>
              <Icon name={listening ? "stop" : "play"} /> {listening ? t("voice.stopListening") : t("voice.listen")}
            </button>
            <button className="primary" onClick={save} disabled={saving}>
              <Icon name="toSong" /> {saving ? t("voice.saving") : t("voice.save")}
            </button>
            <button onClick={record} disabled={!open || saving}>
              <Icon name="refresh" /> {t("voice.again")}
            </button>
          </div>
        </>
      )}

      <details className="voice-more">
        <summary>{t("voice.more")}</summary>
        <label className="check">
          <input
            type="checkbox"
            checked={countIn}
            disabled={stage === "recording"}
            onChange={(e) => {
              setCountIn(e.target.checked);
              remember(COUNT_KEY, e.target.checked ? "1" : "0");
            }}
          />
          {t("voice.countIn")}
        </label>
        <Slider
          label={t("voice.nudge")}
          value={nudge}
          min={-NUDGE_MS}
          max={NUDGE_MS}
          step={5}
          reset={0}
          format={(v) => `${v > 0 ? "+" : ""}${v} ms`}
          onChange={(v) => {
            if (listening) hush(); // heard again with "Escuchar"
            setNudge(v);
            if (mic.current) remember(nudgeKey(mic.current.deviceId), String(v));
          }}
        />
        <p className="muted small">{t("voice.nudgeLead")}</p>
      </details>
    </Dialog>
  );
}
