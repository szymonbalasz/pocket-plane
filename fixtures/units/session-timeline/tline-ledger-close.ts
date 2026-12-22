import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll, TLINE_AGO } from "./tline";

/** TLINE §13, 7 days ago: the ledger session's last line, 3 h after its first. */
export default defineFixture({
  key: "tline-ledger-close",
  kind: "setup",
  requires: ["tline-ledger-open"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.ledger.close,
  steps: [publicRoll("Athletics", "player-2", 11)],
});
