import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * MAPN §13 walkthrough step 9: `base` + player-2 and Town (active) at the DM's cap: 100 DM notes,
 * every other one hidden (`mapn-crowd`). Pan and zoom stay smooth; the DM's 101st is refused, a
 * player's first still goes in.
 */
export default defineBundle({
  name: "map-notes-crowd",
  includes: ["base"],
  fixtures: ["player-2", "images", "char-mira", "town", "mapn-crowd"],
});
