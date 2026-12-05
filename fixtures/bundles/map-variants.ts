import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * MVAR §13 `map-variants`: `base` + `player-2`; scene "Harbour" (active) with its three same-size
 * maps, Mira (player-1), a Goblin, a barrel prop, a wall with a door and partial fog (`harbour`).
 */
export default defineBundle({
  name: "map-variants",
  includes: ["base"],
  fixtures: ["player-2", "char-mira", "enemy-1", "images", "scn-prop-images", "harbour"],
});
