import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * HREP §13: `reminders-strongholds` + the room and staff details (slice 1), an upgrade and work
 * under way (slice 2), what defends it, report settings and an approved report (slice 3) + a custom
 * creature to link staff to.
 */
export default defineBundle({
  name: "stronghold-reports",
  includes: ["reminders-strongholds"],
  fixtures: [
    "enemy-custom",
    "hold-greystone-details",
    "hold-greystone-upgrade",
    "hold-greystone-defences",
    "hold-greystone-reports",
  ],
});
