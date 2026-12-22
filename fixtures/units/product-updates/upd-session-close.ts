import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll } from "../session-timeline/tline";
import { UPD_AGO } from "./upd";

/** UPD §13, 3 days ago: the last session's last line, 2 h after its first. */
export default defineFixture({
  key: "upd-session-close",
  kind: "setup",
  requires: ["upd-session-open"],
  ownerSpec: "product-updates",
  agoMinutes: UPD_AGO.session.close,
  steps: [publicRoll("Stealth", "player-1", 9)],
});
