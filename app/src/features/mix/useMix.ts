// The Mix document in React: loads mixes/current.json, saves (debounced) after every change,
// analyses new tracks one at a time and keeps the engine in step.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { mixEngine } from "./mixEngine";
import { mixTempo, newMix, normalizeMix, updateTrack, type Mix } from "./mix";

/** Loudness the decks are matched to (dBFS, same measure as `beats::loudness_db`). */
const TARGET_LOUDNESS = -11;

export function gainForLoudness(db: number): number {
  return Math.max(0.25, Math.min(2, Math.pow(10, (TARGET_LOUDNESS - db) / 20)));
}

export function useMix(onError: (e: unknown) => void) {
  const [mix, setMix] = useState<Mix>(newMix);
  const [loaded, setLoaded] = useState(false);
  const [analyzing, setAnalyzing] = useState<Set<string>>(new Set());
  const mixRef = useRef(mix);
  mixRef.current = mix;
  const saveTimer = useRef<number | null>(null);
  const busy = useRef(new Set<string>());

  useEffect(() => {
    api
      .mixLoad()
      .then((raw) => setMix(normalizeMix(raw)))
      .catch(onError)
      .finally(() => setLoaded(true));
  }, [onError]);

  // Save a moment after the last change (and keep the engine in step right away).
  useEffect(() => {
    mixEngine().setMix(mix, mixTempo(mix));
    if (!loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => api.mixSave(mix).catch(onError), 600);
  }, [mix, loaded, onError]);

  const update = useCallback((fn: (m: Mix) => Mix) => setMix((m) => fn(m)), []);

  // Analyse tracks that haven't been, one at a time (each takes about a second).
  useEffect(() => {
    if (!loaded) return;
    const todo = mix.tracks.find((t) => !t.analyzed && !busy.current.has(t.id));
    if (!todo || busy.current.size) return;
    busy.current.add(todo.id);
    setAnalyzing(new Set(busy.current));
    api
      .mixAnalyze(todo.path)
      .then((a) =>
        setMix((m) =>
          updateTrack(m, todo.id, {
            duration: a.duration,
            bpm: a.bpm === null ? null : Math.round(a.bpm * 1000) / 1000,
            beatOffset: a.beatOffset,
            key: a.key,
            gain: gainForLoudness(a.loudnessDb),
            // Without a steady beat, don't stretch or align it: it just fades.
            sync: a.bpm !== null && a.grid,
            analyzed: true,
          }),
        ),
      )
      .catch((e) => {
        onError(e);
        // Mark it analysed anyway so the queue moves on; it plays unsynced.
        setMix((m) => updateTrack(m, todo.id, { analyzed: true, sync: false }));
      })
      .finally(() => {
        busy.current.delete(todo.id);
        setAnalyzing(new Set(busy.current));
      });
  }, [mix.tracks, loaded, onError]);

  return { mix, update, loaded, analyzing };
}
