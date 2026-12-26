// The gift build: with SAMPLER_LAB_GIFT=1 when the app is built, the letter in
// app/gift/letter.txt comes inside it (read_me.txt on the first screen and in Ajustes) and
// the app opens in the .exe edition. vite.config.ts puts the text here; the file is ignored
// by git, and without the flag nothing of it reaches the build, even if the file is there.
declare const __LETTER__: string | null;

export const LETTER: string | null = __LETTER__;
export const isGift = LETTER !== null;
