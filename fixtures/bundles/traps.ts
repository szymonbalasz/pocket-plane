import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * TRAP §13: `base` + player-2; Mira (player-1, Fire Ward, concentrating on Bless) and Brakka
 * (player-2, temp HP 5) on the active battle scene "Trap Hall", with two hidden DM notes carrying
 * traps: "Pressure plate" and "Fire jet".
 */
export default defineBundle({
  name: "traps",
  includes: ["base"],
  fixtures: [
    "player-2",
    "images",
    "char-mira",
    "traps-brakka",
    "traps-mira",
    "traps-hall",
    "traps-notes",
  ],
});
