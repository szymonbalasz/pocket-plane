// Traps `dicex.applyOutcome` (FR-TRAP-04–11): the DM applies a closed request's outcome. One
// transaction: the condition (cbtx `addEffects`, its own `EffectsAdded`, before the damage so an
// incapacitating condition ends concentration before any concentration card is made), then per row
// `hpRules.apply` with the amount (FR-TRAP-07; 0 → no HP call), one `dicex.outcome` line per target
// (audience = the target's answer audience, FR-TRAP-09), the damage roll line revealed iff the
// request's results are public, the `applied` stamp and `RequestOutcomeApplied`; then the
// concentration cards (`hpRules.after`). No combat card, no `hp_change` row (FR-TRAP-11); not
// undoable (FR-TRAP-10).
import { AddEffectInput } from "@shared/combat-extras/intents";
import {
  DICEX_REQUEST_INTENTS,
  type RequestTarget,
  ROLL_REQUEST_TYPE,
  type RollRequestRecord,
} from "@shared/dice-extras/requests";
import { ROLL_KIND } from "@shared/dice-roll-log/roll-kind";
import {
  GAME_LOG_ENTRY_TYPE,
  type GameLogEntryRecord,
  RollEntryPayload,
  seenByPlayers,
} from "@shared/dice-roll-log/schemas";
import { DEFENSE_MULTIPLIER, defenseFor } from "@shared/effect-modifiers/rules";
import { RequestOutcomeApplied } from "@shared/events/dice-extras";
import {
  type AppliedRow,
  ApplyOutcomeInput,
  type ApplyOutcomeResult,
  DAMAGE_TOTAL_MAX,
  outcomeAmount,
  outcomePreset,
  outcomeResult,
  type RequestApplied,
  type RequestOutcome,
} from "@shared/traps/outcome";
import {
  LOG_KIND_OUTCOME,
  type OutcomeLineDmPayload,
  type OutcomeLinePayload,
} from "@shared/traps/outcome-kind";
import { and, eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { entity, gameLogEntry, rollRequest } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { addEffects } from "../combat-extras/effect-commands";
import { type Applied, hpRules } from "../combat-extras/hp-rules";
import { activeEffectsOf } from "../combat-extras/rows";
import { startedEncounter } from "../combat-tracker/rows";
import { gameLog } from "../dice-roll-log";
import { type EntryAudience, readEntry } from "../dice-roll-log/game-log";
import { rollGuarded } from "../dice-roll-log/roll-guard";
import { activeEffects } from "../effect-modifiers/roll-hook";
import { campaignOf } from "../scenes-map/rows";
import { readRequest } from "./table-rows";

type Env = CommandEnv;

export const NO_OUTCOME = "This request has no outcome";
export const NOT_CLOSED = "Close the request first";
export const ALREADY_APPLIED = "Already applied";
export const TOTAL_OR_ROLL = "Send a damage total or a roll, not both";
export const NEEDS_DAMAGE_TOTAL = "Roll or type the damage";
export const NO_DAMAGE = "This outcome has no damage";
export const NOT_A_DM_ROLL = "Use a DM roll";
export const ROLL_GONE = "That roll was undone or rerolled";

const DEFENSE_LABEL_MAX = 60;
const clip = (s: string) =>
  s.length > DEFENSE_LABEL_MAX ? `${s.slice(0, DEFENSE_LABEL_MAX - 1)}…` : s;

/** The PC still exists as a character of the campaign (FR-TRAP-08: else its row is skipped). */
function pcOf(env: Env, cid: string, characterId: string) {
  const row = env.tx
    .select({ id: entity.id, name: entity.name, kind: entity.kind, owner: entity.ownerPlayerId })
    .from(entity)
    .where(and(eq(entity.id, characterId), eq(entity.campaignId, cid)))
    .get();
  return row?.kind === "character" ? row : null;
}

/**
 * FR-TRAP-09 (FR-DICEX-77): public → everyone; hidden or blind → DM + the PC's player now (the HP
 * it changes is theirs; as roll for missing, FR-DICEX-81), DM only without one.
 */
const audienceOf = (req: RollRequestRecord, owner: string | null): EntryAudience | null =>
  req.results === "public"
    ? { public: true }
    : owner === null
      ? null
      : { public: false, audiencePlayerId: owner };

/**
 * Review S1: whether the outcome's condition changes this PC: not when it is already active
 * (FR-CBTX-04 skips it), and for exhaustion only when the new level is higher than the current.
 */
function conditionLands(
  env: Env,
  characterId: string,
  condition: NonNullable<RequestOutcome["condition"]>,
): boolean {
  const have = activeEffectsOf(env.tx, {
    targetCombatantId: null,
    targetCharacterId: characterId,
  }).find((e) => e.kind === "condition" && e.condition === condition.key);
  if (!have) return true;
  if (condition.key !== "exhaustion") return false;
  return (condition.level ?? 1) > (have.level ?? 1);
}

/** The damage roll line: a DM `roll` entry of the campaign, not undone or rerolled. */
function damageEntry(env: Env, entryId: string): { entry: GameLogEntryRecord; total: number } {
  const entry = readEntry(env, entryId);
  if (!entry) throw notFound("Log entry not found");
  if (entry.kind !== ROLL_KIND) {
    throw invalid("Not a roll", [{ path: ["damageEntryId"], message: "Not a roll" }]);
  }
  if (entry.rollerRole !== "dm") {
    throw invalid(NOT_A_DM_ROLL, [{ path: ["damageEntryId"], message: NOT_A_DM_ROLL }]);
  }
  if (entry.undone || entry.supersededBy !== null) throw conflict(ROLL_GONE);
  const total = RollEntryPayload.parse(entry.payload).reduce((n, i) => n + i.total, 0);
  if (total > DAMAGE_TOTAL_MAX) {
    const message = `Damage at most ${DAMAGE_TOTAL_MAX}`;
    throw invalid(message, [{ path: ["damageEntryId"], message }]);
  }
  return { entry, total: Math.max(0, total) };
}

/** FR-TRAP-08: the damage total, or null for an outcome without damage. */
function damageTotalOf(env: Env, outcome: RequestOutcome, input: ApplyOutcomeInput) {
  // Review nit: a typed total and a roll entry together would reveal and stamp a roll not used.
  if (input.damageTotal !== undefined && input.damageEntryId !== undefined) {
    throw invalid(TOTAL_OR_ROLL, [{ path: ["damageEntryId"], message: TOTAL_OR_ROLL }]);
  }
  const entry = input.damageEntryId ? damageEntry(env, input.damageEntryId) : null;
  if (!outcome.damage) {
    if (input.damageTotal !== undefined || entry) {
      throw invalid(NO_DAMAGE, [{ path: ["damageTotal"], message: NO_DAMAGE }]);
    }
    return { total: null, entry: null };
  }
  const total = input.damageTotal ?? entry?.total;
  if (total === undefined) {
    throw invalid(NEEDS_DAMAGE_TOTAL, [{ path: ["damageTotal"], message: NEEDS_DAMAGE_TOTAL }]);
  }
  return { total, entry: entry?.entry ?? null };
}

/**
 * FR-TRAP-08: every row is a target; every target whose PC still exists has a row (a deleted PC's
 * row, if sent, is skipped); a condition only when the outcome has one. Else `invalid`.
 */
function checkRows(env: Env, cid: string, req: RollRequestRecord, input: ApplyOutcomeInput) {
  const outcome = req.outcome as RequestOutcome;
  const byId = new Map(req.targets.map((t) => [t.characterId, t]));
  for (const [i, r] of input.rows.entries()) {
    if (!byId.has(r.characterId)) {
      throw invalid("One row per target", [
        { path: ["rows", i, "characterId"], message: "Not a target" },
      ]);
    }
    if (r.condition && !outcome.condition) {
      throw invalid("This outcome has no condition", [
        { path: ["rows", i, "condition"], message: "No condition" },
      ]);
    }
  }
  const sent = new Set(input.rows.map((r) => r.characterId));
  const out: { row: ApplyOutcomeInput["rows"][number]; t: RequestTarget; pc: PcRow }[] = [];
  for (const t of req.targets) {
    const pc = pcOf(env, cid, t.characterId);
    if (!pc) continue;
    if (!sent.has(t.characterId)) {
      throw invalid("One row per target", [{ path: ["rows"], message: `No row for ${t.name}` }]);
    }
    const row = input.rows.find((r) => r.characterId === t.characterId);
    if (row) out.push({ row, t, pc });
  }
  return out;
}
type PcRow = NonNullable<ReturnType<typeof pcOf>>;

/**
 * FR-TRAP-09: the defense label for the line when the DM's defense is the PC's preset ("Fire
 * Ward"): in the payload when every effect behind it is one players see, else in `dmPayload`.
 */
function defenseLabel(
  env: Env,
  characterId: string,
  type: string | null,
  defense: AppliedRow["defense"],
): { label: string | null; dm: string | null } {
  const effects = activeEffects(env, { characterId });
  const who = { characterId };
  const d = defenseFor(effects, who, type);
  if (!d?.label || DEFENSE_MULTIPLIER[d.level] !== defense) return { label: null, dm: null };
  const seen = defenseFor(
    effects.filter((e) => !e.secret && !e.hidden),
    who,
    type,
  );
  return seen?.level === d.level && seen.label === d.label
    ? { label: clip(d.label), dm: null }
    : { label: null, dm: clip(d.label) };
}

export const applyOutcome = defineCommand({
  name: DICEX_REQUEST_INTENTS.applyOutcome,
  input: ApplyOutcomeInput,
  execute(input, env): ApplyOutcomeResult {
    const cid = campaignOf(env.actor);
    const req = readRequest(env.tx, cid, input.requestId);
    if (!req) throw notFound("Request not found");
    if (!req.outcome) throw conflict(NO_OUTCOME);
    if (req.applied) throw conflict(ALREADY_APPLIED);
    if (req.state !== "closed") throw conflict(NOT_CLOSED);
    const outcome = req.outcome;
    const rows = checkRows(env, cid, req, input);
    const damage = damageTotalOf(env, outcome, input);

    // The condition first (FR-CBTX-04: one already there is skipped; FR-CBTX-11: an
    // incapacitating one ends concentration, so the damage below cards nothing for it).
    const condition = outcome.condition;
    // Review S1: a condition already there is skipped (FR-CBTX-04), and exhaustion never goes
    // down (addEffects would set the lower level); a skipped row's line names no condition.
    const conditioned = condition
      ? rows.filter((r) => r.row.condition && conditionLands(env, r.pc.id, condition))
      : [];
    const landed = new Set(conditioned.map((r) => r.pc.id));
    if (condition && conditioned.length > 0) {
      addEffects(
        AddEffectInput.parse({
          targets: conditioned.map((r) => ({ characterId: r.pc.id })),
          kind: "condition",
          condition: condition.key,
          ...(condition.level !== undefined ? { level: condition.level } : {}),
        }),
        env,
      );
    }

    const changes: RecordChange[] = [];
    const applieds: Applied[] = [];
    const appliedRows: AppliedRow[] = [];
    for (const { row, t, pc } of rows) {
      const amount = damage.total === null ? 0 : outcomeAmount(damage.total, row.save, row.defense);
      if (amount > 0) {
        const a = hpRules.apply(
          env,
          { kind: "character", id: pc.id },
          { kind: "damage", raw: amount, hpChangeId: null },
        );
        applieds.push(a);
        changes.push(...a.changes);
      }
      appliedRows.push({ ...row, amount });
      const result = outcomeResult(t);
      const type = outcome.damage?.type ?? null;
      const label = outcome.damage
        ? defenseLabel(env, pc.id, type, row.defense)
        : { label: null, dm: null };
      const payload: OutcomeLinePayload = {
        requestId: req.id,
        characterId: pc.id,
        label: req.label,
        result,
        amount: damage.total === null ? null : amount,
        damageType: type,
        save: row.save,
        saveChanged: row.save !== outcomePreset(outcome, result).save,
        defense: row.defense,
        defenseLabel: label.label,
        condition: landed.has(pc.id) ? condition : null,
      };
      const dmPayload: OutcomeLineDmPayload | undefined = label.dm
        ? { defenseLabel: label.dm }
        : undefined;
      const audience = audienceOf(req, pc.owner);
      changes.push(
        gameLog.append(env, {
          kind: LOG_KIND_OUTCOME,
          category: outcome.damage ? "damage" : "other",
          actorName: pc.name,
          payload,
          ...(dmPayload ? { dmPayload } : {}),
          rollIds: [],
          ...(audience ? { audience } : { public: false }),
        }),
      );
    }

    // FR-TRAP-09: the damage roll line takes the request's audience: public → revealed; hidden →
    // left as it is (DM only, as rolled). Never hides a line players already see. A roll made as
    // a hidden or renamed monster (#367, `rollGuarded`) stays DM only, as `dice.setEntryHidden`.
    const entry = damage.entry;
    const reveal =
      entry !== null &&
      req.results === "public" &&
      !seenByPlayers(entry) &&
      !rollGuarded(env, cid, entry.rollIds, entry.encounterId);
    if (entry && reveal) {
      env.tx
        .update(gameLogEntry)
        .set({ public: true, audiencePlayerId: null, hiddenFrom: null })
        .where(eq(gameLogEntry.id, entry.id))
        .run();
      changes.push({
        type: GAME_LOG_ENTRY_TYPE,
        id: entry.id,
        before: entry,
        after: readEntry(env, entry.id) as GameLogEntryRecord,
      });
    }

    const applied: RequestApplied = {
      at: env.ctx.clock.iso(),
      damageTotal: damage.total,
      damageEntryId: input.damageEntryId ?? null,
      rows: appliedRows,
    };
    env.tx.update(rollRequest).set({ applied }).where(eq(rollRequest.id, req.id)).run();
    changes.push({
      type: ROLL_REQUEST_TYPE,
      id: req.id,
      before: req,
      after: readRequest(env.tx, cid, req.id),
    });
    env.emit({
      type: RequestOutcomeApplied.type,
      campaignId: cid,
      payload: { requestId: req.id },
      changes,
    });
    // FR-CBTX-17: concentration cards follow the owner event (as `char.adjustHp`).
    const enc = startedEncounter(env.tx, cid);
    for (const a of applieds)
      hpRules.after(env, a, { encounterId: enc?.id ?? null, hpChangeId: null });
    return { applied };
  },
});
