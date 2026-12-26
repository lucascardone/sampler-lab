// "Teclado y controles MIDI": which devices are used, which knob does what, and how the
// keyboard plays. Opened from the MIDI button in the transport bar (and the master's
// inspector). Devices connect on their own; this is for switching one off, assigning
// knobs, and reading how it works.
//
// Assigning is three visible steps (sound → what to move → move the knob) with every
// option on screen as a short tile, instead of long "Distorsión de Hi-hat abierto"
// lists: the sound is picked once, the tiles only say "Distorsión". Tiles that already
// have a knob show its number. Assigned knobs are listed grouped by sound.
import { useEdition } from "../../lib/edition";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Dialog } from "../../ui/Dialog";
import { Icon, IconButton } from "../../ui/Icon";
import { sameTarget, targetExists, targetKey, type ChannelKnob, type MidiBinding, type MidiTarget } from "./midiMap";
import { padColor } from "./colors";
import { patternChannels, type Song } from "./song";
import type { MidiStore } from "./useMidi";

/** Spanish name of a target, e.g. "Delay de Bombo". */
export function targetLabel(t: TFunction, song: Song, target: MidiTarget): string {
  if (!("channelId" in target)) return t(`midi.targets.${target.kind}`);
  const ch = song.channels.find((c) => c.id === target.channelId);
  return t(`midi.targets.${target.kind}`, { name: ch?.name ?? t("midi.deletedSound") });
}

const GENERAL = ["bpm", "swing", "master", "play", "record"] as const;
/** Sound knobs grouped the way the inspector thinks about them. */
const KNOB_GROUPS: { id: string; kinds: ChannelKnob[] }[] = [
  { id: "mix", kinds: ["volume", "pan", "width"] },
  { id: "tone", kinds: ["low", "mid", "high"] },
  { id: "filter", kinds: ["cutoff", "resonance", "move"] },
  { id: "color", kinds: ["driveAmount", "modAmount", "comp"] },
  { id: "space", kinds: ["reverb", "delay"] },
];
/** "General" in the sound step (tempo, swing…). */
const GENERAL_ID = "";

export function MidiDialog({ song, midi, onClose }: { song: Song; midi: MidiStore; onClose: () => void }) {
  const { t } = useTranslation();
  const label = (target: MidiTarget) => targetLabel(t, song, target);
  const pattern = song.patterns.find((p) => p.id === song.currentPatternId) ?? song.patterns[0];
  const here = pattern ? patternChannels(song, pattern) : [];
  const others = song.channels.filter((c) => !here.includes(c));

  const [chId, setChId] = useState<string>(here[0]?.id ?? GENERAL_ID);
  const [kind, setKind] = useState<string>(here.length ? "volume" : "bpm");
  const channel = song.channels.find((c) => c.id === chId);
  const general = !channel;
  const target: MidiTarget | null = general
    ? (GENERAL as readonly string[]).includes(kind)
      ? ({ kind } as MidiTarget)
      : null
    : ({ kind: kind as ChannelKnob, channelId: channel.id } as MidiTarget);

  const bindingOf = (tg: MidiTarget): MidiBinding | undefined => midi.bindings.find((b) => sameTarget(b.target, tg));
  const pickSound = (id: string) => {
    setChId(id);
    // Keep the same kind of control when it exists for the new choice.
    const isGeneral = id === GENERAL_ID;
    if (isGeneral !== (GENERAL as readonly string[]).includes(kind)) setKind(isGeneral ? "bpm" : "volume");
  };
  const close = () => {
    midi.setLearning(null);
    onClose();
  };
  const connected = midi.devices.some((d) => d.connected);

  const tile = (tg: MidiTarget, text: string) => {
    const b = bindingOf(tg);
    const on = kind === tg.kind;
    return (
      <button key={tg.kind} type="button" className={`knob-tile ${on ? "on" : ""} ${b ? "bound" : ""}`} aria-pressed={on} onClick={() => setKind(tg.kind)}>
        <span>{text}</span>
        {b && <small title={t("midi.control", { cc: b.cc, device: b.device })}>{t("midi.knobBadge", { cc: b.cc })}</small>}
      </button>
    );
  };
  const soundChip = (id: string, name: string, color?: string) => (
    <button key={id || "general"} type="button" className={`sound-chip ${chId === id ? "on" : ""}`} aria-pressed={chId === id} onClick={() => pickSound(id)} title={name}>
      {color ? <i style={{ background: color }} /> : <Icon name="sliders" size={14} />}
      <span>{name}</span>
    </button>
  );

  // Assigned knobs, grouped: general first, then by sound in song order.
  const groups = [
    { id: GENERAL_ID, name: t("midi.general"), color: undefined as string | undefined, list: midi.bindings.filter((b) => !("channelId" in b.target)) },
    ...song.channels.map((c) => ({ id: c.id, name: c.name, color: padColor(c.id), list: midi.bindings.filter((b) => "channelId" in b.target && b.target.channelId === c.id) })),
    { id: "gone", name: t("midi.deletedSound"), color: undefined, list: midi.bindings.filter((b) => !targetExists(song, b.target)) },
  ].filter((g) => g.list.length > 0);

  return (
    <Dialog title={t("midi.title")} onClose={close} closeLabel={t("midi.close")}>
      <p className="dialog-lead">{t("midi.lead")}</p>

      <h3 className="midi-h">{t("midi.devices")}</h3>
      {midi.devices.length === 0 ? (
        <p className="muted">{t("midi.noDevices")}</p>
      ) : (
        <ul className="midi-devices">
          {midi.devices.map((d) => {
            const used = !midi.off.includes(d.name);
            return (
              <li key={d.name}>
                <label className="check">
                  <input type="checkbox" checked={used} onChange={(e) => midi.setUsed(d.name, e.target.checked)} />
                  <span className="midi-name" title={d.name}>{d.name}</span>
                </label>
                <span className={`midi-state ${d.connected ? "on" : ""}`}>
                  {d.connected ? t("midi.connected") : !used ? t("midi.switchedOff") : d.error ? t("midi.failed") : t("midi.connecting")}
                </span>
                {used && d.error && <p className="midi-error">{d.error}</p>}
              </li>
            );
          })}
        </ul>
      )}
      <button onClick={midi.retry}>
        <Icon name="refresh" /> {t("midi.retry")}
      </button>

      <h3 className="midi-h">{t("midi.knobs")}</h3>
      <p className="muted small">{t("midi.knobsLead")}</p>

      {midi.learning ? (
        <div className="midi-learn waiting" role="status">
          <span className="midi-pulse" aria-hidden />
          <span>{t("midi.waiting", { name: label(midi.learning) })}</span>
          <button onClick={() => midi.setLearning(null)}>{t("midi.cancel")}</button>
        </div>
      ) : (
        <ol className="midi-steps">
          <li>
            <span className="midi-step-title">{t("midi.stepSound")}</span>
            <div className="sound-chips">
              {soundChip(GENERAL_ID, t("midi.general"))}
              {here.map((c) => soundChip(c.id, c.name, padColor(c.id)))}
            </div>
            {others.length > 0 && (
              <>
                <span className="muted small">{t("midi.otherSounds")}</span>
                <div className="sound-chips">{others.map((c) => soundChip(c.id, c.name, padColor(c.id)))}</div>
              </>
            )}
          </li>
          <li>
            <span className="midi-step-title">{general ? t("midi.stepWhatGeneral") : t("midi.stepWhat", { name: channel.name })}</span>
            {general ? (
              <div className="knob-tiles">{GENERAL.map((k) => tile({ kind: k } as MidiTarget, t(`midi.targets.${k}`)))}</div>
            ) : (
              <div className="knob-groups">
                {KNOB_GROUPS.map((g) => (
                  <div key={g.id} className="knob-group">
                    <span className="knob-group-title">{t(`midi.groups.${g.id}`)}</span>
                    <div className="knob-tiles">{g.kinds.map((k) => tile({ kind: k, channelId: channel.id }, t(`midi.knobShort.${k}`)))}</div>
                  </div>
                ))}
              </div>
            )}
          </li>
          <li>
            <span className="midi-step-title">{t("midi.stepMove")}</span>
            <div className="midi-assign-row">
              <button className="primary" disabled={!target || !connected} onClick={() => target && midi.setLearning(target)}>
                {target && bindingOf(target) ? t("midi.reassignNamed", { name: label(target) }) : target ? t("midi.assignNamed", { name: label(target) }) : t("midi.assign")}
              </button>
              {!connected && <span className="muted small">{t("midi.needDevice")}</span>}
            </div>
          </li>
        </ol>
      )}

      <h3 className="midi-h">{t("midi.assigned", { count: midi.bindings.length })}</h3>
      {groups.length === 0 ? (
        <p className="muted small">{t("midi.noneAssigned")}</p>
      ) : (
        <div className="midi-bound">
          {groups.map((g) => (
            <section key={g.id} className="midi-bound-group">
              <h4>
                {g.color ? <i style={{ background: g.color }} /> : <Icon name="sliders" size={14} />}
                <span title={g.name}>{g.name}</span>
              </h4>
              <ul>
                {g.list.map((b) => {
                  const short = "channelId" in b.target ? t(`midi.knobShort.${b.target.kind}`) : t(`midi.targets.${b.target.kind}`);
                  return (
                    <li key={targetKey(b.target)}>
                      <strong>{short}</strong>
                      <span className="muted small" title={b.device}>{t("midi.control", { cc: b.cc, device: b.device })}</span>
                      <IconButton icon="trash" tone="ghost" label={t("midi.forget", { name: label(b.target) })} onClick={() => midi.forget(b.target)} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="muted small">{t("midi.channelNote")}</p>

      <h3 className="midi-h">{t("midi.howTitle")}</h3>
      <ul className="midi-how">
        <li>{t("midi.howRoll")}</li>
        <li>{t("midi.howPads")}</li>
        <li>{t("midi.howWheels")}</li>
        <li>{t("midi.howTransport")}</li>
      </ul>
    </Dialog>
  );
}

/** The transport-bar button: always visible, says how many devices are listening. */
export function MidiButton({ midi, onClick }: { midi: MidiStore; onClick: () => void }) {
  const { t } = useTranslation();
  // The .exe one says it with its frame: the row has to fit.
  const edition = useEdition();
  const n = midi.devices.filter((d) => d.connected).length;
  return (
    <button className={`midi-btn ${n ? "on" : ""}`} onClick={onClick} title={t("midi.buttonHint")}>
      <Icon name="midi" /> {n && edition === "classic" ? t("midi.buttonOn", { count: n }) : t("midi.button")}
      {midi.learning && <i className="midi-dot" aria-hidden />}
    </button>
  );
}
