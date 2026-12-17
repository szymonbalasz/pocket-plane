// Log-entry kind `dicex.outcome` (FR-TRAP-09): one line per target of an applied outcome,
// "Pressure plate: Mira takes 7 piercing (saved, Half (Fire Ward)) · prone". Audience = that
// target's answer audience (FR-DICEX-77), stamped by `dicex.applyOutcome`. A defense label that
// names a secret effect (FR-CBTX-31) sits in `dmPayload` only.

import { z } from "zod";
import { defineLogKind, type LineSegment } from "../dice-roll-log/kind-types";
import { LABEL_MAX } from "../dice-roll-log/schemas";
import { DamageType } from "../entities/schemas";
import {
  conditionText,
  DefenseStep,
  OutcomeCondition,
  type OutcomeResult,
  SaveStep,
} from "./outcome";

export const LOG_KIND_OUTCOME = "dicex.outcome";

const LABEL = z.string().max(LABEL_MAX);
const DEFENSE_LABEL_MAX = 60;

export const OUTCOME_RESULTS = ["saved", "failed", "declined", "missed"] as const;

/**
 * FR-TRAP-09: `amount` null = the outcome has no damage. `save` / `defense` the DM's steps;
 * `saveChanged` = the DM's save differs from the preset (FR-TRAP-06), so the line names it.
 * `defenseLabel` = the PC's defense behind `defense` ("Fire Ward") when players may see it.
 * `condition` = the condition the row applied (null = none or unticked).
 */
export const OutcomeLinePayload = z.strictObject({
  requestId: z.string(),
  characterId: z.string(),
  label: LABEL,
  result: z.enum(OUTCOME_RESULTS),
  amount: z.int().min(0).nullable(),
  damageType: DamageType.nullable(),
  save: SaveStep,
  saveChanged: z.boolean(),
  defense: DefenseStep,
  defenseLabel: z.string().max(DEFENSE_LABEL_MAX).nullable(),
  condition: OutcomeCondition.nullable(),
});
export type OutcomeLinePayload = z.infer<typeof OutcomeLinePayload>;

/** DM only: a defense label naming a secret effect. */
export const OutcomeLineDmPayload = z.strictObject({
  defenseLabel: z.string().max(DEFENSE_LABEL_MAX),
});
export type OutcomeLineDmPayload = z.infer<typeof OutcomeLineDmPayload>;

const RESULT_TEXT: Readonly<Record<OutcomeResult, string>> = {
  saved: "saved",
  failed: "failed",
  declined: "declined",
  missed: "no roll",
};
const SAVE_TEXT: Readonly<Record<SaveStep, string>> = {
  full: "full damage",
  half: "half damage",
  none: "no damage",
};
const DEFENSE_TEXT: Readonly<Record<DefenseStep, string>> = {
  normal: "Normal",
  half: "Half",
  none: "None",
  double: "Double",
};

/** The parenthesis: result, a changed save, a defense other than Normal (with its label). */
export function outcomeLineDetail(p: OutcomeLinePayload, dmLabel?: string | null): string {
  const parts = [RESULT_TEXT[p.result]];
  if (p.amount !== null) {
    if (p.saveChanged) parts.push(SAVE_TEXT[p.save]);
    if (p.defense !== "normal") {
      const label = dmLabel ?? p.defenseLabel;
      parts.push(label ? `${DEFENSE_TEXT[p.defense]} (${label})` : DEFENSE_TEXT[p.defense]);
    }
  }
  return parts.join(", ");
}

export const outcomeLogKind = defineLogKind<OutcomeLinePayload, OutcomeLineDmPayload>({
  kind: LOG_KIND_OUTCOME,
  payload: OutcomeLinePayload,
  dmPayload: OutcomeLineDmPayload,
  formatLine({ actorName, payload: p, dmPayload }) {
    const out: LineSegment[] = [{ text: `${p.label}: ` }, { text: actorName, style: "actor" }];
    if (p.amount !== null) {
      out.push({ text: " takes " });
      out.push({ text: String(p.amount), style: "total" });
      if (p.damageType) out.push({ text: ` ${p.damageType}` });
    }
    out.push({ text: ` (${outcomeLineDetail(p, dmPayload?.defenseLabel)})`, style: "muted" });
    if (p.condition) out.push({ text: ` · ${conditionText(p.condition)}` });
    return out;
  },
});
