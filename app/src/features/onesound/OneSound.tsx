// "Un sonido": the .exe edition's first screen. The computer asks for one sound (record what
// is playing, drop a file, or use the one it has), cuts its best moment and leaves it on the
// piano roll over a plain beat. It never writes the melody. Then the visuals open on their
// own and play it. Shown the first time and from
// the start screen and "Mis canciones" afterwards.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { api, AUDIO_EXTENSIONS, type Session } from "../../lib/api";
import { LETTER } from "../../lib/gift";
import { formatShort } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { studioEngine } from "../studio/engine";
import { BUILTIN_DRUMS, type DrumNames, type Song } from "../studio/song";
import { LetterDialog } from "./LetterDialog";
import { niceName } from "./niceName";
import { pickSlice } from "./slice";
import { startSong } from "./startSong";

const KEY = "sampler-lab.onesound";
export const oneSoundSeen = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
};

/** A file to use, or why there isn't one. */
export type Incoming = { path: string } | { problem: string };

interface Props {
  hasSession: boolean;
  recording: boolean;
  seconds: number;
  level: number;
  onToggleRecord: () => void;
  /** A file that arrived from outside: dropped on the window, or just recorded. */
  incoming: Incoming | null;
  onSession: (s: Session, sampleId: string) => void;
  /** Open the new song with that sound on the piano roll. */
  onStart: (song: Song, channelId: string) => Promise<void>;
  onClose: () => void;
}

/** Every channel counts: a recording can have its sound on one side only. */
function mono(audio: AudioBuffer): Float32Array {
  const out = audio.getChannelData(0).slice();
  for (let c = 1; c < audio.numberOfChannels; c++) {
    const side = audio.getChannelData(c);
    for (let i = 0; i < out.length; i++) if (Math.abs(side[i]) > Math.abs(out[i])) out[i] = side[i];
  }
  return out;
}

export function OneSound({ hasSession, recording, seconds, level, onToggleRecord, incoming, onSession, onStart, onClose }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [letter, setLetter] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const working = useRef(false);

  // Silence in the room: recording takes everything this computer plays.
  useEffect(() => studioEngine().stop(), []);

  const leave = useCallback(() => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode: it asks again next time */
    }
    onClose();
  }, [onClose]);

  const names = useCallback(
    () => ({
      drums: Object.fromEntries(BUILTIN_DRUMS.map((d) => [d, t(`studio.drums.${d}`)])) as DrumNames,
      pattern: t("studio.patternName", { n: 1 }),
      track: (n: number) => t("timeline.trackName", { n }),
    }),
    [t],
  );

  const work = useCallback(
    async (fn: () => Promise<void>) => {
      // One sound at a time: a second file while this one is being heard is let go.
      if (working.current) return;
      working.current = true;
      setBusy(true);
      setProblem("");
      try {
        await fn();
        leave();
      } catch (e) {
        // The details go to the console; here, what to do next.
        console.error("one sound:", e);
        setProblem(t("onesound.failed"));
        setBusy(false);
        working.current = false;
      }
    },
    [leave, t],
  );

  const take = useCallback(
    (path: string) =>
      work(async () => {
        const { session, sourceId } = hasSession ? await api.addAudio(path) : await api.openAudio(path).then((s) => ({ session: s, sourceId: s.sources[s.sources.length - 1].id }));
        const source = session.sources.find((s) => s.id === sourceId)!;
        const data = await fetch(convertFileSrc(source.previewPath)).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        });
        const audio = await studioEngine().ctx.decodeAudioData(data);
        const name = niceName(source.name, t("onesound.yours"));
        const cut = await api.createSample(sourceId, pickSlice(mono(audio), audio.sampleRate), name);
        // A quiet recording would be lost under the beat. It is one more effect of the sample: it can be undone.
        const level = await api.addEffect(cut.sampleId, { type: "normalize", peakDb: -1, range: null });
        onSession(level, cut.sampleId);
        const pitch = (await api.libraryAnalyze(cut.session.id, cut.sampleId).catch(() => null))?.pitch;
        const made = startSong(names(), { kind: "sample", sessionId: cut.session.id, sampleId: cut.sampleId }, name, pitch && pitch.confidence >= 0.6 ? pitch.midi : 60);
        await onStart(made.song, made.channelId);
      }),
    [work, hasSession, onSession, onStart, names, t],
  );

  // Each file once, even if the callbacks change while it is being worked on.
  const taken = useRef<object | null>(null);
  useEffect(() => {
    if (!incoming || taken.current === incoming) return;
    taken.current = incoming;
    if ("problem" in incoming) setProblem(incoming.problem);
    else void take(incoming.path);
  }, [incoming, take]);

  const pick = async () => {
    const path = await open({ multiple: false, directory: false, filters: [{ name: "Audio", extensions: AUDIO_EXTENSIONS }] });
    if (typeof path === "string") await take(path);
  };

  const own = () =>
    work(async () => {
      const made = startSong(names(), { kind: "synth", preset: "pluck" }, t("onesound.ownName"), 60);
      await onStart(made.song, made.channelId);
    });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!letter) box.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      // The studio is still behind: no key may reach it from here.
      if (letter && (e.key === "Escape" || e.key === "Tab")) return; // the letter's own
      e.stopPropagation();
      const items = [...document.querySelectorAll<HTMLButtonElement>(".onesound button:not(:disabled)")];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape" && !busy) leave();
      else if (e.key === "Tab" && items.length) {
        e.preventDefault();
        items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      } else if (e.code === "Space" && !e.repeat && document.activeElement instanceof HTMLButtonElement) {
        // The app keeps Space for Play; here it presses the button, as anywhere else.
        e.preventDefault();
        document.activeElement.click();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [leave, letter, busy]);

  return createPortal(
    <div className="onesound">
      <div className="onesound-window" role="dialog" aria-modal="true" aria-labelledby="onesound-title" ref={box}>
        <header>{t("app.title")}.exe</header>
        <h2 id="onesound-title">{t("onesound.title")}</h2>
        <p>{recording ? t("onesound.recordingHint") : t("onesound.lead")}</p>
        {recording ? (
          <>
            <div className="onesound-level" aria-hidden="true">
              {Array.from({ length: 32 }, (_, i) => (
                <i key={i} className={i / 32 < Math.min(1, level * 1.4) ? "on" : ""} />
              ))}
            </div>
            <button className="primary" onClick={onToggleRecord}>
              <Icon name="stop" /> {t("onesound.stop")} {formatShort(seconds)}
            </button>
          </>
        ) : (
          <div className="onesound-ways">
            <button className="primary" onClick={onToggleRecord} disabled={busy}>
              <Icon name="record" /> {t("onesound.record")}
            </button>
            <button onClick={pick} disabled={busy}>
              <Icon name="folder" /> {t("onesound.file")}
            </button>
            <button onClick={own} disabled={busy}>
              <Icon name="note" /> {t("onesound.own")}
            </button>
          </div>
        )}
        <p className="onesound-status" role="status" aria-live="polite">
          {busy ? t("onesound.working") : problem}
        </p>
        <button className="link" onClick={leave} disabled={busy}>
          {t("onesound.skip")}
        </button>
      </div>
      {LETTER && (
        <button className="onesound-letter" onClick={() => setLetter(true)}>
          <span aria-hidden="true" />
          read_me.txt
        </button>
      )}
      {letter && <LetterDialog onClose={() => setLetter(false)} />}
    </div>,
    document.body,
  );
}
