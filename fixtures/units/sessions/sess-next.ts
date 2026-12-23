import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { SESSION_TYPE } from "@shared/sessions/schemas";
import { SESS, saveDmNote, saveSession } from "./sess";

const KEY = "sess-next";

/** SESS §13, now: an upcoming session with a DM note. Players never learn of either. */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["sess-three"],
  ownerSpec: "sessions",
  steps: [
    saveSession({ name: SESS.next, date: SESS.nextDate }),
    saveDmNote((r) => ({ id: r.id(KEY, SESSION_TYPE), version: 0, text: SESS.note })),
  ],
});
