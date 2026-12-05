import { ingestStep } from "@server/features/assets-pipeline/fixtures";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { putVariants } from "@server/features/map-variants/commands";
import { placeProp } from "@server/features/scene-tools/props";
import { addDoor, addWalls } from "@server/features/scene-tools/structure";
import { activateScene, createScene, placeToken } from "@server/features/scenes-map/commands";
import type { FogEditInput } from "@shared/fog-of-war/schemas";
import { type AddDoorInput, type AddWallsInput, DOOR_CLOSED } from "@shared/scene-tools/schemas";
import { fog } from "../fog-of-war/commands";
import { PROP_IMG } from "../scene-tools/scn-prop-images";
import { IMG } from "../scenes-map/town";

const FILES = ["maps/harbour-day.svg", "maps/harbour-night.svg", "maps/harbour-roofs.svg"] as const;

/** MVAR §13: asset index in this fixture, the cells, segments and names tests hard-code. */
export const HARBOUR = {
  scene: "Harbour",
  map: { day: 0, night: 1, roofs: 2 },
  mira: { col: 4, row: 7 },
  goblin: { col: 14, row: 7 },
  barrel: { col: 8, row: 8 },
  walls: [
    [10, 0, 10, 6],
    [10, 7, 10, 14],
  ],
  door: [10, 6, 10, 7],
  /** Revealed: columns 0–9 (Mira, the barrel); fogged: 10–19 (the Goblin on the pier). */
  revealed: { c0: 0, r0: 0, c1: 9, r1: 13 },
  /** FR-MVAR-01: the variants in list order; Day is shown. */
  variants: [
    { name: "Day", map: 0 },
    { name: "Night", map: 1 },
    { name: "Roofs off", map: 2 },
  ],
} as const;

const scene = (r: Refs) => r.id("harbour", "scene");

/**
 * MVAR §13 `harbour`: three same-size CC0 maps (1400 × 980 = 20 × 14 at 70 px) `harbour-day`,
 * `harbour-night`, `harbour-roofs`; scene "Harbour" on the day map, **active**; Mira (owner
 * player-1) at (4, 7); a Goblin on the pier at (14, 7); a barrel prop at (8, 8); a fence wall at
 * x = 10 with a closed door (10, 6)–(10, 7); fog revealed on columns 0–9 only (Goblin fogged);
 * map variants Day (shown), Night, Roofs off (last step: earlier IDs don't shift).
 */
export default defineFixture({
  key: "harbour",
  kind: "setup",
  requires: ["images", "char-mira", "enemy-1", "scn-prop-images"],
  ownerSpec: "map-variants",
  assets: FILES,
  steps: [
    ...FILES.map((f) => ingestStep(f, { tags: ["Maps"] })),
    step(createScene, (r) => ({
      name: HARBOUR.scene,
      mapAssetId: r.id("harbour", "asset", HARBOUR.map.day),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("char-mira", "entity"),
      ...HARBOUR.mira,
      imageAssetId: r.id("images", "asset", IMG.mira),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("enemy-1", "imported-entity"),
      ...HARBOUR.goblin,
      imageAssetId: r.id("images", "asset", IMG.goblin),
    })),
    step(placeProp, (r) => ({
      sceneId: scene(r),
      assetId: r.id("scn-prop-images", "asset", PROP_IMG.barrel),
      ...HARBOUR.barrel,
    })),
    step(
      addWalls,
      (r): AddWallsInput => ({
        sceneId: scene(r),
        segments: HARBOUR.walls.map((s) => [...s] as [number, number, number, number]),
      }),
    ),
    step(
      addDoor,
      (r): AddDoorInput => ({
        sceneId: scene(r),
        segment: [...HARBOUR.door] as [number, number, number, number],
        state: DOOR_CLOSED,
      }),
    ),
    step(activateScene, (r) => ({ sceneId: scene(r) })),
    step(
      fog.edit,
      (r): FogEditInput => ({
        sceneId: scene(r),
        op: "reveal",
        shape: { kind: "rect", ...HARBOUR.revealed },
      }),
    ),
    step(putVariants, (r) => ({
      sceneId: scene(r),
      variants: HARBOUR.variants.map((v) => ({
        name: v.name,
        assetId: r.id("harbour", "asset", v.map),
      })),
    })),
  ],
});
