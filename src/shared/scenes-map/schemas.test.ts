import { describe, expect, test } from "bun:test";
import {
  CreateSceneBody,
  DragData,
  LaserData,
  PatchSceneBody,
  PingData,
  PlaceTokenInput,
  PutVariantsInput,
  SetGridInput,
  SetPlayerSwitchesInput,
  ShowVariantInput,
  TokenName,
  TokenRecord,
  UpdateTokenInput,
} from "./schemas";

const grid = {
  sceneId: "s",
  cellSize: 70,
  offsetX: 0,
  offsetY: 0,
  visible: true,
  color: "#000000",
  opacity: 0.5,
};

describe("scenes-map schemas", () => {
  test("FR-MAP-01 / -16 names: trimmed, length, no control chars", () => {
    expect(CreateSceneBody.parse({ name: "  Town  ", mapAssetId: "a" }).name).toBe("Town");
    expect(CreateSceneBody.safeParse({ name: "   ", mapAssetId: "a" }).success).toBe(false);
    expect(CreateSceneBody.safeParse({ name: "x".repeat(61), mapAssetId: "a" }).success).toBe(
      false,
    );
    expect(CreateSceneBody.safeParse({ name: "a\u0007b", mapAssetId: "a" }).success).toBe(false);
    expect(TokenName.safeParse("x".repeat(40)).success).toBe(true);
    expect(TokenName.safeParse("x".repeat(41)).success).toBe(false);
    // Strict: spoofed fields are rejected.
    expect(CreateSceneBody.safeParse({ name: "T", mapAssetId: "a", campaignId: "c" }).success).toBe(
      false,
    );
    expect(PatchSceneBody.safeParse({}).success).toBe(false);
    expect(PatchSceneBody.parse({ folderId: null })).toEqual({ folderId: null });
  });

  test("FR-MAP-10 grid bounds", () => {
    const ok = (patch: Partial<typeof grid>) =>
      SetGridInput.safeParse({ ...grid, ...patch }).success;
    expect(ok({})).toBe(true);
    expect(ok({ cellSize: 8 })).toBe(true);
    expect(ok({ cellSize: 7.99 })).toBe(false);
    expect(ok({ cellSize: 512 })).toBe(true);
    expect(ok({ cellSize: 512.01 })).toBe(false);
    expect(ok({ cellSize: 52.25 })).toBe(true);
    expect(ok({ cellSize: 52.251 })).toBe(false);
    expect(ok({ offsetX: 69.9 })).toBe(true);
    expect(ok({ offsetX: 70 })).toBe(false);
    expect(ok({ offsetY: -1 })).toBe(false);
    expect(ok({ color: "#FFFFFF" })).toBe(true);
    expect(ok({ color: "white" })).toBe(false);
    expect(ok({ opacity: 0.09 })).toBe(false);
    expect(ok({ opacity: 1 })).toBe(true);
    expect(SetGridInput.parse({ ...grid, color: "#ABCDEF" }).color).toBe("#abcdef");
  });

  test("FR-MAP-13 place: never size or creatureType; integers", () => {
    const base = { sceneId: "s", definitionId: "d", col: 1, row: 2 };
    expect(PlaceTokenInput.safeParse(base).success).toBe(true);
    expect(PlaceTokenInput.safeParse({ ...base, size: "huge" }).success).toBe(false);
    expect(PlaceTokenInput.safeParse({ ...base, creatureType: "beast" }).success).toBe(false);
    expect(PlaceTokenInput.safeParse({ ...base, col: 1.5 }).success).toBe(false);
    // FR-MAP-150: the token menu may set a size; only a real one.
    expect(UpdateTokenInput.safeParse({ tokenId: "t", size: "huge" }).success).toBe(true);
    expect(UpdateTokenInput.safeParse({ tokenId: "t", size: "enormous" }).success).toBe(false);
  });

  test("FR-ENT-27 token creatureType: 14 types | initials | null on the record; update never null", () => {
    const t = {
      id: "t",
      campaignId: "c",
      sceneId: "s",
      definitionId: "d",
      seq: 1,
      name: "Goblin",
      imageAssetId: null,
      size: "small",
      col: 0,
      row: 0,
      ownerPlayerId: null,
      hidden: false,
      shape: "round",
      characterId: null,
      speed: 30,
      createdAt: "t",
      updatedAt: "t",
    };
    for (const creatureType of ["humanoid", "monstrosity", "initials", null]) {
      expect(TokenRecord.safeParse({ ...t, creatureType }).success).toBe(true);
    }
    expect(TokenRecord.safeParse(t).success).toBe(false);
    expect(TokenRecord.safeParse({ ...t, creatureType: "swarm" }).success).toBe(false);
    const up = (creatureType: unknown) =>
      UpdateTokenInput.safeParse({ tokenId: "t", creatureType }).success;
    expect(up("giant")).toBe(true);
    expect(up("initials")).toBe(true);
    expect(up(null)).toBe(false);
    expect(up("Humanoid")).toBe(false);
  });

  test("FR-MAP-25 signal schemas: finite, |x| ≤ 16384, ≤ 32 laser points", () => {
    expect(PingData.safeParse({ sceneId: "s", x: 1, y: 2 }).success).toBe(true);
    expect(PingData.safeParse({ sceneId: "s", x: 16385, y: 0 }).success).toBe(false);
    expect(PingData.safeParse({ sceneId: "s", x: Number.NaN, y: 0 }).success).toBe(false);
    expect(PingData.safeParse({ sceneId: "s", x: Infinity, y: 0 }).success).toBe(false);
    expect(PingData.safeParse({ sceneId: "s", x: 0, y: 0, from: "dm" }).success).toBe(false);
    const pts = (n: number) => Array.from({ length: n }, (_, i) => [i, i]);
    expect(LaserData.safeParse({ sceneId: "s", points: pts(32) }).success).toBe(true);
    expect(LaserData.safeParse({ sceneId: "s", points: pts(33) }).success).toBe(false);
    expect(LaserData.safeParse({ sceneId: "s", points: [], end: true }).success).toBe(true);
  });

  test("FR-MAP-41 map.drag schema: finite, |x| ≤ 16384, `end` only as true, nothing else", () => {
    const at = { sceneId: "s", tokenId: "t", x: 1.5, y: -2 };
    expect(DragData.safeParse(at).success).toBe(true);
    expect(DragData.safeParse({ sceneId: "s", tokenId: "t", end: true }).success).toBe(true);
    expect(DragData.safeParse({ sceneId: "s", tokenId: "t", end: false }).success).toBe(false);
    expect(DragData.safeParse({ ...at, x: 16385 }).success).toBe(false);
    expect(DragData.safeParse({ ...at, y: Number.NaN }).success).toBe(false);
    expect(DragData.safeParse({ ...at, x: Infinity }).success).toBe(false);
    expect(DragData.safeParse({ ...at, end: true }).success).toBe(false);
    expect(DragData.safeParse({ ...at, from: "dm" }).success).toBe(false);
    expect(DragData.safeParse({ sceneId: "s", x: 1, y: 2 }).success).toBe(false);
  });
});

describe("map variants and player switches schemas (MVAR §6)", () => {
  const v = (name: string, id?: string) => ({ name, assetId: "a", ...(id ? { id } : {}) });

  test("FR-MVAR-01 variants: 0–8, names trimmed 1–24 and unique (case-insensitive), ids unique", () => {
    expect(PutVariantsInput.parse({ sceneId: "s", variants: [] }).variants).toEqual([]);
    expect(PutVariantsInput.parse({ sceneId: "s", variants: [v("  Day ")] }).variants).toEqual([
      { name: "Day", assetId: "a" },
    ]);
    const eight = Array.from({ length: 8 }, (_, i) => v(`V${i}`));
    expect(PutVariantsInput.safeParse({ sceneId: "s", variants: eight }).success).toBe(true);
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [...eight, v("V8")] }).success,
    ).toBe(false);
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [v("x".repeat(24))] }).success,
    ).toBe(true);
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [v("x".repeat(25))] }).success,
    ).toBe(false);
    expect(PutVariantsInput.safeParse({ sceneId: "s", variants: [v("   ")] }).success).toBe(false);
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [v("Day"), v(" day")] }).success,
    ).toBe(false);
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [v("Day", "1"), v("Night", "1")] })
        .success,
    ).toBe(false);
    // Strict: no spoofed fields.
    expect(
      PutVariantsInput.safeParse({ sceneId: "s", variants: [{ ...v("Day"), extra: 1 }] }).success,
    ).toBe(false);
  });

  test("FR-MVAR-05 show input names one variant", () => {
    expect(ShowVariantInput.safeParse({ sceneId: "s", variantId: "v" }).success).toBe(true);
    expect(ShowVariantInput.safeParse({ sceneId: "s" }).success).toBe(false);
  });

  test("FR-MVAR-21 switch input: at least one switch", () => {
    expect(SetPlayerSwitchesInput.safeParse({ sceneId: "s" }).success).toBe(false);
    expect(SetPlayerSwitchesInput.safeParse({ sceneId: "s", tokens: false }).success).toBe(true);
    expect(
      SetPlayerSwitchesInput.safeParse({ sceneId: "s", fog: true, structure: false }).success,
    ).toBe(true);
    expect(SetPlayerSwitchesInput.safeParse({ sceneId: "s", walls: false }).success).toBe(false);
  });
});
