// i18n setup: Spanish (the app's first language) and English, same keys in es.json/en.json
// (i18n.test.ts checks they match). The language is the user's pick (Ajustes → Idioma), kept
// on this device (localStorage); the first time, it follows the system/browser language:
// Spanish if it is Spanish, English otherwise. The Rust side (errors, tray menu) is told
// through `app_set_language` (see App.tsx), the phone picks its own from its browser.
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import es from "./es.json";
import en from "./en.json";
import { setDecimalComma } from "../lib/numfmt";

export type Lang = "es" | "en";
export const LANGS: Lang[] = ["es", "en"];
const KEY = "sampler-lab.lang";

/** "es-AR" → "es", "en-US" → "en"; anything that isn't Spanish → English. */
export function langFor(tag: string | undefined | null): Lang {
  return (tag ?? "").toLowerCase().startsWith("es") ? "es" : "en";
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The saved pick, or the system language the first time (Spanish outside a browser: tests). */
export function loadLang(): Lang {
  const store = storage();
  if (!store) return "es";
  const saved = store.getItem(KEY);
  if (saved === "es" || saved === "en") return saved;
  return langFor(navigator.language);
}

i18n.use(initReactI18next).init({
  resources: { es: { translation: es }, en: { translation: en } },
  lng: loadLang(),
  fallbackLng: "es",
  interpolation: { escapeValue: false }, // React already escapes
});
setDecimalComma(i18n.language !== "en");
if (typeof document !== "undefined") document.documentElement.lang = i18n.language;

/** The language the app is showing now. */
export function currentLang(): Lang {
  return i18n.language === "en" ? "en" : "es";
}

export const isEnglish = () => currentLang() === "en";

/** Switch the whole UI (components re-render through react-i18next) and remember it. */
export function setLang(lang: Lang) {
  storage()?.setItem(KEY, lang);
  document.documentElement.lang = lang;
  setDecimalComma(lang === "es");
  void i18n.changeLanguage(lang);
}

/** Locale for dates (`toLocaleString`). */
export const dateLocale = () => (currentLang() === "es" ? "es-AR" : "en-US");

export default i18n;
