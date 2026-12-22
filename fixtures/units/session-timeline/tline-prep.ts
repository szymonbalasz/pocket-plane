import { rollCommand } from "@server/features/dice-roll-log/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { TLINE, TLINE_AGO } from "./tline";

/** TLINE §13, 3 days ago: a prep night, one hidden DM roll. Not a table session. */
export default defineFixture({
  key: "tline-prep",
  kind: "setup",
  requires: ["tline-ledger-close"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.prep,
  steps: [
    step(rollCommand, {
      expression: "1d20",
      category: "other",
      label: TLINE.prep,
      manual: { diceTotal: 13 },
      public: false,
    }),
  ],
});
