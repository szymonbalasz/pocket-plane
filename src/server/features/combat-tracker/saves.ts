// Saves against a save card (area-spells). `cbt.rollSaves` (FR-AREA-10–13): one transaction rolls
// up to 20 creatures' saves with the card's ability, stores them on the card (`card-saves`, DM
// only) and writes one `cbt.saves` line (FR-AREA-21–23). Who may read a creature's save is one
// rule in two layers, asked by the line here and by the outcome lines' words at Apply
// (FR-AREA-20), so the two can't drift apart: `creatureListed` per creature, `savesShown` per line.

import { characterRolls } from "@shared/character-sheet/logic";
import type { SaveLogDmItem, SavesLogDmPayload } from "@shared/combat-tracker/saves-kind";
import {
  CARD_SAVES_MAX,
  type CardSaveTarget,
  CBT_INTENTS,
  type CombatantRecord,
  DAMAGE_CARD_KIND,
  DamageCardPayload,
  type EncounterRecord,
  LOG_KIND_SAVES,
  RollSavesInput,
  type RollSavesResult,
} from "@shared/combat-tracker/schemas";
import { categoryPublic } from "@shared/dice-roll-log/schemas";
import { SavesRolled } from "@shared/events/combat-tracker";
import { eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { cardSaves } from "../../db/schema";
import { dice, gameLog } from "../dice-roll-log";
import { creatureGuard } from "../dice-roll-log/roll-guard";
import { readSettings } from "../dice-roll-log/settings";
import { loadNotification } from "../notifications/helpers";
import { activeCombatant, statsOf } from "./guards";
import { combatantVisibility } from "./records";
import { cardSavesChange, getCombatant, readEncounter, savesOfCard } from "./rows";

const seen = (c: CombatantRecord) => combatantVisibility(c) !== "hidden";

/**
 * FR-AREA-22, per creature: may a saves line name it? Not hidden from players, and not kept back
 * by the roll guard (hidden by its token or fog, or renamed).
 */
export function creatureListed(
  env: CommandEnv,
  enc: EncounterRecord,
): (c: CombatantRecord) => boolean {
  const guarded = creatureGuard(env, enc.campaignId, enc.id);
  return (c) => seen(c) && !guarded(c);
}

/** FR-AREA-22, per line: the DM shows saving throws and the attacker isn't hidden from players. */
export const savesShown = (env: CommandEnv, enc: EncounterRecord, attacker: CombatantRecord) =>
  seen(attacker) && categoryPublic(readSettings(env.tx, enc.campaignId), "saving-throw");

/** FR-AREA-20: may players read this creature's save against `attacker`'s card? Both layers. */
export function saveReaders(
  env: CommandEnv,
  enc: EncounterRecord,
  attacker: CombatantRecord,
): (c: CombatantRecord) => boolean {
  return savesShown(env, enc, attacker) ? creatureListed(env, enc) : () => false;
}

/** FR-AREA-11: the target already has a save the DM's popup didn't show. */
export const SAVES_JUST_ROLLED = "Saves were just rolled";

export const rollSaves = defineCommand({
  name: CBT_INTENTS.rollSaves,
  input: RollSavesInput,
  roles: ["dm"],
  execute(input, env): RollSavesResult {
    const card = loadNotification(env, input.cardId);
    if (card.kind !== DAMAGE_CARD_KIND) throw notFound("Damage card not found");
    const p = DamageCardPayload.parse(card.payload);
    const enc = readEncounter(env.tx, p.encounterId);
    if (enc.status !== "started") throw conflict("Encounter has ended");
    if (card.state !== "pending") throw conflict("No longer pending");
    const { saveDc } = p;
    if (!saveDc) throw invalid("This card has no save");
    // Every refusal before the first die (FR-AREA-11).
    const old = savesOfCard(env.tx, card.id);
    const targets = input.targets.map((t, i) => {
      const { c } = activeCombatant(env, t.targetId);
      const refuse = (message: string) =>
        invalid(message, [{ path: ["targets", i, "targetId"], message }]);
      if (c.id === p.attackerId) throw refuse("The attacker is never its own target");
      if (c.kind === "pc") throw refuse("Players roll their own saves");
      const had = old?.targets.find((s) => s.targetId === c.id);
      if (had && had.rollId !== t.replaces) throw conflict(SAVES_JUST_ROLLED);
      return { c, mode: t.mode };
    });

    const listed = creatureListed(env, enc);
    const skipped: string[] = [];
    const rolled: CardSaveTarget[] = [];
    const dmItems: SaveLogDmItem[] = [];
    const publicItems: { name: string; total: number; success: boolean }[] = [];
    const rollIds: string[] = [];
    const dmRollIds: string[] = [];
    for (const { c, mode } of targets) {
      const spec = characterRolls(statsOf(env, c), "save", saveDc.ability)?.[0];
      if (!spec) {
        skipped.push(c.id);
        continue;
      }
      const r = dice.evaluate(env, {
        expression: spec.expression,
        mode,
        category: spec.category,
        label: spec.label,
        actor: { kind: "entity", id: c.entityId, name: c.name },
        source: "cbt",
        subject: { creature: { combatantId: c.id }, roll: "save", ability: saveDc.ability },
      });
      const item = dice.rollPayloadItem(r);
      const success = item.total >= saveDc.dc;
      const line = { name: c.name, total: item.total, success };
      const names = dice.rollDmPayload([r])?.items?.[0]?.mods;
      rolled.push({
        targetId: c.id,
        rollId: r.id,
        asked: mode,
        mode: r.mode,
        total: item.total,
        success,
      });
      dmItems.push({
        ...line,
        mode: r.mode,
        expression: r.expression,
        dice: r.dice.map((d) => [d.value, d.kept]),
        constant: r.constant,
        ...(item.mods?.length
          ? {
              mods: item.mods.map((m, k) => ({
                label: names?.[k]?.label ?? m.label ?? "(DM)",
                value: m.value,
              })),
            }
          : {}),
      });
      // FR-AREA-23: the entry lists only the listed creatures' d20s.
      const [d20, ...bonus] = dice.rollIdsOf(r) as [string, ...string[]];
      if (listed(c)) {
        publicItems.push(line);
        rollIds.push(d20);
      } else dmRollIds.push(d20);
      dmRollIds.push(...bonus);
    }
    if (rolled.length === 0) return { entryId: null, skipped };

    const again = new Set(rolled.map((s) => s.targetId));
    const kept = (old?.targets ?? []).filter((s) => !again.has(s.targetId));
    const next = [...kept, ...rolled].slice(-CARD_SAVES_MAX);
    if (old) {
      env.tx.update(cardSaves).set({ targets: next }).where(eq(cardSaves.id, old.id)).run();
    } else {
      env.tx
        .insert(cardSaves)
        .values({
          id: env.ctx.ids.next(),
          campaignId: enc.campaignId,
          encounterId: enc.id,
          cardId: card.id,
          targets: next,
          createdAt: env.ctx.clock.iso(),
        })
        .run();
    }
    const attacker = getCombatant(env.tx, enc.campaignId, p.attackerId);
    const dmPayload: SavesLogDmPayload = {
      dc: saveDc.dc,
      saves: dmItems,
      ...(dmRollIds.length ? { rollIds: dmRollIds } : {}),
    };
    const entry = gameLog.append(env, {
      kind: LOG_KIND_SAVES,
      category: "saving-throw",
      actorName: p.attackerName,
      payload: { attackName: p.attackName, ability: saveDc.ability, saves: publicItems },
      dmPayload,
      rollIds,
      encounterId: enc.id,
      public: publicItems.length > 0 && savesShown(env, enc, attacker),
    });
    env.emit({
      type: SavesRolled.type,
      campaignId: enc.campaignId,
      payload: { cardId: card.id, encounterId: enc.id, entryId: entry.id },
      changes: [cardSavesChange(old, savesOfCard(env.tx, card.id)), entry],
    });
    return { entryId: entry.id, skipped };
  },
});
