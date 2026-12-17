import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** TRAP §13 (S2 e2e): `traps` + the sprung Pressure plate, closed (Mira rolled, Brakka declined). */
export default defineBundle({
  name: "traps-apply",
  includes: ["traps"],
  fixtures: ["traps-request-closed"],
});
