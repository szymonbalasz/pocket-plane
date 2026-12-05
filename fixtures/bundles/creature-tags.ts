import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * ENT §13 `creature-tags` (FR-ENT-45): `base` + Mira and her Owlbear (Players), `npc-tagged`
 * (Named NPC, Generic NPC, a Player-tagged summon template), the untagged Elite Goblin Warrior
 * (Monsters) and the imported goblin and wolf.
 */
export default defineBundle({
  name: "creature-tags",
  includes: ["base"],
  fixtures: [
    "char-mira",
    "enemy-1",
    "enemy-2",
    "enemy-custom",
    "images",
    "town",
    "battlemap",
    "cp-srd",
    "pet-owlbear",
    "npc-tagged",
  ],
});
