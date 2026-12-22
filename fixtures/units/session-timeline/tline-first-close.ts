import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll, TLINE_AGO } from "./tline";

/** TLINE §13, 14 days ago: the first session's last line, 3 h after its first. No recap note. */
export default defineFixture({
  key: "tline-first-close",
  kind: "setup",
  requires: ["tline-first-open"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.first.close,
  steps: [publicRoll("Stealth", "player-2", 9)],
});
