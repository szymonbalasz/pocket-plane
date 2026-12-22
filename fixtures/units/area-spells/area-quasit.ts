import { createEntity } from "@server/features/entities/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import type { CreateEntityBody } from "@shared/entities/schemas";
import { entityOf, putRowStep } from "../character-sheet-full/steps";

/**
 * AREA §13 `area-quasit`: custom "Quasit" (SRD 5.1 numbers) whose sheet has a "Magic Resistance"
 * Features row, so its adv switch starts on (FR-AREA-14, -15).
 */
export default defineFixture({
  key: "area-quasit",
  kind: "setup",
  requires: ["campaign"],
  ownerSpec: "area-spells",
  steps: [
    step(
      createEntity,
      (): CreateEntityBody => ({
        kind: "monster",
        name: "Quasit",
        statBlock: {
          size: "tiny",
          ac: 13,
          hpMax: 7,
          initBonus: 3,
          speed: 40,
          abilities: { str: 5, dex: 17, con: 10, int: 7, wis: 10, cha: 10 },
          attacks: [{ name: "Claws", toHit: 4, damage: "1d4+3", damageType: "piercing" }],
          cr: "1",
          type: "fiend",
        },
      }),
    ),
    putRowStep((r) => ({
      creatureId: entityOf(r, "area-quasit"),
      list: "features",
      row: {
        name: "Magic Resistance",
        source: "Quasit",
        text: "Advantage on saving throws against spells and other magical effects.",
      },
    })),
  ],
});
