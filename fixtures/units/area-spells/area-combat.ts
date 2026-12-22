import { createEncounter } from "@server/features/combat-tracker/encounters";
import { rollInitiative } from "@server/features/combat-tracker/initiative";
import { startCommand } from "@server/features/combat-tracker/lifecycle";
import { nextTurn } from "@server/features/combat-tracker/turns";
import { setCategoryPublic } from "@server/features/dice-roll-log/settings";
import { applyPreset, putPreset } from "@server/features/effect-modifiers/commands";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { COMBATANT_TYPE, ENCOUNTER_TYPE } from "@shared/combat-tracker/schemas";
import { EFFECT_PRESET_TYPE } from "@shared/effect-modifiers/schemas";
import { ENTITY_TYPE, IMPORTED_ENTITY_TYPE } from "@shared/entities/schemas";

/** Combatants in `seq` order after Start: party by name, then the goblins, then the Quasit. */
export const AREA_COMBAT = { mira: 0, thorn: 1, goblin1: 2, hidden: 8, warded: 9, cloaked: 10 };

const enc = (r: Refs) => r.id("area-combat", ENCOUNTER_TYPE);

const pc = (k: "mira" | "thorn", d20: number) =>
  step(rollInitiative, (r) => ({
    combatantIds: [r.id("area-combat", COMBATANT_TYPE, AREA_COMBAT[k])],
    manual: { diceTotal: d20 },
  }));

/**
 * AREA §13 `area-combat`: "Warren Raid" started on Goblin Warren (9 goblins and the Quasit, each
 * bound to its token), round 1; saving throws shown to players; "Fire Ward" (fire resistance) on
 * Goblin 8.
 */
export default defineFixture({
  key: "area-combat",
  kind: "setup",
  requires: ["area-hall", "area-mira"],
  ownerSpec: "area-spells",
  steps: [
    step(setCategoryPublic, { category: "saving-throw", public: true }),
    step(createEncounter, (r) => ({
      name: "Warren Raid",
      partyCharacterIds: null,
      entries: [
        { definitionId: r.id("enemy-1", IMPORTED_ENTITY_TYPE), quantity: 9 },
        { definitionId: r.id("area-quasit", ENTITY_TYPE), quantity: 1 },
      ],
    })),
    step(startCommand, (r) => ({ encounterId: enc(r), sceneId: r.id("area-hall", "scene") })),
    // The monsters rolled at Start; the party by hand, so Next has everyone's initiative.
    pc("mira", 18),
    pc("thorn", 12),
    step(putPreset, {
      preset: {
        characterId: null,
        name: "Fire Ward",
        modifiers: [{ kind: "defense", types: ["fire"], level: "resistance" }],
        durationRounds: null,
        concentration: false,
        note: "",
      },
    }),
    step(applyPreset, (r) => ({
      targets: [{ combatantId: r.id("area-combat", COMBATANT_TYPE, AREA_COMBAT.warded) }],
      preset: { presetId: r.id("area-combat", EFFECT_PRESET_TYPE) },
    })),
    step(nextTurn, (r) => ({ encounterId: enc(r), expectedRound: 0, expectedTurnId: null })),
  ],
});
