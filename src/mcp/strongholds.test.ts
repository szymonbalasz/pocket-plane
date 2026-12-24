// HREP §13 slice 1 MCP (FR-HREP-38 – -40, -43): a real in-process server (port 0) on the
// `stronghold-reports` bundle, the MCP server on the SDK in-memory transport, a live player socket
// (nothing DM only ever reaches it).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBundle } from "@fixtures/index";
import {
  HOLD_SECRET_BOLTS,
  HOLD_SECRET_PIT,
} from "@fixtures/units/strongholds/hold-greystone-defences";
import {
  HOLD_SECRET_ABOUT,
  HOLD_SECRET_RULES,
} from "@fixtures/units/strongholds/hold-greystone-details";
import { HOLD_SECRET_COST } from "@fixtures/units/strongholds/hold-greystone-reports";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import { asset, campaign, entity, eventLog, player, strongholdDetail } from "@server/db/schema";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { STRONGHOLD_DETAIL_TYPE } from "@shared/strongholds/details";
import {
  STRONGHOLD_PLAN_TYPE,
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
} from "@shared/strongholds/reports";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import { and, eq } from "drizzle-orm";
import { Caller } from "./client";
import { createMcpServer } from "./server";
import { TOOLS } from "./tools/registry";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
let p1: TestClient;
let client: Client;
let campaignId = "";
let holdId = "";
const log = { info: () => {}, warn: () => {}, error: () => {} };

interface Result {
  isError: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: tool results are JSON read field by field in tests
  json: any;
}
async function call(name: string, args: Record<string, unknown> = {}): Promise<Result> {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[]).map((c) => c.text).join("");
  return { isError: r.isError === true, json: JSON.parse(text) };
}
const plan = async (...calls: { tool: string; input: unknown }[]) =>
  (await call("plan_check", { calls })).json;
const eventCount = () => db.select().from(eventLog).all().length;
const get = async () => (await call("stronghold_get", { id: holdId })).json.stronghold;
const named = (rows: { name: string }[], name: string) => {
  const row = rows.find((r) => r.name === name);
  if (!row) throw new Error(`no ${name}`);
  // biome-ignore lint/suspicious/noExplicitAny: as `Result.json`
  return row as any;
};
/** What the player's socket can load now. */
async function loadable(type: string, want?: string[]) {
  const intentId = p1.load(type, want);
  for (;;) {
    const f = await p1.next("ack");
    if (f.intentId !== intentId) continue;
    const { records } = f.result as { records: Record<string, { id: string }[]> };
    return records[type] ?? [];
  }
}

beforeAll(async () => {
  const loaded = await loadBundle("stronghold-reports", { dmSecret: TEST_SECRET, testMode: true });
  bundleDir = loaded.dir;
  db = openFileDb(loaded.config.dbPath);
  campaignId = db.select().from(campaign).where(eq(campaign.active, true)).get()?.id as string;
  h = await startTestServer({ db });
  lockDir = mkdtempSync(path.join(os.tmpdir(), "pp-mcp-lock-"));
  writeFileSync(
    path.join(lockDir, "server.lock"),
    JSON.stringify({
      owner: "server",
      pid: process.pid,
      port: Number(new URL(h.http).port),
      startedAt: "2026-03-01T00:00:00Z",
    }),
  );
  const token = db
    .select()
    .from(player)
    .where(and(eq(player.campaignId, campaignId), eq(player.name, "Player 1")))
    .get()?.linkToken as string;
  p1 = await h.live({ role: "player", token });
  const caller = new Caller({ dataDir: lockDir, profile: "verify", dmSecret: TEST_SECRET, log });
  const server = createMcpServer({ caller, log, dmSecret: TEST_SECRET });
  client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const { strongholds } = (await call("strongholds_list")).json;
  holdId = named(strongholds, "Greystone Keep").id;
});

afterAll(async () => {
  await client.close();
  await h.stop();
  closeDb(db);
  for (const d of [bundleDir, lockDir]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      // Windows: a closed SQLite handle can linger; a leftover OS temp dir is harmless.
    }
  }
});

describe("stronghold tools", () => {
  test("FR-HREP-38 list and get: rooms, staff, details, morale without the vault, Stores", async () => {
    const { strongholds } = (await call("strongholds_list")).json;
    const row = named(strongholds, "Greystone Keep");
    expect(row).toMatchObject({
      dmOnly: false,
      staff: 13,
      morale: { percent: 10, from: [{ room: "Steam Rooms", percent: 10 }] },
      coins: { gp: 120 },
    });
    const hold = await get();
    expect(hold.rooms).toHaveLength(7);
    expect(named(hold.rooms, "Herb Beds")).toMatchObject({ state: "building", buildDays: 20 });
    expect(JSON.stringify(hold.rooms)).not.toContain("daysDone");
    expect(named(hold.staff, "Porters")).toMatchObject({ count: 10, wage: 1 });
    expect(named(hold.rooms, "Forge Hall")).toMatchObject({
      incomeDice: "2d6",
      incomeTimes: 20,
      incomeDays: 30,
    });
    expect(named(hold.staff, "Brenna").about).toStartWith("Learned her trade");
    expect(hold.stores.items.map((i: { name: string }) => i.name)).toContain("Rope");
    expect(hold.reminders.length).toBeGreaterThan(0);
    expect((await call("stronghold_get", { id: "nope" })).json.code).toBe("not_found");
  });

  test("FR-HREP-39 save: a new one is DM only; an edit changes only what is given", async () => {
    const made = await call("stronghold_save", { name: "Salt Watch", defenders: 4 });
    expect(made.json.stronghold).toMatchObject({ name: "Salt Watch", dmOnly: true, defenders: 4 });
    const id = made.json.stronghold.id;
    expect(JSON.stringify(await loadable(STRONGHOLD_TYPE))).not.toContain("Salt Watch");
    const edited = await call("stronghold_save", { id, notes: "By the sea." });
    expect(edited.json.stronghold).toMatchObject({ defenders: 4, notes: "By the sea." });
    expect((await call("stronghold_save", { name: "salt watch" })).json.code).toBe("conflict");
    expect((await call("stronghold_save", { notes: "No name" })).json.code).toBe("invalid");
  });

  test("FR-HREP-39 put_room: add, then change one field without losing the others", async () => {
    const image = db.select().from(asset).where(eq(asset.campaignId, campaignId)).get()?.id;
    const added = await call("stronghold_put_room", {
      id: holdId,
      room: {
        name: "Ale Hall",
        state: "built",
        cost: 900,
        upkeep: 4,
        incomeDice: "1D12",
        incomeTimes: 42,
        rules: "Ale for all.",
        imageAssetId: image,
        bonus: { percent: 10, facilityId: null },
      },
    });
    expect(added.json.room).toMatchObject({ incomeDice: "1d12", incomeTimes: 42, dmOnly: false });
    const id = added.json.room.id;
    // Only a list field: the details stay. Only a detail: the list fields and other details stay.
    await call("stronghold_put_room", { id: holdId, room: { id, upkeep: 6 } });
    const last = await call("stronghold_put_room", {
      id: holdId,
      room: { id, staffing: "A brewer" },
    });
    expect(last.json.room).toMatchObject({
      name: "Ale Hall",
      cost: 900,
      upkeep: 6,
      incomeTimes: 42,
      rules: "Ale for all.",
      staffing: "A brewer",
      imageAssetId: image,
      bonus: { percent: 10, facilityId: null },
    });
    expect((await get()).morale.percent).toBe(20);
    // null clears; the player loads the card.
    await call("stronghold_put_room", { id: holdId, room: { id, bonus: null } });
    expect((await get()).morale.percent).toBe(10);
    expect(await loadable(STRONGHOLD_DETAIL_TYPE, [id])).toMatchObject([{ rules: "Ale for all." }]);
    const bad = await call("stronghold_put_room", { id: holdId, room: { id: "nope", upkeep: 1 } });
    expect(bad.json.code).toBe("not_found");
    expect((await call("stronghold_put_room", { id: holdId, room: { name: "X" } })).json.code).toBe(
      "invalid",
    );
  });

  test("FR-HREP-02 FR-HREP-39 put_staff: about for players, the creature for the DM only", async () => {
    const monster = db
      .select()
      .from(entity)
      .where(and(eq(entity.campaignId, campaignId), eq(entity.kind, "monster")))
      .get()?.id as string;
    expect(monster).toBeTruthy();
    const forge = named((await get()).rooms, "Forge Hall").id;
    const added = await call("stronghold_put_staff", {
      id: holdId,
      staff: {
        name: "Odo",
        role: "steward",
        wage: 3,
        about: "Counts twice.",
        facilityId: forge,
        creatureId: monster,
      },
    });
    expect(added.json.staff).toMatchObject({ role: "steward", facilityId: forge });
    expect(added.json.staff.creatureId).toBe(monster);
    const id = added.json.staff.id;
    const again = await call("stronghold_put_staff", { id: holdId, staff: { id, wage: 4 } });
    expect(again.json.staff).toMatchObject({ wage: 4, about: "Counts twice.", role: "steward" });
    const [seen] = await loadable(STRONGHOLD_DETAIL_TYPE, [id]);
    expect(seen).toMatchObject({ about: "Counts twice." });
    expect(Object.keys(seen ?? {})).not.toContain("creatureId");
  });

  test("FR-HREP-51 defences and money: read, add, change one field; players get no secret one", async () => {
    const hold = await get();
    const bow = named(hold.defences, "Wall bow");
    expect(bow).toMatchObject({ count: 4, statsNow: "+5 to hit, 80/320 ft, 2d10 piercing" });
    expect(named(hold.staff, "Brenna").fights).toBe(true);
    const { averageIncome, costs, left, costsPerDay } = hold.money;
    expect([left, costsPerDay * 30]).toEqual([averageIncome - costs, costs]);
    const checked = await plan(
      { tool: "stronghold_put_defence", input: { id: holdId, defence: { name: "Ram", count: 2 } } },
      { tool: "stronghold_put_defence", input: { id: holdId, defence: { id: bow.id, count: 6 } } },
      { tool: "stronghold_put_defence", input: { id: holdId, defence: { id: "x", count: 6 } } },
    );
    expect(checked.would.slice(0, 2)).toEqual([
      'stronghold_put_defence: "Greystone Keep": new, Ram ×2',
      'stronghold_put_defence: "Greystone Keep": Wall bow: count',
    ]);
    expect(checked.issues.map((i: { call: number }) => i.call)).toEqual([2]);
    const more = await call("stronghold_put_defence", {
      id: holdId,
      defence: { id: bow.id, count: 6 },
    });
    expect(more.json.defence).toMatchObject({
      name: "Wall bow",
      count: 6,
      notes: "On the north wall",
      better: { facilityId: bow.better.facilityId },
    });
    const wrong = await call("stronghold_put_defence", { id: holdId, defence: { id: "x" } });
    expect(wrong.json.code).toBe("not_found");
    expect((await call("stronghold_put_defence", { id: holdId, defence: {} })).json.code).toBe(
      "invalid",
    );
    const seen = JSON.stringify(await loadable(STRONGHOLD_DETAIL_TYPE, [holdId]));
    expect(seen).toContain("Iron gate");
    for (const secret of [HOLD_SECRET_BOLTS, HOLD_SECRET_PIT]) {
      expect(seen).not.toContain(secret);
      expect(p1.raw()).not.toContain(secret);
    }
  });

  test("FR-HREP-39 put_reminder: source from the room; an edit keeps the rest", async () => {
    const beds = named((await get()).rooms, "Herb Beds").id;
    const made = await call("stronghold_put_reminder", {
      id: holdId,
      facilityId: beds,
      text: "One free healing herb a week",
      rolls: [{ label: "Herbs", expression: "1d4" }],
    });
    expect(made.json.reminder).toMatchObject({
      source: "Greystone Keep: Herb Beds",
      characterId: null,
      dmOnly: false,
    });
    const id = made.json.reminder.id;
    const edited = await call("stronghold_put_reminder", {
      id: holdId,
      reminderId: id,
      text: "Two free healing herbs a week",
    });
    expect(edited.json.reminder).toMatchObject({
      id,
      facilityId: beds,
      rolls: [{ label: "Herbs", expression: "1d4" }],
    });
    expect(
      (await call("stronghold_put_reminder", { id: holdId, reminderId: "nope", text: "x" })).json
        .code,
    ).toBe("not_found");
  });

  test("FR-HREP-40 stores: coins in and out, a new item, an item out; one end is these Stores", async () => {
    const before = (await get()).stores.coins.gp;
    const paid = await call("stronghold_stores", {
      id: holdId,
      from: "outside",
      to: "stores",
      coins: { gp: 200 },
      text: "Opening gold",
    });
    expect(paid.json.stores.coins.gp).toBe(before + 200);
    const out = await call("stronghold_stores", {
      id: holdId,
      from: "stores",
      to: "party",
      coins: { gp: 50 },
    });
    expect(out.json.stores.coins.gp).toBe(before + 150);
    const put = await call("stronghold_stores", {
      id: holdId,
      from: "outside",
      to: "stores",
      item: { name: "Iron bars", qty: 10 },
    });
    const { itemId } = named(put.json.stores.items, "Iron bars");
    const taken = await call("stronghold_stores", {
      id: holdId,
      from: "stores",
      to: "party",
      item: { itemId, qty: 4 },
    });
    expect(named(taken.json.stores.items, "Iron bars").qty).toBe(6);
    const refused: Record<string, unknown>[] = [
      { from: "outside", to: "party", coins: { gp: 1 } },
      { from: "stores", to: "stores", coins: { gp: 1 } },
      { from: "stores", to: "outside", item: { itemId, qty: 1 } },
      { from: "outside", to: "stores", coins: {} },
      { from: "outside", to: "stores", coins: { gp: 1 }, item: { name: "X", qty: 1 } },
    ];
    for (const r of refused)
      expect([r, (await call("stronghold_stores", { id: holdId, ...r })).json.code]).toEqual([
        r,
        "invalid",
      ]);
  });

  test("FR-HREP-40 build: plan, start with a payment, finish; the old room is replaced", async () => {
    const forge = named((await get()).rooms, "Great Forge").id;
    const build = (more: object) => ({ id: holdId, facilityId: forge, ...more });
    const pay = { from: "stores", gp: 900 };
    const checked = await plan(
      { tool: "stronghold_build", input: build({ action: "start", pay }) },
      { tool: "stronghold_build", input: build({ action: "finish" }) },
    );
    expect(checked.would[0]).toBe(
      'stronghold_build: "Greystone Keep": start Great Forge, 900 gp from the Stores',
    );
    expect(checked.issues).toMatchObject([{ call: 1, message: "Great Forge isn't being built" }]);
    const before = (await get()).stores.coins.gp;
    const started = await call("stronghold_build", build({ action: "start", pay }));
    expect(started.json).toMatchObject({
      room: { state: "building" },
      stores: { coins: { gp: before - 900 } },
    });
    // Asked twice, it is refused: nothing is paid again.
    expect((await call("stronghold_build", build({ action: "start", pay }))).json.code).toBe(
      "conflict",
    );
    expect((await get()).stores.coins.gp).toBe(before - 900);
    expect((await call("stronghold_build", build({ action: "finish", pay }))).json.code).toBe(
      "invalid",
    );
    const done = await call("stronghold_build", build({ action: "finish" }));
    expect(done.json.room).toMatchObject({ state: "built" });
    const hold = await get();
    expect(named(hold.rooms, "Forge Hall").state).toBe("replaced");
    expect(named(hold.staff, "Brenna").facilityId).toBe(forge);
  });

  test("FR-HREP-41 FR-HREP-43 reports: settings, make, write, ask, approve; none rolls or deletes", async () => {
    const id = holdId;
    const { settings, list } = (await get()).reports;
    expect(settings).toMatchObject({ steward: "Brenna", roller: "Mira", sharePercent: 10 });
    expect(list).toMatchObject([{ number: 1, state: "approved", income: 730, costs: 730 }]);
    // One field of the settings; the rest stays, and players have none of it.
    const less = await call("stronghold_report_settings", { id, sharePercent: 20 });
    expect(less.json.settings).toMatchObject({ sharePercent: 20, steward: "Brenna" });
    expect(less.json.settings.costs).toHaveLength(2);
    expect(await loadable(STRONGHOLD_PLAN_TYPE)).toEqual([]);

    const checked = await plan(
      { tool: "stronghold_report_make", input: { id } },
      { tool: "stronghold_report_make", input: { id } },
      { tool: "stronghold_report_write", input: { id, reportId: list[0].reportId, text: "x" } },
      { tool: "stronghold_report_settings", input: { id, stewardId: "x", rollerId: "y" } },
    );
    expect(checked.would[0]).toBe('stronghold_report_make: "Greystone Keep": a draft for 30 days');
    expect(checked.issues.map((i: { call: number }) => i.call)).toEqual([1, 2, 3, 3]);

    const from = p1.frames.length;
    const made = (await call("stronghold_report_make", { id, days: 15, when: "Days 31–45" })).json
      .report;
    expect(made).toMatchObject({ number: 2, state: "draft", steward: "Brenna", roller: "Mira" });
    const unrolled = made.lines.filter((l: { gp: number | null }) => l.gp === null);
    expect(made.totals.linesWithoutNumber).toBe(unrolled.length);
    const reportId = made.reportId;
    expect((await call("stronghold_report_make", { id })).json.code).toBe("conflict");
    expect((await call("stronghold_report_get", { id })).json.report).toEqual(made);
    expect(await loadable(STRONGHOLD_REPORT_BODY_TYPE, [reportId])).toEqual([]);

    const line = (label: string) => made.lines.find((l: { label: string }) => l.label === label);
    const write = (more: object) => call("stronghold_report_write", { id, reportId, ...more });
    // Whatever is wrong is found before the first change, so a retry adds no line twice.
    const n = eventCount();
    const bribe = { kind: "cost", label: "Bribe", typed: 5 };
    const typedAll = unrolled.map((l: { id: string }) => ({ id: l.id, typed: 1 }));
    for (const [wrong, code] of [
      [{ text: "No", removeLines: ["x"] }, "not_found"],
      [{ lines: [bribe, { id: "x", typed: 1 }] }, "not_found"],
      [{ lines: [bribe, { kind: "cost", label: "No number" }] }, "invalid"],
      [{ lines: [bribe], askRolls: "x" }, "invalid"],
      [{ lines: [bribe, ...typedAll], askRolls: settings.rollerId }, "conflict"],
    ] as const) {
      expect([wrong, (await write(wrong)).json.code]).toEqual([wrong, code]);
      const input = { id, reportId, ...wrong };
      expect((await plan({ tool: "stronghold_report_write", input })).issues).toHaveLength(1);
    }
    expect(eventCount()).toBe(n);
    // Not a word of the draft has reached the player.
    await loadable(STRONGHOLD_REPORT_TYPE);
    const drafted = JSON.stringify(p1.frames.slice(from));
    for (const secret of [reportId, "Repairs", "Days 31–45", HOLD_SECRET_COST])
      expect([secret, drafted.includes(secret)]).toEqual([secret, false]);
    const wrote = await write({
      text: "Cold, but dry.",
      lines: [{ id: line(HOLD_SECRET_COST).id, typed: 60 }, bribe],
      removeLines: [line("Repairs").id],
      askRolls: settings.rollerId,
    });
    expect(wrote.json.report).toMatchObject({ state: "rolling", text: "Cold, but dry." });
    const rolling = JSON.stringify([
      await loadable(STRONGHOLD_REPORT_BODY_TYPE, [reportId]),
      await loadable(STRONGHOLD_REPORT_TYPE),
    ]);
    const earns = unrolled.find((l: { kind: string }) => l.kind === "income").label;
    expect(rolling).toContain(earns);
    for (const secret of [HOLD_SECRET_COST, "Bribe", "Cold, but dry"])
      expect([secret, rolling.includes(secret)]).toEqual([secret, false]);
    const asked = JSON.stringify(p1.frames.slice(from));
    expect(asked).toContain(reportId);
    for (const secret of [
      HOLD_SECRET_COST,
      "Bribe",
      "Repairs",
      "Cold, but dry",
      'sharePercent":20',
    ])
      expect([secret, asked.includes(secret)]).toEqual([secret, false]);

    const approve = (more: object = {}) =>
      call("stronghold_report_approve", { id, reportId, name: "Greystone Keep", net: 0, ...more });
    expect((await approve()).json.code).toBe("conflict");
    // Whatever the tests before this one added: every income line typed, 20 gp more than the costs.
    const income = unrolled.filter((l: { kind: string }) => l.kind === "income");
    const { costs } = wrote.json.report.totals;
    const done = (
      await write({
        lines: income.map((l: { id: string }, i: number) => ({
          id: l.id,
          typed: i === 0 ? costs + 20 : 0,
        })),
      })
    ).json.report;
    // A fifth of the profit is Brenna's.
    expect(done.totals).toEqual({
      income: costs + 20,
      costs,
      share: 4,
      net: 16,
      linesWithoutNumber: 0,
    });
    for (const wrong of [{ name: "Greystone" }, { net: 17 }])
      expect((await approve({ net: 16, ...wrong })).json.code).toBe("conflict");
    const gold = (await get()).stores.coins.gp;
    const approved = await approve({ net: 16 });
    expect(approved.json).toMatchObject({
      report: { state: "approved" },
      stores: { coins: { gp: gold + 16 } },
    });
    expect((await approve({ net: 16 })).json.code).toBe("conflict");
    expect((await write({ text: "Later" })).json.code).toBe("conflict");
    expect(JSON.stringify(await loadable(STRONGHOLD_REPORT_BODY_TYPE, [reportId]))).toContain(
      "Cold, but dry.",
    );
    expect(TOOLS.map((t) => t.name).filter((t) => /roll|discard|report_delete/.test(t))).toEqual(
      [],
    );
  });

  test("FR-HREP-38 plan_check writes nothing and names each problem", async () => {
    const n = eventCount();
    const hold = await get();
    const forge = named(hold.rooms, "Forge Hall").id;
    const good = await plan(
      { tool: "stronghold_save", input: { id: holdId, dmOnly: true } },
      { tool: "stronghold_put_room", input: { id: holdId, room: { id: forge, upkeep: 7 } } },
      { tool: "stronghold_put_staff", input: { id: holdId, staff: { name: "Ivo" } } },
      { tool: "stronghold_put_reminder", input: { id: holdId, facilityId: forge, text: "Hot" } },
      {
        tool: "stronghold_stores",
        input: { id: holdId, from: "party", to: "stores", coins: { gp: 5 } },
      },
    );
    expect(good.issues).toEqual([]);
    expect(good.would[0]).toContain("players lose sight of it");
    expect(good.would[1]).toBe('stronghold_put_room: "Greystone Keep": Forge Hall: upkeep');
    expect(good.would[4]).toBe('stronghold_stores: "Greystone Keep": 5 gp, party → stores');
    const bad = await plan(
      { tool: "stronghold_save", input: { name: "greystone keep" } },
      { tool: "stronghold_put_room", input: { id: "nope", room: { name: "A", state: "built" } } },
      { tool: "stronghold_put_room", input: { id: holdId, room: { id: forge, replacesId: "x" } } },
      { tool: "stronghold_put_staff", input: { id: holdId, staff: { id: "x", wage: 1 } } },
      {
        tool: "stronghold_stores",
        input: { id: holdId, from: "stores", to: "party", item: { itemId: "x", qty: 1 } },
      },
      ...Array.from({ length: 24 }, (_, i) => ({
        tool: "stronghold_put_room",
        input: { id: holdId, room: { name: `R${i}`, state: "planned" } },
      })),
    );
    expect([...new Set(bad.issues.map((i: { call: number }) => i.call))].slice(0, 5)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(bad.issues.at(-1).message).toBe("Facility limit reached (24)");
    expect(eventCount()).toBe(n);
  });

  test("FR-HREP-43 no tool removes, builds or rolls", () => {
    const names = TOOLS.map((t) => t.name).filter((x) => x.startsWith("stronghold"));
    expect(names.filter((x) => /delete|remove|roll/.test(x))).toEqual([]);
  });

  test("FR-HREP-35 FR-HREP-37 the player's socket never got a DM-only text, bonus or image", async () => {
    const all = db.select().from(strongholdDetail).all();
    const got = await loadable(
      STRONGHOLD_DETAIL_TYPE,
      all.map((d) => d.id),
    );
    const vault = all.find((d) => d.rules.includes(HOLD_SECRET_RULES));
    expect(vault?.imageAssetId).toBeTruthy();
    const mapRoom = named((await get()).rooms, "Map Room").id;
    const map = got.find((d) => d.id === mapRoom);
    expect(map).toMatchObject({ bonus: null });
    const seen = JSON.stringify(got);
    for (const secret of [
      HOLD_SECRET_RULES,
      HOLD_SECRET_ABOUT,
      vault?.id as string,
      vault?.imageAssetId as string,
      "creatureId",
      "hidden",
      "bonusHidden",
    ])
      expect([secret, seen.includes(secret)]).toEqual([secret, false]);
  });

  test("FR-HREP-35 leak scan of every frame the player got; none after show, then hide", async () => {
    const hold = await get();
    const vault = named(hold.rooms, "HOLD-SECRET-VAULT").id;
    const linked = named(hold.staff, "Odo").creatureId;
    expect(linked).toBeTruthy();
    // Everything since the snapshot: loads, events, acks.
    const before = JSON.stringify(p1.frames);
    for (const secret of [HOLD_SECRET_RULES, HOLD_SECRET_ABOUT, vault, linked])
      expect([secret, before.includes(secret)]).toEqual([secret, false]);
    const flip = (dmOnly: boolean) =>
      call("stronghold_put_room", { id: holdId, room: { id: vault, dmOnly } });
    await flip(false);
    expect(await loadable(STRONGHOLD_DETAIL_TYPE, [vault])).toHaveLength(1);
    expect((await get()).morale.percent).toBe(60);
    await flip(true);
    // The load's ack comes after the hide's event: from there on nothing of the vault.
    expect(await loadable(STRONGHOLD_DETAIL_TYPE, [vault])).toEqual([]);
    const from = p1.frames.length;
    await call("stronghold_put_room", {
      id: holdId,
      room: { id: vault, rules: `${HOLD_SECRET_RULES} again`, bonus: null },
    });
    await call("stronghold_save", { id: holdId, defenders: 13 });
    await loadable(STRONGHOLD_TYPE);
    const after = JSON.stringify(p1.frames.slice(from));
    expect(after).toContain("Greystone Keep");
    for (const secret of [HOLD_SECRET_RULES, vault])
      expect([secret, after.includes(secret)]).toEqual([secret, false]);
  });
});
