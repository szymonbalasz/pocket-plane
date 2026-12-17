import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { activateScene, createScene, placeToken } from "@server/features/scenes-map/commands";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { fog } from "../fog-of-war/commands";
import { IMG } from "../scenes-map/town";

const scene = (r: Refs) => r.id("traps-hall", "scene");

/**
 * TRAP §13 `traps-hall`: battle scene "Trap Hall" (map `battlemap`, 20 × 14 at 70 px), active,
 * unfogged, with Mira (3, 6) and Brakka (4, 7): Spring trap pre-ticks both (FR-TRAP-15).
 */
export default defineFixture({
  key: "traps-hall",
  kind: "setup",
  requires: ["images", "char-mira", "traps-brakka"],
  ownerSpec: "traps",
  steps: [
    step(createScene, (r) => ({
      name: "Trap Hall",
      mapAssetId: r.id("images", "asset", IMG.battlemap),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("char-mira", ENTITY_TYPE),
      col: 3,
      row: 6,
      imageAssetId: r.id("images", "asset", IMG.mira),
    })),
    step(placeToken, (r) => ({
      sceneId: scene(r),
      definitionId: r.id("traps-brakka", ENTITY_TYPE),
      col: 4,
      row: 7,
    })),
    step(activateScene, (r) => ({ sceneId: scene(r) })),
    step(fog.setAll, (r) => ({ sceneId: scene(r), fogged: false })),
  ],
});
