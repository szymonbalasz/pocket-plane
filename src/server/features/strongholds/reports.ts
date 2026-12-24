// Stronghold reports (HREP §6.4): settings, make, edit, ask for rolls, roll, approve, delete. One
// transaction and one event each. Only `hold.rollIncome` is open to players, and nothing rolls by
// itself. Lines are saved one by one, so a roll and the DM's typing never clash (FR-HREP-31).
import { ROLL_KIND } from "@shared/dice-roll-log/roll-kind";
import { LABEL_MAX } from "@shared/dice-roll-log/schemas";
import {
  StrongholdIncomeRolled,
  StrongholdPlanSaved,
  StrongholdReportApproved,
  StrongholdReportDeleted,
  StrongholdReportSaved,
} from "@shared/events/strongholds";
import { LOOT_ENTRY_TYPE, ZERO_COINS } from "@shared/party-loot/schemas";
import {
  ApproveReportIntent,
  AskRollsIntent,
  DeleteReportIntent,
  draftLines,
  EditReportIntent,
  HOLD_INCOME_KIND,
  incomeRollsText,
  lineGp,
  MakeReportIntent,
  NO_PLAN,
  NO_ROLLS,
  REPORT_CHANGED,
  REPORT_GONE,
  REPORT_LINE_GONE,
  REPORT_LINES_MAX,
  REPORT_LOCKED,
  REPORT_OPEN,
  REPORT_ROLLED,
  REPORT_UNROLLED,
  REPORTS_MAX,
  RemoveReportLineIntent,
  type ReportLine,
  type ReportLineInput,
  type ReportLineResult,
  type ReportResult,
  type ReportRollResult,
  RollIncomeIntent,
  reportTotals,
  SavePlanIntent,
  SaveReportLineIntent,
  SHOW_HOLD_FIRST,
} from "@shared/strongholds/reports";
import { HOLD_INTENTS, limitMessage, STAFF_GONE } from "@shared/strongholds/schemas";
import { and, eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, forbidden, invalid, notFound } from "../../commands/errors";
import { entity, strongholdReport } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { dice, gameLog } from "../dice-roll-log";
import { notify } from "../notifications/helpers";
import { insertLootEntry } from "../party-loot/rows";
import { storesCoinChanges, storesCoinsBefore } from "../party-loot/stores";
import { campaignOf } from "../scenes-map/rows";
import { loadHold, splitBalance } from "./commands";
import { detailsOf } from "./details";
import { planOf, type ReportRow, reportChanges, reportsOf, writePlan } from "./reports-rows";

const CHARACTER_GONE = "Pick a character with a player";

function character(env: CommandEnv, cid: string, id: string) {
  const row = env.tx
    .select({ name: entity.name, kind: entity.kind, owner: entity.ownerPlayerId })
    .from(entity)
    .where(and(eq(entity.id, id), eq(entity.campaignId, cid)))
    .get();
  return row?.kind === "character" && row.owner !== null
    ? { name: row.name, playerId: row.owner }
    : null;
}

function loadReport(env: CommandEnv, id: string): ReportRow {
  const row = env.tx
    .select()
    .from(strongholdReport)
    .where(and(eq(strongholdReport.id, id), eq(strongholdReport.campaignId, campaignOf(env.actor))))
    .get();
  if (!row) throw notFound(REPORT_GONE);
  return row;
}

function loadOpen(env: CommandEnv, id: string): ReportRow {
  const row = loadReport(env, id);
  if (row.state === "approved") throw conflict(REPORT_LOCKED);
  return row;
}

type ReportFields = Partial<Omit<ReportRow, "id" | "campaignId" | "strongholdId" | "number">>;

function write(env: CommandEnv, before: ReportRow, set: ReportFields): RecordChange[] {
  env.tx.update(strongholdReport).set(set).where(eq(strongholdReport.id, before.id)).run();
  return reportChanges(before, { ...before, ...set });
}

const ids = (r: ReportRow) => ({ strongholdId: r.strongholdId, reportId: r.id });

function saved(env: CommandEnv, r: ReportRow, changes: RecordChange[]): void {
  if (changes.length === 0) return;
  env.emit({
    type: StrongholdReportSaved.type,
    campaignId: r.campaignId,
    payload: ids(r),
    changes,
    quietWhenUnchanged: true,
  });
}

/** FR-HREP-21. */
export const savePlan = defineCommand({
  name: HOLD_INTENTS.savePlan,
  input: SavePlanIntent,
  execute({ strongholdId, plan }, env): void {
    const cid = campaignOf(env.actor);
    const hold = loadHold(env, cid, strongholdId);
    if (plan.stewardId !== null && !hold.staff.some((m) => m.id === plan.stewardId))
      throw notFound(STAFF_GONE);
    if (plan.rollerId !== null && !character(env, cid, plan.rollerId))
      throw invalid(CHARACTER_GONE);
    const changes = writePlan(env, hold, plan);
    if (changes.length === 0) return;
    env.emit({
      type: StrongholdPlanSaved.type,
      campaignId: cid,
      payload: { strongholdId },
      changes,
      quietWhenUnchanged: true,
    });
  },
});

/** FR-HREP-23, -24: a draft from the settings and the rooms and staff as they are now. */
export const makeReport = defineCommand({
  name: HOLD_INTENTS.makeReport,
  input: MakeReportIntent,
  execute({ strongholdId, days, when }, env): ReportResult {
    const cid = campaignOf(env.actor);
    const hold = loadHold(env, cid, strongholdId);
    const reports = reportsOf(env.tx, strongholdId);
    const open = reports.find((r) => r.state !== "approved");
    if (open) throw conflict(REPORT_OPEN(open.number));
    if (reports.length >= REPORTS_MAX) throw conflict(limitMessage("Report", REPORTS_MAX));
    const plan = planOf(env.tx, strongholdId) ?? NO_PLAN;
    // Someone who left or was deleted since is nobody; a DM-only steward stays without a name.
    const steward = hold.staff.find((m) => m.id === plan.stewardId);
    const roller = plan.rollerId !== null && character(env, cid, plan.rollerId);
    const next = () => env.ctx.ids.next();
    const row: ReportRow = {
      id: next(),
      campaignId: cid,
      strongholdId,
      number: (reports[0]?.number ?? 0) + 1,
      state: "draft",
      days,
      when,
      rollerId: roller ? plan.rollerId : null,
      sharePercent: plan.sharePercent,
      stewardId: steward?.id ?? null,
      steward: steward && !steward.dmOnly ? steward.name : "",
      lines: draftLines(hold, detailsOf(env.tx, strongholdId), plan.costs, days, next),
      text: "",
      income: null,
      costs: null,
      share: null,
      hidden: hold.dmOnly,
    };
    env.tx.insert(strongholdReport).values(row).run();
    saved(env, row, reportChanges(null, row));
    return { reportId: row.id };
  },
});

export const editReport = defineCommand({
  name: HOLD_INTENTS.editReport,
  input: EditReportIntent,
  execute({ reportId, ...set }, env): void {
    const before = loadOpen(env, reportId);
    const { days } = set;
    // FR-HREP-24: a line that got its own days keeps them.
    const lines =
      days === undefined
        ? before.lines
        : before.lines.map((l) => (l.days === before.days ? { ...l, days } : l));
    saved(env, before, write(env, before, { ...set, lines }));
  },
});

function newLine(env: CommandEnv, r: ReportRow, input: ReportLineInput): ReportLine {
  const { kind, label, typed } = input;
  if (!kind || label === undefined || typed === undefined || typed === null)
    throw invalid("A new line needs a kind, a label and a number");
  if (r.lines.length >= REPORT_LINES_MAX) throw conflict(limitMessage("Line", REPORT_LINES_MAX));
  return {
    id: env.ctx.ids.next(),
    kind,
    label,
    source: null,
    dice: null,
    times: 0,
    percent: 0,
    period: 1,
    days: r.days,
    roll: null,
    typed,
  };
}

export const saveReportLine = defineCommand({
  name: HOLD_INTENTS.saveReportLine,
  input: SaveReportLineIntent,
  execute({ reportId, line: input }, env): ReportLineResult {
    const before = loadOpen(env, reportId);
    if (input.id === undefined) {
      const line = newLine(env, before, input);
      saved(env, before, write(env, before, { lines: [...before.lines, line] }));
      return { lineId: line.id };
    }
    const old = before.lines.find((l) => l.id === input.id);
    if (!old) throw notFound(REPORT_LINE_GONE);
    // A line the DM added has nothing to work a number out from.
    if (input.typed === null && old.dice === null && old.times === 0)
      throw invalid("This line needs a number");
    const { id: _, ...set } = input;
    const line = { ...old, ...set };
    const lines = before.lines.map((l) => (l.id === old.id ? line : l));
    saved(env, before, write(env, before, { lines }));
    return { lineId: old.id };
  },
});

export const removeReportLine = defineCommand({
  name: HOLD_INTENTS.removeReportLine,
  input: RemoveReportLineIntent,
  execute({ reportId, lineId }, env): void {
    const before = loadOpen(env, reportId);
    const lines = before.lines.filter((l) => l.id !== lineId);
    if (lines.length === before.lines.length) throw notFound(REPORT_LINE_GONE);
    saved(env, before, write(env, before, { lines }));
  },
});

/** FR-HREP-26: players see the income to roll from now on; one player is asked. */
export const askRolls = defineCommand({
  name: HOLD_INTENTS.askRolls,
  input: AskRollsIntent,
  execute({ reportId, characterId }, env): void {
    const before = loadOpen(env, reportId);
    const hold = loadHold(env, before.campaignId, before.strongholdId);
    if (hold.dmOnly) throw conflict(SHOW_HOLD_FIRST);
    const who = character(env, before.campaignId, characterId);
    if (!who) throw invalid(CHARACTER_GONE);
    const left = before.lines.filter((l) => l.kind === "income" && lineGp(l) === null).length;
    if (left === 0) throw conflict(NO_ROLLS);
    saved(env, before, write(env, before, { state: "rolling", rollerId: characterId }));
    notify(env, {
      kind: HOLD_INCOME_KIND,
      audience: "player",
      audiencePlayerId: who.playerId,
      text: incomeRollsText(hold.name, left),
      payload: ids(before),
    });
  },
});

/** "Herb Beds income: 324 gp", the name cut to fit the log's label. */
const rollLabel = (l: ReportLine, gp: number) => {
  const tail = `${l.kind === "income" ? " income" : ""}: ${gp} gp`;
  return `${l.label.slice(0, LABEL_MAX - tail.length).trimEnd()}${tail}`;
};

/** FR-HREP-27, -28: once per line, by the player who was asked or by the DM. */
export const rollIncome = defineCommand({
  name: HOLD_INTENTS.rollIncome,
  input: RollIncomeIntent,
  roles: ["dm", "player"],
  execute({ reportId, lineId, mode, manual }, env): ReportRollResult {
    const before = loadReport(env, reportId);
    const player = env.actor.role === "player";
    const roller =
      before.rollerId === null ? null : character(env, before.campaignId, before.rollerId);
    const line = before.lines.find((l) => l.id === lineId);
    if (player) {
      if (before.hidden || before.state === "draft") throw notFound(REPORT_GONE);
      if (before.state === "approved") throw conflict(REPORT_LOCKED);
      if (roller?.playerId !== env.actor.playerId) throw forbidden("Another player was asked");
      if (line?.kind !== "income") throw notFound(REPORT_LINE_GONE);
    }
    if (before.state === "approved") throw conflict(REPORT_LOCKED);
    if (!line?.dice) throw notFound(REPORT_LINE_GONE);
    if (lineGp(line) !== null) throw conflict(REPORT_ROLLED);
    const actor =
      player && roller
        ? { kind: "entity" as const, id: before.rollerId, name: roller.name }
        : { kind: "dm" as const, id: null, name: "DM" };
    const roll = dice.evaluate(env, {
      expression: line.dice,
      mode: mode ?? "normal",
      category: "other",
      label: line.label.slice(0, LABEL_MAX),
      actor,
      manual,
      source: "dice",
    });
    const rolled = { ...line, roll: roll.total };
    const label = rollLabel(line, lineGp(rolled) ?? 0);
    // What players can't see yet, and every cost, stays the DM's.
    const secret = before.hidden || before.state === "draft" || line.kind === "cost";
    const entry = gameLog.append(env, {
      kind: ROLL_KIND,
      category: "other",
      actorName: actor.name,
      payload: [{ ...dice.rollPayloadItem(roll), label }],
      rollIds: [roll.id],
      ...(secret ? { forcePrivate: true } : { audience: { public: true } }),
    });
    const lines = before.lines.map((l) => (l.id === line.id ? rolled : l));
    env.emit({
      type: StrongholdIncomeRolled.type,
      campaignId: before.campaignId,
      payload: { ...ids(before), lineId, entryId: entry.id },
      changes: [entry, ...write(env, before, { lines })],
      quietWhenUnchanged: true,
    });
    return { rollId: roll.id, entryId: entry.id };
  },
});

/** FR-HREP-32: the gold moves, the report is locked, players may read it: all or nothing. */
export const approveReport = defineCommand({
  name: HOLD_INTENTS.approveReport,
  input: ApproveReportIntent,
  execute({ reportId, net }, env): void {
    const before = loadOpen(env, reportId);
    const cid = before.campaignId;
    const sum = reportTotals(before.lines, before.sharePercent);
    if (sum.open > 0) throw conflict(REPORT_UNROLLED);
    if (sum.net !== net) throw conflict(REPORT_CHANGED);
    const coinsBefore = storesCoinsBefore(env, cid, [before.strongholdId]);
    const stores = { kind: "stores" as const, strongholdId: before.strongholdId };
    const world = { kind: "world" as const };
    // A sum over an entry's bound takes several entries (as FR-LOOT-38).
    const move = (gp: number, what: string, into: boolean) =>
      splitBalance({ ...ZERO_COINS, gp }, 1).map((coins) =>
        insertLootEntry(env, cid, {
          kind: "move",
          from: into ? world : stores,
          to: into ? stores : world,
          text: `Report ${before.number}: ${what}`,
          coins,
        }),
      );
    const entries = [
      ...move(sum.income, "income", true),
      ...move(sum.costs + sum.share, "costs", false),
    ];
    const { income, costs, share } = sum;
    const changes = write(env, before, { state: "approved", income, costs, share });
    env.emit({
      type: StrongholdReportApproved.type,
      campaignId: cid,
      payload: { ...ids(before), entryIds: entries.map((e) => e.id) },
      changes: [
        ...changes,
        ...entries.map((e) => ({ type: LOOT_ENTRY_TYPE, id: e.id, before: null, after: e })),
        ...(entries.length > 0 ? storesCoinChanges(env, cid, coinsBefore) : []),
      ],
      quietWhenUnchanged: true,
    });
  },
});

/** FR-HREP-31, -34: discards an open report or deletes an old one; no gold moves. */
export const deleteReport = defineCommand({
  name: HOLD_INTENTS.deleteReport,
  input: DeleteReportIntent,
  execute({ reportId }, env): void {
    const before = loadReport(env, reportId);
    env.tx.delete(strongholdReport).where(eq(strongholdReport.id, reportId)).run();
    env.emit({
      type: StrongholdReportDeleted.type,
      campaignId: before.campaignId,
      payload: ids(before),
      changes: reportChanges(before, null),
      quietWhenUnchanged: true,
    });
  },
});
