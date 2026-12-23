import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { saveSession } from "../sessions/sess";
import { TLINE, TLINE_AGO } from "./tline";

/** SESS §13, 14 days ago: the first table session is a stored one, without a recap. */
export default defineFixture({
  key: "tline-first-session",
  kind: "setup",
  requires: ["tline-first-close"],
  ownerSpec: "sessions",
  agoMinutes: TLINE_AGO.first.open,
  steps: [saveSession((r) => ({ name: TLINE.firstSession, date: r.day() }))],
});
