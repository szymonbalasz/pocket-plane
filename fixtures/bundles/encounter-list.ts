import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * CBT §13 `encounter-list` (FR-CBT-183–191) = `base` + player-2, both characters, three enemies,
 * images, town, battlemap, `enc-list`: folders, planned encounters with scenes, one ended.
 */
export default defineBundle({
  name: "encounter-list",
  includes: ["base"],
  fixtures: [
    "player-2",
    "char-mira",
    "char-thorn",
    "enemy-1",
    "enemy-2",
    "enemy-custom",
    "images",
    "town",
    "battlemap",
    "enc-list",
  ],
});
