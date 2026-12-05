import { createEntity } from "@server/features/entities/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import type { CreateEntityBody } from "@shared/entities/schemas";
import { goblin } from "../../srd/monster/goblin";

const { hpFormula: _hpFormula, ...goblinBlock } = goblin.statBlock;
const humanoid = { ...goblinBlock, size: "medium" as const, type: "humanoid" as const };

/**
 * FR-ENT-45: tagged custom creatures in Fixture Campaign: "Grek the Cult Leader" (Named NPC,
 * Cult), "Town Guard" (Generic NPC) and "Spiritual Weapon" (Player: a summon template).
 */
export default defineFixture({
  key: "npc-tagged",
  kind: "setup",
  requires: ["campaign"],
  ownerSpec: "entities",
  steps: [
    step(
      createEntity,
      (): CreateEntityBody => ({
        kind: "monster",
        name: "Grek the Cult Leader",
        statBlock: { ...humanoid, ac: 15, hpMax: 33, cr: "2" },
        tags: ["Named NPC", "Cult"],
      }),
    ),
    step(
      createEntity,
      (): CreateEntityBody => ({
        kind: "monster",
        name: "Town Guard",
        statBlock: { ...humanoid, ac: 16, hpMax: 11, cr: "1/8" },
        tags: ["Generic NPC"],
      }),
    ),
    step(
      createEntity,
      (): CreateEntityBody => ({
        kind: "monster",
        name: "Spiritual Weapon",
        statBlock: { ...goblinBlock, size: "small", ac: 10, hpMax: 1, cr: "0", attacks: [] },
        tags: ["Player"],
      }),
    ),
  ],
});
