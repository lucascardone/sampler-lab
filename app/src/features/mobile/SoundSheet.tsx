// "Cómo suena": one sound's volume, tone and effects on the phone, full screen with its own
// play button so you hear each change. Same values as the PC's right panel, in the pattern
// being edited.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { RenameInput } from "../../ui/ItemMenu";
import { Segmented } from "../../ui/Segmented";
import { Slider } from "../../ui/Slider";
import { padColor } from "../studio/colors";
import { MoreFx } from "../studio/FxControls";
import { applyPreset, BUILTIN_PRESETS } from "../studio/fxPresets";
import { channelIn, copyMixEverywhere, removeChannelFrom, setMix, updateChannel, type Channel, type ChannelFx, type ChannelMix, type Pattern, type Song } from "../studio/song";
import type { SongStore } from "../studio/useSong";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const db = (v: number) => `${v > 0 ? "+" : ""}${v} dB`;

interface Props {
  song: Song;
  pattern: Pattern;
  channel: Channel;
  playing: boolean;
  update: SongStore["update"];
  onPlay: () => void;
  onListen: () => void;
  onClose: () => void;
  /** Something was done that you may not see here: say it, with a way back. */
  onDone: (text: string) => void;
}

export function SoundSheet({ song, pattern, channel, playing, update, onPlay, onListen, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const [renaming, setRenaming] = useState(false);
  const [tab, setTab] = useState<"fx" | "sound">("fx");
  const [toneOpen, setToneOpen] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const ch = channelIn(song, channel, pattern.id);
  const mix = (patch: Partial<ChannelMix>, key: string) => update((s) => setMix(s, pattern.id, ch.id, patch), `m-${ch.id}-${pattern.id}-${key}`);
  const fx = (patch: Partial<ChannelFx>, key: string) => mix({ fx: { ...ch.fx, ...patch } }, key);
  const set = (patch: Partial<Channel>, key: string) => update((s) => updateChannel(s, ch.id, patch), `m-${ch.id}-${key}`);
  const amount = (label: string, key: "comp" | "reverb" | "delay") => (
    <Slider label={label} value={ch.fx[key]} min={0} max={1} step={0.01} reset={0} format={pct} onChange={(v) => fx({ [key]: v }, key)} />
  );
  const tone = (label: string, key: "low" | "mid" | "high") => (
    <Slider label={label} value={ch.fx[key]} min={-12} max={12} step={0.5} reset={0} format={db} onChange={(v) => fx({ [key]: v }, key)} />
  );

  return (
    <div className="m-help m-sheet" role="dialog" aria-modal="true" aria-label={t("mobile.soundOf", { name: ch.name })} style={{ "--ch": padColor(ch.id) } as React.CSSProperties}>
      <header>
        {renaming ? (
          <RenameInput
            value={ch.name}
            onDone={(name) => {
              setRenaming(false);
              if (name) set({ name }, "name");
            }}
          />
        ) : (
          <h1>{ch.name}</h1>
        )}
        <button className={`m-icon ${playing ? "on" : ""}`} onClick={onPlay} aria-label={playing ? t("studio.stop") : t("studio.play")}>
          <Icon name={playing ? "stop" : "play"} size={20} />
        </button>
        <button className="m-icon" onClick={onClose} aria-label={t("exportDlg.close")}>
          <Icon name="x" size={20} />
        </button>
      </header>
      <div className="m-help-body">
        <div className="m-sheet-tabs">
          <button onClick={onListen}><Icon name="play" /> {t("mobile.listen")}</button>
          <Segmented block label={t("insp.label")} value={tab} options={(["fx", "sound"] as const).map((x) => ({ value: x, label: t(`insp.tabs.${x}`) }))} onChange={setTab} />
        </div>
        {tab === "fx" ? (
          <>
            <p className="m-hint">{t("mobile.mixNote", { name: pattern.name })}</p>
            <div className="m-presets" role="group" aria-label={t("fx.presetTitle")}>
              {BUILTIN_PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`m-toggle ${preset === p.id ? "on" : ""}`}
                  aria-pressed={preset === p.id}
                  onClick={() => {
                    fx(applyPreset(p, ch, song), `preset-${Date.now()}`);
                    setPreset(p.id);
                  }}
                >
                  {t(`fx.presets.${p.name}`)}
                </button>
              ))}
            </div>
        <Slider plain label={t("studio.volume")} value={ch.volume} min={0} max={1.25} step={0.01} reset={0.8} format={pct} onChange={(v) => mix({ volume: v }, "vol")} />
            {amount(t("fx.reverb"), "reverb")}
            {amount(t("fx.delay"), "delay")}
        <Slider
          label={t("studio.pan")}
          value={ch.pan}
          min={-1}
          max={1}
          step={0.05}
          reset={0}
          format={(v) => (Math.abs(v) < 0.01 ? t("insp.center") : `${v < 0 ? t("insp.left") : t("insp.right")} ${Math.round(Math.abs(v) * 100)}`)}
          onChange={(v) => mix({ pan: v }, "pan")}
        />
            <details className="insp-more" open={toneOpen} onToggle={(e) => setToneOpen(e.currentTarget.open)}>
              <summary>
                {t("mobile.toneFold")}
                {(ch.fx.low !== 0 || ch.fx.mid !== 0 || ch.fx.high !== 0) && <i className="fx-dot" title={t("fx.moreActive")} />}
              </summary>
              {tone(t("mobile.low"), "low")}
              {tone(t("mobile.mid"), "mid")}
              {tone(t("mobile.high"), "high")}
            </details>
            {amount(t("fx.comp"), "comp")}
        <MoreFx song={song} ch={ch} fx={fx} />
            <div className="m-tools m-sheet-end">
          <button
              onClick={() => {
                update((s) => copyMixEverywhere(s, pattern.id, ch.id));
                onDone(t("mobile.mixCopied", { name: ch.name }));
              }}
            ><Icon name="copy" /> {t("insp.copyMix")}</button>
            </div>
          </>
        ) : (
          <>
            <p className="m-hint">{t("insp.instrumentNote")}</p>
            <div className="m-tools">
          <button className={`m-toggle ${ch.mute ? "on" : ""}`} aria-pressed={ch.mute} onClick={() => set({ mute: !ch.mute }, "mute")}>{t("insp.mute")}</button>
          <button className={`m-toggle ${ch.solo ? "on" : ""}`} aria-pressed={ch.solo} onClick={() => set({ solo: !ch.solo }, "solo")}>{t("insp.solo")}</button>
            </div>
        <Slider label={t("insp.pitch")} value={ch.pitch} min={-24} max={24} step={1} reset={0} format={(v) => `${v > 0 ? "+" : ""}${v} st`} onChange={(v) => set({ pitch: v }, "pitch")} />
            <div className="m-tools">
              <button onClick={() => setRenaming(true)}><Icon name="pencil" /> {t("mobile.rename")}</button>
            </div>
            <div className="m-sheet-end" />
            <div className="m-tools">
          <button
            className="danger"
            onClick={() => {
              update((s) => removeChannelFrom(s, pattern.id, ch.id));
              onDone(t("mobile.removedSound", { name: ch.name, pattern: pattern.name }));
              onClose();
            }}
          >
            <Icon name="trash" /> {t("mobile.takeOut", { name: pattern.name })}
          </button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
