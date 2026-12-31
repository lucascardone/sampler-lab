import { describe, expect, it } from "vitest";
import { copyOf, exportFileName, freeTitle, freshSong, importedSong, songFileBytes } from "./songFiles";
import { SONG_UID, type DrumNames } from "./song";

const names: DrumNames = { kick: "Bombo", snare: "Caja", clap: "Palmas", hat: "Hi-hat", openHat: "Hi-hat abierto", rim: "Aro" };

describe("Mis canciones", () => {
  it("new songs and copies get their own uid", () => {
    const a = freshSong(names, "Patrón 1", "Canción nueva");
    expect(SONG_UID.test(a.uid)).toBe(true);
    expect(a.title).toBe("Canción nueva");
    const b = copyOf(a, "Copia");
    expect(b.uid).not.toBe(a.uid);
    expect(b.patterns).toEqual(a.patterns);
  });

  it("an exported file imports back as a new song with the same music", () => {
    const a = { ...freshSong(names, "Patrón 1", ""), bpm: 95 };
    const raw = JSON.parse(new TextDecoder().decode(songFileBytes(a)));
    const b = importedSong(raw, "C:\\Users\\x\\Música\\Mi tema.JSON")!;
    expect(b.bpm).toBe(95);
    expect(b.uid).not.toBe(a.uid);
    expect(b.title).toBe("Mi tema");
    expect(importedSong({ ...raw, title: "Propio" }, "otro.json")!.title).toBe("Propio");
    expect(importedSong({ hola: 1 }, "x.json")).toBeNull();
  });

  it("a new song takes the first name that's free", () => {
    expect(freeTitle("Canción nueva", [])).toBe("Canción nueva");
    expect(freeTitle("Canción nueva", ["Otra", "Canción nueva"])).toBe("Canción nueva 2");
    expect(freeTitle("Canción nueva", ["canción nueva ", "Canción nueva 2", "Canción nueva 4"])).toBe("Canción nueva 3");
    expect(freeTitle("Canción nueva", ["Canción nueva 2"])).toBe("Canción nueva");
  });

  it("export file names drop characters Windows refuses", () => {
    expect(exportFileName('Tema: "uno"/dos?', "Canción")).toBe("Tema unodos.json");
    expect(exportFileName("  ", "Canción")).toBe("Canción.json");
  });
});
