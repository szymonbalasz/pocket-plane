// Report rows ↔ records (HREP §6.4), and the copies a HOLD command rewrites in its own transaction:
// hiding a stronghold, a room or a staff member (FR-HREP-31, -35). Nothing here emits.
import {
  type PlanInput,
  type ReportLine,
  STRONGHOLD_PLAN_TYPE,
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
  type StrongholdPlanRecord,
  type StrongholdReportBody,
  type StrongholdReportRecord,
} from "@shared/strongholds/reports";
import type { StrongholdRecord } from "@shared/strongholds/schemas";
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import type { Db, Tx } from "../../db/client";
import { strongholdPlan, strongholdReport } from "../../db/schema";
import type { RecordChange } from "../../events/types";

type Reader = Pick<Db | Tx, "select">;
export type ReportRow = typeof strongholdReport.$inferSelect;

/**
 * Showing or hiding a stronghold rewrites every report, but sends only this many of the newest
 * bodies (as the loot window, FR-HOLD-12); a player loads an older one when they open it.
 */
export const BODIES_SENT = 4;

export const headerOf = (r: ReportRow): StrongholdReportRecord => ({
  id: r.id,
  campaignId: r.campaignId,
  strongholdId: r.strongholdId,
  number: r.number,
  state: r.state,
  days: r.days,
  when: r.when,
  rollerId: r.rollerId,
  income: r.income,
  costs: r.costs,
  share: r.share,
  hidden: r.hidden,
});

export const bodyOf = (r: ReportRow): StrongholdReportBody => ({
  id: r.id,
  campaignId: r.campaignId,
  strongholdId: r.strongholdId,
  state: r.state,
  lines: r.lines,
  sharePercent: r.sharePercent,
  stewardId: r.stewardId,
  steward: r.steward,
  text: r.text,
  hidden: r.hidden,
});

export const listReports = (db: Reader, campaignId: string): StrongholdReportRecord[] =>
  db
    .select()
    .from(strongholdReport)
    .where(eq(strongholdReport.campaignId, campaignId))
    .orderBy(asc(strongholdReport.strongholdId), asc(strongholdReport.number))
    .all()
    .map(headerOf);

export const listBodies = (db: Reader, campaignId: string): StrongholdReportBody[] =>
  db
    .select()
    .from(strongholdReport)
    .where(eq(strongholdReport.campaignId, campaignId))
    .all()
    .map(bodyOf);

export const bodiesByIds = (db: Reader, ids: readonly string[]): StrongholdReportBody[] =>
  ids.length === 0
    ? []
    : db
        .select()
        .from(strongholdReport)
        .where(inArray(strongholdReport.id, [...ids]))
        .all()
        .map(bodyOf);

export const listPlans = (db: Reader, campaignId: string): StrongholdPlanRecord[] =>
  db.select().from(strongholdPlan).where(eq(strongholdPlan.campaignId, campaignId)).all();

export const planOf = (db: Reader, strongholdId: string): StrongholdPlanRecord | null =>
  db.select().from(strongholdPlan).where(eq(strongholdPlan.id, strongholdId)).get() ?? null;

/** Newest first. */
export const reportsOf = (db: Reader, strongholdId: string): ReportRow[] =>
  db
    .select()
    .from(strongholdReport)
    .where(eq(strongholdReport.strongholdId, strongholdId))
    .orderBy(desc(strongholdReport.number))
    .all();

/** The header's and the body's change, each only when it changed. */
export function reportChanges(before: ReportRow | null, after: ReportRow | null): RecordChange[] {
  const id = (after ?? before)?.id as string;
  const pair = <T>(type: string, of: (r: ReportRow) => T): RecordChange[] => {
    const b = before && of(before);
    const a = after && of(after);
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ type, id, before: b, after: a }];
  };
  return [...pair(STRONGHOLD_REPORT_TYPE, headerOf), ...pair(STRONGHOLD_REPORT_BODY_TYPE, bodyOf)];
}

export function writePlan(
  env: CommandEnv,
  hold: Pick<StrongholdRecord, "id" | "campaignId">,
  plan: PlanInput,
): RecordChange[] {
  const before = planOf(env.tx, hold.id);
  const after = { id: hold.id, campaignId: hold.campaignId, ...plan };
  if (JSON.stringify(after) === JSON.stringify(before)) return [];
  const { id, ...set } = after;
  env.tx
    .insert(strongholdPlan)
    .values(after)
    .onConflictDoUpdate({ target: strongholdPlan.id, set })
    .run();
  return [{ type: STRONGHOLD_PLAN_TYPE, id, before, after }];
}

/**
 * `hold` as it is now: every report's `hidden` copy, and an open report loses the lines of rooms
 * and staff that are DM only and a DM-only steward's name.
 */
export function refreshReports(env: CommandEnv, hold: StrongholdRecord): RecordChange[] {
  const secret = new Set(
    [...hold.facilities, ...hold.staff].filter((r) => r.dmOnly).map((r) => r.id),
  );
  const keeps = (l: ReportLine) => l.source === null || !secret.has(l.source.id);
  return reportsOf(env.tx, hold.id).flatMap((before, i) => {
    const open = before.state !== "approved";
    const after: ReportRow = {
      ...before,
      hidden: hold.dmOnly,
      lines: open ? before.lines.filter(keeps) : before.lines,
      steward:
        open && before.stewardId !== null && secret.has(before.stewardId) ? "" : before.steward,
    };
    const changes = reportChanges(before, after);
    if (changes.length === 0) return [];
    env.tx
      .update(strongholdReport)
      .set({ hidden: after.hidden, lines: after.lines, steward: after.steward })
      .where(eq(strongholdReport.id, before.id))
      .run();
    return i < BODIES_SENT
      ? changes
      : changes.filter((c) => c.type !== STRONGHOLD_REPORT_BODY_TYPE);
  });
}

/** With the stronghold (FR-HOLD-19). */
export function deleteReports(env: CommandEnv, strongholdId: string): RecordChange[] {
  const plan = planOf(env.tx, strongholdId);
  const reports = reportsOf(env.tx, strongholdId);
  env.tx.delete(strongholdPlan).where(eq(strongholdPlan.id, strongholdId)).run();
  env.tx.delete(strongholdReport).where(eq(strongholdReport.strongholdId, strongholdId)).run();
  return [
    ...(plan
      ? [{ type: STRONGHOLD_PLAN_TYPE, id: plan.id, before: plan, after: null } as RecordChange]
      : []),
    ...reports.flatMap((r) => reportChanges(r, null)),
  ];
}
