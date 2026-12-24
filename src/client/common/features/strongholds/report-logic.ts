// Pure rules of the reports in the Money tab (HREP §6.4, §7): titles, the forms' text ↔ intent
// payloads, what the confirm says. Amounts come from the shared `lineGp` / `reportTotals`.
import {
  lineGp,
  type PlanCost,
  type PlanInput,
  PlanInput as PlanSchema,
  REPORT_DAYS_DEFAULT,
  REPORT_GP_MAX,
  type ReportBodyView,
  type ReportLine,
  ReportLineInput,
  type ReportState,
  type ReportTotals,
  type ReportView,
  rollLabel,
} from "@shared/strongholds/reports";
import type { StrongholdView } from "@shared/strongholds/schemas";
import { isDmOnly, signed, signedGp, thousands, wholeNumber } from "./logic";

/** `landing`: rolled, but this client's dice are still moving: no number until they stop. */
export type ReportLineView = Omit<ReportLine, "source"> & { landing?: true };

/** The body with the lines whose log label is in `held` as they were before their roll. */
export function unlanded<B extends Pick<ReportBodyView, "lines">>(
  body: B,
  held: ReadonlySet<string>,
): B {
  if (held.size === 0) return body;
  const lines = body.lines.map((l) =>
    l.roll !== null && held.has(rollLabel(l, lineGp({ ...l, typed: null }) ?? 0))
      ? { ...l, roll: null, landing: true }
      : l,
  );
  return { ...body, lines };
}

export const REPORT_STATE_LABELS: Record<ReportState, string> = {
  draft: "Draft, DM only",
  rolling: "Rolls asked for",
  approved: "Approved",
};

/** "Report 3 · 30 days · Days 28–58". */
export const reportTitle = (r: Pick<ReportView, "number" | "days" | "when">) =>
  [`Report ${r.number}`, `${r.days} ${r.days === 1 ? "day" : "days"}`, r.when]
    .filter(Boolean)
    .join(" · ");

/** FR-HREP-29: the steward's name, or "Steward". */
export const shareLabel = (b: Pick<ReportBodyView, "steward" | "sharePercent">) =>
  `${b.steward || "Steward"}'s share, ${b.sharePercent} %`;

/** A line the DM added has only its typed number: nothing to work one out from. */
export const ownLine = (l: Pick<ReportLine, "dice" | "times">) => l.dice === null && l.times === 0;

/** FR-HREP-24: whether a draft leaves something out because it is DM only. */
export const leftOut = (hold: Pick<StrongholdView, "facilities" | "staff">) =>
  hold.facilities.some(
    (f) => isDmOnly(f) && f.state === "built" && (f.incomeDice !== null || !!f.upkeep),
  ) || hold.staff.some((m) => isDmOnly(m) && !!m.wage);

/** FR-HREP-32: what Approve does, in full. */
export function approveBody(o: {
  sum: ReportTotals;
  /** The Stores' gold now. */
  gold: number;
  hidden: boolean;
}): string {
  const { income, costs, share, net } = o.sum;
  const out = costs + share;
  const moves = [
    ...(income > 0 ? [`${thousands(income)} gp go into the Stores`] : []),
    ...(out > 0 ? [`${thousands(out)} gp come out of ${income > 0 ? "them" : "the Stores"}`] : []),
  ];
  const after = o.gold + net;
  return [
    moves.length > 0 ? `${moves.join(", ")} (${signedGp(net)}).` : "No gold moves.",
    ...(moves.length > 0
      ? [`That leaves ${signed(after)} gp there${after < 0 ? ", below zero" : ""}.`]
      : []),
    o.hidden
      ? "Players can read the report once you show the stronghold."
      : "Players can then read the report.",
    "It can't be changed after that.",
  ].join(" ");
}

// ---- One line ----

/** Gold as people write it: "1 000". */
const gold = (text: string) => wholeNumber(text.replace(/\s/g, ""));

export interface LineDraft {
  kind: "income" | "cost";
  label: string;
  days: string;
  /** "" = the sum. */
  typed: string;
}

export const lineDraft = (l: ReportLineView | null): LineDraft => ({
  kind: l?.kind ?? "cost",
  label: l?.label ?? "",
  days: l ? String(l.days) : "",
  typed: l?.typed == null ? "" : String(l.typed),
});

/** Only what changed; a new line whole. */
export function linePayload(d: LineDraft, l: ReportLineView | null): Record<string, unknown> {
  const typed = d.typed.trim() === "" ? null : gold(d.typed);
  if (!l) return { kind: d.kind, label: d.label, typed };
  const base = lineDraft(l);
  return {
    id: l.id,
    ...(d.label === base.label ? {} : { label: d.label }),
    ...(d.days === base.days ? {} : { days: wholeNumber(d.days) }),
    ...(d.typed === base.typed ? {} : { typed }),
  };
}

export function lineErrors(d: LineDraft, l: ReportLineView | null) {
  const out: Partial<Record<keyof LineDraft, string>> = {};
  const r = ReportLineInput.safeParse(linePayload(d, l));
  for (const issue of r.success ? [] : r.error.issues) {
    const key = issue.path[0];
    if (key === "label") out.label = "Give it a name";
    if (key === "days") out.days = "A whole number, 0 to 999";
    if (key === "typed") out.typed = "A whole number, 0 to 999 999";
  }
  if (d.typed.trim() === "" && (!l || ownLine(l))) out.typed = "This line needs a number";
  return out;
}

// ---- Report settings ----

export interface CostDraft {
  key: string;
  label: string;
  /** "100" = gp, anything else = dice. */
  amount: string;
  every: string;
}
export interface PlanDraft {
  stewardId: string | null;
  share: string;
  rollerId: string | null;
  costs: CostDraft[];
}

export const newCost = (key: string): CostDraft => ({
  key,
  label: "",
  amount: "",
  every: String(REPORT_DAYS_DEFAULT),
});

const costDraft = (c: PlanCost, i: number): CostDraft => ({
  key: `c${i}`,
  label: c.label,
  amount: c.dice ?? String(c.gp ?? ""),
  every: String(c.everyDays),
});

export const planDraft = (p: PlanInput): PlanDraft => ({
  stewardId: p.stewardId,
  share: String(p.sharePercent),
  rollerId: p.rollerId,
  costs: p.costs.map(costDraft),
});

/** The form while the settings change elsewhere: what wasn't touched here follows them. */
export function mergePlanDraft(base: PlanDraft, draft: PlanDraft, now: PlanDraft): PlanDraft {
  const pick = <K extends keyof PlanDraft>(k: K) =>
    JSON.stringify(draft[k]) === JSON.stringify(base[k]) ? now[k] : draft[k];
  return {
    stewardId: pick("stewardId"),
    share: pick("share"),
    rollerId: pick("rollerId"),
    costs: pick("costs"),
  };
}

export const planPayload = (d: PlanDraft) => ({
  stewardId: d.stewardId,
  sharePercent: d.share.trim() === "" ? 0 : wholeNumber(d.share),
  rollerId: d.rollerId,
  costs: d.costs.map((c) => {
    const gp = /^[\d\s]+$/.test(c.amount) ? gold(c.amount) : null;
    return {
      label: c.label,
      gp,
      dice: gp === null && c.amount.trim() !== "" ? c.amount : null,
      everyDays: wholeNumber(c.every),
    };
  }),
});

/** `share`, and per cost row what is wrong with it. */
export function planErrors(d: PlanDraft): { share?: string; costs: Record<number, string> } {
  const out: { share?: string; costs: Record<number, string> } = { costs: {} };
  const r = PlanSchema.safeParse(planPayload(d));
  for (const issue of r.success ? [] : r.error.issues) {
    const [field, row, key] = issue.path;
    if (field === "sharePercent") out.share = "A whole number, 0 to 50";
    if (field === "costs" && typeof row === "number")
      out.costs[row] ??=
        key === "label"
          ? "Give this cost a name"
          : key === "everyDays"
            ? "Every how many days? 1 to 999"
            : key === "gp"
              ? `At most ${thousands(REPORT_GP_MAX)} gp`
              : key === "dice"
                ? "Write dice as 1d6 or 1d100+50"
                : "Give gp, such as 100, or dice, such as 1d100+50";
  }
  return out;
}
