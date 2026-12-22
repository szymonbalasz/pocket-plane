import { createEncounter } from "@server/features/combat-tracker/encounters";
import { applyHp } from "@server/features/combat-tracker/hp";
import { endCommand, startCommand } from "@server/features/combat-tracker/lifecycle";
import { rollCommand } from "@server/features/dice-roll-log/commands";
import { createEntity } from "@server/features/entities/commands";
import { defineFixture, type Refs, step } from "@server/features/fixtures-adapters/fixture-types";
import { createNote, seedNoteBody, setNotePlayedOn } from "@server/features/linked-notes/commands";
import { addItem } from "@server/features/party-board/commands";
import { lootAdd } from "@server/features/party-loot/commands";
import { COMBATANT_TYPE, ENCOUNTER_TYPE } from "@shared/combat-tracker/schemas";
import type { CreateEntityBody } from "@shared/entities/schemas";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { goblin } from "../../srd/monster/goblin";
import { publicRoll, TLINE, TLINE_AGO } from "./tline";

const KEY = "tline-ledger-open";
const { hpFormula: _hpFormula, ...goblinBlock } = goblin.statBlock;

/** Combatants in `seq` order after Start: party by name, then the Cutpurses. */
const WHO = { mira: 0, thorn: 1, cutpurse: 2, cutpurse2: 3 } as const;
const who = (r: Refs, k: keyof typeof WHO) => r.id(KEY, COMBATANT_TYPE, WHO[k]);
const hp = (
  target: keyof typeof WHO,
  kind: "damage" | "heal",
  amount: number,
  from: keyof typeof WHO,
) =>
  step(applyHp, (r) => ({
    combatantId: who(r, target),
    kind,
    amount,
    public: true,
    sourceId: who(r, from),
  }));

/**
 * TLINE §13, 7 days ago: the session with the recap note "The burnt ledger" (by player-1, dated that
 * day). One fight, its name the DM's only: Thorn kills Cutpurse (kills 1), Cutpurse 2 downs Mira
 * (down 1), Thorn heals her; Cutpurse 2 still stands. A hidden DM nat 20. Loot: "Duke's strongbox"
 * 420 gp, "Potion of healing" ×1 (merges: ×3).
 */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["tline-first-close", "town"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.ledger.open,
  steps: [
    publicRoll("Investigation", "player-1", 15),
    step(
      createEntity,
      (): CreateEntityBody => ({ kind: "monster", name: "Cutpurse", statBlock: goblinBlock }),
    ),
    step(createEncounter, (r) => ({
      name: TLINE.fight,
      partyCharacterIds: [r.id("char-mira", "entity"), r.id("char-thorn", "entity")],
      entries: [{ definitionId: r.id(KEY, "entity"), quantity: 2 }],
      createTokens: false,
      addHidden: false,
    })),
    step(startCommand, (r) => ({
      encounterId: r.id(KEY, ENCOUNTER_TYPE),
      sceneId: r.id("town", "scene"),
    })),
    hp("cutpurse", "damage", 12, "thorn"),
    hp("mira", "damage", 15, "cutpurse2"),
    hp("mira", "heal", 12, "thorn"),
    step(rollCommand, {
      expression: "1d20",
      category: "other",
      label: "TLINE-SECRET-ROLL",
      manual: { diceTotal: 20 },
      public: false,
    }),
    step(endCommand, (r) => ({ encounterId: r.id(KEY, ENCOUNTER_TYPE) })),
    step(lootAdd, { text: TLINE.strongbox, gp: 420 }),
    step(addItem, { name: TLINE.potion, qty: 1, notes: "" }),
    step(createNote, { title: TLINE.ledger, category: "session" }, { as: "player-1" }),
    step(setNotePlayedOn, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), playedOn: r.day() }), {
      as: "player-1",
    }),
    step(seedNoteBody, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), body: TLINE.ledgerBody }), {
      as: "player-1",
    }),
  ],
});
