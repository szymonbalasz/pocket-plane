// Magic Resistance (FR-AREA-14): which monsters of an encounter have a trait of that name, for the
// popup's adv switch. Imported: its compendium entry's traits. Custom: its sheet's Features rows;
// without any, the creature it derives from. A DM read, never on the wire to players.
import type { BodyOf } from "@shared/compendium/schemas";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client";
import { combatant, compendiumEntry, creatureSheet, entity } from "../../db/schema";
import { getEncounter } from "./rows";

type Read = Pick<Tx, "select">;

/** "Magic Resistance", "magic resistance (Recharge 5-6)": case and a trailing bracket ignored. */
export const isMagicResistance = (name: string): boolean =>
  name
    .replace(/\s*[([][^()[\]]*[)\]]\s*$/, "")
    .trim()
    .toLowerCase() === "magic resistance";

function resists(tx: Read, entityId: string, visited: Set<string>): boolean {
  if (visited.has(entityId)) return false;
  visited.add(entityId);
  const e = tx
    .select({ campaignId: entity.campaignId, derivedFromId: entity.derivedFromId })
    .from(entity)
    .where(eq(entity.id, entityId))
    .get();
  if (!e) return false;
  if (e.campaignId === null) {
    const entries = tx
      .select({ body: compendiumEntry.body })
      .from(compendiumEntry)
      .where(and(eq(compendiumEntry.definitionId, entityId), eq(compendiumEntry.kind, "monster")))
      .all();
    return entries.some((x) =>
      (x.body as BodyOf<"monster">).traits.some((t) => isMagicResistance(t.name)),
    );
  }
  const sheet = tx
    .select({ features: creatureSheet.features })
    .from(creatureSheet)
    .where(eq(creatureSheet.entityId, entityId))
    .get();
  const rows = (sheet?.features ?? []) as { name: string }[];
  if (rows.length > 0) return rows.some((f) => isMagicResistance(f.name));
  return e.derivedFromId !== null && resists(tx, e.derivedFromId, visited);
}

/** The encounter's monster combatants with Magic Resistance; another campaign's → `not_found`. */
export function magicResistantCombatants(tx: Read, campaignId: string, encounterId: string) {
  const enc = getEncounter(tx as Tx, campaignId, encounterId);
  const answers = new Map<string, boolean>();
  return tx
    .select({ id: combatant.id, entityId: combatant.entityId })
    .from(combatant)
    .where(and(eq(combatant.encounterId, enc.id), eq(combatant.kind, "monster")))
    .all()
    .filter((c) => {
      const known = answers.get(c.entityId) ?? resists(tx, c.entityId, new Set());
      answers.set(c.entityId, known);
      return known;
    })
    .map((c) => c.id);
}
