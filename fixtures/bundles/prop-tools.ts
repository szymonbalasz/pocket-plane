import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * PROPX §13 `prop-tools`: `map-variants` (`base`, `player-2`, Mira, a Goblin, the barrel, partial
 * fog on the active Harbour) + `propx-canopy` (a map-covering, over-token canopy and a chest under
 * it).
 */
export default defineBundle({
  name: "prop-tools",
  includes: ["map-variants"],
  fixtures: ["propx-canopy"],
});
