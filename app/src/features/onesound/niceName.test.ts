import { describe, expect, it } from "vitest";
import { niceName } from "./niceName";

describe("niceName", () => {
  it("keeps the words that mean something", () => {
    expect(niceName("door", "Your sound")).toBe("door");
    expect(niceName("kitchen_door-03 (1)", "Your sound")).toBe("kitchen door");
    expect(niceName("Canción de cuna", "Tu sonido")).toBe("Canción cuna");
    expect(niceName("supercalifragilistico", "x")).toHaveLength(16);
  });

  it("doesn't put a file name in giant letters", () => {
    for (const raw of ["audio_final_03", "Recording 2026-12-26 10.30.05", "Grabación 2026-12-26 10.30.05", "PTT-20261226-WA0001", "001", "", "a1b2c3"]) expect(niceName(raw, "Your sound")).toBe("Your sound");
  });
});
