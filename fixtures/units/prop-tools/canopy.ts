import { ingestStep } from "@server/features/assets-pipeline/fixtures";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeProp, updateProp } from "@server/features/scene-tools/props";
import { SCENE_PROP_TYPE } from "@shared/scene-tools/schemas";
import { PROP_IMG } from "../scene-tools/scn-prop-images";

const FILES = ["props/prop-canopy.svg"] as const;

/** PROPX §13: the cells and record order tests hard-code. */
export const PROPX_CANOPY = {
  /** The chest, 1 × 1, under the canopy in the revealed half of Harbour. */
  chest: { col: 6, row: 5 },
  /** Prop index in this fixture: the chest is placed first, so the canopy draws on top. */
  prop: { chest: 0, canopy: 1 },
} as const;

const scene = (r: Refs) => r.id("harbour", "scene");

/**
 * PROPX §13 `propx-canopy` on Harbour (active): the chest `prop-chest` 1 × 1 at (6, 5), then the
 * `prop-canopy` image (1400 × 980, CC0) placed and set to **Fit to map** and **Draw over tokens**
 * (Players and Me on), so it covers Mira, the Goblin, the barrel and the chest.
 */
export default defineFixture({
  key: "propx-canopy",
  kind: "setup",
  requires: ["harbour", "scn-prop-images"],
  ownerSpec: "prop-tools",
  assets: FILES,
  steps: [
    ingestStep(FILES[0], { tags: ["Props"] }),
    step(placeProp, (r) => ({
      sceneId: scene(r),
      assetId: r.id("scn-prop-images", "asset", PROP_IMG.chest),
      ...PROPX_CANOPY.chest,
    })),
    step(placeProp, (r) => ({
      sceneId: scene(r),
      assetId: r.id("propx-canopy", "asset", 0),
      col: 0,
      row: 0,
    })),
    step(updateProp, (r) => ({
      propId: r.id("propx-canopy", SCENE_PROP_TYPE, PROPX_CANOPY.prop.canopy),
      coversMap: true,
      overhead: true,
    })),
  ],
});
