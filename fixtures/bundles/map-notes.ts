import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * MAPN §13: `base` + player-2, one battle scene (Town, active) and one overview (Phandalin, not
 * shown), with the trap (hidden DM note), the mill (shown DM note, two pictures) and player-1's note.
 */
export default defineBundle({
  name: "map-notes",
  includes: ["base"],
  fixtures: [
    "player-2",
    "images",
    "char-mira",
    "town",
    "ovw-phandalin",
    "mapn-trap",
    "mapn-mill",
    "mapn-player",
  ],
});
