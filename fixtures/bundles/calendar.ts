import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * CAL §13: the calendar on and set up with three events (one DM only, one yearly), two players and
 * a second campaign without a calendar.
 */
export default defineBundle({
  name: "calendar",
  includes: ["base"],
  fixtures: ["player-2", "cal-set-up", "cal-events", "campaign-second"],
});
