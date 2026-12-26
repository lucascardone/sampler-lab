// "Estilo de la app": the classic look or the special edition, "Sampler Lab.exe" (a strange
// operating system in black, white, alarm red and desktop blue; see docs/marca/edicion-exe/).
// Kept on this PC (localStorage). It is a `data-edition` attribute on <html> that
// edition-exe.css hangs from, plus the pad colours (studio/colors.ts). The phone keeps the
// classic look: it is another browser, with its own storage.
import { useSyncExternalStore } from "react";
import { isGift } from "./gift";
import { applyAccent, loadAccent } from "./theme";

export const EDITIONS = ["classic", "exe"] as const;
export type Edition = (typeof EDITIONS)[number];

const KEY = "sampler-lab.edition";
/** The .exe edition brings its own accent: plain white, like a lit pixel. */
const EXE_ACCENT = "#ffffff";

export const parseEdition = (raw: unknown): Edition => (raw === "exe" ? "exe" : "classic");

let current: Edition = "classic";
const listeners = new Set<() => void>();

export const currentEdition = (): Edition => current;

/** Paint the app in an edition (the user's own accent colour comes back with the classic one). */
export function applyEdition(e: Edition) {
  current = e;
  document.documentElement.dataset.edition = e;
  applyAccent(e === "exe" ? EXE_ACCENT : loadAccent());
  listeners.forEach((f) => f());
}

export function loadEdition(): Edition {
  try {
    // The gift opens as what it is; picking Classic is remembered.
    return parseEdition(localStorage.getItem(KEY) ?? (isGift ? "exe" : null));
  } catch {
    return "classic";
  }
}

export function saveEdition(e: Edition) {
  try {
    localStorage.setItem(KEY, e);
  } catch {
    /* private mode: it still applies for this run */
  }
  applyEdition(e);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const useEdition = (): Edition => useSyncExternalStore(subscribe, currentEdition);
