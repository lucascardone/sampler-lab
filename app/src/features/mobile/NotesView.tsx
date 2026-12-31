// "Notas" on the phone: a piano roll that scrolls both ways with the finger (tap an empty
// square = a note, tap a note = buttons to move, stretch or delete it) and a keyboard to
// play and record melodies. Rows show only the song's scale unless you ask for all.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { padColor } from "../studio/colors";
import type { StudioEngine } from "../studio/engine";
import { channelNotes, displayNotes, setNotes, STEPS_PER_BAR, STEPS_PER_BEAT, type Channel, type Note, type Pattern, type Song } from "../studio/song";
import type { SongStore } from "../studio/useSong";
import { diatonicChord, inScale, isBlackKey, noteName } from "../studio/theory";
import { nudgeNote, playedNote, putNotes, rollRows } from "./edit";

const COL = 36;
const ROW = 32;
/** White keys of an octave plus the next C. */
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12];
/** Black keys: semitone and which white key they sit after. */
const BLACK: [number, number][] = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]];

interface Props {
  song: Song;
  pattern: Pattern;
  channel: Channel;
  engine: StudioEngine;
  update: SongStore["update"];
  playStep: number | null;
  recording: boolean;
  onRecord: () => void;
  onError: (e: unknown) => void;
}

export function NotesView({ song, pattern, channel, engine, update, playStep, recording, onRecord, onError }: Props) {
  const { t } = useTranslation();
  const notes = displayNotes(pattern, channel);
  const [onlyScale, setOnlyScale] = useState(true);
  const [chords, setChords] = useState(false);
  const [length, setLength] = useState(2);
  const [octave, setOctave] = useState(5);
  const [picked, setPicked] = useState<{ start: number; pitch: number } | null>(null);
  const sel = picked ? notes.findIndex((n) => n.start === picked.start && n.pitch === picked.pitch) : -1;
  const rows = useMemo(() => rollRows(notes, song.key, song.scale, onlyScale), [notes, song.key, song.scale, onlyScale]);
  const steps = channelNotes(pattern, channel.id).length === 0 && notes.length > 0;

  /** Edit this sound's notes; steps become notes the first time (like on the PC). */
  const edit = (fn: (list: Note[], s: Song) => Note[], key?: string) =>
    update((s) => {
      const p = s.patterns.find((x) => x.id === pattern.id);
      return p ? setNotes(s, p.id, channel.id, fn(displayNotes(p, channel), s)) : s;
    }, key);
  const chordOf = (pitch: number) => (chords ? diatonicChord(pitch, song.key, song.scale, 3) : [pitch]);

  // Open on the music (or around the sound's own note), not on the highest octave.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const pitches = notes.map((n) => n.pitch).sort((a, b) => a - b);
    const mid = pitches.length ? pitches[Math.floor(pitches.length / 2)] : channel.rootNote;
    const at = rows.findIndex((p) => p <= mid);
    el.scrollTop = Math.max(0, at * ROW - el.clientHeight / 2 + ROW / 2);
    el.scrollLeft = 0;
    // Only when another sound or another set of rows is shown, never while editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, pattern.id, onlyScale]);
  // While playing, the roll turns the page with the music.
  const bar = playStep === null ? null : Math.floor(playStep / 8);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && bar !== null) el.scrollLeft = bar * 8 * COL;
  }, [bar]);

  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const start = Math.floor((e.clientX - r.left) / COL);
    const pitch = rows[Math.floor((e.clientY - r.top) / ROW)];
    if (pitch === undefined || start < 0 || start >= pattern.steps) return;
    const len = Math.min(length, pattern.steps - start);
    const add = chordOf(pitch).map((p) => ({ start, length: len, pitch: p, velocity: 0.9 }));
    edit((list) => putNotes(list, add));
    setPicked({ start, pitch });
    if (!engine.isPlaying()) add.forEach((n) => engine.previewNote(channel, n.pitch).catch(onError));
  };

  const nudge = (d: Parameters<typeof nudgeNote>[2]) => {
    if (sel < 0) return;
    const next = nudgeNote(notes, sel, d, pattern.steps)[sel];
    edit((list) => list.map((n, i) => (i === sel ? next : n)));
    setPicked({ start: next.start, pitch: next.pitch });
    if (d.pitch !== undefined && !engine.isPlaying()) engine.previewNote(channel, next.pitch).catch(onError);
  };
  /** One row up or down: the next note of the scale when only the scale is shown. */
  const rowStep = (d: -1 | 1) => {
    const pitch = rows[rows.indexOf(notes[sel].pitch) + d];
    if (pitch !== undefined) nudge({ pitch });
  };

  // ---- keyboard ----
  const held = useRef(new Map<number, { ids: number[]; pitches: number[]; from: number | null }>());
  const [down, setDown] = useState<ReadonlySet<number>>(new Set());
  const showDown = () => setDown(new Set([...held.current.values()].flatMap((h) => h.pitches)));
  const press = (pointer: number, key: number) => {
    const pitches = chordOf(key);
    const from = recording ? engine.positionIn(pattern.id) : null;
    held.current.set(pointer, { ids: pitches.map((p) => engine.noteOn(channel, p, 0.9)), pitches, from });
    showDown();
  };
  const release = (pointer: number) => {
    const h = held.current.get(pointer);
    if (!h) return;
    held.current.delete(pointer);
    h.ids.forEach((id) => engine.noteOff(id));
    showDown();
    if (h.from === null) return;
    const at = playedNote(h.from, engine.positionIn(pattern.id), pattern.steps);
    edit((list) => putNotes(list, h.pitches.map((pitch) => ({ ...at, pitch, velocity: 0.9 }))), `m-rec-${Date.now()}`);
  };
  const base = octave * 12;
  const key = (semi: number, black?: number) => {
    const pitch = base + semi;
    return (
      <button
        key={semi}
        className={`m-key ${black === undefined ? "white" : "black"} ${down.has(pitch) ? "down" : ""} ${inScale(pitch, song.key, song.scale) ? "in" : ""}`}
        style={black === undefined ? undefined : { left: `${(black / WHITE.length) * 100}%` }}
        aria-label={noteName(pitch)}
        onPointerDown={(e) => {
          e.preventDefault();
          press(e.pointerId, pitch);
        }}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
        onLostPointerCapture={(e) => release(e.pointerId)}
        onPointerLeave={(e) => e.pointerType === "mouse" && release(e.pointerId)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {black === undefined && <span>{noteName(pitch)}</span>}
      </button>
    );
  };

  return (
    <section className="m-notes-view" style={{ "--ch": padColor(channel.id) } as React.CSSProperties}>
      <div className="m-roll" ref={box}>
        <div className="m-roll-in" style={{ width: 48 + pattern.steps * COL, height: rows.length * ROW }}>
          <div className="m-roll-names" aria-hidden="true">
            {rows.map((p) => (
              <span key={p} className={`${isBlackKey(p) ? "black" : ""} ${p % 12 === song.key ? "root" : ""}`} style={{ height: ROW }}>
                {noteName(p)}
              </span>
            ))}
          </div>
          <div
            className="m-roll-grid"
            role="group"
            aria-label={t("mobile.rollLabel", { name: channel.name })}
            style={{ width: pattern.steps * COL, backgroundSize: `${COL * STEPS_PER_BAR}px 100%, ${COL * STEPS_PER_BEAT}px 100%, ${COL}px 100%, 100% ${ROW}px` }}
            onClick={tap}
          >
            {playStep !== null && <i className="m-roll-now" style={{ left: playStep * COL, width: COL }} />}
            {notes.map((n, i) => (
              <button
                key={i}
                className={`m-roll-note ${i === sel ? "on" : ""}`}
                aria-label={`${noteName(n.pitch)} · ${t("mobile.step", { n: n.start + 1 })}`}
                aria-pressed={i === sel}
                style={{ left: n.start * COL + 1, width: n.length * COL - 2, top: rows.indexOf(n.pitch) * ROW + 2, height: ROW - 4 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setPicked(i === sel ? null : { start: n.start, pitch: n.pitch });
                  if (!engine.isPlaying()) engine.previewNote(channel, n.pitch).catch(onError);
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {sel >= 0 ? (
        <div className="m-tools tight" role="group" aria-label={t("mobile.thisNote")}>
          <button onClick={() => nudge({ start: -1 })} aria-label={t("mobile.earlier")}><Icon name="chevron" className="m-left" /></button>
          <button onClick={() => nudge({ start: 1 })} aria-label={t("mobile.later")}><Icon name="chevron" className="m-right" /></button>
          <button onClick={() => rowStep(-1)} aria-label={t("mobile.higher")}><Icon name="arrowUp" /></button>
          <button onClick={() => rowStep(1)} aria-label={t("mobile.lower")}><Icon name="arrowDown" /></button>
          <button onClick={() => nudge({ length: -1 })}>{t("mobile.shorter")}</button>
          <button onClick={() => nudge({ length: 1 })}>{t("mobile.longer")}</button>
          <button
            className="danger"
            aria-label={t("mobile.deleteNote")}
            onClick={() => {
              edit((list) => list.filter((_, i) => i !== sel));
              setPicked(null);
            }}
          >
            <Icon name="trash" />
          </button>
        </div>
      ) : (
        <div className="m-tools">
          <span className="m-hint">{t("mobile.noteLength")}</span>
          <Segmented
            label={t("mobile.noteLength")}
            value={length}
            options={[1, 2, 4, 8].map((v) => ({ value: v, label: ["1/16", "1/8", "1/4", "1/2"][Math.log2(v)] }))}
            onChange={setLength}
          />
        </div>
      )}
      <div className="m-tools">
        <Segmented
          label={t("mobile.rowsLabel")}
          value={onlyScale}
          options={[
            { value: true, label: t("mobile.scaleRows") },
            { value: false, label: t("mobile.allRows") },
          ]}
          onChange={setOnlyScale}
        />
        <button className={`m-toggle ${chords ? "on" : ""}`} aria-pressed={chords} onClick={() => setChords(!chords)}>
          {t("mobile.chords")}
        </button>
      </div>
      {steps && <p className="m-hint">{t("mobile.stepsHere")}</p>}

      <div className="m-tools">
        <button className={`m-rec ${recording ? "on" : ""}`} onClick={onRecord} aria-pressed={recording}>
          <Icon name="record" size={12} /> {recording ? t("mobile.recordingPads") : t("mobile.recordPads")}
        </button>
        <span className="m-spacer" />
        <button onClick={() => setOctave((o) => Math.max(1, o - 1))} aria-label={t("mobile.octaveDown")}>−</button>
        <span className="m-hint">{t("mobile.octave")}</span>
        <button onClick={() => setOctave((o) => Math.min(8, o + 1))} aria-label={t("mobile.octaveUp")}>+</button>
      </div>
      <div className="m-keys">
        {WHITE.map((s) => key(s))}
        {BLACK.map(([s, after]) => key(s, after))}
      </div>
    </section>
  );
}
