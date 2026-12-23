// entities.delete (FR-ENT-14, OQ-ENT-07 decided 2026-12-19, DM: "block with guards"): a custom
// monster made by mistake is deleted for good, refused while anything still uses it. Characters
// and imported definitions are never deleted; a pet is released first (FR-ENT-33).
//
// Every reference to a creature is one of three kinds (`ENTITY_REFERENCES`; the schema-walk test
// fails on a foreign key to `entity.id` that isn't listed):
// - **blocks**: the delete is refused and the message says where it is used;
// - **owned**: deleted with the creature, in the same transaction, each listed in the event;
// - **kept / n/a**: history copies (log rows carry the name) or character-only columns.
import { CREATURE_SHEET_TYPE } from "@shared/character-sheet/sheet";
import { ROLL_MACRO_TYPE } from "@shared/dice-extras/macros";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { EntityDeleted } from "@shared/events/entities";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { defineCommand, IdSchema } from "../../commands/commands";
import { conflict, forbidden, invalid, notFound } from "../../commands/errors";
import type { Tx } from "../../db/client";
import {
  combatant,
  compendiumEntry,
  creatureSheet,
  encounter,
  encounterEntry,
  entity,
  rollMacro,
  ruleTrigger,
  scene,
  token,
} from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { getSheet } from "../character-sheet/sheet-rows";
import { toMacroRecord } from "../dice-extras/table-rows";
import { readTrigger, triggerChange } from "../effect-modifiers/trigger-commands";
import { dropTriggerStates } from "../effect-modifiers/trigger-state-writes";
import { unlinkCreature } from "../strongholds/details";
import { campaignOf, READ_ONLY_MESSAGE } from "./commands";
import { getRow, toEntityRecord } from "./rows";

export const DELETE = "entities.delete";

export const DeleteEntityInput = z.strictObject({ id: IdSchema });

export const CHARACTER_DELETE_MESSAGE = "Characters can't be deleted";
export const PET_DELETE_MESSAGE = "Release the pet first";
/** At most this many places are named in the refusal; the rest are counted. */
export const USES_SHOWN_MAX = 5;

/**
 * Every column that can hold a creature's id, classified (the schema-walk test reads the FK ones).
 * `table.column` uses the SQL names.
 */
export const ENTITY_REFERENCES = {
  blocks: [
    "token.definition_id",
    "encounter_entry.definition_id",
    "combatant.entity_id",
    "compendium_entry.definition_id", // imported monsters only; guarded anyway
    "entity.companion_of", // a pet is refused itself; only characters are owners
  ],
  owned: ["creature_sheet.entity_id", "rule_trigger.definition_id", "roll_macro.creature_id"],
  /** Always behind a combatant row (blocks), or character-only, or history with a name copy. */
  other: [
    "hp_change.target_entity_id", // needs a combatant of the creature
    "overview_item.character_id", // characters
    "effect.target_character_id", // characters
    "effect_preset.character_id", // characters
    "rule_trigger.character_id", // characters
    "character_gems.id", // characters
    "roll.actor_id", // log history, carries actor_name
    "roll.target_entity_id", // log history
    "entity.derived_from_id", // informational, no FK; a derived custom shows the base as (unknown)
    "compendium_entry.derived_from_id", // informational, no FK
  ],
} as const;

/**
 * Where a creature is used. `removable`: places the DM can clear (tokens, per scene; entries of
 * planned encounters), blocking order. `fought`: encounters that ran with it (a combatant row, or
 * an entry of a started / ended encounter); those can't be changed or deleted (FR-CBT-01), so the
 * creature stays for good.
 */
export function usesOf(
  tx: Pick<Tx, "select">,
  id: string,
): { removable: string[]; fought: string[] } {
  const removable: string[] = [];
  const tokens = tx
    .select({ scene: scene.name })
    .from(token)
    .innerJoin(scene, eq(scene.id, token.sceneId))
    .where(eq(token.definitionId, id))
    .all();
  for (const [name, n] of countBy(tokens.map((t) => t.scene))) {
    removable.push(n === 1 ? `a token on ${name}` : `${n} tokens on ${name}`);
  }
  const entries = tx
    .select({ name: encounter.name, status: encounter.status })
    .from(encounterEntry)
    .innerJoin(encounter, eq(encounter.id, encounterEntry.encounterId))
    .where(eq(encounterEntry.definitionId, id))
    .all();
  const combatants = tx
    .select({ name: encounter.name })
    .from(combatant)
    .innerJoin(encounter, eq(encounter.id, combatant.encounterId))
    .where(eq(combatant.entityId, id))
    .all();
  const fought = new Set([
    ...combatants.map((c) => c.name),
    ...entries.filter((e) => e.status !== "planned").map((e) => e.name),
  ]);
  const planned = new Set(entries.filter((e) => e.status === "planned").map((e) => e.name));
  for (const name of planned) if (!fought.has(name)) removable.push(`encounter ${name}`);
  const entry = tx
    .select({ id: compendiumEntry.id })
    .from(compendiumEntry)
    .where(eq(compendiumEntry.definitionId, id))
    .get();
  if (entry) removable.push("a compendium entry");
  return { removable, fought: [...fought] };
}

function countBy(xs: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

const listed = (xs: readonly string[]) =>
  xs.slice(0, USES_SHOWN_MAX).join(", ") +
  (xs.length > USES_SHOWN_MAX ? ` and ${xs.length - USES_SHOWN_MAX} more` : "");

/** The refusal: "Belamon is still used: a token on Gate, encounter Ambush. Remove those first." */
export function usedMessage(name: string, uses: readonly string[]): string {
  return `${name} is still used: ${listed(uses)}. Remove those first.`;
}

/** A creature that was in a fight can't be deleted (its combat history stays). */
export function foughtMessage(name: string, encounters: readonly string[]): string {
  const which = encounters.map((e) => `encounter ${e}`);
  return `${name} has been in a fight (${listed(which)}), so it can't be deleted. Rename or retag it instead.`;
}

/** `entities.delete`: guard, owned rows, the row, one event; DM only. */
export const deleteEntity = defineCommand({
  name: DELETE,
  input: DeleteEntityInput,
  execute({ id }, env): { entityId: string } {
    const { tx } = env;
    const row = getRow(tx, id);
    if (row && row.campaignId === null) throw forbidden(READ_ONLY_MESSAGE);
    const cid = campaignOf(env.actor);
    if (!row || row.campaignId !== cid) throw notFound("Definition not found");
    const before = toEntityRecord(row);
    if (before.kind === "character") {
      throw invalid(CHARACTER_DELETE_MESSAGE, [
        { path: ["id"], message: CHARACTER_DELETE_MESSAGE },
      ]);
    }
    if (before.companionOf !== null) throw conflict(PET_DELETE_MESSAGE);
    const uses = usesOf(tx, id);
    if (uses.fought.length > 0) throw conflict(foughtMessage(before.name, uses.fought));
    if (uses.removable.length > 0) throw conflict(usedMessage(before.name, uses.removable));

    const changes: RecordChange[] = [];
    // Owned: the NPC sheet (FR-CHARX-31).
    const sheet = getSheet(tx, id);
    if (sheet) {
      tx.delete(creatureSheet).where(eq(creatureSheet.entityId, id)).run();
      changes.push({ type: CREATURE_SHEET_TYPE, id, before: sheet, after: null });
    }
    // Owned: definition rule triggers (FR-MOD-28) with their state rows; `trigger_use` cascades.
    const triggers = tx
      .select({ id: ruleTrigger.id })
      .from(ruleTrigger)
      .where(eq(ruleTrigger.definitionId, id))
      .all()
      .map((t) => readTrigger(tx, t.id));
    for (const t of triggers) changes.push(...dropTriggerStates(env, t.id));
    if (triggers.length > 0) {
      const ids = triggers.map((t) => t.id);
      tx.delete(ruleTrigger).where(inArray(ruleTrigger.id, ids)).run();
      changes.push(...triggers.map((t) => triggerChange(t, null)));
    }
    // Owned: macros that roll as this creature (FR-DICEX-64); whole lists, so no order gaps.
    const macros = tx
      .select()
      .from(rollMacro)
      .where(and(eq(rollMacro.campaignId, cid), eq(rollMacro.creatureId, id)))
      .all()
      .map(toMacroRecord);
    if (macros.length > 0) {
      tx.delete(rollMacro)
        .where(
          inArray(
            rollMacro.id,
            macros.map((m) => m.id),
          ),
        )
        .run();
      changes.push(
        ...macros.map((m) => ({ type: ROLL_MACRO_TYPE, id: m.id, before: m, after: null })),
      );
    }
    // A stronghold's staff member stays, without the link (FR-HREP-02).
    changes.push(...unlinkCreature(env, id));
    tx.delete(entity).where(eq(entity.id, id)).run();
    changes.push({ type: ENTITY_TYPE, id, before, after: null });
    env.emit({
      type: EntityDeleted.type,
      campaignId: cid,
      payload: { entityId: id, name: before.name },
      changes,
    });
    return { entityId: id };
  },
});
