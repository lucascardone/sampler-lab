import md from "./manual.md?raw";
import es from "../../i18n/es.json";
import { describe, expect, it } from "vitest";
import { blocks } from "./Markdown";
import { parseManual } from "./manual";


describe("manual", () => {
  it("has a PC part and a phone part, each with sections", () => {
    const parts = parseManual(md);
    expect(parts.map((p) => p.title)).toEqual(["En la PC", "En el celu"]);
    expect(parts[0].sections.length).toBeGreaterThan(10);
    expect(parts[1].sections.map((s) => s.title)).toContain("Conectarse");
    for (const p of parts) for (const s of p.sections) expect(s.body.length, s.title).toBeGreaterThan(40);
  });

  it("section ids are unique, plain slugs", () => {
    const ids = parseManual(md).flatMap((p) => p.sections.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("en-la-pc-que-es-sampler-lab");
  });

  it("splits paragraphs and lists", () => {
    expect(blocks("Hola **vos**.\n\n- uno\n- dos\n\n1. a\n2. b")).toEqual([
      { kind: "p", text: "Hola **vos**." },
      { kind: "ul", items: ["uno", "dos"] },
      { kind: "ol", items: ["a", "b"] },
    ]);
  });

  it("mentions every phone control the UI shows", () => {
    const phone = parseManual(md)[1].sections.map((s) => s.body).join("\n");
    for (const word of ["Pads", "Grabar", "Pasos", "Sonidos", "Agregar", "Escuchar", "Borrar", "deshacer"]) expect(phone).toContain(word);
    for (const key of ["tabNotes", "tabSong", "tabSounds", "editNotes", "noteLength", "shorter", "longer", "scaleRows", "allRows", "chords", "again", "track", "low", "mid", "high", "audioBring", "audioPads", "audioSong"] as const)
      expect(phone).toContain(`**${es.mobile[key]}**`);
  });

  it("explains picking several notes with the words the UI shows", () => {
    const sec = parseManual(md)[0].sections.find((s) => s.title === "Elegir varias notas");
    expect(sec).toBeDefined();
    for (const word of ["Elegir todas", "Copiar", "Pegar", "Duplicar", "Fuerza", "Borrar", "Quitar selección", "Ctrl+clic"]) expect(sec!.body).toContain(word);
  });

  it("explains bar copy and the EQ curve with the words the UI shows", () => {
    const sec = (title: string) => parseManual(md)[0].sections.find((s) => s.title === title)!.body;
    for (const word of ["Copiar", "Pegar", "Repetir en todo el patrón", "Vaciar", "Quitar selección"]) expect(sec("Hacer un beat")).toContain(word);
    for (const word of ["Ecualizador", "Graves", "Medios", "Agudos", "Dejar plano", "Escuchar"]) expect(sec("Efectos y mezcla")).toContain(word);
  });

  it("explains the visuals with the words the UI shows", () => {
    const sec = parseManual(md)[0].sections.find((s) => s.title === "Visuales");
    expect(sec).toBeDefined();
    for (const word of ["Sampler Lab.exe", "Escena", "Cambiar solas", "Suave", "Drop", "Más", "Pantalla completa", "Cerrar", "Ventanas", "Código", "Copiando", "Mar", "Pasto", "Cables", "Fondo", "Sin fondo", "Cielo"])
      expect(sec!.body).toContain(word);
  });

  it("explains starting from one sound with the words the UI shows", () => {
    const sec = parseManual(md)[0].sections.find((s) => s.title === "Empezar con un sonido");
    expect(sec).toBeDefined();
    for (const word of ["Dame un sonido", "Grabar lo que suena en la compu", "Elegir un archivo", "Empezar con uno de la app", "Ahora no", "Parar y usar esto", "Accidente", "Arreglar"]) expect(sec!.body).toContain(word);
  });

  it("explains playing from different homes with the words the UI shows", () => {
    const home = parseManual(md)[0].sections.find((s) => s.title === "Tocar desde distintas casas");
    expect(home).toBeDefined();
    for (const word of ["Amigos en otra casa", "Invitar a alguien de otra casa", "Copiar la invitación", "Me mandaron una invitación (otra casa)", "SL-"]) expect(home!.body).toContain(word);
  });

  it("explains recording a voice and bringing files in with the words the UI shows", () => {
    const sec = (title: string) => parseManual(md)[0].sections.find((s) => s.title === title)!.body;
    for (const key of ["button", "mic", "fromBar", "record", "stop", "listen", "again", "save", "more", "nudge"] as const)
      expect(sec("Grabar tu voz")).toContain(`**${es.voice[key]}**`);
    for (const key of ["button", "bpm", "accept"] as const) expect(sec("Traer stems o un MIDI")).toContain(`**${es.bring[key]}**`);
  });

  it('explains "Tocar juntos" with the words the UI shows', () => {
    const pc = parseManual(md)[0];
    const jam = pc.sections.find((s) => s.title === "Tocar con amigos");
    expect(jam).toBeDefined();
    for (const word of ["Tocar juntos", "Abrir una sala", "Unirme a una sala", "Que suene este", "Traer un sonido mío", es.jam.mySounds, es.jam.theirSounds, "Retraso de mis parlantes", "Salir de la sala", "Cerrar la sala"])
      expect(jam!.body).toContain(word);
  });
});
