// The song timeline: tracks where pattern clips and audio clips (your samples, as-is)
// are placed, moved, stretched and deleted. Each track has M (silenciar) and S (solo);
// its checkbox picks it, and a bar acts on every picked track at once.
// Under the ruler, "Repetir" brackets: bars that play several times in a row (song.ts
// `Loop`). "Repetir compases" adds one at the start marker; clicking a bracket edits it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  STEPS_PER_BAR,
  STEPS_PER_BEAT,
  addClip,
  addLoop,
  addTrack,
  audibleTracks,
  clipLevel,
  removeLoop,
  removeTrack,
  renameTrack,
  setTracksMix,
  songLength,
  stepSeconds,
  updateClip,
  updateLoop,
  MAX_LOOP_TIMES,
  type Clip,
  type Loop,
  type Song,
  type Track,
} from "./song";
import type { SongStore } from "./useSong";
import { ItemMenu, RenameInput } from "../../ui/ItemMenu";
import { Dropdown, Picker } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import { Icon, IconButton } from "../../ui/Icon";
import { NumberField } from "../../ui/NumberField";
import { ask } from "@tauri-apps/plugin-dialog";
import { padColor, patternColor } from "./colors";

const LANE_H = 36;
const HEAD_W = 176;
const ZOOMS = [2, 4, 8, 12]; // px per step
const SNAPS = [STEPS_PER_BAR, STEPS_PER_BEAT, 1];
/** Quick choices for how many times a stretch plays (any 2..16 can be typed). */
const TIMES = [2, 3, 4, 8];
/** Bars a new repeat covers. */
const NEW_LOOP_BARS = 4;

/** What a click on an empty spot places: a pattern or a channel's sound as audio. */
export type Brush = { kind: "pattern"; patternId: string } | { kind: "audio"; channelId: string };

interface Props {
  song: Song;
  /** Song step sounding now (null when stopped or not in song mode). */
  playStep: number | null;
  /** The repeat sounding now and which time through, if any. */
  playRepeat: { loopId: string; pass: number } | null;
  startStep: number;
  setStartStep: (s: number) => void;
  update: SongStore["update"];
  brush: Brush;
  setBrush: (b: Brush) => void;
  /** Length of a channel's sound, to size new audio clips. */
  soundSeconds: (channelId: string) => number | null;
  onEditPattern: (patternId: string) => void;
  selectedClipId: string | null;
  onSelectClip: (id: string | null) => void;
  onRemoveClip: (id: string) => void;
  /** "Grabar voz" and "Traer stems o MIDI". */
  onVoice: () => void;
  onBring: () => void;
  /** The handle that moves this panel. */
  grip?: ReactNode;
}

type Drag = { kind: "move" | "resize" | "fadeIn" | "fadeOut"; id: string; x0: number; start: number; length: number; trackIdx: number; key: string };

export function Timeline({
  song,
  playStep,
  playRepeat,
  startStep,
  setStartStep,
  update,
  brush,
  setBrush,
  soundSeconds,
  onEditPattern,
  selectedClipId,
  onSelectClip,
  onRemoveClip,
  onVoice,
  onBring,
  grip,
}: Props) {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(4);
  const [snap, setSnap] = useState(STEPS_PER_BAR);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Repeat being edited (its bar shows under the toolbar). */
  const [loopId, setLoopId] = useState<string | null>(null);
  /** Tracks picked with their checkbox (ids; ones that no longer exist are ignored). */
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const lanesRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const strokes = useRef(0);

  useEffect(() => {
    const end = () => (drag.current = null);
    window.addEventListener("pointerup", end);
    return () => window.removeEventListener("pointerup", end);
  }, []);

  // A clip just added (a take, stems, a MIDI) may be on a track further down: show it.
  // One already in view (a click on it) doesn't move anything.
  useEffect(() => {
    if (!selectedClipId) return;
    const el = [...(lanesRef.current?.querySelectorAll<HTMLElement>("[data-clip]") ?? [])].find((e) => e.dataset.clip === selectedClipId);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedClipId]);

  // Esc drops the picked tracks (like it drops the inspector selection).
  const anyPicked = picked.size > 0;
  useEffect(() => {
    if (!anyPicked) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicked(new Set());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [anyPicked]);

  const px = zoom;
  const bars = Math.max(32, songLength(song) / STEPS_PER_BAR + 8);
  const width = bars * STEPS_PER_BAR * px;
  const snapDown = (step: number) => Math.max(0, Math.floor(step / snap) * snap);
  const snapRound = (step: number) => Math.max(0, Math.round(step / snap) * snap);

  const stepAt = (clientX: number) => {
    const r = lanesRef.current!.getBoundingClientRect();
    return (clientX - r.left - HEAD_W) / px;
  };
  const laneAt = (clientY: number) => {
    const r = lanesRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(song.tracks.length - 1, Math.floor((clientY - r.top) / LANE_H)));
  };

  const brushLength = (): number => {
    if (brush.kind === "pattern") return song.patterns.find((p) => p.id === brush.patternId)?.steps ?? STEPS_PER_BAR;
    const secs = soundSeconds(brush.channelId);
    return secs ? Math.max(1, Math.ceil(secs / stepSeconds(song.bpm))) : STEPS_PER_BAR;
  };

  const onTrackDown = (e: React.PointerEvent, trackIdx: number) => {
    if (e.button !== 0) return;
    const key = `tl-${++strokes.current}`;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-clip]");
    if (el) {
      e.preventDefault();
      lanesRef.current?.setPointerCapture(e.pointerId);
      const c = song.clips.find((x) => x.id === el.dataset.clip)!;
      onSelectClip(c.id);
      const fade = (e.target as HTMLElement).closest<HTMLElement>("[data-fade]")?.dataset.fade as "fadeIn" | "fadeOut" | undefined;
      const resize = !fade && e.clientX > el.getBoundingClientRect().right - 8;
      drag.current = { kind: fade ?? (resize ? "resize" : "move"), id: c.id, x0: stepAt(e.clientX), start: c.start, length: c.length, trackIdx, key };
      return;
    }
    // A click on empty space just deselects; pasting is a double-click (so clicking
    // around never drops clips by accident).
    onSelectClip(null);
  };

  const pasteAt = (e: React.MouseEvent, trackIdx: number) => {
    if ((e.target as HTMLElement).closest("[data-clip]")) return;
    const start = snapDown(stepAt(e.clientX));
    const length = brushLength();
    const id = `clip${song.nextId}`; // the id addClip is about to assign
    const trackId = song.tracks[trackIdx].id;
    update((s) =>
      addClip(
        s,
        brush.kind === "pattern"
          ? { kind: "pattern", patternId: brush.patternId, trackId, start, length }
          : { kind: "audio", channelId: brush.channelId, trackId, start, length },
      ),
    );
    onSelectClip(id);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = stepAt(e.clientX) - d.x0;
    if (d.kind === "fadeIn" || d.kind === "fadeOut") {
      // Fades snap like clips do (bar / beat / 16th), measured from the clip's edges.
      const at = Math.round(stepAt(e.clientX)) - d.start;
      const snapped = d.kind === "fadeIn" ? Math.round(at / snap) * snap : d.length - Math.round((d.length - at) / snap) * snap;
      const v = d.kind === "fadeIn" ? snapped : d.length - snapped;
      update((s) => updateClip(s, d.id, { [d.kind]: Math.max(0, Math.min(d.length, v)) }), d.key);
      return;
    }
    if (d.kind === "move") {
      const start = snapRound(d.start + dx);
      const trackId = song.tracks[laneAt(e.clientY)].id;
      update((s) => updateClip(s, d.id, { start, trackId }), d.key);
    } else {
      const end = Math.max(d.start + 1, snapRound(d.start + d.length + dx));
      update((s) => updateClip(s, d.id, { length: end - d.start }), d.key);
    }
  };

  const onContext = (e: React.MouseEvent) => {
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-clip]");
    if (el) onRemoveClip(el.dataset.clip!);
  };

  const clipLabel = (c: Clip) =>
    c.kind === "pattern"
      ? (song.patterns.find((p) => p.id === c.patternId)?.name ?? "?")
      : (song.channels.find((ch) => ch.id === c.channelId)?.name ?? "?");
  const clipColor = (c: Clip) => (c.kind === "pattern" ? patternColor(c.patternId) : padColor(c.channelId));
  const repeat = (c: Clip) => (c.kind === "pattern" ? (song.patterns.find((p) => p.id === c.patternId)?.steps ?? 0) * px : 0);

  const sel = song.tracks.filter((tr) => picked.has(tr.id));
  const audible = audibleTracks(song);
  const togglePick = (id: string) =>
    setPicked((old) => {
      const n = new Set(old);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allPicked = sel.length === song.tracks.length;
  const setMix = (tracks: Track[], patch: Partial<Pick<Track, "mute" | "solo">>) => update((s) => setTracksMix(s, tracks.map((tr) => tr.id), patch));
  const deleteTrack = async (tr: Track) => {
    const n = song.clips.filter((c) => c.trackId === tr.id).length;
    if (n === 0 || (await ask(t("timeline.removeTrackConfirm", { name: tr.name, count: n }), { kind: "warning", title: t("app.title") })))
      update((s) => removeTrack(s, tr.id));
  };

  const audioChannels = song.channels.filter((c) => c.sound.kind === "sample");

  // ---- repeats ----
  const editing = song.loops.find((l) => l.id === loopId) ?? null;
  const barOf = (step: number) => Math.floor(step / STEPS_PER_BAR) + 1;
  /** A new repeat, twice: from the start marker to the end of the song (or the next repeat). */
  const addRepeat = () => {
    const start = Math.floor(startStep / STEPS_PER_BAR) * STEPS_PER_BAR;
    const next = song.loops.find((l) => l.start > start)?.start ?? Infinity;
    const end = Math.min(songLength(song) > start ? songLength(song) : start + NEW_LOOP_BARS * STEPS_PER_BAR, next);
    const id = `loop${song.nextId}`; // the id addLoop is about to assign
    update((s) => addLoop(s, start, end, 2));
    setLoopId(id);
  };
  const setLoop = (l: Loop, patch: Partial<Omit<Loop, "id">>) => update((s) => updateLoop(s, l.id, patch), `loop-${l.id}`);
  const brushValue = brush.kind === "pattern" ? `p:${brush.patternId}` : `a:${brush.channelId}`;

  return (
    <section className="timeline">
      <header className="tl-toolbar">
        {grip}
        <strong>{t("timeline.title")}</strong>
        <Picker
          prefix={t("timeline.brush")}
          label={t("timeline.brushHint")}
          title={t("timeline.brushTitle")}
          value={brushValue}
          columns={2}
          groups={[
            { title: t("timeline.patterns"), options: song.patterns.map((p) => ({ value: `p:${p.id}`, label: p.name, color: patternColor(p.id) })) },
            ...(audioChannels.length
              ? [{ title: t("timeline.audio"), options: audioChannels.map((c) => ({ value: `a:${c.id}`, label: c.name, color: padColor(c.id) })) }]
              : []),
          ]}
          onPick={(v) => {
            const [k, id] = [v.slice(0, 1), v.slice(2)];
            setBrush(k === "p" ? { kind: "pattern", patternId: id } : { kind: "audio", channelId: id });
          }}
        />
        <button className="voice-btn" onClick={onVoice} title={t("voice.buttonHint")}>
          <span className="rec-dot" /> {t("voice.button")}
        </button>
        <Dropdown icon="plus" display={t("timeline.add")} label={t("timeline.addHint")} panelClass="add-panel">
          {(close) => (
            <div className="add-list">
              <button
                onClick={() => {
                  close();
                  update((s) => addTrack(s, t("timeline.trackName", { n: s.tracks.length + 1 })));
                }}
              >
                <strong>{t("timeline.addTrack")}</strong>
                <span className="muted small">{t("timeline.addTrackDesc")}</span>
              </button>
              <button
                onClick={() => {
                  close();
                  addRepeat();
                }}
              >
                <strong>{t("timeline.addRepeatName")}</strong>
                <span className="muted small">{t("timeline.addRepeatDesc")}</span>
              </button>
              <button
                onClick={() => {
                  close();
                  onBring();
                }}
              >
                <strong>{t("bring.button")}</strong>
                <span className="muted small">{t("bring.buttonHint")}</span>
              </button>
            </div>
          )}
        </Dropdown>
        <div className="spacer" />
        {song.tracks.some((tr) => tr.mute || tr.solo) && (
          <button className="link" onClick={() => setMix(song.tracks, { mute: false, solo: false })} title={t("timeline.allOnHint")}>
            {t("timeline.allOn")}
          </button>
        )}
        <Picker prefix={t("timeline.snap")} label={t("timeline.snap")} title={t("timeline.snap")} value={snap} columns={3} align="end" groups={[{ options: SNAPS.map((x) => ({ value: x, label: t(`timeline.snaps.${x}`) })) }]} onPick={setSnap} />
        <span className="zoom-btns">
          <button className="zoom-btn" disabled={zoom === ZOOMS[0]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1])} aria-label={t("timeline.zoomOut")} title={t("timeline.zoomOut")}>
            −
          </button>
          <button className="zoom-btn" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1])} aria-label={t("timeline.zoomIn")} title={t("timeline.zoomIn")}>
            +
          </button>
        </span>
        <Dropdown display={t("timeline.howToShort")} label={t("timeline.howTo")} align="end" panelClass="howto-panel">
          {() => (
            <ul>
              {t("timeline.help").split(" · ").map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
        </Dropdown>
      </header>
        {sel.length > 0 && (
          <div className="tl-selbar" role="group" aria-label={t("timeline.picked", { count: sel.length })}>
            <strong>{t("timeline.picked", { count: sel.length })}</strong>
            {sel.every((tr) => tr.mute) ? (
              <button onClick={() => setMix(sel, { mute: false })}>{t("timeline.unmutePicked")}</button>
            ) : (
              <button onClick={() => setMix(sel, { mute: true })}>{t("timeline.mutePicked")}</button>
            )}
            {sel.every((tr) => tr.solo) ? (
              <button onClick={() => setMix(sel, { solo: false })}>{t("timeline.unsoloPicked")}</button>
            ) : (
              <button onClick={() => setMix(sel, { solo: true })}>{t("timeline.soloPicked")}</button>
            )}
            <button className="link" onClick={() => setPicked(new Set())}>
              {t("timeline.unpick")}
            </button>
          </div>
        )}

        {editing && (
          <div className="tl-selbar tl-loopbar" role="group" aria-label={t("timeline.repeatEdit")}>
            <strong>
              <Icon name="repeat" /> {t("timeline.repeat")}
            </strong>
            <label className="tb-field">
              {t("timeline.repeatFrom")}
              <NumberField
                className="bar-field"
                aria-label={t("timeline.repeatFrom")}
                value={barOf(editing.start)}
                min={1}
                max={999}
                onCommit={(b) => {
                  const len = editing.end - editing.start;
                  setLoop(editing, { start: (b - 1) * STEPS_PER_BAR, end: (b - 1) * STEPS_PER_BAR + len });
                }}
              />
            </label>
            <label className="tb-field">
              {t("timeline.repeatTo")}
              <NumberField
                className="bar-field"
                aria-label={t("timeline.repeatTo")}
                value={barOf(editing.end - 1)}
                min={barOf(editing.start)}
                max={999}
                onCommit={(b) => setLoop(editing, { end: b * STEPS_PER_BAR })}
              />
            </label>
            <span className="muted small">{t("timeline.repeatBars", { count: (editing.end - editing.start) / STEPS_PER_BAR })}</span>
            <span className="tb-field">
              {t("timeline.repeatTimes")}
              <Segmented
                label={t("timeline.repeatTimes")}
                value={TIMES.includes(editing.times) ? editing.times : -1}
                options={TIMES.map((n) => ({ value: n, label: `×${n}` }))}
                onChange={(n) => setLoop(editing, { times: n })}
              />
              <NumberField
                className="bar-field"
                aria-label={t("timeline.repeatTimesOther")}
                title={t("timeline.repeatTimesOther")}
                value={editing.times}
                min={2}
                max={MAX_LOOP_TIMES}
                onCommit={(n) => setLoop(editing, { times: n })}
              />
            </span>
            <button className="danger" onClick={() => {
              update((s) => removeLoop(s, editing.id));
              setLoopId(null);
            }}>
              <Icon name="trash" /> {t("timeline.repeatRemove")}
            </button>
            <IconButton icon="x" tone="ghost" label={t("timeline.repeatDone")} onClick={() => setLoopId(null)} />
          </div>
        )}

      <div className="tl-scroll">
        <div className="tl-body" style={{ width: HEAD_W + width }}>
          <div className="tl-ruler-row">
            <label className="tl-corner" title={allPicked ? t("timeline.unpick") : t("timeline.pickAll")}>
              <input
                type="checkbox"
                checked={allPicked}
                ref={(el) => {
                  if (el) el.indeterminate = sel.length > 0 && !allPicked;
                }}
                onChange={() => setPicked(allPicked ? new Set() : new Set(song.tracks.map((tr) => tr.id)))}
                aria-label={allPicked ? t("timeline.unpick") : t("timeline.pickAll")}
              />
              <span>{t("timeline.tracks")}</span>
            </label>
            <div
              className="tl-ruler"
              style={{ width, "--bar": `${STEPS_PER_BAR * px}px` } as React.CSSProperties}
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setStartStep(snapDown((e.clientX - r.left) / px));
              }}
              title={t("timeline.rulerHint")}
            >
              {Array.from({ length: bars }, (_, b) => (
                <span key={b} style={{ left: b * STEPS_PER_BAR * px }}>
                  {b + 1}
                </span>
              ))}
              <i className="tl-start" style={{ left: startStep * px }} />
            </div>
          </div>
          {song.loops.length > 0 && (
            <div className="tl-loops-row">
              <div className="tl-corner tl-loops-label">
                <Icon name="repeat" size={14} /> {t("timeline.repeats")}
              </div>
              <div className="tl-loops" style={{ width }}>
                {song.loops.map((l) => {
                  const now = playRepeat?.loopId === l.id ? playRepeat.pass : 0;
                  return (
                    <button
                      key={l.id}
                      className={`tl-loop ${loopId === l.id ? "selected" : ""} ${now ? "playing" : ""}`}
                      style={{ left: l.start * px, width: Math.max(16, (l.end - l.start) * px - 1) }}
                      title={t("timeline.repeatHint", { from: barOf(l.start), to: barOf(l.end - 1), count: l.times })}
                      aria-label={t("timeline.repeatHint", { from: barOf(l.start), to: barOf(l.end - 1), count: l.times })}
                      aria-pressed={loopId === l.id}
                      onClick={() => setLoopId(loopId === l.id ? null : l.id)}
                    >
                      <span>{now ? t("timeline.repeatPass", { pass: now, count: l.times }) : `×${l.times}`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div
            ref={lanesRef}
            className="tl-lanes"
            onPointerMove={onMove}
            onContextMenu={onContext}
            style={{ "--bar": `${STEPS_PER_BAR * px}px`, "--beat": `${STEPS_PER_BEAT * px}px` } as React.CSSProperties}
          >
            {song.tracks.map((tr, i) => (
              <div
                key={tr.id}
                className={`tl-lane ${audible.has(tr.id) ? "" : "silent"} ${picked.has(tr.id) ? "picked" : ""}`}
                style={{ height: LANE_H }}
              >
                <div className="tl-head">
                  <input
                    type="checkbox"
                    checked={picked.has(tr.id)}
                    onChange={() => togglePick(tr.id)}
                    aria-label={t("timeline.pickTrack", { name: tr.name })}
                    title={t("timeline.pickHint")}
                  />
                  {renaming === tr.id ? (
                    <RenameInput
                      value={tr.name}
                      onDone={(name) => {
                        setRenaming(null);
                        if (name) update((s) => renameTrack(s, tr.id, name));
                      }}
                    />
                  ) : (
                    <>
                      <span className="tl-name" onDoubleClick={() => setRenaming(tr.id)} title={tr.name}>
                        {tr.name}
                      </span>
                      <button
                        className={`ms ${tr.mute ? "active" : ""}`}
                        aria-pressed={tr.mute}
                        aria-label={`${t("studio.mute")} ${tr.name}`}
                        title={t("timeline.muteHint")}
                        onClick={() => setMix([tr], { mute: !tr.mute })}
                      >
                        M
                      </button>
                      <button
                        className={`ms solo ${tr.solo ? "active" : ""}`}
                        aria-pressed={tr.solo}
                        aria-label={`${t("studio.solo")} ${tr.name}`}
                        title={t("timeline.soloHint")}
                        onClick={() => setMix([tr], { solo: !tr.solo })}
                      >
                        S
                      </button>
                      <ItemMenu
                        name={tr.name}
                        onRename={() => setRenaming(tr.id)}
                        onDelete={() => deleteTrack(tr)}
                        deleteDisabled={song.tracks.length <= 1}
                      />
                    </>
                  )}
                </div>
                <div className="tl-track" style={{ width }} onPointerDown={(e) => onTrackDown(e, i)} onDoubleClick={(e) => pasteAt(e, i)}>
                  {song.clips
                    .filter((c) => c.trackId === tr.id)
                    .map((c) => (
                      <div
                        key={c.id}
                        data-clip={c.id}
                        className={`tl-clip ${c.kind} ${c.muted ? "muted" : ""} ${selectedClipId === c.id ? "selected" : ""}`}
                        style={
                          {
                            left: c.start * px,
                            width: Math.max(4, c.length * px - 1),
                            background: clipColor(c),
                            "--rep": `${repeat(c)}px`,
                          } as React.CSSProperties
                        }
                        title={clipLabel(c)}
                        onDoubleClick={() => c.kind === "pattern" && onEditPattern(c.patternId)}
                      >
                        <ClipEnvelope clip={c} px={px} />
                        <span>
                          {clipLabel(c)}
                          {c.gain !== 1 && <em className="gain-badge">{Math.round(c.gain * 100)}%</em>}
                        </span>
                        <i className="fade-h in" data-fade="fadeIn" style={{ left: c.fadeIn * px }} title={t("timeline.fadeInHandle")} />
                        <i className="fade-h out" data-fade="fadeOut" style={{ left: (c.length - c.fadeOut) * px }} title={t("timeline.fadeOutHandle")} />
                      </div>
                    ))}
                </div>
              </div>
            ))}
            {playStep !== null && <div className="tl-playhead" style={{ left: HEAD_W + playStep * px }} />}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The clip's volume shape: the part above the line is what the fades/volume take away. */
function ClipEnvelope({ clip, px }: { clip: Clip; px: number }) {
  if (clip.gain === 1 && !clip.fadeIn && !clip.fadeOut) return null;
  const w = clip.length * px;
  const H = 100; // viewBox units, stretched to the clip height
  const y = (pos: number) => H * (1 - clipLevel(clip, pos) / 1.5);
  const xs = [0, clip.fadeIn, clip.length - clip.fadeOut, clip.length];
  const pts = xs.map((p) => `${p * px},${y(p)}`).join(" ");
  return (
    <svg className="clip-env" viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,0 ${w},0 ${[...xs].reverse().map((p) => `${p * px},${y(p)}`).join(" ")}`} />
      <polyline points={pts} />
    </svg>
  );
}
