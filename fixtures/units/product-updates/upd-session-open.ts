import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { publicRoll } from "../session-timeline/tline";
import { saveSession } from "../sessions/sess";
import { UPD_AGO } from "./upd";

/** UPD §13, 3 days ago: the last session, stored, opens with a player's roll. */
export default defineFixture({
  key: "upd-session-open",
  kind: "setup",
  requires: ["char-mira"],
  ownerSpec: "product-updates",
  agoMinutes: UPD_AGO.session.open,
  steps: [
    saveSession((r) => ({ name: "Session 1", date: r.day() })),
    publicRoll("Perception", "player-1", 12),
  ],
});
