import { describe, expect, it } from "vitest";
import type { Note } from "./song";
import {
  blockLength,
  cleanSelection,
  deleteNotes,
  duplicateNotes,
  editSelection,
  insertNotes,
  moveNotes,
  notesInRect,
  pasteOffset,
  setVelocity,
} from "./noteSelection";
import { transformNotes } from "./transform";

const n = (start: number, length: number, pitch: number, velocity = 0.8): Note => ({ start, length, pitch, velocity });
const shape = (list: Note[]) => list.map((x) => [x.start, x.length, x.pitch]);
const LOW = 24;
const HIGH = 96;

describe("piano-roll selection", () => {
  const notes = [n(0, 4, 60), n(4, 2, 62), n(8, 4, 64), n(12, 1, 72)];

  it("picks every note the rectangle touches, in any drag direction", () => {
    expect(notesInRect(notes, { s0: 3.5, s1: 8.2, p0: 59, p1: 64 })).toEqual([0, 1, 2]);
    expect(notesInRect(notes, { s0: 8.2, s1: 3.5, p0: 64, p1: 59 })).toEqual([0, 1, 2]);
    // touching the right edge of a note exactly doesn't count
    expect(notesInRect(notes, { s0: 6, s1: 7.5, p0: 0, p1: 127 })).toEqual([]);
    expect(notesInRect(notes, { s0: 0, s1: 16, p0: 70, p1: 80 })).toEqual([3]);
  });

  it("cleans selections (dedupe, sort, drop missing notes after undo)", () => {
    expect(cleanSelection([3, 1, 1, 9, -1], 4)).toEqual([1, 3]);
  });

  it("measures a block in whole beats", () => {
    expect(blockLength([n(0, 3, 60)])).toBe(4);
    expect(blockLength([n(2, 2, 60), n(5, 2, 62)])).toBe(8);
    expect(blockLength([])).toBe(0);
  });

  it("moves a group as a block and never squashes it at the edges", () => {
    const out = moveNotes(notes, [0, 1], -3, 2, 16, LOW, HIGH);
    expect(shape(out.notes)).toEqual([[0, 4, 62], [4, 2, 64], [8, 4, 64], [12, 1, 72]]);
    const up = moveNotes(notes, [2, 3], 10, 30, 16, LOW, HIGH);
    // 72 + 24 = 96 is the top; end 13 + 3 = 16 is the pattern end
    expect(shape(up.notes).slice(2)).toEqual([[11, 4, 88], [15, 1, 96]]);
  });

  it("deletes the picked notes", () => {
    expect(shape(deleteNotes(notes, [1, 3]))).toEqual([[0, 4, 60], [8, 4, 64]]);
  });

  it("duplicates right after the selection, and the copy is picked", () => {
    const out = duplicateNotes(notes, [0, 1], 16, LOW, HIGH);
    expect(shape(out.notes.slice(4))).toEqual([[8, 4, 60], [12, 2, 62]]);
    expect(out.selected).toEqual([4, 5]);
  });

  it("drops copies past the pattern end and cuts long ones", () => {
    const out = insertNotes([], [n(10, 8, 60), n(20, 1, 62)], 0, 16, LOW, HIGH);
    expect(shape(out.notes)).toEqual([[10, 6, 60]]);
    expect(out.selected).toEqual([0]);
  });

  it("pastes after the selection, or in place with nothing picked", () => {
    const clip = [n(0, 4, 60), n(4, 2, 62)];
    expect(pasteOffset(notes, [0, 1], clip)).toBe(8);
    expect(pasteOffset(notes, [2], clip)).toBe(12);
    // nothing picked: same place… unless the same notes are still there
    expect(pasteOffset(notes, [], clip)).toBe(8);
    expect(pasteOffset([n(0, 4, 48)], [], clip)).toBe(0);
  });

  it("sets one velocity for the group, within limits", () => {
    expect(setVelocity(notes, [0], 0.3).map((x) => x.velocity)).toEqual([0.3, 0.8, 0.8, 0.8]);
    expect(setVelocity(notes, [0], 2)[0].velocity).toBe(1);
    expect(setVelocity(notes, [0], 0)[0].velocity).toBe(0.05);
  });

  it("transforms only the picked stretch", () => {
    const ctx = { key: 0, scale: "major" as const, glide: 2 };
    const out = editSelection(notes, [1, 2], 16, (g, span) => transformNotes(g, "reverse", { ...ctx, steps: span }));
    // the group spans steps 4–12: reversed inside it, the other notes stay put
    expect(shape(out.notes)).toEqual([[0, 4, 60], [12, 1, 72], [4, 4, 64], [10, 2, 62]]);
    expect(out.selected).toEqual([2, 3]);
    expect(editSelection(notes, [], 16, (g) => g)).toEqual({ notes, selected: [] });
  });
});
