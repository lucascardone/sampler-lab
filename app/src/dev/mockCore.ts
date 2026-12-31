// Dev-only fake core: open the desktop UI in a plain browser with
// `npm run dev` + `?mock=1`, or the phone UI with `?mock=phone&t=x`. Answers the Tauri
// commands with sample data and keeps the song in memory, so screens can be reviewed and
// screenshotted without the real app. Vite drops all of this from production builds
// (import.meta.env.DEV is false there). Must be imported before remote/shim.
import { songToMidi } from "../features/studio/smf";
import { addChannel, newSong, setNotes, setStep, type Song } from "../features/studio/song";

const mode = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("mock") : null;

function demoSong(): Song {
  let s = newSong({ kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Hi-hat abierto", rim: "Aro" });
  const p = s.currentPatternId;
  for (const i of [0, 4, 8, 12]) s = setStep(s, p, s.channels[0].id, i, 1);
  for (const i of [4, 12]) s = setStep(s, p, s.channels[1].id, i, 0.9);
  for (let i = 0; i < 16; i += 2) s = setStep(s, p, s.channels[3].id, i, i % 4 ? 0.5 : 0.8);
  s = addChannel(s, { kind: "synth", preset: "pad" }, "Pad");
  const pad = s.channels[s.channels.length - 1].id;
  // Am7 → Fmaj7 → Cmaj7 with every voice sliding into the next chord.
  const chords = [
    [57, 60, 64, 67],
    [57, 60, 64, 65],
    [55, 60, 64, 67],
  ];
  const notes = chords.flatMap((c, k) =>
    c.map((pitch) => ({ start: [0, 6, 11][k], length: [6, 5, 5][k], pitch, velocity: 0.8, ...(k ? { glide: 2 } : {}) })),
  );
  s = setNotes(s, p, pad, notes);
  s = addChannel(s, { kind: "synth", preset: "lead" }, "Lead");
  return s;
}

const session = {
  id: "demo",
  sources: [
    { id: "src1", name: "Grabación del sábado.wav", kind: "file", path: "C:/demo.wav", previewPath: "C:/demo.wav", duration: 42, sampleRate: 44100, channels: 2 },
  ],
  samples: [
    { id: "s1", name: "Riff de guitarra", sourceId: "src1", start: 2, end: 6.5, sampleRate: 44100, effects: [], canUndo: false, canRedo: false },
    { id: "s2", name: "Voz", sourceId: "src1", start: 10, end: 14, sampleRate: 44100, effects: [], canUndo: false, canRedo: false },
  ],
};

let song: unknown = null;
/** Songs left behind by "nueva canción", to open them again. */
const shelf = new Map<string, unknown>();
const uidOf = (s: unknown): string => (s as { uid?: string } | null)?.uid || "s1";

// A downloaded pack, to review the library and "Elegir sonidos para borrar".
const kit = ["Bombo seco", "Bombo 808 largo", "Caja con aro", "Palmas dobles", "Hi-hat cerrado", "Hi-hat abierto", "Shaker", "Pandereta", "Tom grave", "Crash"];
let packs = [
  {
    version: 1, id: "bateria-acustica", name: "Batería acústica", author: "Ana", license: "CC0-1.0", origin: "catalog", installedAt: "", plan: 2, dir: "C:/packs/bateria-acustica",
    items: kit.map((name, i) => ({ id: `k${i}`, name, kind: "oneshot", file: `k${i}.wav`, category: "drums" })),
  },
];

/** Who listens to the core's events, by the id `listen` gave them. */
const callbacks = new Map<number, (e: unknown) => void>();
const listeners = new Map<number, { event: string; handler: number }>();
const emit = (event: string, payload: unknown) =>
  listeners.forEach((l, id) => l.event === event && callbacks.get(l.handler)?.({ event, id, payload }));

/** When the recording started, if there is one. */
let recordingSince: number | null = null;
const recordingStatus = () => ({
  recording: recordingSince !== null,
  seconds: recordingSince === null ? 0 : (Date.now() - recordingSince) / 1000,
  dir: "C:/Música/Sampler Lab",
});

/** Sound files that only exist here: path → playable URL (see convertFileSrc below). */
const files = new Map<string, string>();

/** A 16-bit mono WAV, as a URL. */
function wavUrl(samples: ArrayLike<number>, rate: number): string {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, t: string) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return URL.createObjectURL(new Blob([v.buffer]));
}

/** Put sounds in a pack of the fake core, like bring_in.rs does. */
function bring(packId: string, name: string, sounds: { name: string; samples: ArrayLike<number>; rate: number }[]) {
  const dir = `C:/packs/${packId}`;
  let pack = packs.find((p) => p.id === packId);
  if (!pack) packs = [...packs, (pack = { version: 1, id: packId, name, author: "", license: "own", origin: "folder", installedAt: "", plan: 2, dir, items: [] })];
  const items = sounds.map((s, i) => {
    const id = `b${pack.items.length + i}`;
    files.set(`${dir}/${id}.wav`, wavUrl(s.samples, s.rate));
    return { id, name: s.name, kind: "oneshot", file: `${id}.wav`, category: "vocals" };
  });
  pack.items = [...pack.items, ...items];
  packs = [...packs];
  return { packs, packId, items };
}

function answer(cmd: string, args: Record<string, unknown>): unknown {
  switch (cmd) {
    case "song_load":
      return song ?? (song = demoSong());
    case "song_save":
      song = args.song;
      return null;
    case "song_stamp":
      return 1;
    case "last_session":
      return { name: "Grabación del sábado", samples: 2 };
    case "restore_session":
    case "open_audio":
      return session;
    case "library_list":
      return [{ id: "demo", name: "Grabación del sábado", modified: Date.now() / 1000, samples: [{ id: "s1", name: "Riff de guitarra", isStem: false }, { id: "s2", name: "Voz", isStem: true }] }];
    case "packs_list":
      return packs;
    case "stems_import": {
      const paths = args.paths as string[];
      const tone = (hz: number) => Float32Array.from({ length: 8000 * 20 }, (_, i) => 0.2 * Math.sin((i * hz * 2 * Math.PI) / 8000));
      return bring("mi-tema", "Mi tema", paths.map((p, i) => ({ name: p.split("/").pop()!.replace(/\.[^.]+$/, ""), samples: tone(110 * (i + 1)), rate: 8000 })));
    }
    case "midi_file_read":
      return songToMidi(demoSong(), "song").buffer;
    case "voice_save": {
      // Raw payload: u32 length, JSON, f32 samples.
      const raw = args as unknown as Uint8Array;
      const len = new DataView(raw.buffer).getUint32(0, true);
      const meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + len))) as { path: string; sampleRate: number };
      return bring("app_voces", "Voces grabadas", [{ name: meta.path, samples: new Float32Array(raw.slice(4 + len).buffer), rate: meta.sampleRate }]);
    }
    // As a room guest: the "host" has the same packs, but a library of its own.
    case "jam_guest_call":
      return args.cmd === "library_list" ? [{ id: "host", name: "Cosas de Ana", modified: 0, samples: [{ id: "h1", name: "Coro de Ana", isStem: false }] }] : answer(String(args.cmd), {});
    case "jam_guest_fetch":
      return args.path;
    case "library_sample_audio":
      files.set("C:/cache/s.wav", wavUrl(Float32Array.from({ length: 8000 }, (_, i) => 0.3 * Math.sin(i / 5)), 8000));
      return { path: "C:/cache/s.wav", name: "x" };
    case "jam_guest_upload": {
      const { packId, items } = bring("sala", "Sonidos de la sala", [{ name: String(args.name ?? "Archivo"), samples: Float32Array.from({ length: 8000 }, (_, i) => 0.3 * Math.sin(i / 5)), rate: 8000 }]);
      return { packId, itemId: items[0].id };
    }
    case "phone_audio_save": {
      const raw = args as unknown as Uint8Array;
      const len = new DataView(raw.buffer).getUint32(0, true);
      const meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + len))) as { path: string; sampleRate: number };
      return bring("app_celu", "Audios del celu", [{ name: meta.path, samples: new Float32Array(raw.slice(4 + len).buffer), rate: meta.sampleRate }]);
    }
    case "pack_delete_items": {
      const ids = new Set(args.items as string[]);
      packs = packs.map((p) => (p.id === args.id ? { ...p, items: p.items.filter((i) => !ids.has(i.id)) } : p)).filter((p) => p.items.length);
      return packs;
    }
    case "list_recordings":
      return [{ path: "C:/Música/rec1.wav", name: "Radio 21-11", seconds: 95, modified: Date.now() / 1000 }];
    case "recording_status":
    case "set_recordings_dir":
      return recordingStatus();
    case "start_recording":
      recordingSince ??= Date.now();
      emit("recording-state", recordingStatus());
      return recordingStatus();
    case "stop_recording": {
      if (recordingSince === null) return null;
      const saved = { path: "C:/Música/rec1.wav", seconds: recordingStatus().seconds, silent: false };
      recordingSince = null;
      emit("recording-state", recordingStatus());
      emit("recording-saved", saved);
      return saved;
    }
    case "engine_status":
      return { state: "notInstalled", info: null, variant: null };
    case "engine_hardware":
      return { gpu: null, driver: null, recommended: "cpu" };
    case "midi_sync":
      return [{ name: "Arturia KeyLab Essential 61 MIDI In", connected: true, error: null }];
    case "songs_new":
      shelf.set(uidOf(song), song);
      song = args.song as Song;
      return null;
    case "songs_open": {
      const back = shelf.get(String(args.id));
      if (back) {
        shelf.set(uidOf(song), song);
        song = back;
      }
      return back ?? null;
    }
    case "songs_list":
      return [
        { id: uidOf(song), title: (song as { title?: string } | null)?.title ?? "", modified: Date.now(), open: true },
        ...[...shelf].filter(([id]) => id !== uidOf(song)).map(([id, s]) => ({ id, title: (s as Song).title ?? "", modified: Date.now(), open: false })),
        { id: "s2", title: "Tema para el cumple", modified: Date.now() - 86400000, open: false },
        { id: "s3", title: "", modified: Date.now() - 5 * 86400000, open: false },
      ];
    case "fx_presets_load":
      return [];
    case "remote_status":
    case "jam_host_status":
    case "song_recovery_note":
      return null;
    case "remote_start":
      return { url: "http://192.168.0.10:7777/?t=demo", qrSvg: "", port: 7777, onNetwork: true, needsBuild: false };
    case "jam_default_name":
      return "Lucas";
    case "jam_scan":
      return [];
    case "recording_usage":
      return 0;
    default:
      return null;
  }
}

if (mode === "phone") {
  // The phone talks HTTP to the PC: answer those requests here.
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const m = url.match(/\/api\/invoke\/([a-z_]+)/);
    const file = url.includes("/api/file") ? files.get(new URL(url, window.location.href).searchParams.get("path") ?? "") : undefined;
    if (file) return real(file);
    if (!m) return real(input, init);
    if (init?.body instanceof Uint8Array)
      return new Response(JSON.stringify({ ok: answer(m[1], init.body as unknown as Record<string, unknown>) }), { headers: { "content-type": "application/json" } });
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(String(init?.body ?? "{}"));
    } catch {
      /* raw body */
    }
    return new Response(JSON.stringify({ ok: answer(m[1], args) }), { headers: { "content-type": "application/json" } });
  };
} else if (mode) {
  let cb = 0;
  (window as unknown as { __TAURI_EVENT_PLUGIN_INTERNALS__: unknown }).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback: (f) => {
      callbacks.set(++cb, f as (e: unknown) => void);
      return cb;
    },
    unregisterCallback: () => {},
    convertFileSrc: (path) => files.get(path) ?? path,
    invoke: async (cmd, args) => {
      if (cmd === "plugin:app|version") return "0.5.0";
      // What the file dialog "picks": set window.__pick from the console to change it.
      if (cmd === "plugin:dialog|open") return (window as { __pick?: string[] }).__pick ?? ["C:/temas/01 Batería.wav", "C:/temas/02 Bajo.wav", "C:/temas/03 Voz.wav"];
      if (cmd === "plugin:event|listen") {
        listeners.set(++cb, args as { event: string; handler: number });
        return cb;
      }
      if (cmd === "plugin:event|unlisten") listeners.delete((args as { eventId: number }).eventId);
      if (cmd.startsWith("plugin:")) return null;
      return answer(cmd, (args ?? {}) as Record<string, unknown>);
    },
  };
}

export {};
