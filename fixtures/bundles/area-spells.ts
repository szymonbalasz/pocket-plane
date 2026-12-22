import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * AREA §13: `base` + player-2; "Warren Raid" running on Goblin Warren: Mira (player-1, DC 15,
 * Fireball and Sacred Flame), Thorn (player-2), Goblins (one hidden, one renamed "Cloaked figure",
 * one with Fire Ward), a Quasit with Magic Resistance, a kept template "Fog Cloud"; the SRD texts
 * of both spells.
 */
export default defineBundle({
  name: "area-spells",
  includes: ["base"],
  fixtures: [
    "player-2",
    "images",
    "char-mira",
    "char-thorn",
    "enemy-1",
    "area-spell-texts",
    "area-quasit",
    "area-mira",
    "area-hall",
    "area-combat",
  ],
});
