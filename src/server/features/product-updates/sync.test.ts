// Product updates over real sockets and REST on `product-updates` (UPD §13): the DM's list with the
// last session, a Show reaching every player, and the leak check: "Obsidian lantern" (the DM-only
// update) is in no player frame, and a player link never reads the list.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { UPD } from "@fixtures/units/product-updates/upd";
import type { NotificationRecord } from "@shared/notifications/schemas";
import { rowsInRange } from "@shared/product-updates/ranges";
import {
  PRODUCT_UPDATES_KIND,
  ProductUpdatesPayload,
  UPD_SHOW_INTENT,
  type UpdatesResponse,
} from "@shared/product-updates/schemas";
import { recordsOf } from "@shared/protocol/store";
import { dayOf } from "@shared/session-timeline/days";
import { closeDb, type Db } from "../../db/client";
import { player } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { NOTIFICATION_TYPE } from "../notifications/helpers";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let h: TestServer;
let db: Db;
let cleanup: () => void;
let tokens: string[];
let loadedAt: number;

beforeAll(async () => {
  loadedAt = Date.now();
  const loaded = await loadBundle("product-updates", {
    testMode: true,
    dmSecret: TEST_SECRET,
    now: loadedAt,
  });
  cleanup = loaded.cleanup;
  db = loaded.openDb();
  tokens = db
    .select()
    .from(player)
    .all()
    .map((r) => r.linkToken);
  h = await startTestServer({ db, testMode: true, fake: false });
}, 120_000);

afterAll(async () => {
  await h.stop();
  closeDb(db);
  try {
    cleanup();
  } catch {
    // Windows may hold the WAL briefly; a leftover temp dir is harmless.
  }
});

const get = (authorization?: string) =>
  fetch(`${h.http}/api/updates`, { headers: authorization ? { authorization } : {} });
const list = async () => (await (await get(`Bearer ${TEST_SECRET}`)).json()) as UpdatesResponse;
const live = (i: number) => h.live({ role: "player", token: tokens[i] as string });

async function reply(c: TestClient, name: string, payload: unknown) {
  const intentId = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 5000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
const shownIn = (c: TestClient) =>
  recordsOf<NotificationRecord>(c.store, NOTIFICATION_TYPE).filter(
    (n) => n.kind === PRODUCT_UPDATES_KIND,
  );
async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(10);
  }
}

test("FR-UPD-09 FR-UPD-10 FR-UPD-11 the DM's list: newest first, the session 3 days ago (not yesterday's hidden roll), three since then, four in 30 days, five in all; the same after a restart", async () => {
  const r = await list();
  expect(r.updates.map((u) => u.id)).toEqual([
    UPD.doors,
    UPD.dmOnly,
    UPD.seals,
    UPD.older,
    UPD.oldest,
  ]);
  const anchor = Math.floor(loadedAt / 60_000) * 60_000;
  expect(Date.parse(r.lastSession?.to as string)).toBe(anchor - 3 * DAY);
  expect(r.lastSession).toMatchObject({
    name: "Session 1",
    date: dayOf(new Date(loadedAt - 3 * DAY - 2 * HOUR).toISOString()),
  });
  for (const u of r.updates) expect(u.firstRunDay).toBe(dayOf(u.firstRunAt));
  const ids = (range: "session" | "month" | "all") =>
    rowsInRange(r.updates, range, r.lastSession, Date.now()).map((u) => u.id);
  expect(ids("session")).toEqual([UPD.doors, UPD.dmOnly, UPD.seals]);
  expect(ids("month")).toHaveLength(4);
  expect(ids("all")).toHaveLength(5);
  await h.restart();
  expect(await list()).toEqual(r);
});

test("FR-UPD-19 the list is the DM's: no credential, a player link in either form, a wrong secret → 401 without a title", async () => {
  for (const a of [
    undefined,
    `Player ${tokens[0]}`,
    `Bearer ${tokens[0]}`,
    "Bearer wrong-secret-0000",
  ]) {
    const r = await get(a);
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain("lantern");
  }
});

test("FR-UPD-16 FR-UPD-18 FR-UPD-19 a Show reaches players live and in a later snapshot; the DM-only update reaches no player frame", async () => {
  const dm = await h.dm();
  await dm.next("snapshot");
  const p1 = await live(0);

  // Refused for the DM too, and nothing goes out; a player can neither show nor probe.
  expect(await reply(dm, UPD_SHOW_INTENT, { ids: [UPD.doors, UPD.dmOnly] })).toMatchObject({
    type: "reject",
    code: "invalid",
  });
  for (const id of [UPD.dmOnly, UPD.doors, "2026-01-01-unknown"])
    expect(await reply(p1, UPD_SHOW_INTENT, { ids: [id] })).toMatchObject({
      type: "reject",
      code: "forbidden",
    });
  expect(shownIn(p1)).toEqual([]);

  expect((await reply(dm, UPD_SHOW_INTENT, { ids: [UPD.seals, UPD.doors] })).type).toBe("ack");
  await until(() => shownIn(p1).length === 1);
  const payload = ProductUpdatesPayload.parse(shownIn(p1)[0]?.payload);
  expect(payload.updates.map((u) => u.title)).toEqual(["Quieter doors", "Wax seals on handouts"]);

  // Joins later, then reconnects after a restart: the same notification, unchanged.
  const p2 = await live(1);
  expect(shownIn(p2).map((n) => n.payload)).toEqual([payload]);
  await h.restart();
  const again = await live(0);
  expect(shownIn(again).map((n) => n.payload)).toEqual([payload]);

  for (const c of [p1, p2, again]) {
    expect(c.raw()).toContain("Quieter doors");
    expect(c.raw()).not.toContain(UPD.secret);
    expect(c.raw()).not.toContain(UPD.dmOnly);
    // Nor an update that wasn't shown.
    expect(c.raw()).not.toContain("Ink trails");
  }
});
