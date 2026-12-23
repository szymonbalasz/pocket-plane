import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { saveSession } from "../sessions/sess";
import { TLINE, TLINE_AGO } from "./tline";

/** SESS §13, 1 day ago: the newest table session is a stored one, without a recap or loot. */
export default defineFixture({
  key: "tline-last-session",
  kind: "setup",
  requires: ["tline-last-close"],
  ownerSpec: "sessions",
  agoMinutes: TLINE_AGO.last.open,
  steps: [saveSession((r) => ({ name: TLINE.lastSession, date: r.day() }))],
});
