import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * SET §13: two campaigns (gems off in the first, on in the second), player-1 with Mira, the battle
 * scene Town and one uploaded sound, for every option of Settings → Campaign.
 */
export default defineBundle({
  name: "settings",
  includes: ["base"],
  fixtures: [
    "images",
    "char-mira",
    "town",
    "audio-chime",
    "campaign-second",
    "settings-second-gems",
  ],
});
