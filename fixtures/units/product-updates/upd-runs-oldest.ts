import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { seedRuns } from "@server/features/product-updates/fixture-commands";
import { UPD, UPD_AGO } from "./upd";

/** UPD §13, 40 days ago: one update's first run, and the mark that the feature has run before. */
export default defineFixture({
  key: "upd-runs-oldest",
  kind: "setup",
  requires: [],
  ownerSpec: "product-updates",
  agoMinutes: UPD_AGO.oldest,
  steps: [step(seedRuns, { ids: [UPD.oldest] })],
});
