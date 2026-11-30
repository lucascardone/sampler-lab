import { describe, expect, it } from "vitest";
import { ACCENTS, DEFAULT_ACCENT, accentVars, contrast, parseHex } from "./theme";

describe("app colour", () => {
  it("reads colours and rejects junk", () => {
    expect(parseHex("#ABC")).toBe("#aabbcc");
    expect(parseHex("ff00aa")).toBe("#ff00aa");
    expect(parseHex("rojo")).toBeNull();
    expect(parseHex(null)).toBeNull();
  });

  it("the default orange stays exactly as it was", () => {
    expect(accentVars(DEFAULT_ACCENT)).toEqual({
      "--accent": "#ffb547",
      "--accent-soft": "rgba(255, 181, 71, 0.14)",
      "--accent-text": "#1a1206",
    });
  });

  it("every colour reads on the dark background, and so does the text on it", () => {
    for (const hex of [...ACCENTS.map((a) => a.hex), "#000000", "#1030a0", "#ffffff"]) {
      const v = accentVars(hex);
      expect(contrast(v["--accent"], "#15171c"), hex).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v["--accent"], v["--accent-text"]), hex).toBeGreaterThanOrEqual(4.5);
    }
  });
});
