import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { hiddenRoll, SESS, SESS_AGO } from "./sess";

/** SESS §13, 3 days ago: the DM tests something, hidden rolls only. In no session. */
export default defineFixture({
  key: "sess-prep",
  kind: "setup",
  requires: ["sess-two"],
  ownerSpec: "sessions",
  agoMinutes: SESS_AGO.prep,
  steps: [hiddenRoll(SESS.prep), hiddenRoll(SESS.prep)],
});
