import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * e2e alias for map-crash.e2e.ts (fix/play-safety, #489): = `overview-scenes` (an overview shown,
 * battle scenes, two players). It shows another scene, and state-changing specs never share a server.
 */
export default defineBundle({
  name: "map-crash-e2e",
  includes: ["overview-scenes"],
  fixtures: [],
});
