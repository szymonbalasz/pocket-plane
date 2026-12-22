import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import { editStep, entityOf, putRowStep } from "../character-sheet-full/steps";

/**
 * AREA §13 `area-mira`: Mira casts with WIS at spell save DC **15** (override) and has "Fireball"
 * (8d6 fire) and "Sacred Flame" (1d8 radiant), both DEX saves without `onSuccess`.
 */
export default defineFixture({
  key: "area-mira",
  kind: "setup",
  requires: ["char-mira"],
  ownerSpec: "area-spells",
  steps: [
    editStep((r) => ({
      creatureId: entityOf(r, "char-mira"),
      set: {
        spellcasting: { ability: "wis", slots: { "3": 3 } },
        overrides: { spellDc: { value: 15 } },
      },
    })),
    putRowStep((r) => ({
      creatureId: entityOf(r, "char-mira"),
      list: "spells",
      row: {
        name: "Fireball",
        level: 3,
        roll: "save",
        saveAbility: "dex",
        damage: "8d6",
        damageType: "fire",
      },
    })),
    putRowStep((r) => ({
      creatureId: entityOf(r, "char-mira"),
      list: "spells",
      row: {
        name: "Sacred Flame",
        level: 0,
        roll: "save",
        saveAbility: "dex",
        damage: "1d8",
        damageType: "radiant",
      },
    })),
  ],
});
