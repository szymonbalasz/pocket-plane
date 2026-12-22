// Saves against a save card (area-spells). `saveReaders` (FR-AREA-20, -22): the one rule for which
// creatures' saves players may read, asked by the outcome lines' words at Apply and by the saves
// line, so the two can't drift apart.
import type { CombatantRecord, EncounterRecord } from "@shared/combat-tracker/schemas";
import { categoryPublic } from "@shared/dice-roll-log/schemas";
import type { CommandEnv } from "../../commands/commands";
import { creatureGuard } from "../dice-roll-log/roll-guard";
import { readSettings } from "../dice-roll-log/settings";
import { combatantVisibility } from "./records";

/**
 * FR-AREA-20, -22: may players read this creature's save against `attacker`'s card? Only while the
 * DM shows saving throws, with neither of the two hidden from players, and with the creature not
 * kept back by the roll guard (hidden by its token or fog, or renamed).
 */
export function saveReaders(
  env: CommandEnv,
  enc: EncounterRecord,
  attacker: CombatantRecord,
): (c: CombatantRecord) => boolean {
  const seen = (c: CombatantRecord) => combatantVisibility(c) !== "hidden";
  if (!categoryPublic(readSettings(env.tx, enc.campaignId), "saving-throw") || !seen(attacker)) {
    return () => false;
  }
  const guarded = creatureGuard(env, enc.campaignId, enc.id);
  return (c) => seen(c) && !guarded(c);
}
