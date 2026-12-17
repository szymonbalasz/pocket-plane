import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeNote } from "@server/features/map-notes/commands";

/** MAPN §13 `mapn-player`: player-1's note on Town (the active battle scene), sent as player-1. */
export default defineFixture({
  key: "mapn-player",
  kind: "setup",
  requires: ["town", "player-1"],
  ownerSpec: "map-notes",
  steps: [
    step(
      placeNote,
      (r) => ({
        sceneId: r.id("town", "scene"),
        x: 6,
        y: 4,
        title: "Locked chest",
        text: "Come back with a key",
        icon: "question" as const,
      }),
      { as: "player-1" },
    ),
  ],
});
