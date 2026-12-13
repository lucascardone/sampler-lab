// Decimal numbers as the UI shows them: "1,5" in Spanish, "1.5" in English. Kept apart from
// i18n (which sets it on every language change) so pure modules and their tests stay light;
// the default is Spanish, the app's first language.

let comma = true;

/** Called by i18n when the language changes. */
export function setDecimalComma(on: boolean) {
  comma = on;
}

/** Puts the language's decimal mark in an already formatted number ("1.5" → "1,5"). */
export const decimalMark = (s: string) => (comma ? s.replace(".", ",") : s);

/** `n` with `digits` decimals, in the language's style. */
export const decimal = (n: number, digits = 1) => decimalMark(n.toFixed(digits));
