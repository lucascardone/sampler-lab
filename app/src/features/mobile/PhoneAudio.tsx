// "Traer un audio del celu": pick (or record with the phone's own recorder) an audio, decode
// it here so any format the phone knows works, send it to the PC, and say where it goes.
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, type PackInfo } from "../../lib/api";
import { Icon } from "../../ui/Icon";
import type { AudioPart } from "../studio/bringIn";
import type { StudioEngine } from "../studio/engine";

/** Longest audio (the PC refuses more too, see bring_in.rs). */
const MAX_MINUTES = 15;

interface Props {
  engine: StudioEngine;
  onPacks: (packs: PackInfo[]) => void;
  onPads: (part: AudioPart) => void;
  onSong: (part: AudioPart) => void;
  onError: (e: unknown) => void;
}

export function PhoneAudio({ engine, onPacks, onPads, onSong, onError }: Props) {
  const { t } = useTranslation();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [part, setPart] = useState<AudioPart | null>(null);

  const send = async (f: File) => {
    setBusy(true);
    setPart(null);
    try {
      let audio: AudioBuffer;
      try {
        audio = await engine.ctx.decodeAudioData(await f.arrayBuffer());
      } catch {
        throw t("mobile.audioBad", { name: f.name });
      }
      if (audio.duration > MAX_MINUTES * 60) throw t("mobile.audioLong", { n: MAX_MINUTES });
      const name = f.name.replace(/\.[^.]+$/, "").trim() || t("mobile.audioName");
      const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, i) => audio.getChannelData(i));
      const got = await api.phoneAudioSave(name, { sampleRate: audio.sampleRate, channels });
      onPacks(got.packs);
      setPart({ sound: { kind: "pack", packId: got.packId, itemId: got.items[0].id }, name, seconds: audio.duration });
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  const use = (fn: (p: AudioPart) => void) => {
    if (part) fn(part);
    setPart(null);
  };

  return (
    <div className="m-panel">
      <button className="primary m-wide" disabled={busy} onClick={() => file.current?.click()}>
        <Icon name="plus" /> {busy ? t("mobile.audioSending") : t("mobile.audioBring")}
      </button>
      <input
        ref={file}
        type="file"
        hidden
        accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.aac,.flac"
        onChange={(e) => {
          const f = e.target.files?.[0];
          // The same file can be picked again.
          e.target.value = "";
          if (f) void send(f);
        }}
      />
      {part ? (
        <>
          <strong>{t("mobile.audioWhere", { name: part.name })}</strong>
          <div className="m-tools">
            <button onClick={() => engine.preview(part.sound).catch(onError)}><Icon name="play" /> {t("mobile.listen")}</button>
            <button onClick={() => use(onPads)}><Icon name="drum" /> {t("mobile.audioPads")}</button>
            <button onClick={() => use(onSong)}><Icon name="toSong" /> {t("mobile.audioSong")}</button>
          </div>
        </>
      ) : (
        <p className="m-hint">{t("mobile.audioHint")}</p>
      )}
    </div>
  );
}
