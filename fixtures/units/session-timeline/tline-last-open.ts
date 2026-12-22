import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll, TLINE_AGO } from "./tline";

/** TLINE §13, 1 day ago: the newest session opens. No recap note, no loot. */
export default defineFixture({
  key: "tline-last-open",
  kind: "setup",
  requires: ["tline-prep"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.last.open,
  steps: [publicRoll("Survival", "player-1", 14)],
});
