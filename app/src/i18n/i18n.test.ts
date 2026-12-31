// Spanish and English stay in step: same keys, same {{placeholders}}, and the English
// manual has the same parts and sections as the Spanish one.
import { describe, expect, it } from "vitest";
import es from "./es.json";
import en from "./en.json";
import { langFor } from "./index";
import { MANUAL, MANUAL_EN } from "../features/help/manual";
import { decimal, setDecimalComma } from "../lib/numfmt";

type Tree = { [k: string]: unknown };

/** "a.b.c" → string value, for every leaf (arrays count as leaves by index). */
function leaves(t: unknown, path = "", out = new Map<string, string>()): Map<string, string> {
  if (typeof t === "string") out.set(path, t);
  else if (Array.isArray(t)) t.forEach((v, i) => leaves(v, `${path}[${i}]`, out));
  else if (t && typeof t === "object") for (const [k, v] of Object.entries(t as Tree)) leaves(v, path ? `${path}.${k}` : k, out);
  return out;
}

const vars = (s: string) => new Set([...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));

describe("i18n", () => {
  const esL = leaves(es);
  const enL = leaves(en);

  it("English has exactly the Spanish keys", () => {
    expect([...enL.keys()].filter((k) => !esL.has(k))).toEqual([]);
    expect([...esL.keys()].filter((k) => !enL.has(k))).toEqual([]);
  });

  it("English only uses placeholders the code passes (the Spanish ones)", () => {
    const bad: string[] = [];
    for (const [k, v] of enL) for (const name of vars(v)) if (!vars(esL.get(k) ?? "").has(name)) bad.push(`${k}: {{${name}}}`);
    expect(bad).toEqual([]);
  });

  it("no English string is left empty or in Spanish by mistake", () => {
    const spanish = /[áéíóúñ¿¡]/;
    // Names that stay as they are in both languages.
    const allowed = new Set(["settings.languages.es", "beat.credit", "thanks.andres"]);
    const left = [...enL].filter(([k, v]) => !v.trim() || (spanish.test(v) && !allowed.has(k))).map(([k]) => k);
    expect(left).toEqual([]);
  });

  it("picks English for anything that isn't Spanish", () => {
    expect(langFor("es-AR")).toBe("es");
    expect(langFor("es")).toBe("es");
    expect(langFor("en-US")).toBe("en");
    expect(langFor("pt-BR")).toBe("en");
    expect(langFor(undefined)).toBe("en");
  });

  it("writes decimals the language's way", () => {
    expect(decimal(1.5)).toBe("1,5");
    setDecimalComma(false);
    expect(decimal(1.5)).toBe("1.5");
    setDecimalComma(true);
  });

  it("the English manual mirrors the Spanish one", () => {
    expect(MANUAL_EN.length).toBe(MANUAL.length);
    MANUAL.forEach((part, i) => expect(MANUAL_EN[i].sections.length, part.title).toBe(part.sections.length));
    expect(MANUAL_EN.map((p) => p.title)).toEqual(["On the PC", "On the phone"]);
  });
});
