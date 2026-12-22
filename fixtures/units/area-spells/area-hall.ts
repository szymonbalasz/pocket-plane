import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeTemplate } from "@server/features/scene-tools/templates";
import { activateScene, createScene, placeToken } from "@server/features/scenes-map/commands";
import { ENTITY_TYPE, IMPORTED_ENTITY_TYPE } from "@shared/entities/schemas";
import { fog } from "../fog-of-war/commands";
import { IMG } from "../scenes-map/town";

const scene = (r: Refs) => r.id("area-hall", "scene");
const goblin = (col: number, row: number, extra: { name?: string; hidden?: boolean } = {}) =>
  step(placeToken, (r) => ({
    sceneId: scene(r),
    definitionId: r.id("enemy-1", IMPORTED_ENTITY_TYPE),
    col,
    row,
    imageAssetId: r.id("images", "asset", IMG.goblin),
    ...extra,
  }));

/**
 * AREA §13 `area-hall`: battle scene "Goblin Warren" (map `battlemap`, 20 × 14 at 70 px), active,
 * unfogged. Everyone but Mira (3, 7) stands within 20 ft of the vertex (12, 6): "Goblin" to
 * "Goblin 6", the **hidden** Goblin 7 (9, 6), Goblin 8 (10, 7) with Fire Ward (`area-combat`), one
 * **renamed** "Cloaked figure" (14, 6), the Quasit (13, 7), Thorn (12, 8). A kept DM template "Fog Cloud", a 5 ft
 * sphere at (11, 5), covers the first two goblins.
 */
export default defineFixture({
  key: "area-hall",
  kind: "setup",
  requires: ["images", "char-mira", "char-thorn", "enemy-1", "area-quasit"],
  ownerSpec: "area-spells",
  steps: [
    step(createScene, (r) => ({
      name: "Goblin Warren",
      mapAssetId: r.id("images", "asset", IMG.battlemap),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("char-mira", ENTITY_TYPE),
      col: 3,
      row: 7,
      imageAssetId: r.id("images", "asset", IMG.mira),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("char-thorn", ENTITY_TYPE),
      col: 12,
      row: 8,
    })),
    goblin(10, 5),
    goblin(11, 5),
    goblin(12, 5),
    goblin(13, 5),
    goblin(11, 7),
    goblin(12, 7),
    goblin(9, 6, { hidden: true }),
    goblin(10, 7),
    goblin(14, 6, { name: "Cloaked figure" }),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("area-quasit", ENTITY_TYPE),
      col: 13,
      row: 7,
    })),
    step(placeTemplate, (r) => ({
      sceneId: scene(r),
      shape: "sphere" as const,
      x: 11,
      y: 5,
      size: 5,
      angle: 0,
      label: "Fog Cloud",
    })),
    step(activateScene, (r) => ({ sceneId: scene(r) })),
    step(fog.setAll, (r) => ({ sceneId: scene(r), fogged: false })),
  ],
});
