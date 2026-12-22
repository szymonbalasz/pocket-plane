import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * TLINE §13 `sessions-loot-e2e`: `sessions` under its own name, so `e2e/loot-sessions.e2e.ts` runs
 * on a server of its own (it starts a new session). No new unit.
 */
export default defineBundle({
  name: "sessions-loot-e2e",
  includes: ["sessions"],
  fixtures: [],
});
