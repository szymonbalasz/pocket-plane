import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { saveSession } from "../sessions/sess";

/** The name of the stats bundles' one stored session. */
export const STATS_SESSION = "Session 1";

/**
 * SESS §9 (`stats-past`, so every stats and recap bundle): the evening the past fights, the Ambush and
 * the rolls happened on is a stored session: Stats and Recap show stored sessions only.
 */
export default defineFixture({
  key: "st-session",
  kind: "setup",
  requires: ["town"],
  ownerSpec: "stats",
  steps: [saveSession((r) => ({ name: STATS_SESSION, date: r.day() }))],
});
