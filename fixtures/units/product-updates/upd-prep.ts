import { rollCommand } from "@server/features/dice-roll-log/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { UPD_AGO } from "./upd";

/** UPD §13, yesterday: a hidden DM roll while preparing. It is no session (OQ-UPD-02). */
export default defineFixture({
  key: "upd-prep",
  kind: "setup",
  requires: ["upd-session-close"],
  ownerSpec: "product-updates",
  agoMinutes: UPD_AGO.prep,
  steps: [
    step(rollCommand, {
      expression: "1d20",
      category: "other",
      label: "Trying the dice",
      manual: { diceTotal: 13 },
      public: false,
    }),
  ],
});
