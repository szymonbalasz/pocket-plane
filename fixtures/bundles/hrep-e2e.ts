import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** `e2e/stronghold-reports.e2e.ts`: its own copy of `stronghold-reports` (the spec edits it). */
export default defineBundle({
  name: "hrep-e2e",
  includes: ["stronghold-reports"],
  fixtures: [],
});
