import { setTempHp } from "@server/features/combat-extras/play-state";
import { createEntity } from "@server/features/entities/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { type CreateEntityBody, ENTITY_TYPE } from "@shared/entities/schemas";

/**
 * TRAP §13 `traps-brakka`: character "Brakka", owned by `player-2` (MOD's `char-brakka` is
 * player-1's), Barbarian 5, HP 55, DEX 12, **temp HP 5**: a full 14 takes the 5 temp HP, then 9.
 */
export default defineFixture({
  key: "traps-brakka",
  kind: "setup",
  requires: ["player-2"],
  ownerSpec: "traps",
  steps: [
    step(
      createEntity,
      (r): CreateEntityBody => ({
        kind: "character",
        name: "Brakka",
        ownerPlayerId: r.id("player-2", "player"),
        statBlock: {
          size: "medium",
          ac: 14,
          hpMax: 55,
          initBonus: 1,
          speed: 30,
          abilities: { str: 18, dex: 12, con: 16, int: 8, wis: 12, cha: 10 },
          saveProficiencies: ["str", "con"],
          attacks: [{ name: "Greataxe", toHit: 7, damage: "1d12+4", damageType: "slashing" }],
          level: 5,
          className: "Barbarian",
        },
      }),
    ),
    step(setTempHp, (r) => ({
      target: { characterId: r.id("traps-brakka", ENTITY_TYPE) },
      value: 5,
    })),
  ],
});
