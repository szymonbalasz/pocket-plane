import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeNote } from "@server/features/map-notes/commands";
import { OVERVIEW_TYPE } from "@shared/overview-scenes/schemas";
import { IMG } from "../scenes-map/town";

/** MAPN §13 `mapn-mill`: the DM's shown note on the Phandalin overview, with two pictures. */
export default defineFixture({
  key: "mapn-mill",
  kind: "setup",
  requires: ["ovw-phandalin", "images"],
  ownerSpec: "map-notes",
  steps: [
    step(placeNote, (r) => ({
      sceneId: r.id("ovw-phandalin", OVERVIEW_TYPE),
      x: 1450,
      y: 380.5,
      title: "The Old Mill",
      text: "Abandoned since the flood. Ask Hilda about the key. See [[Hilda]].",
      icon: "star" as const,
      hidden: false,
      imageAssetIds: [r.id("images", "asset", IMG.battlemap), r.id("images", "asset", IMG.wolf)],
    })),
  ],
});
