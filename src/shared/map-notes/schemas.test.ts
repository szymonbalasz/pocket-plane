// MAPN §13 unit: zod limits (title, text, icon, 4 images) and the battle-map bound.
import { describe, expect, test } from "bun:test";
import {
  insideBattleMap,
  MAP_NOTE_ICONS,
  MapNoteIcon,
  MapNoteImages,
  MapNoteText,
  MapNoteTitle,
  MoveMapNoteInput,
  PlaceMapNoteInput,
} from "./schemas";

const ok = (s: { safeParse(v: unknown): { success: boolean } }, v: unknown) =>
  s.safeParse(v).success;

describe("map note schemas", () => {
  test("FR-MAPN-03 title: trimmed, 1–60 code points, one line", () => {
    expect(MapNoteTitle.parse("  Mill  ")).toBe("Mill");
    expect(ok(MapNoteTitle, "x".repeat(60))).toBe(true);
    expect(ok(MapNoteTitle, "x".repeat(61))).toBe(false);
    expect(ok(MapNoteTitle, "🏰".repeat(60))).toBe(true);
    expect(ok(MapNoteTitle, " ")).toBe(false);
    expect(ok(MapNoteTitle, "a\nb")).toBe(false);
    expect(ok(MapNoteTitle, "a\tb")).toBe(false);
  });

  test("FR-MAPN-03 text: 0–4,000 code points, line breaks kept as LF, no other control chars", () => {
    expect(MapNoteText.parse("")).toBe("");
    expect(MapNoteText.parse("a\r\nb\rc\nd")).toBe("a\nb\nc\nd");
    expect(ok(MapNoteText, "x".repeat(4000))).toBe(true);
    expect(ok(MapNoteText, "x".repeat(4001))).toBe(false);
    expect(ok(MapNoteText, "🏰".repeat(4000))).toBe(true);
    expect(ok(MapNoteText, "a\u0007b")).toBe(false);
  });

  test("FR-MAPN-04 icons: the six, nothing else; default pin", () => {
    expect(MAP_NOTE_ICONS).toEqual(["pin", "star", "danger", "question", "flag", "eye"]);
    expect(ok(MapNoteIcon, "skull")).toBe(false);
    const p = PlaceMapNoteInput.parse({ sceneId: "s", x: 1, y: 1, title: "t" });
    expect(p).toEqual({ sceneId: "s", x: 1, y: 1, title: "t", text: "", icon: "pin" });
  });

  test("FR-MAPN-14 pictures: at most 4, none twice", () => {
    expect(ok(MapNoteImages, ["a", "b", "c", "d"])).toBe(true);
    expect(ok(MapNoteImages, ["a", "b", "c", "d", "e"])).toBe(false);
    expect(ok(MapNoteImages, ["a", "a"])).toBe(false);
  });

  test("FR-MAPN-02 position: ≤ 2 decimals, ±16384; a battle map's rectangle in grid units", () => {
    expect(ok(MoveMapNoteInput, { noteId: "n", x: 1.25, y: -16384 })).toBe(true);
    expect(ok(MoveMapNoteInput, { noteId: "n", x: 1.255, y: 0 })).toBe(false);
    expect(ok(MoveMapNoteInput, { noteId: "n", x: 16384.01, y: 0 })).toBe(false);
    const g = { mapWidth: 700, mapHeight: 350, gridCellSize: 70, gridOffsetX: 0, gridOffsetY: 0 };
    expect(insideBattleMap(g, 0, 0)).toBe(true);
    expect(insideBattleMap(g, 10, 5)).toBe(true);
    expect(insideBattleMap(g, 10.01, 5)).toBe(false);
    expect(insideBattleMap(g, 0, -0.01)).toBe(false);
    // A grid offset shifts the rectangle: px = offset + x × cell.
    const off = { ...g, gridOffsetX: 35 };
    expect(insideBattleMap(off, -0.5, 0)).toBe(true);
    expect(insideBattleMap(off, 9.5, 0)).toBe(true);
    expect(insideBattleMap(off, 9.51, 0)).toBe(false);
  });
});
