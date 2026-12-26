// What to call the sound in giant letters. "Recording 2026-12-26 10.30.05" or
// "audio_final_03 (1)" say nothing: without a real word, it is just "Your sound".
// Pure; tested in niceName.test.ts.
const FILLER = new Set(
  "audio file sound sample samples recording grabacion grabación rec record untitled new nuevo final copy copia mix master export bounce track pista clip video whatsapp ptt voice note memo screen wav mp3 aiff aif flac ogg m4a bpm the and with y de la el los las".split(" "),
);
const MAX = 16;

export function niceName(raw: string, fallback: string): string {
  const words = raw
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length > 1 && !/\p{N}/u.test(w) && !FILLER.has(w.toLowerCase()));
  let out = "";
  for (const w of words.slice(0, 3)) {
    if (out && out.length + 1 + w.length > MAX) break;
    out += (out && " ") + w;
  }
  return out.slice(0, MAX) || fallback;
}
