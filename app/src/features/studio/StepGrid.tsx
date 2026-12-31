// The step sequencer (channel rack): one compact row per channel — name, mute, solo,
// volume (in this pattern) — and one cell per 16th note. Everything else about a channel lives in the
// inspector (select the channel by clicking its name).
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { ItemMenu, RenameInput } from "../../ui/ItemMenu";
import { Picker } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import type { SoundStatus } from "./engine";
import { padColor } from "./colors";
import {
  DEFAULT_MIX,
  STEPS_PER_BAR,
  addChannelTo,
  barCount,
  barEmpty,
  copyBar,
  emptyBar,
  pasteBar,
  repeatBar,
  channelsNotIn,
  patternChannels,
  STEPS_PER_BEAT,
  channelNotes,
  fxActive,
  setMix,
  setStep,
  stepVelocity,
  updateChannel,
  type BarClip,
  type Channel,
  type Pattern,
  type Song,
} from "./song";
import type { SongStore } from "./useSong";

/** Right-click cycles through these intensities. */
const VELOCITIES = [1, 0.7, 0.4];
const CELL = 22;
const GAP = 3;
const BAR_GAP = 6;

/** The copied bar: module-level so it survives switching patterns (paste into another one). */
let barClip: BarClip | null = null;

interface Props {
  /** The studio is the visible tab (keyboard shortcuts only then). */
  active: boolean;
  song: Song;
  pattern: Pattern;
  /** Step of this pattern that's sounding, or null. */
  playStep: number | null;
  update: SongStore["update"];
  status: (ch: Channel) => SoundStatus;
  selectedId: string | null;
  /** Click on a channel name: select it (inspector) and hear it. */
  onSelect: (ch: Channel) => void;
  onOpenRoll: (ch: Channel) => void;
  /** Take its hits and notes out of this pattern. */
  onClear: (ch: Channel) => void;
  /** Take the sound out of this pattern. */
  onRemove: (ch: Channel) => void;
  /** "Tocar juntos": people touching each channel right now (colored dots). */
  marks?: Record<string, { color: string; name: string }[]>;
  /** "Tocar juntos": channels this PC doesn't hear (a friend's part, silenced here). */
  hushed?: Set<string>;
}

/** Width of the steps area, so a channel's mini piano roll lines up with the steps. */
const stepsWidth = (steps: number) => steps * (CELL + GAP) - GAP + Math.max(0, steps / STEPS_PER_BAR - 1) * BAR_GAP;

export function StepGrid({ active, song, pattern, playStep, update, status, selectedId, onSelect, onOpenRoll, onClear, onRemove, marks, hushed }: Props) {
  const { t } = useTranslation();
  /** The sound being renamed. */
  const [renaming, setRenaming] = useState<string | null>(null);
  // Paint stroke: the value being painted, applied to every cell the pointer enters.
  const stroke = useRef<{ value: number; key: string } | null>(null);
  const strokes = useRef(0);
  /** How loud the steps you put are. */
  const [force, setForce] = useState(VELOCITIES[0]);
  useEffect(() => {
    const end = () => (stroke.current = null);
    window.addEventListener("pointerup", end);
    return () => window.removeEventListener("pointerup", end);
  }, []);

  // The picked bar (ruler number clicked): copy / paste / repeat / clear act on it.
  const [picked, setPicked] = useState<{ pid: string; bar: number } | null>(null);
  const bar = picked && picked.pid === pattern.id && picked.bar < barCount(pattern) ? picked.bar : null;
  const [, setClipTick] = useState(0);
  const pickBar = (b: number | null) => setPicked(b === null ? null : { pid: pattern.id, bar: b });

  const copy = () => {
    if (bar === null) return;
    barClip = copyBar(pattern, bar);
    setClipTick((n) => n + 1);
  };
  const paste = () => {
    if (bar === null || !barClip) return;
    const clip = barClip;
    update((s) => pasteBar(s, pattern.id, bar, clip));
  };
  const repeat = () => bar !== null && update((s) => repeatBar(s, pattern.id, bar));
  const clear = () => bar !== null && update((s) => pasteBar(s, pattern.id, bar, emptyBar(pattern)));

  // Shortcuts while a bar is picked (capture phase, before the studio's own keys).
  const keys = useRef({ copy, paste, clear, pickBar });
  keys.current = { copy, paste, clear, pickBar };
  useEffect(() => {
    if (!active || bar === null) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "c") keys.current.copy();
      else if (mod && k === "v") keys.current.paste();
      else if (mod && k === "x") {
        keys.current.copy();
        keys.current.clear();
      } else if (!mod && (e.key === "Delete" || e.key === "Backspace")) keys.current.clear();
      else if (e.key === "Escape") keys.current.pickBar(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, bar]);

  const paint = (ch: string, step: number, value: number, key: string) =>
    update((s) => setStep(s, pattern.id, ch, step, value), key);

  const onDown = (e: React.PointerEvent, ch: string, step: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const value = stepVelocity(pattern, ch, step) > 0 ? 0 : force;
    stroke.current = { value, key: `paint-${++strokes.current}` };
    paint(ch, step, value, stroke.current.key);
  };
  const onEnter = (ch: string, step: number) => {
    const s = stroke.current;
    if (s && stepVelocity(pattern, ch, step) !== s.value) paint(ch, step, s.value, s.key);
  };
  const onContext = (e: React.MouseEvent, ch: string, step: number) => {
    e.preventDefault();
    const v = stepVelocity(pattern, ch, step);
    const i = VELOCITIES.findIndex((x) => Math.abs(x - v) < 0.01);
    paint(ch, step, v === 0 ? VELOCITIES[0] : VELOCITIES[(i + 1) % VELOCITIES.length], `vel-${ch}-${step}-${Date.now()}`);
  };

  // Keyboard: the grid is one Tab stop; the arrows move, Enter puts or takes away.
  const [cell, setCell] = useState<{ ch: string; step: number } | null>(null);
  const onCellKey = (e: React.KeyboardEvent<HTMLElement>, ch: string, step: number) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      paint(ch, step, stepVelocity(pattern, ch, step) > 0 ? 0 : force, `key-${ch}-${step}-${Date.now()}`);
      return;
    }
    const grid = e.currentTarget.closest(".step-grid");
    const go = (to: HTMLElement | null | undefined) => {
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      to.focus();
      to.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    const at = (row: string, i: number) => grid?.querySelector<HTMLElement>(`[data-cell="${row}:${i}"]`);
    if (e.key === "ArrowRight") go(at(ch, step + 1));
    else if (e.key === "ArrowLeft") go(at(ch, step - 1));
    else if (e.key === "Home") go(at(ch, 0));
    else if (e.key === "End") go(at(ch, pattern.steps - 1));
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = [...new Set([...(grid?.querySelectorAll<HTMLElement>("[data-cell]") ?? [])].map((x) => x.dataset.cell!.split(":")[0]))];
      const next = rows[rows.indexOf(ch) + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) go(at(next, step));
    }
  };

  const steps = Array.from({ length: pattern.steps }, (_, i) => i);
  const cellClass = (i: number) =>
    [
      "step",
      Math.floor(i / STEPS_PER_BEAT) % 2 ? "odd-beat" : "",
      i % STEPS_PER_BAR === 0 && i > 0 ? "bar-start" : "",
      playStep === i ? "now" : "",
      bar !== null && Math.floor(i / STEPS_PER_BAR) === bar ? "in-bar" : "",
    ].join(" ");

  // Each pattern shows its own sounds; the others can be brought in.
  const shown = patternChannels(song, pattern);
  const missing = channelsNotIn(song, pattern);
  const firstRow = shown.find((c) => !channelNotes(pattern, c.id).length)?.id;
  const home = cell && cell.step < pattern.steps && shown.some((c) => c.id === cell.ch && !channelNotes(pattern, c.id).length) ? cell : { ch: firstRow, step: 0 };

  return (
    <div className="step-grid" role="grid" aria-label={t("studio.channels")}>
      <div className="grid-row ruler" aria-hidden="true">
        <div className="ch-info" />
        <div className="steps">
          {Array.from({ length: barCount(pattern) }, (_, b) => (
            <button
              key={b}
              className={`ruler-bar ${bar === b ? "picked" : ""}`}
              aria-pressed={bar === b}
              aria-label={t("studio.barSel.pick", { n: b + 1 })}
              title={t("studio.barSel.pickHint")}
              onClick={() => pickBar(bar === b ? null : b)}
            >
              {steps.slice(b * STEPS_PER_BAR, (b + 1) * STEPS_PER_BAR).map((i) => (
                <span key={i} className={cellClass(i) + " ruler-cell"}>
                  {i % STEPS_PER_BAR === 0 ? <b>{i / STEPS_PER_BAR + 1}</b> : i % STEPS_PER_BEAT === 0 ? (i % STEPS_PER_BAR) / STEPS_PER_BEAT + 1 : ""}
                </span>
              ))}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <p className="empty-hint">{t("studio.noChannels")}</p>}
      {shown.map((ch) => {
        const st = status(ch);
        const notes = channelNotes(pattern, ch.id).length > 0;
        const set = (patch: Partial<Channel>, key?: string) => update((s) => updateChannel(s, ch.id, patch), key);
        // Volume and effects belong to this pattern.
        const mix = pattern.mix[ch.id] ?? DEFAULT_MIX;
        const setVolume = (volume: number, key?: string) => update((s) => setMix(s, pattern.id, ch.id, { volume }), key);
        return (
          <div
            key={ch.id}
            role="row"
            className={`grid-row ${ch.mute ? "muted-ch" : ""} ${hushed?.has(ch.id) ? "hushed-ch" : ""} ${selectedId === ch.id ? "selected" : ""}`}
            style={{ "--ch": padColor(ch.id) } as React.CSSProperties}
          >
            <div className="ch-info">
              <span
                className={`ch-status ${st.state}`}
                title={st.state === "error" ? t("studio.missing", { error: st.message }) : st.state === "loading" ? t("studio.loading") : undefined}
              >
                {st.state === "error" ? (
                  <Icon name="warning" size={14} />
                ) : (
                  <Icon name={ch.sound.kind === "builtin" ? "drum" : ch.sound.kind === "synth" ? "wave" : "note"} size={14} />
                )}
              </span>
              {renaming === ch.id ? (
                <RenameInput
                  value={ch.name}
                  onDone={(name) => {
                    setRenaming(null);
                    if (name) set({ name });
                  }}
                />
              ) : (
              <button className="ch-name" title={t("studio.selectHint")} onClick={() => onSelect(ch)}>
                <span>{ch.name}</span>
                {marks?.[ch.id]?.map((m) => (
                  <span key={m.name} className="jam-dot" style={{ background: m.color }} title={t("jam.touching", { name: m.name })} aria-label={t("jam.touching", { name: m.name })} />
                ))}
                {ch.accident && <i className="hurt-mark" role="img" title={t("accident.mark")} aria-label={t("accident.mark")}><Icon name="warning" /></i>}
                {fxActive(mix.fx) && <i className="fx-dot" title={t("studio.hasFx")} />}
                {hushed?.has(ch.id) && <small className="hush-tag">{t("jam.hushedTag")}</small>}
              </button>
              )}
              <button
                className={`ms ${ch.mute ? "active" : ""}`}
                aria-pressed={ch.mute}
                aria-label={`${t("studio.mute")} ${ch.name}`}
                title={t("studio.mute")}
                onClick={() => set({ mute: !ch.mute })}
              >
                M
              </button>
              <button
                className={`ms solo ${ch.solo ? "active" : ""}`}
                aria-pressed={ch.solo}
                aria-label={`${t("studio.solo")} ${ch.name}`}
                title={t("studio.solo")}
                onClick={() => set({ solo: !ch.solo })}
              >
                S
              </button>
              <input
                className="ch-vol"
                type="range"
                min={0}
                max={1.25}
                step={0.01}
                value={mix.volume}
                aria-label={`${t("studio.volume")} ${ch.name}`}
                title={`${t("studio.volume")}: ${Math.round(mix.volume * 100)}%`}
                onChange={(e) => setVolume(Number(e.target.value), `vol-${ch.id}-${pattern.id}`)}
                onDoubleClick={() => setVolume(DEFAULT_MIX.volume)}
              />
              <ItemMenu
                name={ch.name}
                actions={[
                  { icon: "sliders", label: t("studio.rowTune"), onClick: () => onSelect(ch) },
                  { icon: "eraser", label: t("studio.rowClear"), onClick: () => onClear(ch) },
                ]}
                onRename={() => setRenaming(ch.id)}
                onDelete={() => onRemove(ch)}
                deleteLabel={t("studio.rowRemove")}
              />
            </div>
            {notes ? (
              <MiniRoll pattern={pattern} channelId={ch.id} playStep={playStep} onClick={() => onOpenRoll(ch)} />
            ) : (
              <div className="steps">
                {steps.map((i) => {
                  const v = stepVelocity(pattern, ch.id, i);
                  return (
                    <span
                      key={i}
                      role="gridcell"
                      aria-selected={v > 0}
                      aria-label={t(v > 0 ? "studio.stepOn" : "studio.stepOff", { name: ch.name, n: i + 1 })}
                      data-cell={`${ch.id}:${i}`}
                      tabIndex={home.ch === ch.id && home.step === i ? 0 : -1}
                      onFocus={() => setCell({ ch: ch.id, step: i })}
                      onKeyDown={(e) => onCellKey(e, ch.id, i)}
                      className={cellClass(i) + (v > 0 ? " on" : "")}
                      style={v > 0 ? ({ "--v": v } as React.CSSProperties) : undefined}
                      onPointerDown={(e) => onDown(e, ch.id, i)}
                      onPointerEnter={() => onEnter(ch.id, i)}
                      onContextMenu={(e) => onContext(e, ch.id, i)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {shown.length > 0 &&
        (bar !== null ? (
          <div className="tl-selbar sg-selbar" role="group" aria-label={t("studio.barSel.picked", { n: bar + 1 })}>
            <strong>{t("studio.barSel.picked", { n: bar + 1 })}</strong>
            <button onClick={copy} title={t("studio.barSel.copyHint")}>
              <Icon name="copy" /> {t("studio.barSel.copy")}
            </button>
            <button onClick={paste} disabled={!barClip} title={barClip ? t("studio.barSel.pasteHint") : t("studio.barSel.pasteNone")}>
              <Icon name="paste" /> {t("studio.barSel.paste")}
            </button>
            {barCount(pattern) > 1 && (
              <button onClick={repeat} title={t("studio.barSel.repeatHint")}>
                <Icon name="repeat" /> {t("studio.barSel.repeat")}
              </button>
            )}
            <button className="danger" onClick={clear} disabled={barEmpty(copyBar(pattern, bar))} title={t("studio.barSel.clearHint")}>
              <Icon name="trash" /> {t("studio.barSel.clear")}
            </button>
            <button className="link" onClick={() => pickBar(null)}>
              {t("studio.barSel.unpick")}
            </button>
          </div>
        ) : (
          <div className="sg-foot">
            <span className="tb-field" title={t("studio.forceHint")}>
              {t("studio.force")}
              <Segmented label={t("studio.force")} value={force} options={VELOCITIES.map((v, i) => ({ value: v, label: t(`studio.forces.${i}`) }))} onChange={setForce} />
            </span>
            <span className="muted small wide-only">{t("studio.barSel.hint")}</span>
          </div>
        ))}
      {missing.length > 0 && (
        <div className="bring-row">
          <Picker
            label={t("studio.bringSound")}
            title={t("studio.bringSoundTitle")}
            icon="plus"
            value={null}
            display={t("studio.bringSound")}
            columns={2}
            groups={[{ options: missing.map((c) => ({ value: c.id, label: c.name, color: padColor(c.id) })) }]}
            onPick={(id) => update((s) => addChannelTo(s, pattern.id, id))}
          />
          <span className="muted small">{t("studio.bringSoundHint")}</span>
        </div>
      )}
    </div>
  );
}

/** A channel that uses the piano roll in this pattern: its notes in miniature. */
function MiniRoll({ pattern, channelId, playStep, onClick }: { pattern: Pattern; channelId: string; playStep: number | null; onClick: () => void }) {
  const { t } = useTranslation();
  const notes = channelNotes(pattern, channelId);
  const lo = Math.min(...notes.map((n) => n.pitch));
  const hi = Math.max(...notes.map((n) => n.pitch));
  const w = stepsWidth(pattern.steps);
  const x = (step: number) => (step / pattern.steps) * w;
  return (
    <button className="mini-roll" style={{ width: w }} onClick={onClick} title={t("studio.openRoll")} aria-label={t("studio.openRoll")}>
      {notes.map((n, i) => (
        <span
          key={i}
          style={{
            left: x(n.start),
            width: Math.max(2, x(n.length) - 1),
            top: hi === lo ? 12 : 3 + ((hi - n.pitch) / (hi - lo)) * 20,
          }}
        />
      ))}
      {playStep !== null && <i style={{ left: x(playStep) }} />}
    </button>
  );
}
