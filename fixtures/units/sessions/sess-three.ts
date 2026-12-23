import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { SESS, SESS_AGO, saveSession } from "./sess";

/** SESS §13, 2 days ago: "Session 3", roleplay only: not a line in the log, no recap. */
export default defineFixture({
  key: "sess-three",
  kind: "setup",
  requires: ["sess-prep"],
  ownerSpec: "sessions",
  agoMinutes: SESS_AGO.three,
  steps: [saveSession((r) => ({ name: SESS.three, date: r.day() }))],
});
