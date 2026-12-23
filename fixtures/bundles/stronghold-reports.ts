import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * HREP §13: `reminders-strongholds` + the room and staff details (slice 1) + a custom creature to
 * link staff to.
 */
export default defineBundle({
  name: "stronghold-reports",
  includes: ["reminders-strongholds"],
  fixtures: ["enemy-custom", "hold-greystone-details"],
});
