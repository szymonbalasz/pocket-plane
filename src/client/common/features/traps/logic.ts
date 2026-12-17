// Traps, the DM client's pure side (TRAP §6, §7): the Outcome fold's form (FR-TRAP-02, -13), the
// Apply panel's rows, presets and input (FR-TRAP-05–08), a note's trap form and card row
// (FR-TRAP-13, -14) and Spring trap's composer prefill (FR-TRAP-15). Loaded only by the lazy
// Requests window and the lazy map-note panels (DICEX §12 initial budget).
import { CONDITION_INFO, CONDITIONS, type Condition } from "@shared/combat-extras/conditions";
import {
  defaultRequestLabel,
  type RequestResults,
  type RequestRoll,
  type RequestTarget,
  type RollRequestRecord,
} from "@shared/dice-extras/requests";
import { parseExpression, toNotation } from "@shared/dice-roll-log/grammar";
import {
  type DiceRollIntent,
  LABEL_MAX,
  type ManualEntry,
  type RollMode,
  type StagedPart,
} from "@shared/dice-roll-log/schemas";
import type { ModEffect } from "@shared/effect-modifiers/rules";
import { defensePreset } from "@shared/effect-modifiers/target-facts";
import { DAMAGE_TYPES } from "@shared/entities/schemas";

type DamageType = (typeof DAMAGE_TYPES)[number];

import {
  type ApplyOutcomeInput,
  type DefenseStep,
  type OnSuccess,
  OUTCOME_NEEDS_DC,
  type OutcomeResult,
  outcomeAmount,
  outcomePreset,
  outcomeResult,
  outcomeText,
  RequestOutcome,
  type SaveStep,
} from "@shared/traps/outcome";
import { Trap } from "@shared/traps/trap";
import { rollOfChoice } from "../dice-extras/request-logic";
import type { RollRequest } from "../dice-roll-log/roll-control";

export type { DamageType };
export { CONDITIONS, DAMAGE_TYPES };

// ---------- the Outcome fold (FR-TRAP-02) ----------

export interface OutcomeForm {
  /** The damage dice ("2d10"); empty = no damage. */
  expression: string;
  /** "" = untyped. */
  type: DamageType | "";
  onSuccess: OnSuccess;
  /** "" = None. */
  condition: Condition | "";
  /** Exhaustion's level, 1–6. */
  level: number;
}

export const EMPTY_OUTCOME: OutcomeForm = {
  expression: "",
  type: "",
  onSuccess: "half",
  condition: "",
  level: 1,
};

/** Nothing typed or picked: no outcome. */
export const outcomeEmpty = (f: OutcomeForm): boolean =>
  f.expression.trim() === "" && f.condition === "";

/** FR-TRAP-01: the form's outcome; null = empty (no outcome); else the first problem. */
export function outcomeOfForm(
  f: OutcomeForm,
): { outcome: RequestOutcome | null } | { error: string } {
  if (outcomeEmpty(f)) return { outcome: null };
  const expression = f.expression.trim();
  const draft = {
    damage: expression === "" ? null : { expression, type: f.type === "" ? null : f.type },
    onSuccess: expression === "" ? "half" : f.onSuccess,
    condition:
      f.condition === ""
        ? null
        : f.condition === "exhaustion"
          ? { key: f.condition, level: f.level }
          : { key: f.condition },
  };
  const r = RequestOutcome.safeParse(draft);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue?.path[0] === "damage" ? "Damage: " : "";
    return { error: `${where}${issue?.message ?? "Invalid outcome"}` };
  }
  return { outcome: r.data };
}

/** The fold's form from a stored outcome (Spring trap, the note form). */
export const outcomeFormOf = (o: RequestOutcome | null | undefined): OutcomeForm =>
  o
    ? {
        expression: o.damage?.expression ?? "",
        type: o.damage?.type ?? "",
        onSuccess: o.onSuccess,
        condition: o.condition?.key ?? "",
        level: o.condition?.level ?? 1,
      }
    : EMPTY_OUTCOME;

export const conditionName = (c: Condition): string => CONDITION_INFO[c].name;

/** The roll Select's value for a request roll (the inverse of `rollOfChoice`). */
export const choiceOfRoll = (roll: RequestRoll): string =>
  roll.kind === "custom" ? "custom" : `${roll.kind}:${roll.key}`;

// ---------- the note's trap (FR-TRAP-12–14) ----------

/** FR-TRAP-14: "Trap: DEX save DC 15 · 2d10 piercing, half · prone". */
export const trapRowText = (t: Trap): string =>
  `Trap: ${defaultRequestLabel(t.roll)} DC ${t.dc} · ${outcomeText(t.outcome)}`;

export interface TrapForm {
  choice: string;
  expression: string;
  dc: string;
  dcShown: boolean;
  mode: RollMode;
  results: RequestResults;
  outcome: OutcomeForm;
}

export const EMPTY_TRAP_FORM: TrapForm = {
  choice: "save:dex",
  expression: "",
  dc: "",
  dcShown: true,
  mode: "normal",
  results: "public",
  outcome: EMPTY_OUTCOME,
};

export const trapFormOf = (t: Trap | null | undefined): TrapForm =>
  t
    ? {
        choice: choiceOfRoll(t.roll),
        expression: t.roll.kind === "custom" ? t.roll.expression : "",
        dc: String(t.dc),
        dcShown: t.dcShown,
        mode: t.mode,
        results: t.results,
        outcome: outcomeFormOf(t.outcome),
      }
    : EMPTY_TRAP_FORM;

/**
 * FR-TRAP-13: the form's trap. Empty (no DC, no outcome) = no trap (null); a half-filled one is an
 * error (a trap needs a DC and an outcome).
 */
export function trapOfForm(f: TrapForm): { trap: Trap | null } | { error: string } {
  const o = outcomeOfForm(f.outcome);
  if ("error" in o) return { error: `Trap: ${o.error}` };
  if (f.dc.trim() === "" && o.outcome === null) return { trap: null };
  if (o.outcome === null) return { error: "Trap: add damage or a condition" };
  if (f.dc.trim() === "") return { error: `Trap: ${OUTCOME_NEEDS_DC}` };
  const r = Trap.safeParse({
    roll: rollOfChoice(f.choice, f.expression),
    dc: Number(f.dc),
    dcShown: f.dcShown,
    mode: f.mode,
    results: f.results,
    outcome: o.outcome,
  });
  if (!r.success) {
    const issue = r.error.issues[0];
    if (issue?.path[0] === "dc") return { error: "Trap: DC a whole number 1–40" };
    if (issue?.path[0] === "roll") return { error: "Trap: type the dice" };
    return { error: `Trap: ${issue?.message ?? "invalid"}` };
  }
  return { trap: r.data };
}

/** Same trap (key order aside): the update sends `trap` only when it changed. */
export const sameTrap = (a: Trap | null | undefined, b: Trap | null | undefined): boolean =>
  JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));

function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

// ---------- Spring trap (FR-TRAP-15) ----------

/** What Spring trap hands the composer: the trap's fields, label, ticked PCs. */
export interface ComposerPrefill {
  choice: string;
  expression: string;
  dc: string;
  dcShown: boolean;
  mode: RollMode;
  results: RequestResults;
  label: string;
  targets: string[];
  outcome: OutcomeForm;
}

/**
 * FR-TRAP-15 (OQ-TRAP-06 A): the composer filled from `trap`, label = the note's title, PCs with
 * a token on the note's scene ticked (none on an overview: no tokens there), eligible ones only.
 */
export function springPrefill(
  trap: Trap,
  title: string,
  sceneId: string,
  tokens: readonly { sceneId: string; definitionId: string }[],
  eligible: readonly string[],
): ComposerPrefill {
  const onScene = new Set(tokens.filter((t) => t.sceneId === sceneId).map((t) => t.definitionId));
  const f = trapFormOf(trap);
  return {
    choice: f.choice,
    expression: f.expression,
    dc: f.dc,
    dcShown: f.dcShown,
    mode: f.mode,
    results: f.results,
    label: title.slice(0, LABEL_MAX),
    targets: eligible.filter((id) => onScene.has(id)),
    outcome: f.outcome,
  };
}

// ---------- the Apply panel (FR-TRAP-04–08) ----------

/** FR-TRAP-04: the card offers Apply: an outcome, closed, not applied. */
export const canApply = (r: Pick<RollRequestRecord, "outcome" | "state" | "applied">): boolean =>
  r.outcome !== null && r.state === "closed" && r.applied === null;

export interface ApplyRow {
  characterId: string;
  name: string;
  result: OutcomeResult;
  /** The rolled total, else null. */
  total: number | null;
  save: SaveStep;
  defense: DefenseStep;
  /** FR-TRAP-06: "Half (Fire Ward)"; null = no defense (Normal). */
  hint: string | null;
  condition: boolean;
}

/** FR-TRAP-05: the result cell: "17 ✓" / "9 ✗" / "Declined" / "No roll". */
export function resultText(row: Pick<ApplyRow, "result" | "total">): string {
  if (row.result === "declined") return "Declined";
  if (row.result === "missed") return "No roll";
  return `${row.total ?? ""} ${row.result === "saved" ? "✓" : "✗"}`.trim();
}

/** FR-TRAP-06: one row per target, preset (Save, Defense with its hint, Condition). */
export function applyRows(
  r: Pick<RollRequestRecord, "outcome" | "targets">,
  effects: readonly ModEffect[],
): ApplyRow[] {
  const outcome = r.outcome;
  if (!outcome) return [];
  const type = outcome.damage?.type ?? null;
  return r.targets.map((t: RequestTarget) => {
    const result = outcomeResult(t);
    const preset = outcomePreset(outcome, result);
    const d = defensePreset(
      effects,
      { id: t.characterId, kind: "pc", entityId: t.characterId },
      type,
    );
    return {
      characterId: t.characterId,
      name: t.name,
      result,
      total: t.state === "rolled" ? t.total : null,
      save: preset.save,
      defense: d?.multiplier ?? "normal",
      hint: d?.hint ?? null,
      condition: preset.condition,
    };
  });
}

/** The damage field: a whole number 0–9999, or null (empty / not a number). */
export function damageTotalOf(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  return Number(t);
}

/** FR-TRAP-07: a row's HP (null while the damage total is unset, or without damage). */
export const rowAmount = (
  row: Pick<ApplyRow, "save" | "defense">,
  total: number | null,
): number | null => (total === null ? null : outcomeAmount(total, row.save, row.defense));

/** The damage roll the DM made from the panel: its log entry and total. */
export interface RolledDamage {
  entryId: string;
  total: number;
}

/**
 * FR-TRAP-08: the `dicex.applyOutcome` input, or the problem (Apply disabled). Integrator ruling
 * (S2): the rolled entry goes as `damageEntryId` only while the field still holds its total;
 * typed over → `damageTotal` only (the server would reveal a roll it didn't use).
 */
export function applyInput(
  r: Pick<RollRequestRecord, "id" | "outcome">,
  rows: readonly ApplyRow[],
  damage: string,
  rolled: RolledDamage | null,
): { input: ApplyOutcomeInput } | { error: string } {
  const outcome = r.outcome;
  if (!outcome) return { error: "No outcome" };
  const hasCondition = outcome.condition !== null;
  const out: ApplyOutcomeInput = {
    requestId: r.id,
    rows: rows.map((row) => ({
      characterId: row.characterId,
      save: row.save,
      defense: row.defense,
      condition: hasCondition && row.condition,
    })),
  };
  if (outcome.damage) {
    const total = damageTotalOf(damage);
    if (total === null) return { error: "Roll or type the damage" };
    if (rolled && rolled.total === total) out.damageEntryId = rolled.entryId;
    else out.damageTotal = total;
  }
  return { input: out };
}

/** The damage roll's label: "‹label› damage", within the log's 60 characters. */
export function damageLabel(label: string): string {
  const tail = " damage";
  const head =
    label.length + tail.length > LABEL_MAX
      ? `${label.slice(0, LABEL_MAX - tail.length - 1).trimEnd()}…`
      : label;
  return `${head}${tail}`;
}

/** The roll control's one staged part (the outcome's dice and type). */
export const damagePart = (o: RequestOutcome): StagedPart | null =>
  o.damage
    ? o.damage.type
      ? { expression: o.damage.expression, type: o.damage.type }
      : { expression: o.damage.expression }
    : null;

/** "Applied 19:42". */
export const appliedText = (at: string): string =>
  `Applied ${new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;

/** The parts' terms as one expression (physical dice: one expression, one entry, #388). */
const joinedExpression = (parts: readonly StagedPart[]): string =>
  toNotation(
    parts.flatMap((p) => {
      const t = parseExpression(p.expression);
      return t.ok ? t.value : [];
    }),
  );

function mergedManual(entries: readonly ManualEntry[]): ManualEntry {
  const diceTotal = entries.reduce((n, e) => n + e.diceTotal, 0);
  const dice = entries.every((e) => e.dice) ? entries.flatMap((e) => e.dice ?? []) : null;
  return dice ? { diceTotal, dice } : { diceTotal };
}

/**
 * FR-TRAP-05: the panel's Roll as `dice.roll {purpose: damage}` labelled "‹label› damage", always
 * DM only (`public: false`; Apply reveals it per FR-TRAP-09). The tray's staged parts, else the
 * outcome's own (Alt+click); physical dice as one expression (as the stat block's damage roll).
 */
export function damageRollIntent(
  label: string,
  part: StagedPart,
  r: Pick<RollRequest, "parts" | "manual">,
): DiceRollIntent {
  const parts = r.parts ?? [part];
  const head = {
    purpose: "damage" as const,
    category: "damage" as const,
    label: damageLabel(label),
    mode: "normal" as const,
    public: false,
  };
  const manual = r.manual?.length ? r.manual : null;
  return manual
    ? { ...head, expression: joinedExpression(parts), manual: mergedManual(manual) }
    : { ...head, parts };
}

/**
 * A roll entry's total (its items' totals, as the server reads it); null = not a roll, or a roll
 * undone or rerolled since (review S2: the server refuses it, so the panel treats it as no roll).
 */
export function entryTotal(
  entry: { payload?: unknown; undone?: boolean; supersededBy?: string | null } | undefined,
): number | null {
  if (entry?.undone || (entry?.supersededBy ?? null) !== null) return null;
  const items = entry?.payload;
  if (!Array.isArray(items) || items.length === 0) return null;
  let n = 0;
  for (const i of items) {
    const t = (i as { total?: unknown }).total;
    if (typeof t !== "number") return null;
    n += t;
  }
  return Math.max(0, n);
}
