import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** e2e alias of `sessions-managed` for stats-sessions.e2e.ts: state-changing specs never share a server. */
export default defineBundle({
  name: "stats-sessions-e2e",
  includes: ["sessions-managed"],
  fixtures: [],
});
