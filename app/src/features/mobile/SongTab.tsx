// "Canción" on the phone: tracks and bars. The pattern chosen at the top is the brush: tap an
// empty bar to put it there, tap a clip for its buttons. Everything moves by whole bars.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { RenameInput } from "../../ui/ItemMenu";
import { padColor, patternColor } from "../studio/colors";
import { addTrack, removeClip, removeTrack, renameTrack, setTracksMix, STEPS_PER_BAR, updateClip, type Clip, type Pattern, type Song } from "../studio/song";
import type { SongStore } from "../studio/useSong";
import { barsToShow, placePattern, repeatClip } from "./edit";

const BAR = 48;
const HEAD = 88;

interface Props {
  song: Song;
  /** The pattern being edited: what a tap on an empty bar places. */
  pattern: Pattern;
  update: SongStore["update"];
  /** Song step sounding now (null = the song isn't playing). */
  playAt: number | null;
  startBar: number;
  onStartBar: (bar: number) => void;
}

type Picked = { kind: "clip" | "track"; id: string } | null;

export function SongTab({ song, pattern, update, playAt, startBar, onStartBar }: Props) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Picked>(null);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => setRenaming(false), [picked]);
  const bars = barsToShow(song);
  const clip = picked?.kind === "clip" ? song.clips.find((c) => c.id === picked.id) : undefined;
  const track = picked?.kind === "track" ? song.tracks.find((x) => x.id === picked.id) : undefined;

  const box = useRef<HTMLDivElement>(null);
  const playBar = playAt === null ? null : Math.floor(playAt / STEPS_PER_BAR);
  useEffect(() => {
    const el = box.current;
    if (!el || playBar === null) return;
    const x = playBar * BAR;
    if (x < el.scrollLeft || x + BAR > el.scrollLeft + el.clientWidth - HEAD) el.scrollLeft = x;
  }, [playBar]);

  const nameOf = (c: Clip) =>
    c.kind === "pattern" ? (song.patterns.find((p) => p.id === c.patternId)?.name ?? "") : (song.channels.find((x) => x.id === c.channelId)?.name ?? "");
  const move = (c: Clip, d: number) => update((s) => updateClip(s, c.id, { start: c.start + d * STEPS_PER_BAR }));
  const toTrack = (c: Clip, d: number) => {
    const to = song.tracks[song.tracks.findIndex((x) => x.id === c.trackId) + d];
    if (to) update((s) => updateClip(s, c.id, { trackId: to.id }));
  };
  const resize = (c: Clip, d: number) => {
    const length = c.length + d * STEPS_PER_BAR;
    if (length > 0) update((s) => updateClip(s, c.id, { length }));
  };

  return (
    <section className="m-song-view">
      <p className="m-hint">{t("mobile.songHint", { name: pattern.name })}</p>
      <div className="m-lanes" ref={box}>
        <div style={{ width: HEAD + bars * BAR }}>
          <div className="m-ruler">
            <span className="m-lane-name">{t("mobile.bars")}</span>
            {Array.from({ length: bars }, (_, b) => {
              const loop = song.loops.find((l) => l.start <= b * STEPS_PER_BAR && b * STEPS_PER_BAR < l.end);
              return (
                <button
                  key={b}
                  className={`${b === startBar ? "start" : ""} ${b === playBar ? "now" : ""} ${loop ? "loop" : ""}`}
                  aria-label={t("mobile.playFrom", { n: b + 1 })}
                  aria-pressed={b === startBar}
                  onClick={() => onStartBar(b)}
                >
                  {b + 1}
                  {loop && loop.start === b * STEPS_PER_BAR && <small>×{loop.times}</small>}
                </button>
              );
            })}
          </div>
          {song.tracks.map((tr) => (
            <div key={tr.id} className={`m-lane ${tr.mute ? "muted" : ""}`}>
              <button
                className={`m-lane-name ${track?.id === tr.id ? "on" : ""}`}
                aria-pressed={track?.id === tr.id}
                onClick={() => setPicked(track?.id === tr.id ? null : { kind: "track", id: tr.id })}
              >
                <span>{tr.name}</span>
              </button>
              <div
                className="m-lane-bars"
                role="group"
                aria-label={tr.name}
                style={{ width: bars * BAR, backgroundSize: `${BAR}px 100%` }}
                onClick={(e) => {
                  const b = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / BAR);
                  setPicked(null);
                  update((s) => placePattern(s, pattern, tr.id, b * STEPS_PER_BAR));
                }}
              >
                {playAt !== null && <i className="m-lane-now" style={{ left: (playAt / STEPS_PER_BAR) * BAR }} />}
                {song.clips
                  .filter((c) => c.trackId === tr.id)
                  .map((c) => (
                    <button
                      key={c.id}
                      className={`m-clip ${c.id === clip?.id ? "on" : ""} ${c.muted ? "muted" : ""}`}
                      aria-pressed={c.id === clip?.id}
                      style={
                        {
                          "--ch": c.kind === "pattern" ? patternColor(c.patternId) : padColor(c.channelId),
                          left: (c.start / STEPS_PER_BAR) * BAR,
                          width: Math.max(12, (c.length / STEPS_PER_BAR) * BAR - 2),
                        } as React.CSSProperties
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicked(c.id === clip?.id ? null : { kind: "clip", id: c.id });
                      }}
                    >
                      {nameOf(c)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {clip && (
        <div className="m-panel">
          <strong>{nameOf(clip)}</strong>
          <div className="m-tools tight">
            <button onClick={() => move(clip, -1)} disabled={clip.start < STEPS_PER_BAR} aria-label={t("mobile.barEarlier")}><Icon name="chevron" className="m-left" /></button>
            <button onClick={() => move(clip, 1)} aria-label={t("mobile.barLater")}><Icon name="chevron" className="m-right" /></button>
            <button onClick={() => toTrack(clip, -1)} disabled={song.tracks[0]?.id === clip.trackId} aria-label={t("mobile.trackUp")}><Icon name="arrowUp" /></button>
            <button onClick={() => toTrack(clip, 1)} disabled={song.tracks[song.tracks.length - 1]?.id === clip.trackId} aria-label={t("mobile.trackDown")}><Icon name="arrowDown" /></button>
            <button onClick={() => resize(clip, -1)} disabled={clip.length <= STEPS_PER_BAR}>{t("mobile.shorter")}</button>
            <button onClick={() => resize(clip, 1)}>{t("mobile.longer")}</button>
          </div>
          <div className="m-tools">
            <button onClick={() => update((s) => repeatClip(s, clip.id))}><Icon name="copy" /> {t("mobile.again")}</button>
            <button className={`m-toggle ${clip.muted ? "on" : ""}`} aria-pressed={clip.muted} onClick={() => update((s) => updateClip(s, clip.id, { muted: !clip.muted }))}>
              {t("insp.mute")}
            </button>
            <button
              className="danger"
              onClick={() => {
                update((s) => removeClip(s, clip.id));
                setPicked(null);
              }}
            >
              <Icon name="trash" /> {t("mobile.clear")}
            </button>
          </div>
        </div>
      )}
      {track && (
        <div className="m-panel">
          {renaming ? (
            <RenameInput
              value={track.name}
              onDone={(name) => {
                setRenaming(false);
                if (name) update((s) => renameTrack(s, track.id, name));
              }}
            />
          ) : (
            <strong>{track.name}</strong>
          )}
          <div className="m-tools">
            <button className={`m-toggle ${track.mute ? "on" : ""}`} aria-pressed={track.mute} onClick={() => update((s) => setTracksMix(s, [track.id], { mute: !track.mute }))}>
              {t("insp.mute")}
            </button>
            <button className={`m-toggle ${track.solo ? "on" : ""}`} aria-pressed={track.solo} onClick={() => update((s) => setTracksMix(s, [track.id], { solo: !track.solo }))}>
              {t("insp.solo")}
            </button>
            <button onClick={() => setRenaming(true)}><Icon name="pencil" /> {t("mobile.rename")}</button>
            <button
              className="danger"
              disabled={song.tracks.length < 2}
              onClick={() => {
                update((s) => removeTrack(s, track.id));
                setPicked(null);
              }}
            >
              <Icon name="trash" /> {t("mobile.clear")}
            </button>
          </div>
        </div>
      )}
      <div className="m-tools">
        <button onClick={() => update((s) => addTrack(s, t("timeline.trackName", { n: s.tracks.length + 1 })))}>
          <Icon name="plus" /> {t("mobile.track")}
        </button>
        {startBar > 0 && (
          <button onClick={() => onStartBar(0)}>
            <Icon name="undo" /> {t("mobile.fromStart")}
          </button>
        )}
      </div>
    </section>
  );
}
