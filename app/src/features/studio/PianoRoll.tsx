// Piano roll for one channel in the current pattern: draw notes and chords, insert
// progressions in the song's key, arpeggiate. Works for samples (repitched from the
// channel's root note), drums and the built-in synth. The "Deslizar" tool makes a note
// glide in from the one before; "Transformar" rewrites the notes in one click. Notes are
// picked like files on the Windows desktop (drag a box on an empty spot, Ctrl+click) and
// the picked ones move, copy, paste, duplicate and transform together.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { Dropdown, Picker } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import { isTextEntry } from "../../ui/keys";
import { KeyPicker } from "./NotePickers";
import { padColor } from "./colors";
import { MAX_GLIDE, STEPS_PER_BAR, STEPS_PER_BEAT, displayNotes, glideFrom, setNotes, type Channel, type Note, type Pattern, type Song } from "./song";
import { TRANSFORM_GROUPS, transformNotes, type TransformId } from "./transform";
import {
  cleanSelection,
  deleteNotes,
  duplicateNotes,
  editSelection,
  insertNotes,
  moveNotes,
  notesInRect,
  pasteOffset,
  setVelocity,
  type Edit,
} from "./noteSelection";
import {
  PROGRESSIONS,
  arpeggiate,
  detectChord,
  diatonicChord,
  inScale,
  isBlackKey,
  noteName,
  progressionLabel,
  progressionNotes,
  type ArpMode,
} from "./theory";
import type { SongStore } from "./useSong";

const LOW = 24; // C1
const HIGH = 96; // C7
const ROW_H = 14;
/** Column width per 16th: stretches to fill the panel (easier to hit), within limits. */
const MIN_COL = 22;
const MAX_COL = 56;
const PITCHES = Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i);

const LENGTHS = [1, 2, 4, 8, 16, 32]; // 1/16 … 2 bars
const EVERY = [8, 16, 32];
/** Glide speeds (steps); MAX_GLIDE = the whole note. */
const GLIDES = [1, 2, 4, MAX_GLIDE];
const ARPS: { mode: ArpMode; rate: number }[] = [
  { mode: "up", rate: 1 },
  { mode: "up", rate: 2 },
  { mode: "down", rate: 1 },
  { mode: "upDown", rate: 1 },
];

/** Copied notes. Module-level so a melody can be pasted into another sound or pattern. */
let clipboard: Note[] = [];

interface Props {
  /** The studio tab is visible (keyboard shortcuts only then). */
  active: boolean;
  song: Song;
  pattern: Pattern;
  channel: Channel;
  playStep: number | null;
  update: SongStore["update"];
  onPreviewNote: (midi: number) => void;
  /** Live recording into this channel (while playing). */
  recording: boolean;
  onToggleRecord: () => void;
  /** Computer-keyboard octave and the notes being held (highlighted on the keys). */
  kbOctave: number;
  pressed: Set<number>;
}

type Pos = { step: number; pitch: number };
type Drag =
  | {
      kind: "move" | "resize";
      /** Notes being dragged; the one under the mouse goes first. */
      idx: number[];
      base: Note[];
      origin: Pos;
      key: string;
      last: string;
    }
  | {
      /** Pressed on an empty spot: a click puts a note, a drag becomes a selection box. */
      kind: "pending" | "box";
      x: number;
      y: number;
      pos: Pos;
      /** Ctrl/Shift held: the box adds to the notes already picked. */
      additive: boolean;
      before: number[];
    };

export function PianoRoll({
  active,
  song,
  pattern,
  channel,
  playStep,
  update,
  onPreviewNote,
  recording,
  onToggleRecord,
  kbOctave,
  pressed,
}: Props) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<"note" | "chord" | "glide">(channel.sound.kind === "synth" && channel.sound.preset === "pad" ? "chord" : "note");
  const [noteLen, setNoteLen] = useState(4);
  const [chordSize, setChordSize] = useState<3 | 4>(3);
  const [inversion, setInversion] = useState(0);
  const [every, setEvery] = useState(16);
  const [glideLen, setGlideLen] = useState(2);
  const [rootsOnly, setRootsOnly] = useState(channel.sound.kind === "synth" && (channel.sound.preset === "sub" || channel.sound.preset === "bass"));
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const strokes = useRef(0);
  const [sel, setSel] = useState<number[]>([]);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [clipCount, setClipCount] = useState(clipboard.length);

  // Steps show up as notes; the first edit turns them into real notes.
  const notes = displayNotes(pattern, channel);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const steps = pattern.steps;
  const [COL_W, setColW] = useState(MIN_COL);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const fit = () => setColW(Math.max(MIN_COL, Math.min(MAX_COL, Math.floor((el.clientWidth - 56) / steps))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [steps]);
  const isSample = channel.sound.kind !== "synth";
  // Indices into `notes`; anything that no longer exists (after an undo) is dropped.
  const selected = cleanSelection(sel, notes.length);
  const selSet = new Set(selected);
  const selRef = useRef(selected);
  selRef.current = selected;
  useEffect(() => setSel([]), [pattern.id]);

  const setAll = (list: Note[], key?: string) => update((s) => setNotes(s, pattern.id, channel.id, list), key);
  const apply = (ed: Edit, key?: string) => {
    setAll(ed.notes, key);
    setSel(ed.selected);
  };

  // Scroll to where the music is (or the root note) when opening a channel, and bring
  // the roll into view.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ps = notesRef.current.map((n) => n.pitch);
    const center = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : channel.rootNote;
    el.scrollTop = (HIGH - center) * ROW_H - el.clientHeight / 2;
  }, [channel.id, channel.rootNote]);

  useEffect(() => {
    // Safety net if the grid never got the pointerup (it normally handles it in onUp).
    const end = () => {
      if (!drag.current) return;
      drag.current = null;
      setBox(null);
    };
    window.addEventListener("pointerup", end);
    return () => window.removeEventListener("pointerup", end);
  }, []);

  const posOf = (e: React.PointerEvent) => {
    const r = gridRef.current!.getBoundingClientRect();
    const step = Math.max(0, Math.min(steps - 1, Math.floor((e.clientX - r.left) / COL_W)));
    const pitch = Math.max(LOW, Math.min(HIGH, HIGH - Math.floor((e.clientY - r.top) / ROW_H)));
    return { step, pitch };
  };
  /** Pointer position in grid pixels, kept inside the grid. */
  const pxOf = (e: React.PointerEvent) => {
    const r = gridRef.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(r.width - 1, e.clientX - r.left)), y: Math.max(0, Math.min(r.height - 1, e.clientY - r.top)) };
  };

  const addAt = (pos: Pos) => {
    const length = Math.min(noteLen, steps - pos.step);
    const pitches = tool === "chord" ? diatonicChord(pos.pitch, song.key, song.scale, chordSize, inversion) : [pos.pitch];
    const added: Note[] = pitches
      .filter((p) => p <= 127)
      .map((pitch) => (tool === "glide" ? { start: pos.step, length, pitch, velocity: 0.8, glide: glideLen } : { start: pos.step, length, pitch, velocity: 0.8 }));
    setAll([...notes, ...added], `roll-${++strokes.current}`);
    pitches.forEach(onPreviewNote);
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    gridRef.current?.setPointerCapture(e.pointerId);
    const pos = posOf(e);
    const key = `roll-${++strokes.current}`;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (el) {
      const i = Number(el.dataset.i);
      const n = notes[i];
      if (additive) {
        // Ctrl+click: add the note to the selection, or take it out.
        setSel(selSet.has(i) ? selected.filter((k) => k !== i) : [...selected, i]);
        onPreviewNote(n.pitch);
        return;
      }
      if (tool === "glide") {
        // Toggle: a plain note starts gliding in; a gliding note goes back to normal.
        setAll(notes.map((m, k) => (k !== i ? m : m.glide ? withoutGlide(m) : { ...m, glide: glideLen })), key);
        onPreviewNote(n.pitch);
        return;
      }
      // Grabbing a picked note drags all the picked ones; any other note is picked alone.
      const group = selSet.has(i) ? selected : [i];
      if (!selSet.has(i)) setSel([i]);
      const idx = [i, ...group.filter((k) => k !== i)];
      const resize = e.clientX > el.getBoundingClientRect().right - 7;
      drag.current = { kind: resize ? "resize" : "move", idx, base: idx.map((k) => notes[k]), origin: pos, key, last: "" };
      if (!resize) onPreviewNote(n.pitch);
      return;
    }
    const p = pxOf(e);
    drag.current = { kind: "pending", x: p.x, y: p.y, pos, additive, before: additive ? selected : [] };
  };

  /** While dragging a box near the edge of the roll, scroll it. */
  const autoScroll = (e: React.PointerEvent) => {
    const sc = scrollRef.current;
    if (!sc) return;
    const r = sc.getBoundingClientRect();
    const EDGE = 24;
    if (e.clientY < r.top + EDGE) sc.scrollTop -= 12;
    else if (e.clientY > r.bottom - EDGE) sc.scrollTop += 12;
    if (e.clientX < r.left + 52 + EDGE) sc.scrollLeft -= 12;
    else if (e.clientX > r.right - EDGE) sc.scrollLeft += 12;
  };

  const onMove = (e: React.PointerEvent) => {
    const cur0 = drag.current;
    if (!cur0) return;
    if (cur0.kind === "pending" || cur0.kind === "box") {
      const d = cur0;
      const p = pxOf(e);
      if (d.kind === "pending" && Math.hypot(p.x - d.x, p.y - d.y) < 4) return;
      d.kind = "box";
      setBox({ x0: d.x, y0: d.y, x1: p.x, y1: p.y });
      const hit = notesInRect(notesRef.current, {
        s0: d.x / COL_W,
        s1: p.x / COL_W,
        p0: HIGH - Math.floor(d.y / ROW_H),
        p1: HIGH - Math.floor(p.y / ROW_H),
      });
      setSel(cleanSelection([...d.before, ...hit], notesRef.current.length));
      autoScroll(e);
      return;
    }
    const d = cur0 as Extract<Drag, { kind: "move" | "resize" }>;
    const pos = posOf(e);
    const cur = notesRef.current;
    if (d.kind === "resize") {
      // Every dragged note grows or shrinks by the same amount as the one you hold.
      const b = d.base[0];
      const delta = Math.max(...d.base.map((n) => 1 - n.length), pos.step - (b.start + b.length - 1));
      const sig = String(delta);
      if (sig === d.last) return;
      d.last = sig;
      setAll(
        cur.map((n, i) => {
          const k = d.idx.indexOf(i);
          return k < 0 ? n : { ...n, length: Math.max(1, Math.min(steps - d.base[k].start, d.base[k].length + delta)) };
        }),
        d.key,
      );
      return;
    }
    const moved = moveNotes(d.base, d.base.map((_, k) => k), pos.step - d.origin.step, pos.pitch - d.origin.pitch, steps, LOW, HIGH).notes;
    const ds = moved[0].start - d.base[0].start;
    const dp = moved[0].pitch - d.base[0].pitch;
    const sig = `${ds},${dp}`;
    if (sig === d.last) return;
    const pitchMoved = !d.last.endsWith(`,${dp}`);
    d.last = sig;
    setAll(
      cur.map((n, i) => {
        const k = d.idx.indexOf(i);
        return k < 0 ? n : moved[k];
      }),
      d.key,
    );
    if (pitchMoved) onPreviewNote(d.base[0].pitch + dp);
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setBox(null);
    if (!d) return;
    if (d.kind === "move" || d.kind === "resize") {
      // Remember the length of the note you just resized/picked, like most DAWs.
      const n = notesRef.current[d.idx[0]];
      if (n) setNoteLen(n.length);
      return;
    }
    const b = d as Extract<Drag, { kind: "pending" | "box" }>;
    if (b.kind === "box" || b.additive) return;
    // A plain click on an empty spot: like the desktop, it first lets go of the picked
    // notes; with nothing picked it puts a note.
    if (selRef.current.length) setSel([]);
    else addAt(b.pos);
  };

  const onContext = (e: React.MouseEvent) => {
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (!el) return;
    const i = Number(el.dataset.i);
    apply({ notes: notes.filter((_, k) => k !== i), selected: selected.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)) });
  };

  // Picked notes: the actions of the selection bar (and their shortcuts).
  const selectAll = () => setSel(notes.map((_, i) => i));
  const copy = () => {
    clipboard = selected.map((i) => ({ ...notes[i] }));
    setClipCount(clipboard.length);
  };
  const paste = () => apply(insertNotes(notes, clipboard, pasteOffset(notes, selected, clipboard), steps, LOW, HIGH));
  const duplicate = () => apply(duplicateNotes(notes, selected, steps, LOW, HIGH));
  const removePicked = () => apply({ notes: deleteNotes(notes, selected), selected: [] });
  const nudge = (ds: number, dp: number) => apply(moveNotes(notes, selected, ds, dp, steps, LOW, HIGH));
  const velStroke = useRef(0);
  const pickedVelocity = selected.length ? selected.reduce((a, i) => a + notes[i].velocity, 0) / selected.length : 0.8;

  // Shortcuts while the roll is open. Capture phase, so Supr/Esc act on the notes before
  // the studio's own shortcuts (clip delete, back to master) and the computer piano.
  const keyRef = useRef<(e: KeyboardEvent) => boolean>(() => false);
  keyRef.current = (e) => {
    if (isTextEntry(e.target) || (e.target as HTMLElement).tagName === "INPUT") return false;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === "a") {
      selectAll();
      return true;
    }
    if (mod && k === "v" && clipboard.length) {
      paste();
      return true;
    }
    if (!selected.length) return false;
    if (mod && k === "c") copy();
    else if (mod && k === "x") {
      copy();
      removePicked();
    } else if (mod && k === "d") duplicate();
    else if (e.key === "Delete" || e.key === "Backspace") removePicked();
    else if (e.key === "Escape") setSel([]);
    else if (!mod && !e.altKey && e.key === "ArrowLeft") nudge(-1, 0);
    else if (!mod && !e.altKey && e.key === "ArrowRight") nudge(1, 0);
    else if (!mod && !e.altKey && e.key === "ArrowUp") nudge(0, e.shiftKey ? 12 : 1);
    else if (!mod && !e.altKey && e.key === "ArrowDown") nudge(0, e.shiftKey ? -12 : -1);
    else return false;
    return true;
  };
  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => {
      if (keyRef.current(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [active]);

  const insertProgression = (index: number) => {
    setAll(
      progressionNotes({ key: song.key, scale: song.scale, degrees: PROGRESSIONS[index], every, steps, size: chordSize, rootsOnly }),
    );
  };
  const arp = (index: number) => {
    const a = ARPS[index];
    setAll(arpeggiate(notes, a.rate, a.mode));
  };
  // Transformar and octave act on the picked notes, or on all of them with none picked.
  const transform = (id: TransformId) => {
    const ctx = { key: song.key, scale: song.scale, glide: glideLen };
    if (selected.length) apply(editSelection(notes, selected, steps, (g, span) => transformNotes(g, id, { ...ctx, steps: span })));
    else setAll(transformNotes(notes, id, { ...ctx, steps }));
  };
  const octave = (d: number) => {
    const target = selected.length ? selected.map((i) => notes[i]) : notes;
    if (target.some((n) => n.pitch + d < LOW || n.pitch + d > HIGH)) return;
    if (selected.length) apply(moveNotes(notes, selected, 0, d, steps, LOW, HIGH));
    else setAll(notes.map((n) => ({ ...n, pitch: n.pitch + d })));
  };

  // Chord names above the grid: notes that start together and form a chord.
  const byStart = new Map<number, number[]>();
  for (const n of notes) byStart.set(n.start, [...(byStart.get(n.start) ?? []), n.pitch]);
  const chordLabels = [...byStart].flatMap(([start, ps]) => {
    const name = detectChord(ps);
    return name ? [{ start, name }] : [];
  });

  const rowClass = (p: number) =>
    [
      isBlackKey(p) ? "black" : "white",
      inScale(p, song.key, song.scale) ? "in-scale" : "",
      (p - song.key) % 12 === 0 ? "tonic" : "",
      p === channel.rootNote && isSample ? "root" : "",
    ].join(" ");

  // Glide curves: from the pitch of the note before (at this note's start) into this
  // note's pitch, drawn as the same glowing tube as the notes so a slide reads as one line.
  const rowY = (p: number) => (HIGH - Math.max(LOW, Math.min(HIGH, p))) * ROW_H + ROW_H / 2;
  const slideFrom = notes.map((n, i) => (n.glide ? glideFrom(notes, i) : n.pitch));
  const glides = notes.flatMap((n, i) =>
    n.glide && slideFrom[i] !== n.pitch
      ? [{ i, x0: n.start * COL_W, y0: rowY(slideFrom[i]), x1: (n.start + Math.min(n.glide, n.length)) * COL_W, y1: rowY(n.pitch), alpha: velAlpha(n.velocity) }]
      : [],
  );
  const width = steps * COL_W;
  return (
    <section className="piano-roll" style={{ "--ch": padColor(channel.id) } as React.CSSProperties}>
      <header className="pr-toolbar">
        <div className="pr-row">
          <Segmented
            label={t("roll.tool")}
            value={tool}
            onChange={setTool}
            className="pr-tools"
            options={[
              { value: "note", label: <><Icon name="note" /> {t("roll.toolNote")}</>, hint: t("roll.toolNoteHint") },
              { value: "chord", label: <><Icon name="piano" /> {t("roll.toolChord")}</>, hint: t("roll.toolChordHint") },
              { value: "glide", label: <><Icon name="glide" /> {t("roll.toolGlide")}</>, hint: t("roll.toolGlideHint") },
            ]}
          />
          {tool === "chord" && (
            <>
              <Segmented
                label={t("roll.chordType")}
                value={chordSize}
                onChange={setChordSize}
                options={[
                  { value: 3 as const, label: t("roll.triad"), hint: t("roll.triadHint") },
                  { value: 4 as const, label: t("roll.seventh"), hint: t("roll.seventhHint") },
                ]}
              />
              <Segmented
                label={t("roll.inversionHint")}
                value={inversion}
                onChange={setInversion}
                options={[0, 1, 2].map((i) => ({ value: i, label: t(`roll.inversion${i}`), hint: t("roll.inversionHint") }))}
              />
            </>
          )}
          {tool === "glide" && (
            <span className="pr-opt">
              <span className="muted">{t("roll.glideSpeed")}</span>
              <Segmented
                label={t("roll.glideSpeed")}
                value={glideLen}
                onChange={setGlideLen}
                options={GLIDES.map((g) => ({ value: g, label: t(`roll.glides.${g === MAX_GLIDE ? "whole" : g}`), hint: t("roll.glideHint") }))}
              />
            </span>
          )}
        </div>
        <div className="pr-row">
          <Picker
            prefix={t("roll.length")}
            label={t("roll.lengthHint")}
            title={t("roll.lengthTitle")}
            value={noteLen}
            columns={3}
            display={LENGTHS.includes(noteLen) ? t(`roll.lenShort.${noteLen}`) : t("roll.steps", { count: noteLen })}
            groups={[{ options: LENGTHS.map((l) => ({ value: l, label: t(`roll.lenShort.${l}`), desc: t(`roll.lenDesc.${l}`) })) }]}
            onPick={setNoteLen}
          />
          <KeyPicker keyPc={song.key} scale={song.scale} onChange={(key, scale) => update((s) => ({ ...s, key, scale }))} />
          <Dropdown icon="sparkle" display={t("roll.tools")} label={t("roll.toolsHint")} title={t("roll.tools")} panelClass="chords-panel">
            {(close) => (
              <>
                <div className="picker-group">
                  <span className="picker-group-title">{t("roll.progressionLabel")}</span>
                  <p className="muted small picker-note">{t("roll.progressionHint")}</p>
                  <div className="pr-opt">
                    <span className="muted">{t("roll.every")}</span>
                    <Segmented label={t("roll.every")} value={every} onChange={setEvery} options={EVERY.map((x) => ({ value: x, label: t(`roll.lenShort.${x}`) }))} />
                  </div>
                  <label className="check" title={t("roll.rootsOnlyHint")}>
                    <input type="checkbox" checked={rootsOnly} onChange={(e) => setRootsOnly(e.target.checked)} />
                    {t("roll.rootsOnly")}
                  </label>
                  <div className="picker-grid prog-grid">
                    {PROGRESSIONS.map((p, i) => {
                      const [roman, names] = progressionLabel(p, song.key, song.scale).split("·").map((x) => x.trim());
                      return (
                        <button
                          key={i}
                          type="button"
                          className="picker-opt"
                          onClick={() => {
                            insertProgression(i);
                            close();
                          }}
                        >
                          <strong>{names ?? roman}</strong>
                          {names && <span className="picker-desc">{roman}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="picker-group">
                  <span className="picker-group-title">{t("roll.arpLabel")}</span>
                  <div className="picker-grid arp-grid">
                    {ARPS.map((a, i) => (
                      <button key={i} type="button" className="picker-opt" disabled={!notes.length} onClick={() => arp(i)} title={t("roll.arpHint")}>
                        <strong>{t(`roll.arps.${a.mode}`)}</strong>
                        <span className="picker-desc">{t(`roll.len.${a.rate}`)}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="picker-group">
                  <span className="picker-group-title">{selected.length ? t("roll.sel.pickedNotes", { count: selected.length }) : t("roll.allNotes")}</span>
                  <div className="menu-row">
                    <button disabled={!notes.length} onClick={() => octave(-12)}>
                      {t("roll.octaveDown")}
                    </button>
                    <button disabled={!notes.length} onClick={() => octave(12)}>
                      {t("roll.octaveUp")}
                    </button>
                    <button className="danger" disabled={!notes.length} onClick={() => setAll([])}>
                      <Icon name="trash" /> {t("roll.clear")}
                    </button>
                  </div>
                </div>
              </>
            )}
          </Dropdown>
          <Dropdown icon="wave" display={t("roll.tf.title")} label={t("roll.tf.hint")} title={t("roll.tf.title")} panelClass="tf-panel">
            {() => (
              <>
                <p className="muted small picker-note">
                  {!notes.length ? t("roll.tf.empty") : selected.length ? t("roll.tf.introPicked", { count: selected.length }) : t("roll.tf.intro")}
                </p>
                {TRANSFORM_GROUPS.map((g) => (
                  <div key={g.id} className="picker-group">
                    <span className="picker-group-title">{t(`roll.tf.groups.${g.id}`)}</span>
                    <div className="picker-grid tf-items">
                      {g.items.map((id) => (
                        <button key={id} type="button" className="tf-item" disabled={!notes.length} onClick={() => transform(id)}>
                          <strong>{t(`roll.tf.items.${id}.name`)}</strong>
                          <span className="small">{t(`roll.tf.items.${id}.desc`)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </Dropdown>
          <div className="spacer" />
          <button className={`rec-btn ${recording ? "on" : ""}`} aria-pressed={recording} onClick={onToggleRecord} title={t("roll.recordHint")}>
            <Icon name="record" size={12} /> {recording ? t("roll.recording") : t("roll.record")}
          </button>
        </div>
      </header>

      <div className="pr-scroll" ref={scrollRef}>
        <div className="pr-body" style={{ width: width + 52 }}>
          <div className="pr-corner" />
          <div className="pr-ruler" style={{ width }}>
            {Array.from({ length: steps / STEPS_PER_BAR }, (_, b) => (
              <span key={b} className="pr-bar" style={{ left: b * STEPS_PER_BAR * COL_W }}>
                {b + 1}
              </span>
            ))}
            {chordLabels.map((c) => (
              <span key={c.start} className="pr-chord" style={{ left: c.start * COL_W }}>
                {c.name}
              </span>
            ))}
          </div>
          <div className="pr-keys">
            {PITCHES.map((p) => (
              <div key={p} className={`pr-key ${rowClass(p)} ${pressed.has(p) ? "pressed" : ""}`} onPointerDown={() => onPreviewNote(p)} title={noteName(p)}>
                {p % 12 === 0 || (p === channel.rootNote && isSample) ? noteName(p) : ""}
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className={`pr-grid tool-${tool}`}
            style={
              {
                width,
                height: PITCHES.length * ROW_H,
                "--col": `${COL_W}px`,
                "--beat": `${COL_W * STEPS_PER_BEAT}px`,
                "--bar": `${COL_W * STEPS_PER_BAR}px`,
              } as React.CSSProperties
            }
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onContextMenu={onContext}
          >
            {PITCHES.map((p) => (
              <div key={p} className={`pr-row ${rowClass(p)}`} style={{ height: ROW_H }} />
            ))}
            <div className="pr-lines" />
            <svg className="pr-glides" width={width} height={PITCHES.length * ROW_H} aria-hidden="true">
              {glides.map((g) => (
                <g key={g.i} style={{ opacity: g.alpha }}>
                  <path d={`M${g.x0} ${g.y0} C${g.x0 + (g.x1 - g.x0) * 0.55} ${g.y0} ${g.x1 - (g.x1 - g.x0) * 0.55} ${g.y1} ${g.x1} ${g.y1}`} />
                  <circle className="pr-glide-start" cx={g.x0} cy={g.y0} r={3.5} />
                  <circle className="pr-glide-end" cx={g.x1} cy={g.y1} r={2.5} />
                </g>
              ))}
            </svg>
            {notes.map((n, i) => {
              const slides = !!n.glide && slideFrom[i] !== n.pitch;
              const gx = slides ? Math.min(n.glide!, n.length) * COL_W : 0;
              const body = n.length * COL_W - 2 - gx;
              return (
                <div
                  key={i}
                  data-i={i}
                  className={`pr-note ${n.glide ? "glide" : ""} ${selSet.has(i) ? "selected" : ""}`}
                  title={slides ? t("roll.glideNote", { from: noteName(slideFrom[i]), to: noteName(n.pitch) }) : noteName(n.pitch)}
                  style={{ left: n.start * COL_W, top: (HIGH - n.pitch) * ROW_H, width: n.length * COL_W - 1, height: ROW_H }}
                >
                  {body > 4 && (
                    <span className="pr-note-body" style={{ left: gx, opacity: velAlpha(n.velocity) }}>
                      {body >= COL_W * 2 ? noteName(n.pitch) : ""}
                    </span>
                  )}
                </div>
              );
            })}
            {box && (
              <div
                className="pr-marquee"
                style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }}
              />
            )}
            {playStep !== null && <div className="pr-playhead" style={{ left: playStep * COL_W }} />}
          </div>
        </div>
      </div>
      {/* The picked notes' actions take the place of the help text (same spot, so the
          grid never jumps while you drag a box). */}
      {selected.length ? (
        <div className="tl-selbar pr-selbar" role="group" aria-label={t("roll.sel.picked", { count: selected.length })}>
          <strong>{t("roll.sel.picked", { count: selected.length })}</strong>
          <button onClick={copy} title={t("roll.sel.copyHint")}>
            <Icon name="copy" /> {t("roll.sel.copy")}
          </button>
          <button onClick={paste} disabled={!clipCount} title={t("roll.sel.pasteHint")}>
            <Icon name="paste" /> {t("roll.sel.paste")}
          </button>
          <button onClick={duplicate} title={t("roll.sel.duplicateHint")}>
            <Icon name="layers" /> {t("roll.sel.duplicate")}
          </button>
          <label className="pr-vel" title={t("roll.sel.velocityHint")}>
            {t("roll.sel.velocity")}
            <input
              type="range"
              min={5}
              max={100}
              step={1}
              value={Math.round(pickedVelocity * 100)}
              aria-label={t("roll.sel.velocity")}
              onPointerDown={() => velStroke.current++}
              onKeyDown={() => velStroke.current++}
              onChange={(e) => setAll(setVelocity(notes, selected, Number(e.target.value) / 100), `roll-vel-${velStroke.current}`)}
            />
            <span className="pr-vel-val">{Math.round(pickedVelocity * 100)}%</span>
          </label>
          <button className="danger" onClick={removePicked} title={t("roll.sel.deleteHint")}>
            <Icon name="trash" /> {t("roll.sel.delete")}
          </button>
          <button className="link" onClick={() => setSel([])}>
            {t("roll.sel.unpick")}
          </button>
        </div>
      ) : (
        <div className="pr-help">
          <p className="muted small">
            {t("roll.help")}
            <br />
            {t("roll.keysHint", { note: noteName((kbOctave + 1) * 12) })}
          </p>
          <button onClick={selectAll} disabled={!notes.length} title={t("roll.sel.allHint")}>
            <Icon name="select" /> {t("roll.sel.all")}
          </button>
          {clipCount > 0 && (
            <button onClick={paste} title={t("roll.sel.pasteHere")}>
              <Icon name="paste" /> {t("roll.sel.paste")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function withoutGlide(n: Note): Note {
  const { glide: _, ...rest } = n;
  return rest;
}

/** Softer notes look fainter. */
const velAlpha = (v: number) => 0.5 + 0.5 * v;
