import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { seedRuns } from "@server/features/product-updates/fixture-commands";
import { UPD, UPD_AGO } from "./upd";

/** UPD §13, 10 days ago: a second update's first run, before the last session. */
export default defineFixture({
  key: "upd-runs-older",
  kind: "setup",
  requires: ["upd-runs-oldest"],
  ownerSpec: "product-updates",
  agoMinutes: UPD_AGO.older,
  steps: [step(seedRuns, { ids: [UPD.older] })],
});
