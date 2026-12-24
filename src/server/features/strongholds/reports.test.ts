// HREP §13, slice 3: reports (FR-HREP-21 – -36): settings, one open report, lines and their days,
// asking for rolls, who may roll and once, approval with its gold, and what players ever receive.
import { describe, expect, test } from "bun:test";
import {
  HOLD_INCOME_KIND,
  lineGp,
  REPORT_CHANGED,
  REPORT_LABEL_MAX,
  REPORT_LINES_MAX,
  REPORT_OPEN,
  REPORT_TEXT_MAX,
  REPORT_UNROLLED,
  REPORTS_MAX,
  reportTotals,
  SHOW_HOLD_FIRST,
  STRONGHOLD_PLAN_TYPE,
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
  type StrongholdReportBody,
  type StrongholdReportRecord,
} from "@shared/strongholds/reports";
import { lootEntry, notification, strongholdReport } from "../../db/schema";
import type { Viewer } from "../../ws/records";
import { storesCoinOf } from "../party-loot/rows";
import { BODIES_SENT, bodiesByIds, listReports, planOf } from "./reports-rows";
import { codeOf, coinConservation, errorOf, seedRs } from "./testing";

const REPORT_TYPES = [STRONGHOLD_PLAN_TYPE, STRONGHOLD_REPORT_TYPE, STRONGHOLD_REPORT_BODY_TYPE];

function seed(shown = true) {
  const t = seedRs();
  const id = t.hold("Greystone Keep", shown);
  type Actor = typeof t.dm;
  const player = (playerId: string | null) => ({ ...t.dm, role: "player", playerId }) as Actor;
  const run = (name: string, input: object, actor: Actor = t.dm) => t.run(name, input, { actor });
  const room = (facility: object, detail?: object) =>
    (
      run("hold.saveFacility", {
        strongholdId: id,
        facility: { state: "built", ...facility },
        ...(detail ? { detail } : {}),
      }) as { facilityId: string }
    ).facilityId;
  const staff = (m: object, detail?: object) =>
    (
      run("hold.saveStaff", { strongholdId: id, staff: m, ...(detail ? { detail } : {}) }) as {
        staffId: string;
      }
    ).staffId;
  const plan = (p: object) => run("hold.savePlan", { strongholdId: id, plan: p });
  const make = (more: object = {}) =>
    (run("hold.makeReport", { strongholdId: id, ...more }) as { reportId: string }).reportId;
  const header = (rid: string) =>
    listReports(t.s.db, t.campaignId).find((r) => r.id === rid) as StrongholdReportRecord;
  const body = (rid: string) => bodiesByIds(t.s.db, [rid])[0] as StrongholdReportBody;
  const line = (rid: string, label: string) => {
    const l = body(rid).lines.find((x) => x.label === label);
    if (!l) throw new Error(`no line ${label}`);
    return l;
  };
  const setLine = (rid: string, label: string, set: object) =>
    run("hold.saveReportLine", { reportId: rid, line: { id: line(rid, label).id, ...set } });
  const roll = (rid: string, label: string, total: number, actor: Actor = t.dm, more = {}) =>
    run(
      "hold.rollIncome",
      { reportId: rid, lineId: line(rid, label).id, manual: { diceTotal: total }, ...more },
      actor,
    );
  const ask = (rid: string, characterId = t.miraId) =>
    run("hold.askRolls", { reportId: rid, characterId });
  const approve = (rid: string) => {
    const b = body(rid);
    return run("hold.approveReport", {
      reportId: rid,
      net: reportTotals(b.lines, b.sharePercent).net,
    });
  };
  /** What a viewer's loads answer, reports and settings only. */
  const seen = (v: Viewer) => {
    const rows = t.load(v, STRONGHOLD_REPORT_TYPE) as StrongholdReportRecord[];
    const all = listReports(t.s.db, t.campaignId).map((r) => r.id);
    const bodies =
      t.s.records.load(t.src, v, STRONGHOLD_REPORT_BODY_TYPE, all)[STRONGHOLD_REPORT_BODY_TYPE] ??
      [];
    return { rows, bodies, plans: t.load(v, STRONGHOLD_PLAN_TYPE) };
  };
  /** What the events since `n` send a viewer about reports. */
  const sent = (n: number, v: Viewer) =>
    t
      .since(n)
      .flatMap((e) => t.s.records.filterChanges(e.event.changes, v).changes)
      .filter((c) => REPORT_TYPES.includes(c.type));
  const p1 = player(t.p1.id);
  const p2 = player(t.p2.id);
  return {
    ...{ t, id, run, room, staff, plan, make, header, body, line, setLine, roll, ask, approve },
    ...{ seen, sent, p1, p2 },
  };
}

/** Beds (1d4 × 90), a cook at 2 gp a day, a DM-only vault and spy, a steward at 10 %. */
function keep(shown = true) {
  const x = seed(shown);
  const beds = x.room({ name: "Beds", incomeDice: "1d4", upkeep: 1 }, { incomeTimes: 90 });
  const vault = x.room({ name: "SECRET-VAULT", incomeDice: "9d10", upkeep: 9, dmOnly: true });
  const cook = x.staff({ name: "Cook", wage: 2 });
  const spy = x.staff({ name: "SECRET-SPY", wage: 5, dmOnly: true });
  x.plan({
    stewardId: cook,
    sharePercent: 10,
    rollerId: x.t.miraId,
    costs: [
      { label: "Repairs", gp: 100 },
      { label: "Supplies", dice: "1d10" },
    ],
  });
  return { ...x, beds, vault, cook, spy };
}

describe("HREP §13 reports", () => {
  test("FR-HREP-21 settings: saved whole, only for this stronghold's staff and an owned character; the DM's alone", () => {
    const x = keep();
    const stored = planOf(x.t.s.db, x.id);
    expect(stored).toMatchObject({ sharePercent: 10, stewardId: x.cook, rollerId: x.t.miraId });
    const n = x.t.events.length;
    const { id: _i, campaignId: _c, ...same } = stored ?? { id: "", campaignId: "" };
    x.plan(same);
    expect(x.t.since(n)).toEqual([]);
    expect(codeOf(() => x.plan({ stewardId: "nope" }))).toBe("not_found");
    expect(codeOf(() => x.plan({ rollerId: x.cook }))).toBe("invalid");
    expect(x.seen(x.t.p1V).plans).toEqual([]);
    x.plan({});
    expect(x.sent(n, x.t.p1V)).toEqual([]);
    expect(x.sent(n, x.t.dmV)).toHaveLength(1);
  });

  test("FR-HREP-23 one open report; a discarded number is used again; a later one counts on", () => {
    const x = keep();
    const first = x.make({ when: "Days 1–30" });
    expect(x.header(first)).toMatchObject({ number: 1, state: "draft", when: "Days 1–30" });
    expect(errorOf(() => x.make())).toEqual({ code: "conflict", message: REPORT_OPEN(1) });
    x.run("hold.deleteReport", { reportId: first });
    const again = x.make();
    expect(x.header(again).number).toBe(1);
    x.setLine(again, "Beds", { typed: 10 });
    x.setLine(again, "Supplies", { typed: 0 });
    x.approve(again);
    expect(x.header(x.make()).number).toBe(2);
    expect(codeOf(() => x.run("hold.makeReport", { strongholdId: x.id, days: 0 }))).toBe("invalid");
  });

  test("FR-HREP-24 lines and their days: the report's days change those that still had them", () => {
    const x = keep();
    const r = x.make();
    expect(x.body(r).lines.map((l) => [l.label, l.days, lineGp(l)])).toEqual([
      ["Beds", 30, null],
      ["Beds, upkeep", 30, 30],
      ["Cook, wages", 30, 60],
      ["Repairs", 30, 100],
      ["Supplies", 30, null],
    ]);
    x.setLine(r, "Beds", { days: 12 });
    x.run("hold.editReport", { reportId: r, days: 60, text: "Two months.", sharePercent: 5 });
    expect(x.header(r).days).toBe(60);
    expect(x.body(r)).toMatchObject({ text: "Two months.", sharePercent: 5, steward: "Cook" });
    expect(x.body(r).lines.map((l) => l.days)).toEqual([12, 60, 60, 60, 60]);
    // The settings and the rooms change no report that is there.
    x.plan({ sharePercent: 50 });
    x.room({ id: x.beds, name: "Gardens", incomeDice: "1d4", upkeep: 7 });
    expect(x.body(r).lines[1]).toMatchObject({ label: "Beds, upkeep", times: 1 });
    expect(x.body(r).sharePercent).toBe(5);
  });

  test("FR-HREP-31 lines added, typed, put back and removed; a line of the DM's own always has a number", () => {
    const x = keep();
    const r = x.make();
    const add = (line: object) => x.run("hold.saveReportLine", { reportId: r, line });
    const { lineId } = add({ kind: "cost", label: "Bribe", typed: 25 }) as { lineId: string };
    expect(lineGp(x.line(r, "Bribe"))).toBe(25);
    expect(codeOf(() => add({ kind: "cost", label: "Bribe" }))).toBe("invalid");
    expect(codeOf(() => add({ id: lineId, typed: null }))).toBe("invalid");
    expect(codeOf(() => add({ id: "nope", typed: 1 }))).toBe("not_found");
    x.setLine(r, "Cook, wages", { typed: 1, label: "The cook" });
    expect(lineGp(x.line(r, "The cook"))).toBe(1);
    x.setLine(r, "The cook", { typed: null });
    expect(lineGp(x.line(r, "The cook"))).toBe(60);
    x.run("hold.removeReportLine", { reportId: r, lineId });
    expect(codeOf(() => x.run("hold.removeReportLine", { reportId: r, lineId }))).toBe("not_found");
    for (let i = x.body(r).lines.length; i < REPORT_LINES_MAX; i++)
      add({ kind: "cost", label: `Line ${i}`, typed: 0 });
    expect(codeOf(() => add({ kind: "cost", label: "One more", typed: 0 }))).toBe("conflict");
  });

  test("FR-HREP-26 asking: players get the income to roll and one player a notification; never for a hidden stronghold", () => {
    const x = keep();
    const n = x.t.events.length;
    const r = x.make();
    expect(x.sent(n, x.t.p1V)).toEqual([]);
    expect(x.seen(x.t.p1V)).toEqual({ rows: [], bodies: [], plans: [] });
    x.ask(r);
    for (const v of [x.t.p1V, x.t.p2V]) {
      const { rows, bodies } = x.seen(v);
      expect(rows).toMatchObject([{ id: r, state: "rolling", income: null, costs: null }]);
      expect(bodies).toMatchObject([{ id: r, sharePercent: 0, steward: "", text: "" }]);
      expect((bodies[0] as StrongholdReportBody).lines.map((l) => l.label)).toEqual(["Beds"]);
    }
    const notes = () =>
      x.t.s.db
        .select()
        .from(notification)
        .all()
        .filter((m) => m.kind === HOLD_INCOME_KIND);
    expect(notes()).toMatchObject([
      {
        audiencePlayerId: x.t.p1.id,
        text: "Greystone Keep: 1 income roll for you to make",
        payload: { strongholdId: x.id, reportId: r },
      },
    ]);
    // Text and costs written now are news to nobody but the DM.
    const m = x.t.events.length;
    x.run("hold.editReport", { reportId: r, text: "SECRET-TEXT" });
    x.setLine(r, "Repairs", { typed: 7 });
    expect(x.sent(m, x.t.p1V)).toEqual([]);
    // Someone else is asked: the first may not roll any more.
    x.ask(r, x.t.thornId);
    expect(codeOf(() => x.roll(r, "Beds", 2, x.p1))).toBe("forbidden");
    x.roll(r, "Beds", 2, x.p2);
    expect(codeOf(() => x.ask(r))).toBe("conflict");
    expect(notes()).toHaveLength(2);

    const h = keep(false);
    const hr = h.make();
    expect(errorOf(() => h.ask(hr))).toEqual({ code: "conflict", message: SHOW_HOLD_FIRST });
  });

  test("FR-HREP-27 rolled once, by the player who was asked or the DM; the log has the sum", () => {
    const x = keep();
    const r = x.make();
    expect(codeOf(() => x.roll(r, "Beds", 3, x.p1))).toBe("not_found");
    x.ask(r);
    expect(codeOf(() => x.roll(r, "Beds", 3, x.p2))).toBe("forbidden");
    expect(codeOf(() => x.roll(r, "Supplies", 3, x.p1))).toBe("not_found");
    const n = x.t.events.length;
    x.roll(r, "Beds", 3, x.p1);
    expect(x.t.since(n).map((e) => e.event.type)).toEqual(["StrongholdIncomeRolled"]);
    const entry = x.t.since(n)[0]?.event.changes[0];
    expect(entry?.after).toMatchObject({ public: true, actorName: "Mira" });
    expect(JSON.stringify(entry?.after)).toContain("Beds income: 270 gp");
    expect(x.line(r, "Beds")).toMatchObject({ roll: 3, typed: null });
    for (const who of [x.p1, x.t.dm])
      expect(codeOf(() => x.roll(r, "Beds", 4, who))).toBe("conflict");
    // Cleared by the DM, it can be rolled again.
    x.setLine(r, "Beds", { roll: null });
    x.roll(r, "Beds", 4, x.p1);
    expect(lineGp(x.line(r, "Beds"))).toBe(360);
    // Without a manual total the server's own dice; still only when somebody asks.
    x.setLine(r, "Beds", { roll: null });
    x.run("hold.rollIncome", { reportId: r, lineId: x.line(r, "Beds").id }, x.p1);
    expect(x.line(r, "Beds").roll).toBeGreaterThanOrEqual(1);
  });

  test("FR-HREP-27 FR-HREP-28 the DM's rolls: of a draft and of a cost nobody else learns", () => {
    const x = keep();
    const r = x.make();
    const logged = (fn: () => void) => {
      const n = x.t.events.length;
      fn();
      const { changes } = x.t.since(n)[0]?.event ?? { changes: [] };
      return {
        public: (changes[0]?.after as { public: boolean } | undefined)?.public,
        // Everything the event sends a player, the log entry too: its label has a name and a sum.
        told: [x.t.p1V, x.t.p2V].flatMap((v) => x.t.s.records.filterChanges(changes, v).changes),
      };
    };
    expect(logged(() => x.roll(r, "Beds", 1))).toEqual({ public: false, told: [] });
    x.setLine(r, "Beds", { roll: null });
    x.ask(r);
    expect(logged(() => x.roll(r, "Supplies", 7))).toEqual({ public: false, told: [] });
    expect(lineGp(x.line(r, "Supplies"))).toBe(7);
    x.setLine(r, "Supplies", { roll: null });
    // Once players see the line, the DM's roll follows the switch, as any roll.
    for (const shown of [true, false]) {
      const roll = logged(() => x.roll(r, "Beds", 2, x.t.dm, { public: shown }));
      expect(roll.public).toBe(shown);
      expect(JSON.stringify(roll.told).includes("Beds income: 180 gp")).toBe(shown);
      x.setLine(r, "Beds", { roll: null });
    }
    expect(logged(() => x.roll(r, "Supplies", 7, x.t.dm, { public: true })).told).toEqual([]);
  });

  test("FR-HREP-29 FR-HREP-30 FR-HREP-32 FR-HREP-33 approval: every line needs a number, the gold moves once, players read it", () => {
    const x = keep();
    const r = x.make();
    expect(errorOf(() => x.approve(r))).toEqual({ code: "conflict", message: REPORT_UNROLLED });
    x.roll(r, "Beds", 4);
    x.roll(r, "Supplies", 9);
    // 360 − (30 + 60 + 100 + 9) = 161, the cook's 10 % = 16.
    expect(errorOf(() => x.run("hold.approveReport", { reportId: r, net: 146 }))).toEqual({
      code: "conflict",
      message: REPORT_CHANGED,
    });
    // The app writes no text of its own.
    expect(x.body(r).text).toBe("");
    x.run("hold.editReport", { reportId: r, text: "A good month." });
    const n = x.t.events.length;
    const gold = () => storesCoinOf(x.t.s.db, x.t.campaignId, x.id)?.gp ?? 0;
    expect(gold()).toBe(0);
    x.approve(r);
    expect(gold()).toBe(145);
    expect(x.header(r)).toMatchObject({ state: "approved", income: 360, costs: 199, share: 16 });
    const [held, outside] = coinConservation(x.t.s.db, x.t.campaignId);
    expect(held).toEqual(outside);
    const entries = x.t.s.db.select().from(lootEntry).all();
    expect(entries.map((e) => [e.text, e.gp, e.fromKind, e.toKind])).toEqual([
      ["Report 1: income", 360, "world", "stores"],
      ["Report 1: costs and share", 215, "stores", "world"],
    ]);
    // One event, and with it the whole report for everyone who sees the stronghold.
    expect(x.t.since(n)).toHaveLength(1);
    const { rows, bodies } = x.seen(x.t.p2V);
    expect(rows).toMatchObject([{ state: "approved", income: 360 }]);
    expect(bodies).toMatchObject([{ text: "A good month.", steward: "Cook", sharePercent: 10 }]);
    expect(JSON.stringify([rows, bodies])).not.toMatch(/SECRET|stewardId|"source"|"hidden"/);
    // Locked, whatever happens later; deleting it moves no gold.
    for (const fn of [
      () => x.approve(r),
      () => x.setLine(r, "Cook, wages", { typed: 1 }),
      () => x.run("hold.editReport", { reportId: r, text: "" }),
      () => x.ask(r),
      () => x.roll(r, "Beds", 1),
    ])
      expect(codeOf(fn)).toBe("conflict");
    x.staff({ id: x.cook, name: "Cook", wage: 2, dmOnly: true });
    expect(x.body(r).steward).toBe("Cook");
    expect(x.body(r).lines.map((l) => l.label)).toContain("Cook, wages");
    x.run("hold.deleteReport", { reportId: r });
    expect(gold()).toBe(145);
  });

  test("FR-HREP-32 a loss may take the Stores below zero; sums over one entry's bound are split", () => {
    const x = keep();
    const r = x.make();
    x.setLine(r, "Beds", { typed: 0 });
    x.setLine(r, "Supplies", { typed: 999_999 });
    x.setLine(r, "Repairs", { typed: 999_999 });
    x.approve(r);
    expect(storesCoinOf(x.t.s.db, x.t.campaignId, x.id)?.gp).toBe(-(999_999 * 2 + 90));
    expect(x.header(r).share).toBe(0);
    // Nothing for the income of 0.
    expect(
      x.t.s.db
        .select()
        .from(lootEntry)
        .all()
        .map((e) => [e.toKind, e.gp]),
    ).toEqual([
      ["world", 999_999],
      ["world", 999_999],
      ["world", 90],
    ]);
    const [held, outside] = coinConservation(x.t.s.db, x.t.campaignId);
    expect(held).toEqual(outside);
  });

  test("FR-HREP-31 hidden after the draft: a room, a staff member and the steward leave the open report", () => {
    const x = keep();
    x.room({ name: "Mill", incomeDice: "1d6" });
    const r = x.make();
    x.ask(r);
    const n = x.t.events.length;
    x.room({ id: x.beds, name: "Beds", incomeDice: "1d4", upkeep: 1, dmOnly: true });
    expect(x.body(r).lines.map((l) => l.label)).toEqual([
      "Mill",
      "Cook, wages",
      "Repairs",
      "Supplies",
    ]);
    const told = x.sent(n, x.t.p1V);
    expect(told.map((c) => c.type)).toEqual([STRONGHOLD_REPORT_BODY_TYPE]);
    expect(JSON.stringify(told)).not.toContain("Beds");
    const m = x.t.events.length;
    x.staff({ id: x.cook, name: "Cook", wage: 2, dmOnly: true });
    expect(x.body(r)).toMatchObject({ steward: "" });
    expect(x.body(r).lines.map((l) => l.label)).toEqual(["Mill", "Repairs", "Supplies"]);
    expect(x.sent(m, x.t.p1V)).toEqual([]);
    x.setLine(r, "Mill", { typed: 500 });
    x.setLine(r, "Supplies", { typed: 1 });
    x.approve(r);
    expect(JSON.stringify(x.seen(x.t.p1V))).not.toContain("Cook");
  });

  test("FR-HREP-35 hidden with the stronghold: deletes only; back when it is shown; a draft never", () => {
    const x = keep();
    const done = x.make();
    x.setLine(done, "Beds", { typed: 10 });
    x.setLine(done, "Supplies", { typed: 0 });
    x.approve(done);
    x.make();
    const n = x.t.events.length;
    x.run("hold.update", { strongholdId: x.id, dmOnly: true });
    const gone = x.sent(n, x.t.p1V);
    expect(gone.map((c) => [c.op, c.type, "id" in c ? c.id : ""]).sort()).toEqual([
      ["delete", STRONGHOLD_REPORT_TYPE, done],
      ["delete", STRONGHOLD_REPORT_BODY_TYPE, done],
    ]);
    expect(x.seen(x.t.p1V)).toEqual({ rows: [], bodies: [], plans: [] });
    x.run("hold.update", { strongholdId: x.id, dmOnly: false });
    expect(x.seen(x.t.p1V).rows.map((r) => r.id)).toEqual([done]);
  });

  test("FR-HREP-34 at most 120 reports; a deleted one makes room and moves no gold", () => {
    const x = keep();
    const first = x.make();
    x.setLine(first, "Beds", { typed: 500 });
    x.setLine(first, "Supplies", { typed: 0 });
    x.approve(first);
    const row = x.t.s.db.select().from(strongholdReport).all()[0];
    if (!row) throw new Error("no report");
    for (let i = 2; i <= REPORTS_MAX; i++)
      x.t.s.db
        .insert(strongholdReport)
        .values({ ...row, id: `r${i}`, number: i })
        .run();
    expect(codeOf(() => x.make())).toBe("conflict");
    const gold = () => storesCoinOf(x.t.s.db, x.t.campaignId, x.id)?.gp;
    const before = gold();
    x.run("hold.deleteReport", { reportId: first });
    expect(gold()).toBe(before);
    expect(x.header(x.make()).number).toBe(REPORTS_MAX + 1);
  });

  test("FR-HOLD-19 deleting the stronghold takes its settings and reports along", () => {
    const x = keep();
    x.make();
    x.run("hold.delete", { strongholdId: x.id });
    expect(listReports(x.t.s.db, x.t.campaignId)).toEqual([]);
    expect(planOf(x.t.s.db, x.id)).toBeNull();
  });

  test("FR-HREP-27 every other command is the DM's", () => {
    const x = keep();
    const r = x.make();
    x.ask(r);
    for (const [name, input] of [
      ["hold.savePlan", { strongholdId: x.id, plan: {} }],
      ["hold.makeReport", { strongholdId: x.id }],
      ["hold.editReport", { reportId: r, text: "x" }],
      ["hold.saveReportLine", { reportId: r, line: { kind: "cost", label: "x", typed: 1 } }],
      ["hold.removeReportLine", { reportId: r, lineId: x.line(r, "Beds").id }],
      ["hold.askRolls", { reportId: r, characterId: x.t.miraId }],
      ["hold.approveReport", { reportId: r, net: 0 }],
      ["hold.deleteReport", { reportId: r }],
    ] as const)
      expect([name, codeOf(() => x.run(name, input, x.p1))]).toEqual([name, "forbidden"]);
  });

  test("CON-44 sizes at the caps: a full body, and showing a stronghold sends only the newest bodies", () => {
    const x = keep();
    const big = "x".repeat(REPORT_LABEL_MAX);
    const rids: string[] = [];
    for (let k = 0; k < BODIES_SENT + 2; k++) {
      const r = x.make({ when: big });
      rids.push(r);
      x.run("hold.editReport", { reportId: r, text: "x".repeat(REPORT_TEXT_MAX) });
      x.setLine(r, "Beds", { typed: 1 });
      x.setLine(r, "Supplies", { typed: 1 });
      for (let i = x.body(r).lines.length; i < REPORT_LINES_MAX; i++)
        x.run("hold.saveReportLine", {
          reportId: r,
          line: { kind: "cost", label: big, typed: 999_999 },
        });
      x.approve(r);
    }
    const one = JSON.stringify(x.body(rids[0] as string)).length;
    x.run("hold.update", { strongholdId: x.id, dmOnly: true });
    const n = x.t.events.length;
    x.run("hold.update", { strongholdId: x.id, dmOnly: false });
    const shown = x.sent(n, x.t.p1V);
    const bytes = JSON.stringify(shown).length;
    console.log(`HREP reports at caps: one body ${one} B, showing the stronghold ${bytes} B`);
    expect(one).toBeLessThanOrEqual(36_000);
    expect(shown.filter((c) => c.type === STRONGHOLD_REPORT_BODY_TYPE)).toHaveLength(BODIES_SENT);
    expect(shown.filter((c) => c.type === STRONGHOLD_REPORT_TYPE)).toHaveLength(rids.length);
    expect(bytes).toBeLessThanOrEqual(150_000);
  }, 60_000);
});
