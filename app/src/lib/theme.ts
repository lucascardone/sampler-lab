// "Color de la app": the accent colour (orange by default) is the user's to pick.
// Kept on this PC (localStorage), applied to the three accent tokens of App.css before
// the first paint (main.tsx). Pure helpers + a tiny apply/load/save; tested in theme.test.ts.

export const DEFAULT_ACCENT = "#ffb547";
const KEY = "sampler-lab.accent";

/** Ready-made colours (Spanish names come from i18n `settings.colors.<id>`). */
export const ACCENTS = [
  { id: "orange", hex: DEFAULT_ACCENT },
  { id: "yellow", hex: "#f5d547" },
  { id: "green", hex: "#6fd38a" },
  { id: "teal", hex: "#3fd0c9" },
  { id: "blue", hex: "#6aa8ff" },
  { id: "violet", hex: "#a98bff" },
  { id: "pink", hex: "#ff7ab6" },
  { id: "red", hex: "#ff6b5e" },
] as const;

/** "#abc" / "#aabbcc" (any case) → "#aabbcc"; null if it isn't a colour. */
export function parseHex(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance, 0 (black) .. 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Dark background of the app (App.css --bg): the accent must read on it. */
const BG = "#15171c";
const DARK_TEXT = "#1a1206";

/**
 * The accent tokens for a colour. A colour too dark to read on the app's dark background
 * is lifted toward white until it does (text and outlines use it), and the text on
 * accent buttons is dark or white, whichever reads better.
 */
export function accentVars(hex: string): Record<"--accent" | "--accent-soft" | "--accent-text", string> {
  let c = parseHex(hex) ?? DEFAULT_ACCENT;
  for (let k = 0; k < 10 && contrast(c, BG) < 4.5; k++) c = mix(c, "#ffffff", 0.2);
  const [r, g, b] = rgb(c);
  const text = contrast(c, DARK_TEXT) >= contrast(c, "#ffffff") ? DARK_TEXT : "#ffffff";
  return { "--accent": c, "--accent-soft": `rgba(${r}, ${g}, ${b}, 0.14)`, "--accent-text": text };
}

function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** The accent as rgba with some alpha (for canvas/region colours that can't use CSS vars). */
export function accentAlpha(alpha: number): string {
  const c = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  const [r, g, b] = rgb(parseHex(c) ?? DEFAULT_ACCENT);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function loadAccent(): string {
  try {
    return parseHex(localStorage.getItem(KEY)) ?? DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

export function applyAccent(hex: string) {
  const style = document.documentElement.style;
  for (const [k, v] of Object.entries(accentVars(hex))) style.setProperty(k, v);
}

export function saveAccent(hex: string) {
  const c = parseHex(hex) ?? DEFAULT_ACCENT;
  try {
    if (c === DEFAULT_ACCENT) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, c);
  } catch {
    /* private mode: it still applies for this run */
  }
  applyAccent(c);
}
