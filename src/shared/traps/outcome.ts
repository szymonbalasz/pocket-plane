// Traps (TRAP §6, §8; protocol §214): a roll request's **outcome** (damage and a condition the DM
// applies once the answers are in), the `dicex.applyOutcome` intent, the request's `applied`
// stamp, and the pure amount and presets the Apply panel and the server share. DM only: no
// outcome reaches a player before Apply. A map note's `Trap` lives in `./trap.ts`.
import { z } from "zod";
import { CONDITION_INFO, Condition, ExhaustionLevel } from "../combat-extras/conditions";
import { diceTerms, parseExpression } from "../dice-roll-log/grammar";
import { DiceExpression } from "../dice-roll-log/schemas";
import { DamageType } from "../entities/schemas";
import { DamageMultiplier } from "../events/combat-tracker";

/** FR-TRAP-01: the damage expression's length. */
export const OUTCOME_EXPRESSION_MAX = 20;
/** FR-TRAP-05: a typed or rolled damage total. */
export const DAMAGE_TOTAL_MAX = 9999;

export const OUTCOME_NEEDS_DC = "An outcome needs a DC";
export const OUTCOME_NEEDS_PART = "Add damage or a condition";
export const OUTCOME_DICE_ONLY = "Damage needs at least one die";

/** FR-TRAP-01: dice only (FR-DICE-01 grammar, at least one die), ≤ 20 characters. */
export const OutcomeExpression = z
  .string()
  .trim()
  .min(1)
  .max(OUTCOME_EXPRESSION_MAX)
  .pipe(DiceExpression)
  .refine((s) => {
    const r = parseExpression(s);
    return r.ok && diceTerms(r.value).length > 0;
  }, OUTCOME_DICE_ONLY);

/** FR-TRAP-01: `type` null = untyped. */
export const OutcomeDamage = z.strictObject({
  expression: OutcomeExpression,
  type: DamageType.nullable(),
});
export type OutcomeDamage = z.infer<typeof OutcomeDamage>;

/** FR-TRAP-01: a condition key; `level` 1–6 iff exhaustion. */
export const OutcomeCondition = z
  .strictObject({ key: Condition, level: ExhaustionLevel.optional() })
  .refine((c) => (c.level !== undefined) === (c.key === "exhaustion"), {
    message: "Level 1–6 for exhaustion only",
    path: ["level"],
  });
export type OutcomeCondition = z.infer<typeof OutcomeCondition>;

export const ON_SUCCESS = ["half", "none"] as const;
export const OnSuccess = z.enum(ON_SUCCESS);
export type OnSuccess = z.infer<typeof OnSuccess>;

/** FR-TRAP-01: at least one of `damage`, `condition`. One damage part (OQ-TRAP-07). */
export const RequestOutcome = z
  .strictObject({
    damage: OutcomeDamage.nullable(),
    onSuccess: OnSuccess,
    condition: OutcomeCondition.nullable(),
  })
  .refine((o) => o.damage !== null || o.condition !== null, OUTCOME_NEEDS_PART);
export type RequestOutcome = z.infer<typeof RequestOutcome>;

// ---- Apply (FR-TRAP-04–08) ----

/** FR-TRAP-05: a row's Save step. */
export const SAVE_STEPS = ["full", "half", "none"] as const;
export const SaveStep = z.enum(SAVE_STEPS);
export type SaveStep = z.infer<typeof SaveStep>;

/** FR-TRAP-05: a row's Defense step (the combat multipliers, FR-MOD-25). */
export const DefenseStep = DamageMultiplier;
export type DefenseStep = z.infer<typeof DefenseStep>;

const SAVE_FACTOR: Readonly<Record<SaveStep, number>> = { full: 1, half: 0.5, none: 0 };
const DEFENSE_FACTOR: Readonly<Record<DefenseStep, number>> = {
  normal: 1,
  half: 0.5,
  none: 0,
  double: 2,
};

/**
 * FR-TRAP-07: ⌊⌊total × save⌋ × defense⌋: Half rounds down at each step, Double after Half (5e
 * order). Negative or fractional totals count as their whole non-negative part.
 */
export function outcomeAmount(total: number, save: SaveStep, defense: DefenseStep): number {
  const t = Math.max(0, Math.floor(total));
  return Math.floor(Math.floor(t * SAVE_FACTOR[save]) * DEFENSE_FACTOR[defense]);
}

/** What a target did, as the Apply panel and the log line name it. */
export type OutcomeResult = "saved" | "failed" | "declined" | "missed";

/** A target's result from its request state (`success` null on a roll = no DC: counts as fail). */
export function outcomeResult(t: {
  state: "open" | "rolled" | "declined" | "missed";
  success: boolean | null;
}): OutcomeResult {
  if (t.state === "rolled") return t.success === true ? "saved" : "failed";
  if (t.state === "declined") return "declined";
  return "missed";
}

/**
 * FR-TRAP-06 (OQ-TRAP-01 A): Save = Full on a fail, declined or missed; on a success the
 * outcome's `onSuccess`. Condition = ticked unless saved (and the outcome has one).
 */
export function outcomePreset(
  outcome: Pick<RequestOutcome, "onSuccess" | "condition">,
  result: OutcomeResult,
): { save: SaveStep; condition: boolean } {
  const saved = result === "saved";
  return {
    save: saved ? outcome.onSuccess : "full",
    condition: outcome.condition !== null && !saved,
  };
}

/** One row of `dicex.applyOutcome` (FR-TRAP-08). */
export const ApplyOutcomeRow = z.strictObject({
  characterId: z.string().min(1).max(64),
  save: SaveStep,
  defense: DefenseStep,
  condition: z.boolean(),
});
export type ApplyOutcomeRow = z.infer<typeof ApplyOutcomeRow>;

/**
 * `dicex.applyOutcome` (FR-TRAP-08, DM). Damage total = `damageTotal` if given, else the DM roll
 * entry `damageEntryId`'s total; an outcome with damage needs one of them. One row per target.
 */
export const ApplyOutcomeInput = z.strictObject({
  requestId: z.string().min(1).max(64),
  damageTotal: z.int().min(0).max(DAMAGE_TOTAL_MAX).optional(),
  damageEntryId: z.string().min(1).max(64).optional(),
  rows: z
    .array(ApplyOutcomeRow)
    .min(1)
    .max(12)
    .refine(
      (rows) => new Set(rows.map((r) => r.characterId)).size === rows.length,
      "Characters must be unique",
    ),
});
export type ApplyOutcomeInput = z.infer<typeof ApplyOutcomeInput>;

/** TRAP §8: an applied row; `amount` per FR-TRAP-07 (0 = no HP change). */
export const AppliedRow = ApplyOutcomeRow.extend({ amount: z.int().min(0) });
export type AppliedRow = z.infer<typeof AppliedRow>;

/** TRAP §8 `applied` (DM only): when, the damage used, the rows applied (skipped PCs absent). */
export const RequestApplied = z.strictObject({
  at: z.string(),
  damageTotal: z.int().min(0).max(DAMAGE_TOTAL_MAX).nullable(),
  damageEntryId: z.string().nullable(),
  rows: z.array(AppliedRow).max(12),
});
export type RequestApplied = z.infer<typeof RequestApplied>;

export const ApplyOutcomeResult = z.strictObject({ applied: RequestApplied });
export type ApplyOutcomeResult = z.infer<typeof ApplyOutcomeResult>;

// ---- Text (the card row, the log line) ----

/** "prone" / "exhaustion 2". */
export function conditionText(c: OutcomeCondition): string {
  const name = CONDITION_INFO[c.key].name.toLowerCase();
  return c.level !== undefined ? `${name} ${c.level}` : name;
}

/** "2d10 piercing" / "2d10" (untyped). */
export const damageText = (d: OutcomeDamage): string =>
  d.type ? `${d.expression} ${d.type}` : d.expression;

/** FR-TRAP-14 card row: "2d10 piercing, half · prone" (after "DEX save DC 15 · "). */
export function outcomeText(o: RequestOutcome): string {
  const parts: string[] = [];
  if (o.damage) parts.push(`${damageText(o.damage)}${o.onSuccess === "half" ? ", half" : ""}`);
  if (o.condition) parts.push(conditionText(o.condition));
  return parts.join(" · ");
}
