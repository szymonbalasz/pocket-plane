import { describe, expect, test } from "bun:test";
import {
  insideBattleMap,
  MapNoteCoord,
  type MapNoteRecord,
  PlaceMapNoteInput,
  UpdateMapNoteInput,
} from "@shared/map-notes/schemas";
import {
  authorLabel,
  battleSpace,
  CARD_SIZE,
  canEdit,
  canSetHidden,
  cutTitle,
  draftError,
  draftOf,
  EMPTY_DRAFT,
  FORM_SIZE,
  fitFormSize,
  hasLinks,
  hiddenChange,
  keepInside,
  noteAt,
  notesOn,
  overviewSpace,
  PIN_PX,
  pinParts,
  placeBeside,
  placePayload,
  previewSpot,
  resizeTo,
  textParts,
  updatePayload,
  withImage,
} from "./logic";

const note = (p: Partial<MapNoteRecord> = {}): MapNoteRecord => ({
  id: "n1",
  campaignId: "c1",
  sceneId: "s1",
  seq: 1,
  x: 2,
  y: 3,
  title: "Pressure plate",
  text: "",
  icon: "pin",
  authorPlayerId: null,
  authorName: "DM",
  hidden: true,
  imageAssetIds: [],
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: "2026-12-17T10:00:00.000Z",
  ...p,
});

const grid = { mapWidth: 700, mapHeight: 490, gridCellSize: 70, gridOffsetX: 0, gridOffsetY: 0 };

describe("which notes are drawn", () => {
  const byId = {
    a: note({ id: "a", seq: 2 }),
    b: note({ id: "b", seq: 1, hidden: false }),
    c: note({ id: "c", sceneId: "other" }),
  };
  test("FR-MAPN-11 the scene's notes in drawing order (seq)", () => {
    const ids = notesOn(byId, "s1", { client: "dm", showNotes: true, dmOnlyOff: false }).map(
      (n) => n.id,
    );
    expect(ids).toEqual(["b", "a"]);
  });
  test("FR-MAPN-21 Show map notes off draws none", () => {
    expect(notesOn(byId, "s1", { client: "player", showNotes: false, dmOnlyOff: false })).toEqual(
      [],
    );
  });
  test("FR-MAPN-21 the DM-only items switch off hides hidden notes (DM only)", () => {
    expect(
      notesOn(byId, "s1", { client: "dm", showNotes: true, dmOnlyOff: true }).map((n) => n.id),
    ).toEqual(["b"]);
  });
});

describe("who may edit", () => {
  test("FR-MAPN-05 the DM edits any note; a player their own only", () => {
    const mine = note({ authorPlayerId: "p1", hidden: false });
    expect(canEdit(mine, "dm", null)).toBe(true);
    expect(canEdit(mine, "player", "p1")).toBe(true);
    expect(canEdit(mine, "player", "p2")).toBe(false);
    expect(canEdit(note(), "player", "p1")).toBe(false);
  });
  test("FR-MAPN-09 Show / Hide is the DM's, on DM notes only", () => {
    expect(canSetHidden(note(), "dm")).toBe(true);
    expect(canSetHidden(note({ authorPlayerId: "p1" }), "dm")).toBe(false);
    expect(canSetHidden(note(), "player")).toBe(false);
  });
  test("FR-MAPN-25 the live player name, else the kept one", () => {
    const n = note({ authorPlayerId: "p1", authorName: "Old" });
    expect(authorLabel(n, { p1: { name: "Ayla" } })).toBe("Ayla");
    expect(authorLabel(n, {})).toBe("Old");
    expect(authorLabel(note(), {})).toBe("DM");
  });
});

describe("positions", () => {
  test("FR-MAPN-02 battle scene: grid units, ≤ 2 dp, inside the map", () => {
    const s = battleSpace(grid);
    expect(s.toPx(2, 3)).toEqual({ x: 140, y: 210 });
    expect(s.fromPx(140, 210)).toEqual({ x: 2, y: 3 });
    const p = s.fromPx(100, 33.333) as { x: number; y: number };
    expect(p).toEqual({ x: 1.43, y: 0.48 });
    expect(MapNoteCoord.safeParse(p.x).success).toBe(true);
    // Off the map: kept at the edge, edges included.
    expect(s.fromPx(-30, 900)).toEqual({ x: 0, y: 7 });
    expect(s.fromPx(9999, -1)).toEqual({ x: 10, y: 0 });
  });
  test("FR-MAPN-02 battle scene with a grid offset: x may be < 0, still inside the map", () => {
    const g = { ...grid, gridOffsetX: 25, gridOffsetY: 10 };
    const s = battleSpace(g);
    const p = s.fromPx(0, 0) as { x: number; y: number };
    expect(p.x).toBeLessThan(0);
    expect(insideBattleMap(g, p.x, p.y)).toBe(true);
    const far = s.fromPx(700, 490) as { x: number; y: number };
    expect(insideBattleMap(g, far.x, far.y)).toBe(true);
    // Rounded inwards: never a hair outside.
    const q = s.fromPx(-1000, -1000) as { x: number; y: number };
    expect(insideBattleMap(g, q.x, q.y)).toBe(true);
  });
  test("FR-MAPN-02 overview: units, ≤ 2 dp, ± 16384", () => {
    expect(overviewSpace.fromPx(1450.004, -380.456)).toEqual({ x: 1450, y: -380.46 });
    expect(overviewSpace.fromPx(99999, -99999)).toEqual({ x: 16384, y: -16384 });
  });
});

describe("the pin", () => {
  test("FR-MAPN-17 the title is cut at 24 characters with …", () => {
    expect(cutTitle("The Old Mill")).toBe("The Old Mill");
    expect(cutTitle("a".repeat(24))).toBe("a".repeat(24));
    expect(cutTitle(`${"a".repeat(24)}b`)).toBe(`${"a".repeat(24)}…`);
  });
  test("FR-MAPN-17 a 28 px icon, its tip at the point", () => {
    const { icon, pill } = pinParts(50);
    expect(icon).toEqual({ x: -14, y: -28, w: PIN_PX, h: PIN_PX });
    expect(pill.x).toBeGreaterThan(icon.x + icon.w);
    expect(pill.w).toBe(60);
  });
  test("FR-MAPN-20 the hit: the icon or the title pill, the same size at any zoom", () => {
    const n = note({ x: 2, y: 3 });
    const s = battleSpace(grid);
    const measure = () => 50;
    // The tip is at (140, 210) map px; 10 screen px above it is the icon at any scale.
    for (const scale of [0.25, 1, 3]) {
      expect(noteAt({ x: 140, y: 210 - 10 / scale }, [n], s, scale, measure)?.id).toBe("n1");
      expect(noteAt({ x: 140, y: 210 + 10 / scale }, [n], s, scale, measure)).toBeNull();
      // On the title, right of the icon.
      expect(noteAt({ x: 140 + 40 / scale, y: 210 - 16 / scale }, [n], s, scale, measure)?.id).toBe(
        "n1",
      );
      expect(
        noteAt({ x: 140 + 90 / scale, y: 210 - 16 / scale }, [n], s, scale, measure),
      ).toBeNull();
    }
  });
  test("FR-MAPN-20 the topmost (last drawn) note wins", () => {
    const a = note({ id: "a" });
    const b = note({ id: "b" });
    expect(noteAt({ x: 140, y: 200 }, [a, b], battleSpace(grid), 1, () => 10)?.id).toBe("b");
  });
});

describe("payloads", () => {
  const at = { sceneId: "s1", x: 2, y: 3 };
  test("FR-MAPN-10 FR-MAPN-14 a player's place has no hidden and no imageAssetIds key", () => {
    const p = placePayload("player", at, {
      ...EMPTY_DRAFT,
      title: " Locked chest ",
      shown: true,
      images: ["img"],
    });
    expect(p).toEqual({ ...at, title: "Locked chest", text: "", icon: "pin" });
    expect("hidden" in p).toBe(false);
    expect("imageAssetIds" in p).toBe(false);
    expect(PlaceMapNoteInput.safeParse(p).success).toBe(true);
  });
  test("FR-MAPN-09 the DM's place is hidden unless Shown, with its pictures", () => {
    expect(placePayload("dm", at, { ...EMPTY_DRAFT, title: "Trap" }).hidden).toBe(true);
    const shown = placePayload("dm", at, {
      ...EMPTY_DRAFT,
      title: "Mill",
      shown: true,
      images: ["a"],
    });
    expect(shown.hidden).toBe(false);
    expect(shown.imageAssetIds).toEqual(["a"]);
    expect("imageAssetIds" in placePayload("dm", at, { ...EMPTY_DRAFT, title: "x" })).toBe(false);
  });
  test("FR-MAPN-05 an update carries the changed fields only; none → null", () => {
    const n = note({ text: "a\nb", icon: "star" });
    expect(updatePayload("dm", n, draftOf(n))).toBeNull();
    const u = updatePayload("dm", n, { ...draftOf(n), title: "New", icon: "flag" });
    expect(u).toEqual({ noteId: "n1", title: "New", icon: "flag" });
    expect(UpdateMapNoteInput.safeParse(u).success).toBe(true);
    // CR LF is the same text.
    expect(updatePayload("dm", n, { ...draftOf(n), text: "a\r\nb" })).toBeNull();
  });
  test("FR-MAPN-14 a player's update never carries pictures", () => {
    const n = note({ authorPlayerId: "p1", hidden: false });
    expect(updatePayload("player", n, { ...draftOf(n), images: ["x"] })).toBeNull();
    expect(updatePayload("dm", n, { ...draftOf(n), images: ["x"] })).toEqual({
      noteId: "n1",
      imageAssetIds: ["x"],
    });
  });
  test("FR-MAPN-09 the edit form's Shown switch → setHidden, DM notes only", () => {
    const n = note({ hidden: true });
    expect(hiddenChange("dm", n, { ...draftOf(n), shown: true })).toBe(false);
    expect(hiddenChange("dm", n, draftOf(n))).toBeNull();
    const p = note({ authorPlayerId: "p1", hidden: false });
    expect(hiddenChange("dm", p, { ...draftOf(p), shown: false })).toBeNull();
  });
  test("FR-MAPN-03 title 1–60, text ≤ 4,000, one line", () => {
    expect(draftError({ title: "  ", text: "", images: [] })).toBe("Title is required");
    expect(draftError({ title: "a".repeat(61), text: "", images: [] })).toContain("60");
    expect(draftError({ title: "a\nb", text: "", images: [] })).toContain("one line");
    expect(draftError({ title: "ok", text: "x".repeat(4000), images: [] })).toBeNull();
    expect(draftError({ title: "ok", text: "x".repeat(4001), images: [] })).toContain("4000");
    expect(draftError({ title: "ok", text: "two\nlines", images: [] })).toBeNull();
  });
  test("FR-MAPN-14 at most 4 pictures, none twice", () => {
    expect(withImage(["a"], "a")).toEqual(["a"]);
    expect(withImage(["a", "b", "c", "d"], "e")).toEqual(["a", "b", "c", "d"]);
    expect(withImage(["a"], "b")).toEqual(["a", "b"]);
  });
});

describe("text", () => {
  test("FR-MAPN-16 [[Title]] links split out of the text", () => {
    expect(textParts("Ask Hilda. See [[Hilda]] and [[The Mill|mill]].")).toEqual([
      { kind: "text", from: 0, text: "Ask Hilda. See " },
      { kind: "link", from: 15, target: "Hilda", label: null, fold: "hilda" },
      { kind: "text", from: 24, text: " and " },
      { kind: "link", from: 29, target: "The Mill", label: "mill", fold: "the mill" },
      { kind: "text", from: 46, text: "." },
    ]);
    expect(textParts("no [[ link")).toEqual([{ kind: "text", from: 0, text: "no [[ link" }]);
  });

  test("FR-MAPN-16 hasLinks: [[Title]] only", () => {
    expect(hasLinks("See [[Hilda]]")).toBe(true);
    expect(hasLinks("See [Hilda](x) or [[ ]]")).toBe(false);
  });
});

describe("placement", () => {
  test("FR-MAPN-19 a panel opens beside the point, inside the viewport", () => {
    expect(placeBeside({ x: 100, y: 100 }, 300, 200, 1440, 900)).toEqual({ x: 114, y: 114 });
    // Near the right / bottom edge: flipped.
    expect(placeBeside({ x: 1400, y: 880 }, 300, 200, 1440, 900)).toEqual({ x: 1086, y: 666 });
  });
  test("FR-MAPN-15 the preview sits beside the card, fitted to 60 vw × 60 vh", () => {
    const right = previewSpot({ x: 100, y: 100, w: 320, h: 300 }, 1440, 900);
    expect(right.left).toBe(432);
    expect(right.maxW).toBe(864);
    expect(right.maxH).toBe(540);
    const left = previewSpot({ x: 1000, y: 100, w: 320, h: 300 }, 1440, 900);
    expect(left.right).toBe(452);
    expect(left.maxW).toBe(864);
  });
});

describe("#480 the note form is resizable", () => {
  test("FR-MAPN-03 #480 a remembered size fits the limits and the viewport", () => {
    expect(fitFormSize({ w: 500, h: 400 }, 1440, 900)).toEqual({ w: 500, h: 400 });
    expect(fitFormSize({ w: 100, h: 50 }, 1440, 900)).toEqual({ w: 320, h: 240 });
    expect(fitFormSize({ w: 2000, h: 5000 }, 1440, 900)).toEqual({ w: 800, h: 884 });
    expect(fitFormSize({ w: 700, h: null }, 600, 900)).toEqual({ w: 584, h: null });
    expect(fitFormSize({ w: 700 }, 300, 200)).toEqual({ w: 320, h: null });
    expect(fitFormSize(null, 1440, 900)).toBeNull();
    expect(fitFormSize({ w: "wide" }, 1440, 900)).toBeNull();
    expect(fitFormSize({ w: Number.NaN, h: 300 }, 1440, 900)).toBeNull();
  });

  test("FR-MAPN-03 #480 a resized panel keeps its corner and stays inside the viewport", () => {
    expect(keepInside({ x: 100, y: 100 }, 400, 300, 1440, 900)).toEqual({ x: 100, y: 100 });
    expect(keepInside({ x: 1200, y: 700 }, 400, 300, 1440, 900)).toEqual({ x: 1032, y: 592 });
    expect(keepInside({ x: 2, y: 2 }, 400, 300, 1440, 900)).toEqual({ x: 8, y: 8 });
  });
});

describe("#481 the form and the card move and resize", () => {
  test("FR-MAPN-31 #481 a corner drag stays within the limits and the viewport", () => {
    const at = { x: 100, y: 100 };
    expect(resizeTo(at, 500, 400, 1440, 900, FORM_SIZE)).toEqual({ w: 500, h: 400 });
    expect(resizeTo(at, 10, 10, 1440, 900, FORM_SIZE)).toEqual({ w: 320, h: 240 });
    expect(resizeTo(at, 10, 10, 1440, 900, CARD_SIZE)).toEqual({ w: 260, h: 160 });
    expect(resizeTo(at, 5000, 5000, 1440, 900, FORM_SIZE)).toEqual({ w: 800, h: 792 });
    // Near the right edge: no wider than what is left of the screen.
    expect(resizeTo({ x: 1000, y: 100 }, 700, 300, 1440, 900, FORM_SIZE)).toEqual({
      w: 432,
      h: 300,
    });
  });

  test("FR-MAPN-31 #481 a remembered card width uses the card's limits", () => {
    expect(fitFormSize({ w: 270, h: null }, 1440, 900, 8, CARD_SIZE)).toEqual({ w: 270, h: null });
    expect(fitFormSize({ w: 270, h: null }, 1440, 900)).toEqual({ w: 320, h: null });
  });
});
