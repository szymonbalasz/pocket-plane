import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll, TLINE_AGO } from "./tline";

/** TLINE §13, 1 day ago: the newest session's last line, 3 h after its first. */
export default defineFixture({
  key: "tline-last-close",
  kind: "setup",
  requires: ["tline-last-open"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.last.close,
  steps: [publicRoll("Persuasion", "player-2", 8)],
});
