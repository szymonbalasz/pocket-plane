// Report tools (HREP §6.6, FR-HREP-41, -43) over the clients' own intents. None rolls income or
// costs and none discards or deletes a report: the DM and the asked player do that in the app.
import type { EntityRecord } from "@shared/entities/schemas";
import { ENTITY_TYPE, EntityRecord as EntitySchema } from "@shared/entities/schemas";
import {
  EditReportIntent,
  incomeRollsText,
  lineGp,
  lineSum,
  MakeReportIntent,
  NO_PLAN,
  NO_ROLLS,
  PlanInput,
  REPORT_CHANGED,
  REPORT_GONE,
  REPORT_LINES_MAX,
  REPORT_LOCKED,
  REPORT_OPEN,
  REPORT_UNROLLED,
  type ReportLine,
  ReportLineInput,
  ReportResult,
  reportTotals,
  SHOW_HOLD_FIRST,
  STRONGHOLD_PLAN_TYPE,
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
  StrongholdPlanRecord,
  StrongholdReportBody,
  StrongholdReportRecord,
} from "@shared/strongholds/reports";
import { limitMessage, type StrongholdRecord } from "@shared/strongholds/schemas";
import { z } from "zod";
import type { WsSession } from "../client";
import { AgentError } from "../errors";
import type { PlanContext } from "../plan";
import { defineTool, registerTools } from "./registry";
import {
  answer,
  changed,
  coinsIn,
  holdOf,
  Id,
  NO_HOLD,
  NO_STAFF,
  patchOf,
  pick,
} from "./shared-holds";

const NO_REPORT = (id: string) => `No report ${id} of this stronghold: see stronghold_get`;
const NO_LINE = (id: string) => `No line ${id} in this report: see stronghold_report_get`;

const reportsOf = async (s: WsSession, id: string) =>
  (await s.load(STRONGHOLD_REPORT_TYPE, StrongholdReportRecord))
    .filter((r) => r.strongholdId === id)
    .sort((a, b) => b.number - a.number);

const planOf = async (s: WsSession, id: string): Promise<PlanInput> => {
  const row = (await s.load(STRONGHOLD_PLAN_TYPE, StrongholdPlanRecord)).find((p) => p.id === id);
  if (!row) return NO_PLAN;
  const { id: _i, campaignId: _c, ...plan } = row;
  return plan;
};

const nameIn = (entities: readonly EntityRecord[], id: string | null) =>
  entities.find((e) => e.id === id)?.name ?? null;

function settingsView(s: WsSession, hold: StrongholdRecord, plan: PlanInput) {
  return {
    ...plan,
    steward: hold.staff.find((m) => m.id === plan.stewardId)?.name ?? null,
    roller: nameIn(s.records(ENTITY_TYPE, EntitySchema), plan.rollerId),
  };
}

/** `stronghold_get`'s part: the settings and every report's header, newest first. */
export async function reportsIn(s: WsSession, hold: StrongholdRecord) {
  return {
    settings: settingsView(s, hold, await planOf(s, hold.id)),
    list: (await reportsOf(s, hold.id)).map((r) => ({
      reportId: r.id,
      number: r.number,
      state: r.state,
      days: r.days,
      when: r.when,
      income: r.income,
      costs: r.costs,
      share: r.share,
    })),
  };
}

async function loadReport(s: WsSession, holdId: string, reportId?: string) {
  const all = await reportsOf(s, holdId);
  const head = reportId === undefined ? all[0] : all.find((r) => r.id === reportId);
  if (!head)
    throw new AgentError(
      "not_found",
      reportId === undefined ? "This stronghold has no report yet" : NO_REPORT(reportId),
    );
  const [body] = await s.load(STRONGHOLD_REPORT_BODY_TYPE, StrongholdReportBody, [head.id]);
  if (!body) throw new AgentError("not_found", REPORT_GONE);
  return { head, body };
}

async function reportView(s: WsSession, holdId: string, reportId?: string) {
  const { head, body } = await loadReport(s, holdId, reportId);
  const { open, ...totals } = reportTotals(body.lines, body.sharePercent);
  return {
    reportId: head.id,
    number: head.number,
    state: head.state,
    days: head.days,
    when: head.when,
    roller: nameIn(s.records(ENTITY_TYPE, EntitySchema), head.rollerId),
    steward: body.steward,
    sharePercent: body.sharePercent,
    text: body.text,
    lines: body.lines.map((l) => ({
      id: l.id,
      kind: l.kind,
      label: l.label,
      days: l.days,
      sum: lineSum(l),
      gp: lineGp(l),
    })),
    totals: { ...totals, linesWithoutNumber: open },
  };
}

const reportGet = defineTool({
  name: "stronghold_report_get",
  description:
    "One report of stronghold `id` whole: state (draft = DM only | rolling = players see the income " +
    "lines | approved), days, when, every line with its sum and `gp` (null = still to be rolled), " +
    "the steward's share, text and totals (`net` = what the Stores gain). Without `reportId` the " +
    "newest. stronghold_get lists them all.",
  input: z.strictObject({ id: Id, reportId: Id.optional() }),
  write: false,
  run: ({ caller }, { id, reportId }) =>
    caller.ws({}, async (s) => {
      await holdOf(s, id);
      return { campaign: s.campaign, report: await reportView(s, id, reportId) };
    }),
});

// ---- plan_check ----

async function planHold(ctx: PlanContext, id: string) {
  const hold = (await ctx.world.strongholds()).find((h) => h.id === id);
  if (!hold) ctx.issue(["id"], NO_HOLD(id));
  return hold ?? null;
}

async function planReport(ctx: PlanContext, id: string, reportId: string) {
  const head = (await ctx.world.reports()).find((r) => r.id === reportId && r.strongholdId === id);
  if (!head) ctx.issue(["reportId"], NO_REPORT(reportId));
  const body = head && (await ctx.world.reportBody(reportId));
  return head && body ? { head, body } : null;
}

async function planRoller(ctx: PlanContext, id: string, path: string[]) {
  await ctx.target(id, path, "character");
  return ctx.world.entities.find((e) => e.id === id)?.name ?? id;
}

// ---- writes ----

const SettingsInput = z
  .strictObject({ id: Id, ...patchOf(PlanInput.shape) })
  .refine((v) => Object.entries(v).some(([k, x]) => k !== "id" && x !== undefined), {
    message: "Give a field to change",
  });

const reportSettings = defineTool({
  name: "stronghold_report_settings",
  description:
    "What every new report of stronghold `id` starts from, DM only (what you leave out stays): " +
    "`stewardId` a staff member, `sharePercent` their share of a profit (0–50), `rollerId` the " +
    "character whose player rolls the income, `costs` up to 10 costs that come back, given whole: " +
    "{label, gp or dice such as 1d100+50, everyDays (30)}. Upkeep and wages are in every report " +
    "already. Changes no report that is there.",
  input: SettingsInput,
  write: true,
  run: ({ caller }, { id, ...patch }) =>
    caller.ws({ write: true }, async (s) => {
      const hold = await holdOf(s, id);
      const set = pick(patch, Object.keys(PlanInput.shape));
      await s.intent("hold.savePlan", {
        strongholdId: id,
        plan: { ...(await planOf(s, id)), ...set },
      });
      return { campaign: s.campaign, settings: settingsView(s, hold, await planOf(s, id)) };
    }),
  async plan(ctx, { id, ...patch }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_report_settings: nothing (no such stronghold)";
    if (patch.stewardId && !hold.staff.some((m) => m.id === patch.stewardId))
      ctx.issue(["stewardId"], NO_STAFF(patch.stewardId));
    if (patch.rollerId) await planRoller(ctx, patch.rollerId, ["rollerId"]);
    return `stronghold_report_settings: "${hold.name}": ${changed(patch)}`;
  },
});

const reportMake = defineTool({
  name: "stronghold_report_make",
  description:
    "Make a draft report for stronghold `id`, DM only: for how many `days` (30) and an optional " +
    "`when` (≤ 60, such as 'Days 28–58'). Its lines come from the built rooms, the staff and the " +
    "report settings; DM-only rooms and staff are left out. No gold moves. One open report at a " +
    "time. Only when the DM asks: nothing counts the days.",
  input: MakeReportIntent.omit({ strongholdId: true }).extend({ id: Id }),
  write: true,
  run: ({ caller }, { id, days, when }) =>
    caller.ws({ write: true }, async (s) => {
      const { reportId } = answer(
        ReportResult,
        await s.intent("hold.makeReport", { strongholdId: id, days, when }),
        "hold.makeReport",
      );
      return { campaign: s.campaign, report: await reportView(s, id, reportId) };
    }),
  async plan(ctx, { id, days, when }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_report_make: nothing (no such stronghold)";
    const open = (await ctx.world.reports()).find(
      (r) => r.strongholdId === id && r.state !== "approved",
    );
    if (open) ctx.issue(["id"], REPORT_OPEN(open.number));
    const planned = ctx.planned<true>(`report:${id}`);
    planned.push(true);
    if (planned.length > 1) ctx.issue(["id"], "One open report at a time");
    return `stronghold_report_make: "${hold.name}": a draft for ${days} days${when ? `, ${when}` : ""}`;
  },
});

const { reportId: _r, ...editShape } = EditReportIntent.shape;
const WriteInput = z
  .strictObject({
    id: Id,
    reportId: Id,
    ...editShape,
    lines: z.array(ReportLineInput).max(REPORT_LINES_MAX).optional(),
    removeLines: z.array(Id).max(REPORT_LINES_MAX).optional(),
    askRolls: Id.optional(),
  })
  .refine(
    (v) => Object.entries(v).some(([k, x]) => !["id", "reportId"].includes(k) && x !== undefined),
    { message: "Give something to change" },
  );

type LineChanges = Pick<z.output<typeof WriteInput>, "lines" | "removeLines">;

/** The stored lines as they will be; added ones have their number already. */
const linesAfter = (stored: readonly ReportLine[], { lines, removeLines }: LineChanges) =>
  stored
    .filter((l) => !removeLines?.includes(l.id))
    .map((l): ReportLine => {
      const changes = (lines ?? []).filter((x) => x.id === l.id);
      return Object.assign({ ...l }, ...changes, { id: l.id });
    });
const leftToRoll = (lines: readonly ReportLine[]) =>
  lines.filter((l) => l.kind === "income" && lineGp(l) === null).length;

/**
 * What the server would refuse, all of it before the first intent: a call that fails halfway and is
 * made again would add its new lines twice.
 */
function writeProblems(
  at: {
    hold: StrongholdRecord;
    head: StrongholdReportRecord;
    body: StrongholdReportBody;
    characters: readonly EntityRecord[];
  },
  { lines, removeLines, askRolls }: LineChanges & { askRolls?: string | undefined },
) {
  const out: {
    path: (string | number)[];
    code: "invalid" | "not_found" | "conflict";
    message: string;
  }[] = [];
  const add = (code: (typeof out)[number]["code"], path: (string | number)[], message: string) =>
    out.push({ code, path, message });
  if (at.head.state === "approved") add("conflict", ["reportId"], REPORT_LOCKED);
  const byId = new Map(at.body.lines.map((l) => [l.id, l]));
  lines?.forEach((l, i) => {
    if (l.id === undefined) {
      if (!l.kind || l.label === undefined || l.typed == null)
        add("invalid", ["lines", i], "A new line needs a kind, a label and a number");
      return;
    }
    const stored = byId.get(l.id);
    if (!stored) add("not_found", ["lines", i, "id"], NO_LINE(l.id));
    else if (l.typed === null && stored.dice === null && stored.times === 0)
      add("invalid", ["lines", i, "typed"], "This line needs a number");
  });
  removeLines?.forEach((l, i) => {
    if (!byId.has(l) || removeLines.indexOf(l) !== i)
      add("not_found", ["removeLines", i], NO_LINE(l));
  });
  // Lines are added before any is removed.
  const added = lines?.filter((l) => l.id === undefined).length ?? 0;
  if (at.body.lines.length + added > REPORT_LINES_MAX)
    add("conflict", ["lines"], limitMessage("Line", REPORT_LINES_MAX));
  if (askRolls === undefined) return out;
  const who = at.characters.find((e) => e.id === askRolls);
  if (who?.kind !== "character" || !who.ownerPlayerId)
    add("invalid", ["askRolls"], "askRolls is a character with a player: see characters_list");
  if (at.hold.dmOnly) add("conflict", ["askRolls"], SHOW_HOLD_FIRST);
  if (leftToRoll(linesAfter(at.body.lines, { lines, removeLines })) === 0)
    add("conflict", ["askRolls"], NO_ROLLS);
  return out;
}

const reportWrite = defineTool({
  name: "stronghold_report_write",
  description:
    "Change an open report. `days`, `when`, `sharePercent`, `text` (≤ 4 000, what the players read: " +
    "the steward's voice, no secrets). `lines`: with `id` change one ({label, days, typed = gp " +
    "instead of the sum, null = the sum again, roll: null = roll it again}), without `id` add one " +
    "({kind: income | cost, label, typed}). `removeLines`: line ids. `askRolls`: a character's id; " +
    "their player is told to roll the income and all players see the income lines from then on: " +
    "only when the DM asks. You never roll or make up a roll; `typed` holds what the DM gave you. " +
    "Everything is checked before the first change; after an error read the report again before " +
    "you retry, or a line may be added twice.",
  input: WriteInput,
  write: true,
  run: ({ caller }, { id, reportId, lines, removeLines, askRolls, ...edit }) =>
    caller.ws({ write: true }, async (s) => {
      const hold = await holdOf(s, id);
      const { head, body } = await loadReport(s, id, reportId);
      const [problem] = writeProblems(
        { hold, head, body, characters: s.records(ENTITY_TYPE, EntitySchema) },
        { lines, removeLines, askRolls },
      );
      if (problem) throw new AgentError(problem.code, problem.message);
      const set = pick(edit, Object.keys(editShape));
      if (set) await s.intent("hold.editReport", { reportId, ...set });
      for (const line of lines ?? []) await s.intent("hold.saveReportLine", { reportId, line });
      for (const lineId of removeLines ?? [])
        await s.intent("hold.removeReportLine", { reportId, lineId });
      if (askRolls) await s.intent("hold.askRolls", { reportId, characterId: askRolls });
      return { campaign: s.campaign, report: await reportView(s, id, reportId) };
    }),
  async plan(ctx, { id, reportId, lines, removeLines, askRolls, ...edit }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_report_write: nothing (no such stronghold)";
    const found = await planReport(ctx, id, reportId);
    if (!found) return `stronghold_report_write: "${hold.name}": nothing (no such report)`;
    for (const p of writeProblems(
      { hold, ...found, characters: ctx.world.entities },
      { lines, removeLines, askRolls },
    ))
      ctx.issue(p.path, p.message);
    const roller = ctx.world.entities.find((e) => e.id === askRolls)?.name ?? askRolls;
    const parts = [
      changed(edit),
      lines?.length ? `${lines.length} lines changed or added` : "",
      removeLines?.length ? `${removeLines.length} lines removed` : "",
      askRolls
        ? `asks ${roller}'s player: "${incomeRollsText(
            hold.name,
            leftToRoll(linesAfter(found.body.lines, { lines, removeLines })),
          )}"; players see the income lines`
        : "",
    ].filter(Boolean);
    return `stronghold_report_write: "${hold.name}": report ${found.head.number}: ${parts.join("; ")}`;
  },
});

const reportApprove = defineTool({
  name: "stronghold_report_approve",
  description:
    "Approve an open report of stronghold `id`: its income goes into the Stores, its costs and the " +
    "steward's share come out, players can read it, and it can't be changed any more. Only when " +
    "the DM asks for it, after showing them the totals. `name` is the stronghold's name and `net` " +
    "the total they saw (stronghold_report_get): anything else is refused.",
  input: z.strictObject({ id: Id, reportId: Id, name: z.string(), net: z.int() }),
  write: true,
  run: ({ caller }, { id, reportId, name, net }) =>
    caller.ws({ write: true }, async (s) => {
      const hold = await holdOf(s, id);
      if (hold.name !== name)
        throw new AgentError("conflict", `This stronghold is called "${hold.name}"`);
      await reportView(s, id, reportId);
      await s.intent("hold.approveReport", { reportId, net });
      return {
        campaign: s.campaign,
        report: await reportView(s, id, reportId),
        stores: { coins: coinsIn(s, id) },
      };
    }),
  async plan(ctx, { id, reportId, name, net }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_report_approve: nothing (no such stronghold)";
    if (hold.name !== name) ctx.issue(["name"], `This stronghold is called "${hold.name}"`);
    const found = await planReport(ctx, id, reportId);
    if (!found) return `stronghold_report_approve: "${hold.name}": nothing (no such report)`;
    const sum = reportTotals(found.body.lines, found.body.sharePercent);
    if (found.head.state === "approved") ctx.issue(["reportId"], REPORT_LOCKED);
    else if (sum.open > 0) ctx.issue(["reportId"], REPORT_UNROLLED);
    else if (sum.net !== net) ctx.issue(["net"], REPORT_CHANGED);
    return (
      `stronghold_report_approve: "${hold.name}": report ${found.head.number}: ` +
      `${sum.income} gp in, ${sum.costs + sum.share} gp out; players can read it`
    );
  },
});

registerTools(reportSettings, reportGet, reportMake, reportWrite, reportApprove);
