// Dev-only fake core: open the desktop UI in a plain browser with
// `npm run dev` + `?mock=1`, or the phone UI with `?mock=phone&t=x`. Answers the Tauri
// commands with sample data and keeps the song in memory, so screens can be reviewed and
// screenshotted without the real app. Vite drops all of this from production builds
// (import.meta.env.DEV is false there). Must be imported before remote/shim.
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

// A downloaded pack, to review the library and "Elegir sonidos para borrar".
const kit = ["Bombo seco", "Bombo 808 largo", "Caja con aro", "Palmas dobles", "Hi-hat cerrado", "Hi-hat abierto", "Shaker", "Pandereta", "Tom grave", "Crash"];
let packs = [
  {
    version: 1, id: "bateria-acustica", name: "Batería acústica", author: "Ana", license: "CC0-1.0", origin: "catalog", installedAt: "", plan: 2, dir: "C:/packs/bateria-acustica",
    items: kit.map((name, i) => ({ id: `k${i}`, name, kind: "oneshot", file: `k${i}.wav`, category: "drums" })),
  },
];

// ---- Mix: three fake tracks whose "files" are synthetic beats (WAV blobs), so the decks
// really play in a headless browser. Tempo/offset match what mix_analyze reports.
const MIX_TRACKS: Record<string, { bpm: number; offset: number; secs: number; root: number; key: { tonic: number; minor: boolean } }> = {
  "C:/Musica/Atardecer.mp3": { bpm: 122, offset: 0.3, secs: 40, root: 110, key: { tonic: 9, minor: true } },
  "C:/Musica/Ruta 40.mp3": { bpm: 124, offset: 0.1, secs: 40, root: 130.8, key: { tonic: 0, minor: false } },
  "C:/Musica/Noche larga.flac": { bpm: 128, offset: 0.6, secs: 40, root: 92.5, key: { tonic: 6, minor: false } },
};
let mix: unknown = {
  version: 1,
  bpm: null,
  tracks: Object.entries(MIX_TRACKS).map(([path], i) => ({ id: `t${i + 1}`, path, name: path.split("/").pop()!.replace(/\.[^.]+$/, ""), analyzed: false })),
  transitions: {},
  pads: [{ kind: "file", path: "C:/Musica/Atardecer.mp3", name: "Bocina" }, null, null, null, null, null, null, null],
  nextId: 4,
};
const wavUrls = new Map<string, string>();
function beatWav(path: string, factor: number): string {
  const key = `${path}@${factor.toFixed(4)}`;
  const hit = wavUrls.get(key);
  if (hit) return hit;
  const t = MIX_TRACKS[path] ?? { bpm: 120, offset: 0, secs: 20, root: 110, key: null };
  const sr = 22050;
  const n = Math.floor(t.secs * factor * sr);
  const beat = (60 / t.bpm) * factor;
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const s = i / sr;
    const k = (s - t.offset * factor) / beat;
    const inBeat = ((k % 1) + 1) % 1;
    const tb = inBeat * beat;
    const down = Math.floor(k) % 4 === 0;
    let v = 0.12 * Math.sin(2 * Math.PI * t.root * s) + 0.06 * Math.sin(2 * Math.PI * t.root * 1.5 * s);
    if (k >= 0) v += Math.sin(2 * Math.PI * 55 * tb) * Math.exp(-tb / (down ? 0.12 : 0.05)) * (down ? 0.8 : 0.4);
    data[i] = Math.max(-1, Math.min(1, v)) * 32767;
  }
  const head = new DataView(new ArrayBuffer(44));
  const str = (o: number, s: string) => [...s].forEach((c, j) => head.setUint8(o + j, c.charCodeAt(0)));
  str(0, "RIFF"); head.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
  head.setUint32(24, sr, true); head.setUint32(28, sr * 2, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true);
  str(36, "data"); head.setUint32(40, n * 2, true);
  const url = URL.createObjectURL(new Blob([head.buffer, data.buffer], { type: "audio/wav" }));
  wavUrls.set(key, url);
  return url;
}

function answer(cmd: string, args: Record<string, unknown>): unknown {
  switch (cmd) {
    case "mix_load":
      return mix;
    case "mix_save":
      mix = args.mix;
      return null;
    case "mix_analyze": {
      const t = MIX_TRACKS[args.path as string];
      return t
        ? { duration: t.secs, bpm: t.bpm, bpmAlternative: t.bpm / 2, bpmConfidence: 0.8, beatOffset: t.offset, grid: true, key: t.key, loudnessDb: -10 }
        : { duration: 20, bpm: null, bpmAlternative: null, bpmConfidence: 0, beatOffset: 0, grid: false, key: null, loudnessDb: -12 };
    }
    case "mix_prepare":
      return beatWav(args.path as string, args.factor as number);
    case "mix_rec_begin":
      return "C:/Música/Sampler Lab/Mix prueba.wav";
    case "mix_rec_chunk":
      return null;
    case "mix_rec_end":
      return "C:/Música/Sampler Lab/Mix prueba.wav";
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
    case "pack_delete_items": {
      const ids = new Set(args.items as string[]);
      packs = packs.map((p) => (p.id === args.id ? { ...p, items: p.items.filter((i) => !ids.has(i.id)) } : p)).filter((p) => p.items.length);
      return packs;
    }
    case "list_recordings":
      return [{ path: "C:/Música/rec1.wav", name: "Radio 21-11", seconds: 95, modified: Date.now() / 1000 }];
    case "recording_status":
      return { recording: false, seconds: 0, dir: "C:/Música/Sampler Lab" };
    case "engine_status":
      return { state: "notInstalled", info: null, variant: null };
    case "engine_hardware":
      return { gpu: null, driver: null, recommended: "cpu" };
    case "midi_sync":
      return [{ name: "Arturia KeyLab Essential 61 MIDI In", connected: true, error: null }];
    case "songs_list":
      return [
        { id: (song as { uid?: string } | null)?.uid ?? "", title: (song as { title?: string } | null)?.title ?? "", modified: Date.now(), open: true },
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
    if (!m) return real(input, init);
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
    transformCallback: () => ++cb,
    unregisterCallback: () => {},
    convertFileSrc: (path) => path,
    invoke: async (cmd, args) => {
      if (cmd.startsWith("plugin:")) return cmd.endsWith("|listen") ? ++cb : null;
      return answer(cmd, (args ?? {}) as Record<string, unknown>);
    },
  };
}

export {};
