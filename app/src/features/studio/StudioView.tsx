// The studio tab. Layout (fits the window, no page scroll):
//   activity | side panel  | transport                                    |
//   bar      | (Sonidos or | editor pane (steps or piano roll of the       | inspector
//            |  Patrones,  |   current pattern)                           | (selection)
//            |  can hide)  | splitter                                     |
//            |             | song pane (timeline)                         |
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Picker } from "../../ui/Picker";
import { Segmented } from "../../ui/Segmented";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { api, type Analysis, type LibrarySession, type PackInfo, type PackItem } from "../../lib/api";
import { PacksDialog } from "../packs/PacksDialog";
import { creditsText, songCredits } from "../packs/credits";
import { type ExportSettings } from "../export/ExportOptions";
import { Icon, IconButton } from "../../ui/Icon";
import { Splitter } from "../../ui/Splitter";
import { Grip } from "../../ui/Grip";
import { DEFAULT_LAYOUT, ROOMY, setLayout, sideOf, useLayout } from "../../lib/layout";
import { NumberField } from "../../ui/NumberField";
import { isTextEntry } from "../../ui/keys";
import { studioEngine, type Playhead } from "./engine";
import { ExportDialog } from "./ExportDialog";
import { Inspector, type Selection } from "./Inspector";
import { LibraryPanel, type RoomTab } from "./LibraryPanel";
import { PatternsPanel } from "./PatternsPanel";
import { StudioSidebar } from "./StudioSidebar";
import { patternColor } from "./colors";
import { songToMidi } from "./smf";
import { nextAccident, victim, type AccidentId } from "./accident";
import { useEdition } from "../../lib/edition";
import { useLiveInput } from "./useLiveInput";
import { useMidi } from "./useMidi";
import { MidiDialog, targetLabel } from "./MidiDialog";
import { TransportMore } from "./TransportMore";
import { BeatBar } from "./BeatBar";
import { addLayer, beatUntouched, clearPattern, firstRhythm, makeBeat, nextRhythm, patternEmpty, placeBeat, placeBeatUnder, type BeatNames, type Placed } from "./starters";
import { freeTitle, freshSong } from "./songFiles";
import { SongButton, SongsDialog } from "./SongsDialog";
import { PackCleanDialog } from "./PackCleanDialog";
import { MidiFileDialog, StemsDialog } from "./BringDialogs";
import { placeMidi, placeStems, type AudioPart } from "./bringIn";
import { readMidi, type MidiSong } from "./smfImport";
import { VoiceDialog } from "../voice/VoiceDialog";
import { PianoRoll } from "./PianoRoll";
import { StepGrid } from "./StepGrid";
import { Timeline, type Brush } from "./Timeline";
import {
  ALL_DRUMS,
  BUILTIN_DRUMS,
  STEPS_PER_BAR,
  STEPS_PER_BEAT,
  addChannel,
  addClip,
  addPattern,
  channelNotes,
  clearRow,
  duplicatePattern,
  effectiveMode,
  removeChannel,
  removeChannelFrom,
  playIndexOf,
  patternChannels,
  removeClip,
  removePattern,
  setNotes,
  setPatternLength,
  stepsFor,
  stepsToNotes,
  updateChannel,
  updateClip,
  updatePattern,
  type Channel,
  type DrumNames,
  type PlayMode,
  type Song,
  type SoundRef,
  normalizeSong,
} from "./song";
import { useSong } from "./useSong";
import { JamBar } from "../jam/JamBar";
import { JamDialog } from "../jam/JamDialog";
import { jamRoom } from "../jam/room";
import { roomPlayback, useFocusMarks, useJam, useRoomEngine } from "../jam/useJam";
import { hushedChannels } from "../jam/hush";

/** What "Armar un beat" is playing: a style and one of its rhythms. */
interface BeatPick {
  style: string;
  at: number;
}

export interface StudioHandle {
  addSound: (sound: SoundRef, name: string) => void;
  openExport: () => void;
  /** Play / stop, as the transport button does (visuals screen). */
  togglePlay: () => void;
  /** Start working on a new song, with one of its sounds on the piano roll. */
  startSong: (song: Song, channelId: string) => Promise<void>;
  /** A style from the start screen (null: an empty song): in the open song if it's empty, else in a new one. */
  startBeat: (style: string | null) => void;
  /** "Mis canciones". */
  openSongs: () => void;
}

interface Props {
  /** "Un sonido" (only in the .exe edition). */
  onOneSound?: () => void;
  active: boolean;
  exportSettings: ExportSettings;
  setExportSettings: (s: ExportSettings) => void;
  onError: (e: unknown) => void;
  /** A notice; it gives back how to take it away. */
  onInfo: (text: string, action?: { label: string; run: () => void }) => () => void;
  /** The open song's name once it has music in it, else null (the start screen offers it). */
  onSong?: (title: string | null) => void;
}

const BAR_OPTIONS = [1, 2, 4, 8];
/** What "Traer" takes: the audio a pack can hold (packs.rs `AUDIO_EXTS`) and MIDI files. */
const BRING_AUDIO = ["wav", "mp3", "m4a", "flac", "ogg", "aif", "aiff"];
const BRING_MIDI = ["mid", "midi"];
const NO_CHANNELS = new Set<string>();

/** A channel name usable as a file name on every OS. */
const safeName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().replace(/\.+$/, "") || "stem";

export const StudioView = forwardRef<StudioHandle, Props>(function StudioView(
  { active, onOneSound, exportSettings, setExportSettings, onError, onInfo, onSong },
  ref,
) {
  const { t } = useTranslation();
  const engine = studioEngine();
  const edition = useEdition();
  const { song, update, undo, redo, replace, canUndo, canRedo, flush, reset } = useSong(onError);

  // The phone saved the song (studio in phone mode): load its version.
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    try {
      listen("song-saved-remotely", () => api.songLoad().then(replace).catch(onError))
        .then((f) => (cancelled ? f() : (off = f)))
        .catch(() => {});
    } catch {
      /* outside Tauri */
    }
    return () => {
      cancelled = true;
      off?.();
    };
  }, [replace, onError]);
  const [mode, setModeState] = useState<PlayMode>("pattern");
  // "Tocar juntos": the room decides what sounds, and when.
  const jam = useJam();
  const room = jamRoom();
  const inRoom = jam.role !== "off" && !jam.joining;
  useRoomEngine(engine, jam);
  const marks = useFocusMarks(jam);
  // Whose part this PC doesn't hear (personal; the others still hear everything).
  const mine = inRoom ? room.mine : "";
  const hushed = useMemo(() => (inRoom && song ? hushedChannels(song, mine, jam.hush) : NO_CHANNELS), [inRoom, song, mine, jam.hush]);
  const [jamDialog, setJamDialog] = useState(false);
  const [midiDialog, setMidiDialog] = useState(false);
  const [songsDialog, setSongsDialog] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const closeVoice = useCallback(() => setVoiceOpen(false), []);
  /** Files picked with "Traer", waiting for the go-ahead. */
  const [stemPaths, setStemPaths] = useState<string[] | null>(null);
  const [stemProgress, setStemProgress] = useState<string | null>(null);
  const [midiFile, setMidiFile] = useState<{ name: string; midi: MidiSong } | null>(null);
  // While one of these is open, Space, Ctrl+Z and the keyboard's notes are not the song's.
  const covered = voiceOpen || !!stemPaths || !!midiFile;
  /** Pack whose sounds are being picked for deleting. */
  const [cleanPackId, setCleanPackId] = useState<string | null>(null);
  const [metronome, setMetronome] = useState(false);
  const [tail, setTail] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const layout = useLayout();
  const [library, setLibrary] = useState<LibrarySession[]>([]);
  const [packs, setPacksState] = useState<PackInfo[]>([]);
  const [packsOpen, setPacksOpen] = useState(false);
  const [head, setHead] = useState<Playhead | null>(null);
  const [rollId, setRollId] = useState<string | null>(null);
  const [startStep, setStartStep] = useState(0);
  const [brushSel, setBrush] = useState<Brush | null>(null);
  const [recording, setRecording] = useState(false);
  /** Analyses of library samples, by "session/sample". */
  const [analyses, setAnalyses] = useState<Record<string, Analysis>>({});
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  useEffect(() => engine.subscribe(rerender), [engine]);
  useEffect(() => {
    if (!song) return;
    const pb = roomPlayback(song, mode, jam);
    engine.setSong(pb.song, pb.mode);
    engine.setHushed(hushed);
  }, [engine, song, mode, jam, hushed]);
  // The room's mode (pattern / song) shows here too.
  useEffect(() => {
    if (inRoom) setModeState(jam.transport.mode);
  }, [inRoom, jam.transport.mode]);
  // Tell the others which pattern you're looking at.
  const viewing = song?.currentPatternId;
  useEffect(() => {
    if (inRoom && viewing) room.view(viewing);
  }, [inRoom, viewing, room]);
  useEffect(() => {
    engine.metronome = metronome;
  }, [engine, metronome]);

  /** New list of installed packs: the engine learns where their files are. */
  const setPacks = useCallback(
    (list: PackInfo[]) => {
      setPacksState(list);
      engine.setPacks(list);
    },
    [engine],
  );

  // A guest sees the host's sounds (the song uses them); everybody else their own.
  const guestLibrary = jam.role === "guest" && !jam.joining;
  // …and their own next to them: adding one sends it to the room.
  const [own, setOwn] = useState<{ sessions: LibrarySession[]; packs: PackInfo[] }>({ sessions: [], packs: [] });
  const [roomTab, setRoomTab] = useState<RoomTab>("mine");
  const refreshLibrary = useCallback(() => {
    if (guestLibrary) {
      Promise.all([api.libraryList(), api.packsList()])
        .then(([sessions, list]) =>
          // Multi-sample instruments are many files each: only single sounds travel.
          setOwn({ sessions, packs: list.map((p) => ({ ...p, items: p.items.filter((i) => i.kind !== "instrument") })).filter((p) => p.items.length) }),
        )
        .catch(onError);
      api.jamGuestCall<LibrarySession[]>("library_list").then(setLibrary).catch(onError);
      api.jamGuestCall<PackInfo[]>("packs_list").then(setPacks).catch(onError);
      return;
    }
    api.libraryList().then(setLibrary).catch(onError);
    api.packsList().then(setPacks).catch(onError);
  }, [onError, setPacks, guestLibrary]);
  // Entering or leaving a room, or a friend brought a sound: list again.
  const packsVersion = jam.packsVersion;
  const firstList = useRef(true);
  useEffect(() => {
    if (firstList.current) {
      firstList.current = false;
      return;
    }
    refreshLibrary();
  }, [refreshLibrary, packsVersion]);

  // The phone sent an audio: it's in the packs now (and in the room, if there is one).
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    try {
      listen("packs-changed", () => {
        refreshLibrary();
        room.packsChanged();
      })
        .then((f) => (cancelled ? f() : (off = f)))
        .catch(() => {});
    } catch {
      /* outside Tauri */
    }
    return () => {
      cancelled = true;
      off?.();
    };
  }, [refreshLibrary, room]);

  const usesPack = (c: Channel, packId: string) => (c.sound.kind === "pack" || c.sound.kind === "instrument") && c.sound.packId === packId;

  /** "Importar carpeta": the user's own sounds, copied as a pack. */
  const importFolder = async () => {
    const dir = await open({ directory: true, multiple: false, title: t("packs.importTitle") });
    if (typeof dir !== "string") return;
    onInfo(t("packs.importing"));
    try {
      const before = new Set(packs.map((p) => p.id));
      const list = await api.packImportFolder(dir, "");
      setPacks(list);
      const added = list.find((p) => !before.has(p.id));
      if (added) onInfo(t("packs.imported", { name: added.name, count: added.items.length }));
    } catch (e) {
      onError(e);
    }
  };

  const renamePack = async (id: string, name: string) => {
    try {
      setPacks(await api.packRename(id, name));
    } catch (e) {
      onError(e);
    }
  };

  /** To the Recycle Bin, after saying which sounds of the song go silent. */
  const deletePack = async (pack: PackInfo) => {
    const users = song?.channels.filter((c) => usesPack(c, pack.id)).map((c) => c.name) ?? [];
    const msg = [t("packs.deleteConfirm", { name: pack.name }), users.length ? t("packs.deleteUsed", { count: users.length, names: users.join(", ") }) : ""]
      .filter(Boolean)
      .join("\n\n");
    if (!(await ask(msg, { kind: "warning", title: t("app.title"), okLabel: t("items.delete"), cancelLabel: t("items.cancel") }))) return;
    try {
      setPacks(await api.packDelete(pack.id));
      onInfo(t("packs.deleted", { name: pack.name }));
    } catch (e) {
      onError(e);
    }
  };

  /** Song sounds that play these items of a pack. */
  const usersOf = (packId: string, itemIds: Set<string>) =>
    song?.channels.filter((c) => usesPack(c, packId) && "itemId" in c.sound && itemIds.has(c.sound.itemId)).map((c) => c.name) ?? [];

  /** Delete sounds of a pack (to the Recycle Bin), after saying which song sounds go silent. */
  const deletePackItems = async (pack: PackInfo, ids: string[], label: string): Promise<boolean> => {
    const users = usersOf(pack.id, new Set(ids));
    const last = pack.items.filter((i) => !i.hidden && !ids.includes(i.id)).length === 0;
    const msg = [
      label,
      last ? t("packs.items.lastOnes", { name: pack.name }) : "",
      users.length ? t("packs.deleteUsed", { count: users.length, names: users.join(", ") }) : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    if (!(await ask(msg, { kind: "warning", title: t("app.title"), okLabel: t("items.delete"), cancelLabel: t("items.cancel") }))) return false;
    try {
      setPacks(await api.packDeleteItems(pack.id, ids));
      onInfo(last ? t("packs.deleted", { name: pack.name }) : t("packs.items.deleted", { count: ids.length }));
      return true;
    } catch (e) {
      onError(e);
      return false;
    }
  };

  const renamePackItem = async (pack: PackInfo, item: PackItem, name: string) => {
    try {
      setPacks(await api.packRenameItem(pack.id, item.id, name));
      // Song sounds still called by the old name follow along (like renamed samples).
      update((s) => ({
        ...s,
        channels: s.channels.map((c) => (usesPack(c, pack.id) && "itemId" in c.sound && c.sound.itemId === item.id && c.name === item.name ? { ...c, name } : c)),
      }));
    } catch (e) {
      onError(e);
    }
  };

  const usesSample = (c: Channel, sessionId: string, sampleId: string) =>
    c.sound.kind === "sample" && c.sound.sessionId === sessionId && c.sound.sampleId === sampleId;

  /** Rename a library sample; song channels still called by its old name follow along. */
  const renameLibrarySample = async (sessionId: string, sampleId: string, oldName: string, name: string) => {
    try {
      setLibrary(await api.libraryRenameSample(sessionId, sampleId, name));
    } catch (e) {
      return onError(e);
    }
    if (song?.channels.some((c) => usesSample(c, sessionId, sampleId) && c.name === oldName))
      update((s) => ({ ...s, channels: s.channels.map((c) => (usesSample(c, sessionId, sampleId) && c.name === oldName ? { ...c, name } : c)) }));
  };

  /** Delete a library sample for good (warns if the song uses it). */
  const deleteLibrarySample = async (sessionId: string, sampleId: string, name: string) => {
    const users = song?.channels.filter((c) => usesSample(c, sessionId, sampleId)).map((c) => c.name) ?? [];
    const msg = [
      t("studio.deleteSampleConfirm", { name }),
      users.length ? t("studio.deleteSampleUsed", { count: users.length, names: users.join(", ") }) : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    if (!(await ask(msg, { kind: "warning", title: t("app.title"), okLabel: t("items.delete"), cancelLabel: t("items.cancel") }))) return;
    try {
      setLibrary(await api.libraryDeleteSample(sessionId, sampleId));
      onInfo(t("studio.sampleDeleted", { name }));
    } catch (e) {
      onError(e);
    }
  };

  // Coming back to the studio: samples may have been edited or added meanwhile.
  useEffect(() => {
    if (!active) return;
    refreshLibrary();
    if (song) engine.loadSounds(song, true);
    // Only on activation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Playhead: follow the audio clock while playing.
  const playing = engine.isPlaying();
  useEffect(() => {
    if (!playing) {
      setHead(null);
      return;
    }
    let raf = 0;
    const loop = () => {
      const h = engine.playhead();
      setHead((old) => (old?.songStep === h?.songStep ? old : h));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, playing]);

  const togglePlay = useCallback(() => {
    if (inRoom) {
      const st = room.get().transport;
      room.requestTransport({ playing: !st.playing, mode, patternId: song?.currentPatternId ?? "", fromStep: mode === "song" && song ? playIndexOf(song, startStep) : 0 });
      return;
    }
    if (engine.isPlaying()) engine.stop();
    else engine.play(mode === "song" && song ? playIndexOf(song, startStep) : 0).catch(onError);
  }, [engine, onError, mode, startStep, inRoom, room, song]);

  /** Pattern or song mode: for everybody when in a room. */
  const setMode = (m: PlayMode) => {
    setModeState(m);
    if (inRoom) {
      const st = room.get().transport;
      room.requestTransport({ playing: st.playing, mode: m, patternId: st.patternId || (song?.currentPatternId ?? ""), fromStep: m === "song" && song ? playIndexOf(song, startStep) : 0 });
    }
  };

  /** In a room, another pattern may be sounding: make this one sound, for everybody. */
  const playThisPattern = () => {
    const st = room.get().transport;
    if (song) room.requestTransport({ playing: st.playing, mode: "pattern", patternId: song.currentPatternId, fromStep: 0 });
  };

  /** Note, key and tempo of a library sample (cached). */
  const analyze = useCallback(
    async (sound: SoundRef): Promise<Analysis | null> => {
      if (sound.kind !== "sample") return null;
      const key = `${sound.sessionId}/${sound.sampleId}`;
      try {
        // A room guest's samples are the host's: the host analyzes them.
        const a = guestLibrary
          ? await api.jamGuestCall<Analysis>("library_analyze", { sessionId: sound.sessionId, sampleId: sound.sampleId })
          : await api.libraryAnalyze(sound.sessionId, sound.sampleId);
        setAnalyses((m) => ({ ...m, [key]: a }));
        return a;
      } catch {
        return null;
      }
    },
    [guestLibrary],
  );

  /** A new sample channel gets its detected note as root and its tempo ready for warp. */
  const applyAnalysis = useCallback(
    (channelId: string, a: Analysis | null) => {
      if (!a) return;
      const patch: Partial<Channel> = {};
      if (a.pitch && a.pitch.confidence >= 0.6) patch.rootNote = a.pitch.midi;
      if (a.tempo && a.tempo.confidence >= 0.25) patch.warp = { on: false, bpm: a.tempo.bpm };
      if (Object.keys(patch).length) update((s) => updateChannel(s, channelId, patch), `analysis-${channelId}`);
    },
    [update],
  );

  const addSound = useCallback(
    (sound: SoundRef, name: string) => {
      let id = "";
      update((s) => {
        const next = addChannel(s, sound, name);
        id = next.channels[next.channels.length - 1].id;
        return next;
      });
      // Synths are melodic: open their piano roll right away.
      if (sound.kind === "synth" && id) setRollId(id);
      if (id) setSelection({ kind: "channel", id });
      if (sound.kind === "sample" && id) analyze(sound).then((a) => applyAnalysis(id, a));
      return id;
    },
    [update, analyze, applyAnalysis],
  );

  const startSong = useCallback(
    async (next: Song, channelId: string) => {
      if (inRoom) throw t("songs.inRoom"); // everybody plays the host's song
      await flush();
      await api.songsNew(next);
      if (engine.isPlaying()) engine.stop();
      reset(next);
      setModeState("pattern");
      // Only the piano roll: the options stay closed until you ask for them.
      setSelection(null);
      setRollId(channelId);
      // The visuals are about to open on top: the song has to be sounding by then.
      engine.setSong(next, "pattern");
      await engine.loadSounds(next, false);
      await engine.play();
    },
    [engine, flush, reset, inRoom, t],
  );

  /** Something happens to the sound in front of you (or to yours), and you hear it at once. */
  const hurt = song ? victim(song, [rollId, selection?.kind === "channel" ? selection.id : null]) : undefined;
  const breakIt = (what: AccidentId | null) => {
    if (!hurt) return;
    update((s) => updateChannel(s, hurt.id, { accident: what }));
    const low = song?.patterns.find((p) => p.id === song.currentPatternId)?.notes[hurt.id]?.[0]?.pitch;
    engine.previewNote({ ...hurt, accident: what }, low ?? hurt.rootNote, 0.8).catch(onError);
    if (what) hurtNotice.current = onInfo(t(`accident.what.${what}`, { name: hurt.name }));
  };
  /** What happened to it is old news once it's mended or undone. */
  const hurtNotice = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (hurt?.accident) return;
    hurtNotice.current?.();
    hurtNotice.current = null;
  }, [hurt?.accident]);

  /** Guest: the file behind one of this PC's own sounds. */
  const ownFile = async (sound: SoundRef): Promise<string> => {
    if (sound.kind === "sample") return (await api.librarySampleAudio(sound.sessionId, sound.sampleId)).path;
    const pack = sound.kind === "pack" ? own.packs.find((p) => p.id === sound.packId) : undefined;
    const file = sound.kind === "pack" ? pack?.items.find((i) => i.id === sound.itemId)?.file : undefined;
    if (!pack || !file) throw new Error(t("packs.missingSound", { pack: pack?.name ?? "" }));
    return `${pack.dir}/${file}`;
  };
  // What already travelled to this room, by file (a sample edited since is another file).
  const sent = useRef(new Map<string, Promise<SoundRef>>());
  useEffect(() => sent.current.clear(), [guestLibrary, jam.roomName]);
  /** Guest: send one of this PC's sounds to the room; the answer is the room's copy of it. */
  const bringMine = async (sound: SoundRef, name: string): Promise<SoundRef> => {
    if (sound.kind === "builtin" || sound.kind === "synth") return sound;
    const path = await ownFile(sound);
    const key = `${path}|${name}`;
    let job = sent.current.get(key);
    if (!job) {
      onInfo(t("jam.bringing"));
      job = room.upload(path, name).then(async ({ packId, itemId }) => {
        // List it before anything plays it.
        setPacks(await api.jamGuestCall<PackInfo[]>("packs_list"));
        onInfo(t("jam.brought", { name }));
        return { kind: "pack", packId, itemId };
      });
      sent.current.set(key, job);
      job.catch(() => sent.current.delete(key));
    }
    return job;
  };
  /** Add a sound of this PC to the song, wherever the song lives. */
  const addOwn = async (sound: SoundRef, name: string) => {
    if (!guestLibrary) return addSound(sound, name);
    try {
      const id = addSound(await bringMine(sound, name), name);
      // Its note and tempo are found here: the room only got the audio.
      if (id && sound.kind === "sample") api.libraryAnalyze(sound.sessionId, sound.sampleId).then((a) => applyAnalysis(id, a)).catch(() => {});
    } catch (e) {
      onError(e);
    }
  };
  const addOwnRef = useRef(addOwn);
  addOwnRef.current = addOwn;
  const showMine = guestLibrary && roomTab === "mine";

  useImperativeHandle(ref, () => ({ addSound: (s, n) => void addOwnRef.current(s, n), openExport: () => setExportOpen(true), startBeat: (m) => void startBeatRef.current(m), openSongs: () => setSongsDialog(true), togglePlay, startSong }), [togglePlay, startSong]);

  // ---- "Armar un beat" ----
  /** The beats tried here (not saved: they're only for the strip over the steps). */
  const [tried, setTried] = useState<(BeatPick & { uid: string; placed: Placed; dropped?: boolean })[]>([]);
  /** Which of them is in the song now (undo may have brought an earlier one back). */
  const hereNow = (b: (typeof tried)[number]) => !!song && b.uid === song.uid && b.placed.patternId === song.currentPatternId;
  const triedAt = song ? tried.reduce((at, b, i) => (hereNow(b) && beatUntouched(song, b.placed) ? i : at), -1) : -1;
  const starter = tried[triedAt] ?? tried.filter((b) => hereNow(b) && !b.dropped).pop() ?? null;
  // Until you choose, the options open the first time you pick something, if they fit.
  const [optionsAuto, setOptionsAuto] = useState(false);
  useEffect(() => {
    if (selection && window.innerWidth >= ROOMY) setOptionsAuto(true);
  }, [selection]);
  const drumNames = () => Object.fromEntries(BUILTIN_DRUMS.map((d) => [d, t(`studio.drums.${d}`)])) as DrumNames;
  const allDrumNames = () => Object.fromEntries(ALL_DRUMS.map((d) => [d, t(`studio.drums.${d}`)])) as BeatNames["drums"];
  const beatNames = (s: Song): BeatNames => {
    const taken = new Set(s.patterns.map((p) => p.name));
    let n = s.patterns.length + 1;
    while (taken.has(t("studio.patternName", { n }))) n++;
    return {
      drums: allDrumNames(),
      pattern: t("studio.patternName", { n }),
    };
  };
  /** A beat in the pattern being edited (or a new one, if that has something of yours). */
  const makeBeatHere = (pick: BeatPick) => {
    if (!song) return;
    const from = song.currentPatternId;
    const beat = makeBeat(pick.style, pick.at);
    const last = starter;
    // One more instrument for a beat you already changed: yours stays, the new one joins.
    const joins = last && triedAt < 0 && last.placed.patternId === from && last.style === pick.style && nextRhythm(last.style, last.at).at === pick.at && nextRhythm(last.style, last.at).adds.length > 0;
    let placed: Placed | null = null;
    let to = "";
    let bpm = beat.bpm;
    let kept = false;
    update((s) => {
      const r = joins ? { ...addLayer(s, beat, beatNames(s), last.placed), kept: false } : placeBeatUnder(s, beat, beatNames(s), last?.placed ?? null);
      placed = r.placed;
      kept = r.kept;
      bpm = r.song.bpm;
      to = r.song.patterns.find((p) => p.id === r.placed.patternId)?.name ?? "";
      // The song keeps the style's name until you give it yours.
      const auto = (style: string) => t("beat.songTitle", { style: t(`beat.styles.${style}`) });
      return last && s.title === auto(last.style) ? { ...r.song, title: auto(pick.style) } : r.song;
    });
    if (!placed) return;
    const at: Placed = placed;
    setTried([...tried.slice(-50), { ...pick, uid: song.uid, placed: at }]);
    setSelection(null);
    setRollId(null);
    const moved = at.patternId !== from;
    // With other music in the song, the beat follows its tempo: said once per style, not on every variation.
    const follows = bpm !== beat.bpm && (moved || last?.style !== pick.style);
    const said = [
      moved && t(kept ? "beat.yoursJoined" : "beat.keptYours", { style: t(`beat.styles.${pick.style}`), mine: song.patterns.find((p) => p.id === from)?.name, name: to }),
      follows && t("beat.songTempo", { style: t(`beat.styles.${pick.style}`), bpm }),
    ].filter(Boolean);
    if (said.length) onInfo(said.join(" "));
    setPlayBeat(true);
  };
  /** A notice with "Deshacer", for as long as the song stays the way that step left it. */
  const undoNotice = useRef<{ song: Song | null; dismiss: () => void } | null>(null);
  const undoable = (text: string) => {
    undoNotice.current = { song: null, dismiss: onInfo(text, { label: t("toolbar.undo"), run: undo }) };
  };
  useEffect(() => {
    const n = undoNotice.current;
    if (!n) return;
    if (!n.song) n.song = song;
    else if (n.song !== song) {
      undoNotice.current = null;
      n.dismiss();
    }
  }, [song]);
  /** Take out what a sound plays in the pattern being edited. */
  const clearCh = (ch: Channel) => {
    const p = song?.patterns.find((x) => x.id === song.currentPatternId);
    if (!p || !(p.rows[ch.id]?.some((v) => v > 0) || p.notes[ch.id]?.length)) return;
    update((s) => clearRow(s, p.id, ch.id));
    undoable(t("mobile.cleared", { name: ch.name }));
  };
  const deleteClip = (id: string) => {
    const clip = song?.clips.find((c) => c.id === id);
    if (!song || !clip) return;
    const from = clip.kind === "pattern" ? song.patterns.find((p) => p.id === clip.patternId) : song.channels.find((c) => c.id === clip.channelId);
    update((s) => removeClip(s, id));
    setSelection((now) => (now?.kind === "clip" && now.id === id ? null : now));
    undoable(t("timeline.clipDeleted", { name: from?.name ?? "" }));
  };
  /** "Empezar de cero": the pattern being edited, empty. */
  const startOver = () => {
    if (!song) return;
    const [pid, from] = [song.currentPatternId, starter];
    if (engine.isPlaying() && !inRoom) engine.stop();
    update((s) => {
      const next = clearPattern(s, pid, !!from);
      return from && s.title === t("beat.songTitle", { style: t(`beat.styles.${from.style}`) }) ? { ...next, title: "" } : next;
    });
    setTried(tried.map((b) => (b.placed.patternId === pid ? { ...b, dropped: true } : b)));
    setSelection(null);
    setRollId(null);
    undoable(t("beat.cleared"));
  };
  /** From the notice: leave the beat (it stays in "Mis canciones") and open the song from before. */
  const backTo = async (id: string) => {
    try {
      await flush();
      const next = normalizeSong(await api.songsOpen(id));
      if (!next) throw t("songs.damaged");
      if (engine.isPlaying()) engine.stop();
      setSelection(null);
      setRollId(null);
      reset(next);
      onInfo(t("songs.opened", { name: next.title || t("songs.untitled") }));
    } catch (e) {
      onError(e);
    }
  };
  const startBeat = async (style: string | null) => {
    if (!song) return;
    const pick: BeatPick | null = style ? { style, at: firstRhythm(style) } : null;
    const used = song.patterns.some((p) => !patternEmpty(p)) || song.clips.some((c) => c.kind === "audio");
    // In a room everybody shares the song: the beat goes in it.
    if (!used || inRoom) return pick && makeBeatHere(pick);
    try {
      await flush();
      const had = await api.songsList();
      const blank = freshSong(drumNames(), t("studio.patternName", { n: 1 }), style ? t("beat.songTitle", { style: t(`beat.styles.${style}`) }) : freeTitle(t("songs.newTitle"), [song.title, ...had.map((x) => x.title)]), (n) => t("timeline.trackName", { n }));
      const r = pick && placeBeat(blank, makeBeat(pick.style, pick.at), beatNames(blank), null);
      const next = r?.song ?? blank;
      await api.songsNew(next);
      // An old song gets its id when it's put away: then it's the one that wasn't listed.
      const before = had.find((x) => x.open)?.id || (await api.songsList()).find((x) => !x.open && !had.some((y) => y.id === x.id))?.id;
      if (engine.isPlaying()) engine.stop();
      setSelection(null);
      setRollId(null);
      reset(next);
      setTried(pick && r ? [{ ...pick, uid: next.uid, placed: r.placed }] : []);
      onInfo(t(before ? "beat.songKeptShort" : "beat.songKept", { name: song.title || t("songs.untitled") }), before ? { label: t("beat.goBack"), run: () => void backTo(before) } : undefined);
      if (pick) setPlayBeat(true);
    } catch (e) {
      onError(e);
    }
  };
  const startBeatRef = useRef(startBeat);
  startBeatRef.current = startBeat;
  /** Play once the engine has the new song. */
  const [playBeat, setPlayBeat] = useState(false);
  useEffect(() => {
    if (!playBeat || !song) return;
    setPlayBeat(false);
    if (inRoom) room.requestTransport({ playing: true, mode: "pattern", patternId: song.currentPatternId, fromStep: 0 });
    else {
      setModeState("pattern");
      engine.setSong(song, "pattern");
      if (!engine.isPlaying()) engine.play(0).catch(onError);
    }
  }, [playBeat, song, engine, inRoom, room, onError]);
  const songName = song && song.patterns.some((p) => !patternEmpty(p)) ? song.title || t("songs.untitled") : null;
  useEffect(() => onSong?.(songName), [onSong, songName]);

  /**
   * Put a sample on the timeline as an audio clip (at the start marker, on the first
   * track that's free there). Reuses the sample's channel if it already has one.
   */
  const addToSong = async (sound: SoundRef, name: string) => {
    if (!song || (sound.kind !== "sample" && sound.kind !== "pack")) return;
    try {
      await engine.ensureSound(sound);
    } catch {
      /* status shows the error; place a 1-bar clip anyway */
    }
    const secs = engine.soundSeconds(sound);
    let channelId = "";
    let isNew = false;
    update((s) => {
      let next: Song = s;
      let ch = s.channels.find((c) =>
        sound.kind === "sample"
          ? c.sound.kind === "sample" && c.sound.sessionId === sound.sessionId && c.sound.sampleId === sound.sampleId
          : c.sound.kind === "pack" && c.sound.packId === sound.packId && c.sound.itemId === sound.itemId,
      );
      if (!ch) {
        // Placed on the timeline: it doesn't show up in a pattern.
        next = addChannel(s, sound, name, false);
        ch = next.channels[next.channels.length - 1];
        isNew = true;
      }
      channelId = ch.id;
      const length = secs ? stepsFor(ch, secs, s.bpm) : STEPS_PER_BAR;
      const free = next.tracks.find(
        (tr) => !next.clips.some((c) => c.trackId === tr.id && c.start < startStep + length && startStep < c.start + c.length),
      );
      const track = free ?? next.tracks[next.tracks.length - 1];
      setBrush({ kind: "audio", channelId: ch.id });
      return addClip(next, { kind: "audio", channelId: ch.id, trackId: track.id, start: startStep, length });
    });
    setMode("song");
    onInfo(t("timeline.added", { name }));
    if (isNew && channelId) analyze(sound).then((a) => applyAnalysis(channelId, a));
  };

  /** "Grabar voz". In a room everybody hears the room's clock, so takes are for outside. */
  const openVoice = () => {
    if (inRoom) return onError(t("voice.inRoom"));
    if (engine.isPlaying()) engine.stop();
    setVoiceOpen(true);
  };

  /** "Traer": audio files (stems) or one MIDI file; what was picked decides. */
  const bringIn = async () => {
    const picked = await open({
      multiple: true,
      directory: false,
      title: t("bring.pick"),
      filters: [{ name: t("bring.fileType"), extensions: [...BRING_AUDIO, ...BRING_MIDI] }],
    });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (!paths.length) return;
    const midis = paths.filter((p) => BRING_MIDI.includes(p.split(".").pop()!.toLowerCase()));
    if (!midis.length) {
      // The files are copied to this PC: friends in a room wouldn't have them.
      if (inRoom) return onError(t("bring.inRoom"));
      return setStemPaths([...paths].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    }
    if (paths.length > 1) return onError(t("bring.oneMidi"));
    try {
      const midi = readMidi(await api.midiFileRead(midis[0]));
      if (typeof midi === "string") return onError(t(`bring.midiError.${midi}`));
      const name = (midis[0].split(/[\\/]/).pop() ?? "MIDI").replace(/\.[^.]+$/, "");
      setMidiFile({ name, midi });
    } catch (e) {
      onError(e);
    }
  };

  const acceptStems = async (bpm: number) => {
    if (!stemPaths) return;
    setStemProgress(t("bring.copying"));
    try {
      const got = await api.stemsImport(stemPaths);
      setPacks(got.packs);
      const parts: AudioPart[] = [];
      const failed: string[] = [];
      // One at a time: decoding several long files at once needs a lot of memory.
      for (const [i, item] of got.items.entries()) {
        setStemProgress(t("bring.preparing", { n: i + 1, total: got.items.length }));
        const sound: SoundRef = { kind: "pack", packId: got.packId, itemId: item.id };
        await engine.ensureSound(sound);
        const seconds = engine.soundSeconds(sound);
        if (seconds) parts.push({ sound, name: item.name, seconds });
        else failed.push(item.name);
      }
      if (parts.length) {
        let first = "";
        update((s) => {
          const next = placeStems(s, parts, bpm);
          first = next.clips[s.clips.length].id;
          return next;
        });
        setSelection({ kind: "clip", id: first });
        setStartStep(0);
        setMode("song");
        onInfo(t("bring.stemsDone", { count: parts.length }));
      }
      if (failed.length) onError(t("bring.failed", { names: failed.join(", ") }));
    } catch (e) {
      onError(e);
    } finally {
      setStemProgress(null);
      setStemPaths(null);
    }
  };

  const acceptMidi = (useTempo: boolean) => {
    if (!midiFile) return;
    const { name, midi } = midiFile;
    const drums = allDrumNames();
    let first = "";
    update((s) => {
      const next = placeMidi(s, midi, { track: name, pattern: (n) => `${name} ${n}`, part: (n) => t("bring.part", { n }), drums }, useTempo);
      first = next.clips[s.clips.length].id;
      return next;
    });
    setSelection({ kind: "clip", id: first });
    setMidiFile(null);
    setRollId(null);
    setStartStep(0);
    setMode("song");
    onInfo(t("bring.midiDone", { name }));
  };

  /**
   * Turn "follow the song tempo" on/off for a sample channel, or change its tempo. Its
   * audio clips are resized to the sound's new length, so a 2-bar loop stays 2 bars.
   */
  const setWarp = (ch: Channel, on: boolean, bpm: number) => {
    const sound = ch.sound;
    const a = sound.kind === "sample" ? analyses[`${sound.sessionId}/${sound.sampleId}`] : undefined;
    const secs = a?.duration ?? engine.soundSeconds(sound);
    update((s) => {
      let next = updateChannel(s, ch.id, { warp: { on: on && bpm > 0, bpm } });
      const updated = next.channels.find((c) => c.id === ch.id)!;
      if (secs) {
        for (const c of next.clips) {
          if (c.kind === "audio" && c.channelId === ch.id) next = updateClip(next, c.id, { length: stepsFor(updated, secs, s.bpm) });
        }
      }
      return next;
    }, `warp-${ch.id}`);
  };

  // Keyboard (only while the studio is visible).
  useEffect(() => {
    if (!active || covered) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (mod && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
        e.preventDefault();
        if (e.key.toLowerCase() === "y" || e.shiftKey) redo();
        else undo();
      } else if (e.key === "Escape") {
        // Over the visuals, Esc only closes them: your sound stays chosen underneath.
        if (document.querySelector(".visuals")) return;
        setSelection(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selection?.kind === "clip") {
        e.preventDefault();
        deleteClip(selection.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, covered, togglePlay, undo, redo, selection, update]);

  // MIDI devices, assigned knobs and transport buttons.
  const midi = useMidi({
    update,
    onTransport: (cmd) => {
      if (covered) return;
      if (cmd === "record") {
        if (!rollId) onInfo(t("midi.recordNeedsRoll"));
        else setRecording((r) => !r);
        return;
      }
      if (cmd === "toggle" || (cmd === "play") !== engine.isPlaying()) togglePlay();
    },
    onLearned: (b) => song && onInfo(t("midi.learned", { name: targetLabel(t, song, b.target), cc: b.cc })),
  });

  const livePattern = song?.patterns.find((p) => p.id === song.currentPatternId) ?? song?.patterns[0];
  const live = useLiveInput({
    active: active && !covered,
    engine,
    // Pads play the sounds of the pattern you're on, in order.
    channels: song && livePattern ? patternChannels(song, livePattern) : [],
    pattern: livePattern,
    rollChannel: song?.channels.find((c) => c.id === rollId),
    recording,
    onControl: midi.handleControl,
    onRecord: (channelId, note) =>
      update((s) => {
        const withSteps = stepsToNotes(s, s.currentPatternId, channelId);
        const p = withSteps.patterns.find((x) => x.id === s.currentPatternId)!;
        return setNotes(withSteps, p.id, channelId, [...channelNotes(p, channelId), note]);
      }, `rec-${Date.now()}`),
  });

  if (!song) return <main className="studio" />;

  const pattern = song.patterns.find((p) => p.id === song.currentPatternId) ?? song.patterns[0];
  const playStep = head?.patterns[pattern.id] ?? null;
  const beatHere = !!starter && starter.uid === song.uid && starter.placed.patternId === pattern.id && !patternEmpty(pattern);
  const optionsOpen = layout.inspectorOpen ?? optionsAuto;
  const rollChannel = song.channels.find((c) => c.id === rollId);
  const songMode = effectiveMode(song, mode) === "song";
  const brush: Brush =
    brushSel &&
    (brushSel.kind === "pattern"
      ? song.patterns.some((p) => p.id === brushSel.patternId)
      : song.channels.some((c) => c.id === brushSel.channelId))
      ? brushSel
      : { kind: "pattern", patternId: pattern.id };
  const bar = head ? Math.floor(head.songStep / STEPS_PER_BAR) + 1 : 1;
  const beat = head ? Math.floor((head.songStep % STEPS_PER_BAR) / STEPS_PER_BEAT) + 1 : 1;

  /** Out of this pattern only; a sound that isn't in it (an audio-clip sound) goes everywhere. */
  const removeCh = async (ch: Channel) => {
    const here = pattern.channels.includes(ch.id);
    const msg = here
      ? t("studio.removeChannelConfirm", { name: ch.name, pattern: pattern.name })
      : t("studio.removeChannelAllConfirm", { name: ch.name });
    if (await ask(msg, { kind: "warning", title: t("app.title") })) {
      update((s) => (here ? removeChannelFrom(s, pattern.id, ch.id) : removeChannel(s, ch.id)));
      setSelection(null);
      if (rollId === ch.id) setRollId(null);
    }
  };
  const inPattern = patternChannels(song, pattern);
  /** The piano roll opens on the selected channel, or the first melodic one. */
  const openRoll = () => {
    const ch =
      selectedChannel ??
      inPattern.find((c) => channelNotes(pattern, c.id).length > 0) ??
      inPattern.find((c) => c.sound.kind !== "builtin") ??
      inPattern[0];
    if (!ch) return;
    setSelection({ kind: "channel", id: ch.id });
    setRollId(ch.id);
  };
  /** Append a pattern (the current one by default) at the end of the song (first track), and play the song. */
  const putInSong = (pid = pattern.id) => {
    const p = song.patterns.find((x) => x.id === pid);
    if (!p) return;
    let id = "";
    update((s) => {
      const track = s.tracks[0];
      const end = Math.max(0, ...s.clips.filter((c) => c.trackId === track.id).map((c) => c.start + c.length));
      id = `clip${s.nextId}`;
      return addClip(s, { kind: "pattern", patternId: p.id, trackId: track.id, start: end, length: p.steps });
    });
    setSelection({ kind: "clip", id });
    setMode("song");
    onInfo(t("studio.putInSongDone", { name: p.name }));
  };
  const editPattern = (pid: string) => {
    update((s) => ({ ...s, currentPatternId: pid }), undefined, { history: false });
    setRollId(null);
  };
  const selectedChannel = selection?.kind === "channel" ? song.channels.find((c) => c.id === selection.id) : undefined;
  const analysisFor = (ch: Channel) => (ch.sound.kind === "sample" ? analyses[`${ch.sound.sessionId}/${ch.sound.sampleId}`] : undefined);
  const detectRoot = (ch: Channel) =>
    analyze(ch.sound).then((a) => {
      if (a?.pitch) {
        update((s) => updateChannel(s, ch.id, { rootNote: a.pitch!.midi }));
        onInfo(t("roll.detected", { note: a.pitch.midi, confidence: Math.round(a.pitch.confidence * 100) }));
      } else onError(t("roll.noPitch"));
    });

  const deletePattern = async (pid = pattern.id) => {
    const p = song.patterns.find((x) => x.id === pid);
    if (!p || song.patterns.length <= 1) return;
    if (await ask(t("studio.deletePatternConfirm", { name: p.name }), { kind: "warning", title: t("app.title") }))
      update((s) => removePattern(s, p.id));
  };
  /** "Patrón N" with the first N not taken (after deleting some, numbers don't repeat). */
  const newPatternName = () => {
    const taken = new Set(song.patterns.map((p) => p.name));
    let n = song.patterns.length + 1;
    while (taken.has(t("studio.patternName", { n }))) n++;
    return t("studio.patternName", { n });
  };
  const newPattern = () => {
    update((s) => addPattern(s, newPatternName()));
    setRollId(null);
  };
  const duplicate = (pid: string) => {
    const p = song.patterns.find((x) => x.id === pid);
    if (p) update((s) => duplicatePattern(s, p.id, t("studio.copyName", { name: p.name })));
  };
  const sounding = new Set(head ? Object.keys(head.patterns) : []);

  const exportSong = async () => {
    const path = await save({
      title: t("studio.exportTitle"),
      defaultPath: `${t("studio.fileName")} ${song.bpm} BPM.wav`,
      filters: [{ name: "WAV", extensions: ["wav"] }],
    });
    if (!path) return;
    setExportBusy(t("studio.exporting"));
    try {
      const out = await engine.render(song, mode, { tail });
      const channels = Array.from({ length: out.numberOfChannels }, (_, i) => out.getChannelData(i));
      await api.exportSong(path, { sampleRate: out.sampleRate, channels }, exportSettings.format, exportSettings.channels);
      let peak = 0;
      for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
      // Integer WAV clips above 0 dBFS: tell the user instead of shipping a distorted file silently.
      if (peak > 1 && exportSettings.format !== "float32")
        onError(t("studio.exportClipped", { path, db: (20 * Math.log10(peak)).toFixed(1) }));
      else onInfo(t("studio.exportDone", { path }));
      setExportOpen(false);
    } catch (e) {
      onError(e);
    } finally {
      setExportBusy(null);
    }
  };

  const exportMidi = async () => {
    const path = await save({
      title: t("studio.exportMidiTitle"),
      defaultPath: `${t("studio.fileName")} ${song.bpm} BPM.mid`,
      filters: [{ name: "MIDI", extensions: ["mid"] }],
    });
    if (!path) return;
    try {
      await api.saveFile(path, songToMidi(song, mode, t("studio.fileName")));
      onInfo(t("studio.exportDone", { path }));
      setExportOpen(false);
    } catch (e) {
      onError(e);
    }
  };

  /** creditos.txt: who made the pack sounds this song uses. */
  const exportCredits = async () => {
    const path = await save({ title: t("credits.saveTitle"), defaultPath: t("credits.fileName"), filters: [{ name: "TXT", extensions: ["txt"] }] });
    if (!path) return;
    const text = creditsText(t("studio.fileName"), songCredits(song, packs), { heading: t("credits.heading"), by: t("credits.by"), license: t("credits.license") });
    try {
      await api.saveFile(path, new TextEncoder().encode(text));
      onInfo(t("studio.exportDone", { path }));
    } catch (e) {
      onError(e);
    }
  };

  /** One WAV per channel, all the same length, so they line up in any DAW. */
  const exportStems = async () => {
    const dir = await open({ directory: true, multiple: false, title: t("stems2.title") });
    if (typeof dir !== "string") return;
    const chans = engine.usedChannels(song, mode);
    if (!chans.length) return onError(t("stems2.nothing"));
    setExportBusy(t("stems2.progress", { n: 0, total: chans.length }));
    try {
      const seconds = engine.renderSeconds(song, mode, tail);
      const sep = dir.includes("\\") ? "\\" : "/";
      const used = new Set<string>();
      for (const [i, ch] of chans.entries()) {
        setExportBusy(t("stems2.progress", { n: i + 1, total: chans.length }));
        const out = await engine.render(song, mode, { tail, solo: ch.id, seconds });
        const channels = Array.from({ length: out.numberOfChannels }, (_, k) => out.getChannelData(k));
        const base = `${String(i + 1).padStart(2, "0")} ${safeName(ch.name)}`;
        let name = base;
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
        used.add(name.toLowerCase());
        await api.exportSong(`${dir}${sep}${name}.wav`, { sampleRate: out.sampleRate, channels }, exportSettings.format, exportSettings.channels);
      }
      // The notes too: the same folder opens in any DAW, with the parts still editable.
      await api.saveFile(`${dir}${sep}${safeName(song.title || t("studio.fileName"))} ${song.bpm} BPM.mid`, songToMidi({ ...song, channels: chans }, mode, song.title || t("studio.fileName")));
      onInfo(t("stems2.done", { n: chans.length, dir }));
      setExportOpen(false);
    } catch (e) {
      onError(e);
    } finally {
      setExportBusy(null);
    }
  };

  return (
    <div className="studio-wrap" data-dock="studio">
      <StudioSidebar
        patternCount={song.patterns.length}
        patterns={
          <PatternsPanel
            song={song}
            playing={sounding}
            marks={marks.patterns}
            onPick={editPattern}
            onNew={newPattern}
            onRename={(id, name) => update((s) => updatePattern(s, id, { name }))}
            onDuplicate={duplicate}
            onPutInSong={putInSong}
            onDelete={deletePattern}
          />
        }
        sounds={
      <LibraryPanel
        sessions={showMine ? own.sessions : library}
        onPreview={(s) =>
          (showMine && (s.kind === "sample" || s.kind === "pack") ? ownFile(s).then((path) => engine.previewFile(path)) : engine.preview(s)).catch(onError)
        }
        onAdd={showMine ? addOwn : addSound}
        onAddToSong={(s, name) => (showMine ? bringMine(s, name).then((there) => addToSong(there, name)).catch(onError) : void addToSong(s, name))}
        onRefresh={refreshLibrary}
        onRename={renameLibrarySample}
        onDelete={deleteLibrarySample}
        packs={showMine ? own.packs : packs}
        roomTab={guestLibrary ? roomTab : undefined}
        onRoomTab={setRoomTab}
        onImportFolder={importFolder}
        onGetMore={() => setPacksOpen(true)}
        onPackRename={renamePack}
        onPackDelete={deletePack}
        onPackItemRename={renamePackItem}
        onPackItemDelete={(pk, it) => deletePackItems(pk, [it.id], t("packs.items.deleteConfirm", { name: it.name, pack: pk.name }))}
        onPackClean={(pk) => setCleanPackId(pk.id)}
        roomName={guestLibrary ? jam.roomName : undefined}
      />
        }
      />
      {cleanPackId && packs.some((p) => p.id === cleanPackId) && (() => {
        const pk = packs.find((p) => p.id === cleanPackId)!;
        const used = new Set(song?.channels.filter((c) => usesPack(c, pk.id) && "itemId" in c.sound).map((c) => (c.sound as { itemId: string }).itemId));
        return (
          <PackCleanDialog
            pack={pk}
            used={used}
            onPreview={(s) => engine.preview(s).catch(onError)}
            onDelete={(ids) => deletePackItems(pk, ids, t("packs.items.deleteManyConfirm", { count: ids.length, pack: pk.name }))}
            onClose={() => setCleanPackId(null)}
          />
        );
      })()}
      {packsOpen && (
        <PacksDialog
          packs={packs}
          onPacks={setPacks}
          onImportFolder={importFolder}
          onDelete={deletePack}
          onPreview={(sound) => engine.preview(sound).catch(onError)}
          onError={onError}
          onClose={() => setPacksOpen(false)}
        />
      )}
      <div
        className={`studio-main ${layout.songAt === "top" ? "song-top" : ""}`}
        data-dock-item="main"
        data-dock="song"
        style={{ order: layout.columns.indexOf("main") }}
      >
        <JamBar
          onOpenDialog={() => setJamDialog(true)}
          onError={onError}
          onInfo={onInfo}
          onBrought={(packId, itemId, name) => {
            // The room's sounds changed: list them, then add the new one as a channel.
            refreshLibrary();
            addSound({ kind: "pack", packId, itemId }, name);
          }}
        />
        {jamDialog && <JamDialog onClose={() => setJamDialog(false)} onError={onError} />}
        {midiDialog && <MidiDialog song={song} midi={midi} onClose={() => setMidiDialog(false)} />}
        {voiceOpen && (
          <VoiceDialog
            song={song}
            engine={engine}
            startStep={startStep}
            update={update}
            onPacks={setPacks}
            onSaved={(id, at) => {
              setVoiceOpen(false);
              setSelection({ kind: "clip", id });
              setStartStep(at);
              setMode("song");
            }}
            onInfo={onInfo}
            onError={onError}
            onClose={closeVoice}
          />
        )}
        {stemPaths && (
          <StemsDialog paths={stemPaths} bpm={song.bpm} progress={stemProgress} onAccept={acceptStems} onClose={() => !stemProgress && setStemPaths(null)} />
        )}
        {midiFile && <MidiFileDialog name={midiFile.name} midi={midiFile.midi} onAccept={acceptMidi} onClose={() => setMidiFile(null)} />}
        {songsDialog && (
          <SongsDialog
            song={song}
            store={{ update, flush, reset }}
            inRoom={inRoom}
            onBeforeSwitch={() => {
              if (engine.isPlaying()) engine.stop();
              setSelection(null);
              setRollId(null);
              setTried([]);
            }}
            onInfo={onInfo}
            onError={onError}
            onClose={() => setSongsDialog(false)}
            onOneSound={
              onOneSound &&
              (() => {
                setSongsDialog(false);
                onOneSound();
              })
            }
          />
        )}
        {/* ---- transport ---- */}
        <div className="transport-bar" role="toolbar" aria-label={t("studio.transport")}>
          <SongButton title={song.title} onClick={() => setSongsDialog(true)} />
          <button className="play-btn primary" onClick={togglePlay} title={t("studio.playHint")} aria-pressed={playing}>
            <Icon name={playing ? "stop" : "play"} /> {playing ? t("studio.stop") : t("studio.play")}
          </button>
          <div className="screen" aria-label={t("studio.screen")}>
            <output className="screen-pos" title={t("studio.position")} aria-label={t("studio.position")}>
              <span>{bar}</span>
              <i>.</i>
              <span>{beat}</span>
            </output>
            <label className="screen-bpm" title={t("studio.bpmHint")}>
              <NumberField
                aria-label={t("studio.bpm")}
                value={song.bpm}
                min={20}
                max={300}
                step={0.1}
                onCommit={(bpm) => update((s) => ({ ...s, bpm }), "bpm")}
              />
              <span>{t("studio.bpm")}</span>
            </label>
          </div>
          <span className="seg" role="group" aria-label={t("studio.modeHint")} title={t("studio.modeHint")}>
            <button className={`toggle ${mode === "pattern" ? "active" : ""}`} aria-pressed={mode === "pattern"} onClick={() => setMode("pattern")}>
              {t("studio.modePattern")}
            </button>
            <button className={`toggle ${mode === "song" ? "active" : ""}`} aria-pressed={mode === "song"} onClick={() => setMode("song")}>
              {t("studio.modeSong")}
            </button>
          </span>
          <span className="undo-pair">
            <IconButton icon="undo" label={`${t("studio.undo")} (Ctrl+Z)`} onClick={undo} disabled={!canUndo} />
            <IconButton icon="redo" label={`${t("studio.redo")} (Ctrl+Y)`} onClick={redo} disabled={!canRedo} />
          </span>
          <TransportMore
            swing={song.swing}
            onSwing={(swing) => update((s) => ({ ...s, swing }), "swing")}
            metronome={metronome}
            onMetronome={() => setMetronome((m) => !m)}
            midi={midi}
            onMidi={() => setMidiDialog(true)}
          />
        </div>

        {/* ---- editor: steps or piano roll of the current pattern ---- */}
        <section className="pane editor-pane" data-dock-item="editor" data-title={`${pattern.name} - ${rollChannel ? rollChannel.name : t("studio.viewSteps")}`} aria-label={t("studio.editor")}>
          <header className="pane-head">
            <div className="pattern-current">
              <Picker
                label={t("studio.patternSelectHint")}
                title={t("studio.patternEditing")}
                value={pattern.id}
                columns={1}
                groups={[{ options: song.patterns.map((p) => ({ value: p.id, label: p.name, color: patternColor(p.id) })) }]}
                onPick={editPattern}
              />
              {sounding.has(pattern.id) && <i className="pat-playing" title={t("studio.patternPlaying")} />}
            </div>
            <IconButton icon="plus" label={t("studio.newPatternLabel")} onClick={newPattern} />
            {inRoom && jam.transport.mode === "pattern" && jam.transport.patternId && jam.transport.patternId !== pattern.id && (
              <button className="primary" onClick={playThisPattern} title={t("jam.playThisHint")}>
                <Icon name="play" /> {t("jam.playThis")}
              </button>
            )}
            <span className="tb-field">
              {t("studio.length")}
              <Segmented
                label={t("studio.length")}
                value={pattern.steps / STEPS_PER_BAR}
                options={BAR_OPTIONS.map((n) => ({ value: n, label: String(n), hint: t("studio.bars", { count: n }) }))}
                onChange={(n) => update((s) => setPatternLength(s, pattern.id, n * STEPS_PER_BAR))}
              />
              <span className="muted small wide-only">{t("studio.barsWord", { count: pattern.steps / STEPS_PER_BAR })}</span>
            </span>
            <IconButton
              className="wide-only"
              icon="copy"
              label={t("studio.duplicateLabel", { name: pattern.name })}
              onClick={() => duplicate(pattern.id)}
            />
            <IconButton className="wide-only" icon="trash" tone="danger" label={t("studio.deletePattern")} onClick={() => deletePattern()} disabled={song.patterns.length <= 1} />
            <button className="put-in-song" onClick={() => putInSong()} title={t("studio.putInSongHint")}>
              <Icon name="toSong" /> {t("studio.putInSong")}
            </button>
            <div className="spacer" />
            {hurt?.accident && (
              <button className="mend-btn" onClick={() => breakIt(null)}>
                <Icon name="undo" /> <span>{t("accident.back", { name: hurt.name })}</span>
              </button>
            )}
            {edition === "exe" && (
              <button className="accident-btn" onClick={() => breakIt(nextAccident(hurt?.accident))} disabled={!hurt} title={t("accident.hint", { name: hurt?.name ?? "" })}>
                <Icon name="warning" /> {t("accident.button")}
              </button>
            )}
            <div className="seg view-switch" role="group" aria-label={t("studio.view")}>
              <button className={`toggle ${!rollChannel ? "active" : ""}`} aria-pressed={!rollChannel} onClick={() => setRollId(null)}>
                <Icon name="steps" /> {t("studio.viewSteps")}
              </button>
              <button
                className={`toggle ${rollChannel ? "active" : ""}`}
                aria-pressed={!!rollChannel}
                title={rollChannel ? undefined : t("studio.rollHint")}
                onClick={openRoll}
              >
                <Icon name="piano" /> {t("studio.viewRoll")}{rollChannel && <span className="roll-of">: {rollChannel.name}</span>}
              </button>
            </div>
          </header>
          {!rollChannel && (
            <BeatBar
              now={beatHere ? { style: starter!.style, at: starter!.at } : null}
              empty={patternEmpty(pattern)}
              onStyle={(style) => makeBeatHere({ style, at: firstRhythm(style) })}
              onRhythm={(at) => makeBeatHere({ style: starter!.style, at })}
              onNext={() => makeBeatHere({ style: starter!.style, at: nextRhythm(starter!.style, starter!.at).at })}
              onClear={startOver}
            />
          )}
          <div className="pane-body">
            {rollChannel ? (
              <PianoRoll
                key={rollChannel.id}
                active={active}
                song={song}
                pattern={pattern}
                channel={rollChannel}
                playStep={playStep}
                update={update}
                onPreviewNote={(midi) => engine.previewNote(rollChannel, midi).catch(onError)}
                onPreviewBend={(midi, seconds, bend) => engine.previewNote(rollChannel, midi, seconds, bend).catch(onError)}
                recording={recording}
                onToggleRecord={() => setRecording((r) => !r)}
                onReplaced={undoable}
                kbOctave={live.octave}
                pressed={live.pressed}
              />
            ) : (
              <StepGrid
                active={active}
                song={song}
                pattern={pattern}
                playStep={playStep}
                update={update}
                status={(ch) => engine.channelStatus(ch)}
                onClear={clearCh}
                onRemove={(ch) => void removeCh(ch)}
                marks={marks.channels}
                hushed={hushed}
                selectedId={selectedChannel?.id ?? null}
                onSelect={(ch) => {
                  setSelection({ kind: "channel", id: ch.id });
                  if (!engine.isPlaying()) engine.previewNote(ch, ch.rootNote).catch(onError);
                }}
                onOpenRoll={(ch) => {
                  setSelection({ kind: "channel", id: ch.id });
                  setRollId(ch.id);
                }}
              />
            )}
          </div>
        </section>

        <Splitter panel="song" side={layout.songAt} label={t("studio.splitter")} />

        {/* ---- song ---- */}
        <section className="pane song-pane" data-dock-item="song" data-title={t("timeline.title")} style={{ height: layout.song === DEFAULT_LAYOUT.song ? `min(${layout.song}px, 28vh)` : layout.song }} aria-label={t("timeline.title")}>
          <Timeline
            grip={<Grip compact label={t("layout.moveSong")} />}
            song={song}
            playStep={songMode && head ? head.songStep : null}
            playRepeat={songMode ? (head?.repeat ?? null) : null}
            startStep={startStep}
            setStartStep={(st) => {
              setStartStep(st);
              setMode("song");
            }}
            update={update}
            brush={brush}
            setBrush={setBrush}
            soundSeconds={(id) => {
              const ch = song.channels.find((c) => c.id === id);
              return ch ? engine.soundSeconds(ch.sound) : null;
            }}
            onEditPattern={editPattern}
            selectedClipId={selection?.kind === "clip" ? selection.id : null}
            onSelectClip={(id) => setSelection(id ? { kind: "clip", id } : null)}
            onRemoveClip={deleteClip}
            onVoice={openVoice}
            onBring={bringIn}
          />
        </section>
      </div>

      <div
        className={`col col-inspector ${optionsOpen ? "" : "closed"} on-${sideOf(layout, "inspector")}`}
        data-dock-item="inspector"
        style={{ order: layout.columns.indexOf("inspector"), width: optionsOpen ? layout.inspector : undefined }}
      >
        {optionsOpen ? (
          <>
        <Splitter panel="inspector" side={sideOf(layout, "inspector")} label={t("studio.splitterInspector")} />
        <div className="insp-top">
          <Grip label={t("layout.moveInspector")} />
          <button className="grip insp-hide" onClick={() => setLayout({ ...layout, inspectorOpen: false })}>
            <Icon name="panel" size={14} /> {t("studio.side.hide")}
          </button>
        </div>
        <Inspector
          song={song}
          selection={selection}
          update={update}
          onError={onError}
          onDeselect={() => setSelection(null)}
          onOpenMidi={() => setMidiDialog(true)}
          channel={{
            status: (ch) => engine.channelStatus(ch),
            analysisFor,
            analyser: (id, scope) => engine.analyser(id, scope),
            onAnalyze: () => {
              if (selectedChannel) analyze(selectedChannel.sound);
            },
            onWarp: (on, bpm) => {
              if (selectedChannel) setWarp(selectedChannel, on, bpm);
            },
            onUseTempo: (bpm) => update((s) => ({ ...s, bpm: Math.round(bpm * 10) / 10 })),
            onPreview: () => {
              if (selectedChannel) engine.previewNote(selectedChannel, selectedChannel.rootNote).catch(onError);
            },
            onOpenRoll: () => {
              if (selectedChannel) setRollId(selectedChannel.id);
            },
            onDetectRoot: selectedChannel?.sound.kind === "sample" ? () => detectRoot(selectedChannel) : undefined,
            onClearPattern: () => {
              if (selectedChannel) clearCh(selectedChannel);
            },
            onRemove: () => {
              if (selectedChannel) removeCh(selectedChannel);
            },
          }}
          clip={{
            onEditPattern: editPattern,
            onRemove: () => {
              if (selection?.kind === "clip") deleteClip(selection.id);
            },
          }}
        />
          </>
        ) : (
          <button className="activity-btn insp-strip" onClick={() => setLayout({ ...layout, inspectorOpen: true })}>
            <Icon name="sliders" size={20} />
            <span>{t("settings.layoutInspector")}</span>
          </button>
        )}
      </div>

      {exportOpen && (
        <ExportDialog
          songMode={songMode}
          settings={exportSettings}
          setSettings={setExportSettings}
          tail={tail}
          setTail={setTail}
          busy={exportBusy}
          onWav={exportSong}
          onStems={exportStems}
          onMidi={exportMidi}
          credits={songCredits(song, packs)}
          onCredits={exportCredits}
          onClose={() => !exportBusy && setExportOpen(false)}
        />
      )}
    </div>
  );
});
