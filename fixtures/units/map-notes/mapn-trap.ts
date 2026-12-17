import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeNote } from "@server/features/map-notes/commands";

/** MAPN §13 `mapn-trap`: the DM's hidden note on Town (the active battle scene), no pictures. */
export default defineFixture({
  key: "mapn-trap",
  kind: "setup",
  requires: ["town"],
  ownerSpec: "map-notes",
  steps: [
    step(placeNote, (r) => ({
      sceneId: r.id("town", "scene"),
      x: 12.5,
      y: 8.5,
      title: "Pressure plate",
      text: "DC 15 Perception to spot.\nDC 13 Dex save or fall 10 ft.",
      icon: "danger" as const,
    })),
  ],
});
