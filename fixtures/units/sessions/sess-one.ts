import { createEncounter } from "@server/features/combat-tracker/encounters";
import { applyHp } from "@server/features/combat-tracker/hp";
import { startCommand } from "@server/features/combat-tracker/lifecycle";
import { createEntity } from "@server/features/entities/commands";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { NOTES_INTENTS, seedNoteBody } from "@server/features/linked-notes/commands";
import { COMBATANT_TYPE, ENCOUNTER_TYPE } from "@shared/combat-tracker/schemas";
import type { CreateEntityBody } from "@shared/entities/schemas";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { SESSION_TYPE } from "@shared/sessions/schemas";
import { goblin } from "../../srd/monster/goblin";
import { publicRoll } from "../session-timeline/tline";
import { SESS, SESS_AGO, saveSession } from "./sess";

const KEY = "sess-one";
const { hpFormula: _hpFormula, ...goblinBlock } = goblin.statBlock;

/**
 * SESS §13, 14 days ago: "Session 1", both players roll. Its fight starts (Thorn hurts Smuggler)
 * and isn't over. Recap by player-1. Combatants after Start: Mira, Thorn, Smuggler.
 */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["char-mira", "char-thorn", "player-2", "town"],
  ownerSpec: "sessions",
  agoMinutes: SESS_AGO.one,
  steps: [
    publicRoll("Investigation", "player-1", 15),
    publicRoll("Stealth", "player-2", 9),
    step(
      createEntity,
      (): CreateEntityBody => ({ kind: "monster", name: "Smuggler", statBlock: goblinBlock }),
    ),
    step(createEncounter, (r) => ({
      name: SESS.fight,
      partyCharacterIds: [r.id("char-mira", "entity"), r.id("char-thorn", "entity")],
      entries: [{ definitionId: r.id(KEY, "entity"), quantity: 1 }],
      createTokens: false,
      addHidden: false,
    })),
    step(startCommand, (r) => ({
      encounterId: r.id(KEY, ENCOUNTER_TYPE),
      sceneId: r.id("town", "scene"),
    })),
    step(applyHp, (r) => ({
      combatantId: r.id(KEY, COMBATANT_TYPE, 2),
      kind: "damage" as const,
      amount: 3,
      public: true,
      sourceId: r.id(KEY, COMBATANT_TYPE, 1),
    })),
    saveSession((r) => ({ name: SESS.one, date: r.day() })),
    {
      command: NOTES_INTENTS.writeRecap,
      input: (r: Refs) => ({ sessionId: r.id(KEY, SESSION_TYPE) }),
      as: "player-1",
    },
    step(seedNoteBody, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), body: SESS.oneRecap }), {
      as: "player-1",
    }),
  ],
});
