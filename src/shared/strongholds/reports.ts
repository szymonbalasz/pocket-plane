// Stronghold reports (HREP §6.4, §6.5): the DM's settings (`stronghold-plan`), a report's header
// (`stronghold-report`, lazy `"all"`) and what is in it (`stronghold-report-body`, lazy `"ids"`),
// the one sum behind every amount, and what a player receives. Nothing here counts days.
import { z } from "zod";
import { LABEL_MAX, ManualEntry } from "../dice-roll-log/schemas";
import { RollMode } from "../events/dice-roll-log";
import { CanonicalNotation } from "../reminders/schemas";
import { cleanLine, cleanMultiline } from "../reminders/text";
import { bonusSources, bonusSum, countOf, type StrongholdDetailRecord } from "./details";
import type { StrongholdRecord } from "./schemas";

export const STRONGHOLD_PLAN_TYPE = "stronghold-plan";
export const STRONGHOLD_REPORT_TYPE = "stronghold-report";
export const STRONGHOLD_REPORT_BODY_TYPE = "stronghold-report-body";

export const REPORTS_MAX = 120;
export const REPORT_LINES_MAX = 120;
export const REPORT_COSTS_MAX = 10;
export const REPORT_DAYS_MAX = 999;
export const REPORT_DAYS_DEFAULT = 30;
export const REPORT_WHEN_MAX = 60;
export const REPORT_LABEL_MAX = 60;
/** A drafted line's label: a room's name and ", upkeep"; a person's, " ×999" and ", wages". */
const LINE_LABEL_MAX = REPORT_LABEL_MAX + 15;
export const REPORT_TEXT_MAX = 4_000;
export const REPORT_GP_MAX = 999_999;
export const SHARE_MAX = 50;

export const REPORT_GONE = "This report is gone";
export const REPORT_LOCKED = "This report is approved";
export const REPORT_LINE_GONE = "This line is gone";
export const REPORT_OPEN = (n: number) => `Report ${n} is still open`;
export const REPORT_CHANGED = "The amounts changed. Check them again";
export const REPORT_UNROLLED = "Some lines have no number yet";
export const REPORT_ROLLED = "This line already has a number";
export const SHOW_HOLD_FIRST = "Show the stronghold first";
export const NO_ROLLS = "No income is left to roll";

const Id = z.string().min(1).max(64);
const days = z.int().min(1).max(REPORT_DAYS_MAX);
const gp = z.int().min(0).max(REPORT_GP_MAX);

/** FR-HREP-21: a cost that comes back: whole gp or dice, once every so many days. */
export const PlanCost = z
  .strictObject({
    label: cleanLine(1, REPORT_LABEL_MAX, "Label"),
    gp: gp.nullable().default(null),
    dice: CanonicalNotation.nullable().default(null),
    everyDays: days.default(REPORT_DAYS_DEFAULT),
  })
  .refine((c) => (c.gp === null) !== (c.dice === null), { message: "Give gp or dice" });
export type PlanCost = z.output<typeof PlanCost>;

const planFields = {
  stewardId: Id.nullable().default(null),
  sharePercent: z.int().min(0).max(SHARE_MAX).default(0),
  rollerId: Id.nullable().default(null),
  costs: z.array(PlanCost).max(REPORT_COSTS_MAX).default([]),
};
export const PlanInput = z.strictObject(planFields);
export type PlanInput = z.output<typeof PlanInput>;
export const NO_PLAN: PlanInput = { stewardId: null, sharePercent: 0, rollerId: null, costs: [] };

/** DM only, whole. `id` = the stronghold's; no record = `NO_PLAN`. */
export const StrongholdPlanRecord = z.strictObject({
  id: z.string(),
  campaignId: z.string(),
  ...planFields,
});
export type StrongholdPlanRecord = z.output<typeof StrongholdPlanRecord>;

export const REPORT_STATES = ["draft", "rolling", "approved"] as const;
export const ReportState = z.enum(REPORT_STATES);
export type ReportState = z.infer<typeof ReportState>;

/**
 * One line. Its amount (`lineGp`) = roll × `times` × (100 + `percent`) % × `days` ÷ `period`,
 * rounded down; without `dice` the roll counts as 1. `typed` stands instead of all that.
 */
export const ReportLine = z.strictObject({
  id: z.string(),
  kind: z.enum(["income", "cost"]),
  label: z.string().max(LINE_LABEL_MAX),
  /** The row it came from, to take it out when that is hidden (FR-HREP-31). */
  source: z.strictObject({ list: z.enum(["facilities", "staff"]), id: z.string() }).nullable(),
  dice: z.string().nullable(),
  times: z.int().min(0),
  percent: z.int().min(0),
  period: z.int().min(1),
  days: z.int().min(0).max(REPORT_DAYS_MAX),
  roll: z.int().nullable(),
  typed: gp.nullable(),
});
export type ReportLine = z.infer<typeof ReportLine>;
export type PlayerReportLine = Omit<ReportLine, "source">;

/** FR-HREP-25: the amount in whole gp; null = still to be rolled. */
export function lineGp(l: Omit<ReportLine, "source" | "id" | "kind" | "label">): number | null {
  if (l.typed !== null) return l.typed;
  if (l.dice !== null && l.roll === null) return null;
  const roll = l.dice === null ? 1 : Math.max(0, l.roll ?? 0);
  return Math.floor((roll * l.times * (100 + l.percent) * l.days) / (100 * l.period));
}

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** How the amount came about: "3 × 90 = 270, +20 %, 10 of 30 days"; "typed". */
export function lineSum(l: Omit<PlayerReportLine, "id" | "kind" | "label">): string {
  if (l.typed !== null) return "typed";
  if (l.dice === null) {
    // A line the DM added has no sum of its own; a wage or upkeep counts by the day.
    if (l.period === 1) return `${thousands(l.times)} gp a day, ${dayWord(l.days)}`;
    return `${thousands(l.times)} gp every ${dayWord(l.period)}, for ${dayWord(l.days)}`;
  }
  const extra = [
    ...(l.percent > 0 ? [`+${l.percent} %`] : []),
    ...(l.days < l.period ? [`${l.days} of ${l.period} days`] : []),
    ...(l.days > l.period ? [`${l.days} days instead of ${l.period}`] : []),
  ];
  const by = l.times === 1 ? "" : ` × ${l.times}`;
  const head =
    l.roll === null
      ? `${l.dice}${by}`
      : l.times === 1
        ? `${l.dice}: ${l.roll}`
        : `${l.roll} × ${l.times} = ${thousands(l.roll * l.times)}`;
  return [head, ...extra].join(", ");
}

export interface ReportTotals {
  income: number;
  costs: number;
  share: number;
  /** What the Stores gain or lose: income − costs − share. */
  net: number;
  /** Lines without a number yet; they count as 0 above. */
  open: number;
}

/** FR-HREP-29: the share is taken from a profit only, rounded down. */
export function reportTotals(
  lines: readonly Pick<
    ReportLine,
    "kind" | "dice" | "times" | "percent" | "period" | "days" | "roll" | "typed"
  >[],
  sharePercent: number,
): ReportTotals {
  let income = 0;
  let costs = 0;
  let open = 0;
  for (const l of lines) {
    const n = lineGp(l);
    if (n === null) open++;
    else if (l.kind === "income") income += n;
    else costs += n;
  }
  const share = Math.floor((Math.max(0, income - costs) * sharePercent) / 100);
  return { income, costs, share, net: income - costs - share, open };
}

/**
 * FR-HREP-24: a draft's lines: income and upkeep of the built rooms, wages for every head, the
 * extra costs. DM-only rooms and staff get none.
 */
export function draftLines(
  hold: Pick<StrongholdRecord, "facilities" | "staff">,
  details: readonly StrongholdDetailRecord[],
  costs: readonly PlanCost[],
  reportDays: number,
  nextId: () => string,
): ReportLine[] {
  const line = (l: Partial<ReportLine> & Pick<ReportLine, "kind" | "label">): ReportLine => ({
    id: nextId(),
    source: null,
    dice: null,
    times: 1,
    percent: 0,
    period: 1,
    days: reportDays,
    roll: null,
    typed: null,
    ...l,
  });
  const built = hold.facilities.filter((f) => f.state === "built" && !f.dmOnly);
  const morale = bonusSum(bonusSources(hold.facilities, details, null));
  const from = (list: "facilities" | "staff", id: string) => ({ source: { list, id } });
  return [
    ...built.flatMap((f) => {
      if (f.incomeDice === null) return [];
      const found = details.find((d) => d.id === f.id);
      const d = found?.kind === "facility" ? found : undefined;
      return line({
        kind: "income",
        label: f.name,
        ...from("facilities", f.id),
        dice: f.incomeDice,
        times: d?.incomeTimes ?? 1,
        percent: morale + bonusSum(bonusSources(hold.facilities, details, f.id)),
        period: d?.incomeDays ?? REPORT_DAYS_DEFAULT,
      });
    }),
    ...built.flatMap((f) =>
      f.upkeep
        ? line({
            kind: "cost",
            label: `${f.name}, upkeep`,
            ...from("facilities", f.id),
            times: f.upkeep,
          })
        : [],
    ),
    ...hold.staff.flatMap((m) => {
      if (!m.wage || m.dmOnly) return [];
      const heads = countOf(details, m.id);
      return line({
        kind: "cost",
        label: `${m.name}${heads > 1 ? ` ×${heads}` : ""}, wages`,
        ...from("staff", m.id),
        times: m.wage * heads,
      });
    }),
    ...costs.map((c) =>
      line({ kind: "cost", label: c.label, dice: c.dice, times: c.gp ?? 1, period: c.everyDays }),
    ),
  ];
}

const head = { id: z.string(), campaignId: z.string(), strongholdId: z.string() };

/** The DM's header. The totals are written at approval, null before. */
export const StrongholdReportRecord = z.strictObject({
  ...head,
  number: z.int(),
  state: ReportState,
  days: z.int(),
  when: z.string(),
  rollerId: z.string().nullable(),
  income: z.int().nullable(),
  costs: z.int().nullable(),
  share: z.int().nullable(),
  hidden: z.boolean(),
});
export type StrongholdReportRecord = z.infer<typeof StrongholdReportRecord>;
export type PlayerReportRecord = Omit<StrongholdReportRecord, "hidden">;
export type ReportView = StrongholdReportRecord | PlayerReportRecord;

/** `steward` = the name at that time; "" = nobody named. */
export const StrongholdReportBody = z.strictObject({
  ...head,
  state: ReportState,
  lines: z.array(ReportLine),
  sharePercent: z.int(),
  stewardId: z.string().nullable(),
  steward: z.string(),
  text: z.string(),
  hidden: z.boolean(),
});
export type StrongholdReportBody = z.infer<typeof StrongholdReportBody>;
export type PlayerReportBody = Omit<StrongholdReportBody, "hidden" | "stewardId" | "lines"> & {
  lines: PlayerReportLine[];
};
export type ReportBodyView = StrongholdReportBody | PlayerReportBody;

/** FR-HREP-36: DM full; players from the moment rolls are asked for, never of a hidden one. */
export const reportVisibility = (
  r: { state: ReportState; hidden: boolean },
  v: { role: "dm" | "player" },
): "full" | "redacted" | "hidden" =>
  v.role === "dm" ? "full" : r.hidden || r.state === "draft" ? "hidden" : "redacted";

export function redactReport({ hidden: _h, ...r }: StrongholdReportRecord): PlayerReportRecord {
  return r;
}

/** While rolls are asked for: the income to roll, nothing else. Once approved: all of it. */
export function redactReportBody(r: StrongholdReportBody): PlayerReportBody {
  const { hidden: _h, stewardId: _s, lines, ...rest } = r;
  const open = r.state !== "approved";
  const seen = open ? lines.filter((l) => l.kind === "income" && l.dice !== null) : lines;
  return {
    ...rest,
    ...(open ? { sharePercent: 0, steward: "", text: "" } : {}),
    lines: seen.map(({ source: _, ...l }) => l),
  };
}

const When = cleanLine(0, REPORT_WHEN_MAX, "When");
const Text = cleanMultiline(0, REPORT_TEXT_MAX, "Text");
const Share = z.int().min(0).max(SHARE_MAX);

export const SavePlanIntent = z.strictObject({ strongholdId: Id, plan: PlanInput });
export const MakeReportIntent = z.strictObject({
  strongholdId: Id,
  days: days.default(REPORT_DAYS_DEFAULT),
  when: When.default(""),
});
export const EditReportIntent = z
  .strictObject({
    reportId: Id,
    days: days.optional(),
    when: When.optional(),
    text: Text.optional(),
    sharePercent: Share.optional(),
  })
  .refine((v) => Object.keys(v).length > 1, { message: "Change at least one field" });
/**
 * Without `id` a new line: `kind`, `label` and `typed` are needed. With `id` only the given fields;
 * `typed: null` goes back to the sum, `roll: null` clears the roll so it can be made again.
 */
export const ReportLineInput = z.strictObject({
  id: Id.optional(),
  kind: z.enum(["income", "cost"]).optional(),
  label: cleanLine(1, REPORT_LABEL_MAX, "Label").optional(),
  days: z.int().min(0).max(REPORT_DAYS_MAX).optional(),
  typed: gp.nullable().optional(),
  roll: z.null().optional(),
});
export type ReportLineInput = z.output<typeof ReportLineInput>;
export const SaveReportLineIntent = z.strictObject({ reportId: Id, line: ReportLineInput });
export const RemoveReportLineIntent = z.strictObject({ reportId: Id, lineId: Id });
export const AskRollsIntent = z.strictObject({ reportId: Id, characterId: Id });
export const RollIncomeIntent = z.strictObject({
  reportId: Id,
  lineId: Id,
  mode: RollMode.optional(),
  manual: ManualEntry.optional(),
  /** The DM's Hidden / Public switch; without effect on a roll that stays the DM's. */
  public: z.boolean().optional(),
});
export const ApproveReportIntent = z.strictObject({ reportId: Id, net: z.int() });
export const DeleteReportIntent = z.strictObject({ reportId: Id });

export const ReportResult = z.object({ reportId: z.string() });
export type ReportResult = z.infer<typeof ReportResult>;
export const ReportLineResult = z.object({ lineId: z.string() });
export type ReportLineResult = z.infer<typeof ReportLineResult>;
export const ReportRollResult = z.object({ rollId: z.string(), entryId: z.string() });
export type ReportRollResult = z.infer<typeof ReportRollResult>;

/** FR-HREP-26: the notification that asks a player to roll. */
export const HOLD_INCOME_KIND = "hold-income";
export const HoldIncomePayload = z.strictObject({ strongholdId: z.string(), reportId: z.string() });
export const incomeRollsText = (hold: string, n: number) =>
  `${hold}: ${n} income ${n === 1 ? "roll" : "rolls"} for you to make`;

/** The log's label of a line's roll, "Herb Beds income: 324 gp", the name cut to fit. */
export const rollLabel = (l: Pick<ReportLine, "kind" | "label">, gp: number) => {
  const tail = `${l.kind === "income" ? " income" : ""}: ${gp} gp`;
  return `${l.label.slice(0, LABEL_MAX - tail.length).trimEnd()}${tail}`;
};
