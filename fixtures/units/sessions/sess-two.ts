import { applyHp } from "@server/features/combat-tracker/hp";
import { endCommand } from "@server/features/combat-tracker/lifecycle";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { NOTES_INTENTS, seedNoteBody } from "@server/features/linked-notes/commands";
import { addItem } from "@server/features/party-board/commands";
import { lootAdd } from "@server/features/party-loot/commands";
import { COMBATANT_TYPE, ENCOUNTER_TYPE } from "@shared/combat-tracker/schemas";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { SESSION_TYPE } from "@shared/sessions/schemas";
import { publicRoll } from "../session-timeline/tline";
import { SESS, SESS_AGO, saveSession } from "./sess";

const KEY = "sess-two";

/**
 * SESS §13, 7 days ago: "Session 2", where Session 1's fight ends (Thorn kills Smuggler). Recap by
 * player-2. Loot: 420 gp and a potion.
 */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["sess-one"],
  ownerSpec: "sessions",
  agoMinutes: SESS_AGO.two,
  steps: [
    publicRoll("Athletics", "player-2", 11),
    publicRoll("Perception", "player-1", 14),
    step(applyHp, (r) => ({
      combatantId: r.id("sess-one", COMBATANT_TYPE, 2),
      kind: "damage" as const,
      amount: 12,
      public: true,
      sourceId: r.id("sess-one", COMBATANT_TYPE, 1),
    })),
    step(endCommand, (r) => ({ encounterId: r.id("sess-one", ENCOUNTER_TYPE) })),
    step(lootAdd, { text: SESS.strongbox, gp: 420 }),
    step(addItem, { name: SESS.potion, qty: 1, notes: "" }),
    saveSession((r) => ({ name: SESS.two, date: r.day() })),
    {
      command: NOTES_INTENTS.writeRecap,
      input: (r: Refs) => ({ sessionId: r.id(KEY, SESSION_TYPE) }),
      as: "player-2",
    },
    step(seedNoteBody, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), body: SESS.twoRecap }), {
      as: "player-2",
    }),
  ],
});
