import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { seedOldShape } from "@server/features/sessions/upgrade";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { TLINE_AGO } from "./tline";

/** SESS §13, 7 days ago, before stored sessions: "The burnt ledger" is a recap by its own date. */
export default defineFixture({
  key: "tline-ledger-old",
  kind: "setup",
  requires: ["tline-ledger-close"],
  ownerSpec: "sessions",
  agoMinutes: TLINE_AGO.ledger.open,
  steps: [
    step(seedOldShape, (r) => ({
      noteId: r.id("tline-ledger-open", NOTE_TYPE),
      playedOn: r.day(),
    })),
  ],
});
