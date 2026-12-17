import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeNote } from "@server/features/map-notes/commands";
import { MAP_NOTE_ICONS } from "@shared/map-notes/schemas";

/** FR-MAPN-08: the DM's cap per scene; this unit fills Town to it. */
const CROWD = 100;

/**
 * MAPN §13 walkthrough step 9 (#477): 100 DM notes on Town (the active battle scene), every other
 * one hidden, in a 10 × 10 spread over the map (Town is 20 × 14 cells). The DM's 101st is refused;
 * a player's first still goes in (caps counted apart).
 */
export default defineFixture({
  key: "mapn-crowd",
  kind: "setup",
  requires: ["town"],
  ownerSpec: "map-notes",
  steps: Array.from({ length: CROWD }, (_, i) =>
    step(placeNote, (r) => ({
      sceneId: r.id("town", "scene"),
      x: 1 + (i % 10) * 1.8,
      y: 0.5 + Math.floor(i / 10) * 1.3,
      title: `Crowd note ${i + 1}`,
      text: i % 3 === 0 ? `Note ${i + 1} of ${CROWD}.\nA second line.` : "",
      icon: MAP_NOTE_ICONS[i % MAP_NOTE_ICONS.length] ?? "pin",
      hidden: i % 2 === 0,
    })),
  ),
});
