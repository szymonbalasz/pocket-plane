// CAL §13 leak check over real sockets on the `calendar` bundle: every raw frame, ack, snapshot and
// load a player gets. A move that reaches only the DM-only event looks to players like one that
// reaches nothing; adding, editing, deleting it, or moving it by a month change sends them no frame
// about it; a shared event hidden again is a delete, then nothing.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { CAL_FAIR, CAL_FOUNDING, CAL_SECRET, earlyWinter } from "@fixtures/units/calendar/cal";
import {
  CAL_INTENTS,
  CALENDAR_EVENT_TYPE,
  CALENDAR_TYPE,
  type CalendarEventRecord,
  type CalendarEventView,
  type CalendarRecord,
  EVENT_CHANGED,
  type SaveCalendarResult,
} from "@shared/calendar/schemas";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import type { GameLogEntryView } from "@shared/dice-roll-log/schemas";
import type { Credential, EventFrame } from "@shared/protocol/frames";
import { recordsOf } from "@shared/protocol/store";
import { closeDb, type Db } from "../../db/client";
import { player } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { leakScan } from "../../ws/testing/convergence";
import { SET_FEATURE_INTENT } from "../campaign-management/features";

const DM: Credential = { role: "dm", secret: TEST_SECRET };
const FORBIDDEN = ["CAL-SECRET", "dmOnly", "dmPayload"];

let h: TestServer;
let db: Db;
let cleanup: () => void;
let tokens: Record<string, string>;
let dm: TestClient;
let p1: TestClient;
let p2: TestClient;

const as = (name: string): Credential => ({ role: "player", token: tokens[name] as string });

async function reply(c: TestClient, intentId: string) {
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
async function ok<R = unknown>(c: TestClient, name: string, payload: unknown): Promise<R> {
  const f = await reply(c, c.intent(name, payload));
  if (f.type !== "ack") throw new Error(JSON.stringify(f));
  return f.result as R;
}
async function load(c: TestClient) {
  for (const type of [CALENDAR_TYPE, CALENDAR_EVENT_TYPE]) {
    const f = await reply(c, c.load(type));
    expect(f.type).toBe("ack");
  }
}
async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(5);
  }
}
const eventFrames = (c: TestClient) =>
  c.frames.filter(
    (f): f is EventFrame => f.type === "event" && f.cause.name.startsWith("Calendar"),
  );
/** The calendar frames `c` got from `f`; the fence is a move both ways, dropped from the answer. */
async function during(c: TestClient, f: () => Promise<unknown>): Promise<EventFrame[]> {
  const from = eventFrames(c).length;
  await f();
  // A shared change after it: once that has arrived, everything before it has too.
  await ok(dm, CAL_INTENTS.move, { by: -1 });
  await ok(dm, CAL_INTENTS.move, { by: 1 });
  const fence = () => eventFrames(c).slice(from).slice(-2);
  await until(
    () =>
      fence().length === 2 &&
      today(c) === today(dm) &&
      fence().every((x) => x.cause.name === "CalendarMoved"),
  );
  return eventFrames(c).slice(from, -2);
}
const cal = (c: TestClient) => recordsOf<CalendarRecord>(c.store, CALENDAR_TYPE)[0];
const today = (c: TestClient) => cal(c)?.today;
const titles = (c: TestClient) =>
  recordsOf<CalendarEventView>(c.store, CALENDAR_EVENT_TYPE)
    .map((e) => e.title)
    .sort();
const secretId = () =>
  recordsOf<CalendarEventView>(dm.store, CALENDAR_EVENT_TYPE).find((e) => e.title === CAL_SECRET)
    ?.id as string;
/** `cal.saveEvent` on an event as the DM's window has it now. */
const edit = (id: string, over: Record<string, unknown>) => {
  const e = recordsOf<CalendarEventRecord>(dm.store, CALENDAR_EVENT_TYPE).find((x) => x.id === id);
  if (!e) throw new Error("no such event");
  const { id: _id, campaignId: _c, ...was } = e;
  return ok(dm, CAL_INTENTS.saveEvent, { id, rev: cal(dm)?.rev, was, ...was, ...over });
};
const expectClean = (c: TestClient) => {
  const raw = c.raw();
  expect(FORBIDDEN.filter((s) => raw.includes(s))).toEqual([]);
  expect(leakScan(h.s, c)).toEqual([]);
};
/** A frame without what differs between any two moves: sequence, ids, times, the counter `n`. */
const bare = (f: EventFrame) =>
  JSON.stringify(f, (k, v) => (["seq", "id", "at", "n"].includes(k) ? null : v));

beforeAll(async () => {
  const loaded = await loadBundle("calendar", { testMode: true, dmSecret: TEST_SECRET });
  cleanup = loaded.cleanup;
  db = loaded.openDb();
  tokens = Object.fromEntries(
    db
      .select()
      .from(player)
      .all()
      .map((r) => [r.name, r.linkToken]),
  );
  h = await startTestServer({ db, testMode: true, fake: false });
  dm = await h.live(DM);
  p1 = await h.live(as("Player 1"));
  p2 = await h.live(as("Player 2"));
  for (const c of [dm, p1, p2]) await load(c);
}, 60_000);

afterAll(async () => {
  await h.stop();
  closeDb(db);
  try {
    cleanup();
  } catch {
    // Windows may hold the WAL briefly; a leftover temp dir is harmless.
  }
});

test("FR-CAL-12 a player's load holds the shared events only, without dmOnly", () => {
  expect(titles(dm)).toEqual([CAL_SECRET, CAL_FOUNDING, CAL_FAIR].sort());
  for (const p of [p1, p2]) {
    expect(titles(p)).toEqual([CAL_FOUNDING, CAL_FAIR].sort());
    expect(today(p)).toBe(earlyWinter(14));
    expectClean(p);
  }
});

test("FR-CAL-09 leak: a move that reaches only the DM-only event sends players the same frame as one that reaches nothing", async () => {
  // 13 → 14 reaches nothing, 14 → 15 the DM-only event. Both start from the same date by way of a
  // change back, and both texts are made equal: only the day in them differs.
  await ok(dm, CAL_INTENTS.move, { by: -1 });
  const from = eventFrames(p1).length;
  await ok(dm, CAL_INTENTS.move, { by: 1 });
  await ok(dm, CAL_INTENTS.move, { by: 1 });
  await until(() => eventFrames(p1).length === from + 2);
  const [nothing, secret] = eventFrames(p1).slice(from) as [EventFrame, EventFrame];
  const day = (n: number) => `It is ${n} Early Winter 1492.`;
  const same = (f: EventFrame, n: number) =>
    bare(f)
      .replace(day(n), "DATE")
      .replace(`"today":${earlyWinter(n)}`, '"today":0');
  expect(same(secret, 15)).toBe(same(nothing, 14));
  expect(same(secret, 15)).toContain("DATE");
  // The DM's own line does name it.
  const line = recordsOf<GameLogEntryView & { dmPayload?: { events: string[] } | null }>(
    dm.store,
    "game-log-entry",
  ).at(-1);
  expect(line?.dmPayload?.events).toEqual([CAL_SECRET]);
  await ok(dm, CAL_INTENTS.move, { by: -1 });
  expectClean(p1);
});

test("FR-CAL-12 leak: adding, editing and deleting a DM-only event sends players no frame", async () => {
  const frames = await during(p1, async () => {
    const event = { rev: 1, day: earlyWinter(20), text: "", yearly: false, dmOnly: true };
    const { eventId } = await ok<{ eventId: string }>(dm, CAL_INTENTS.saveEvent, {
      ...event,
      title: "CAL-SECRET two",
    });
    await until(() => titles(dm).includes("CAL-SECRET two"));
    await edit(eventId, { title: "CAL-SECRET 2", day: 3 });
    await ok(dm, CAL_INTENTS.deleteEvent, { id: eventId });
  });
  expect(frames).toEqual([]);
  expectClean(p1);
});

test("FR-CAL-12 leak: shown, a player has it; hidden, it is a delete, then nothing", async () => {
  const event = { rev: 1, day: earlyWinter(21), title: "Wedding", text: "", yearly: false };
  const shown = await during(p1, () => ok(dm, CAL_INTENTS.saveEvent, { ...event, dmOnly: false }));
  expect(shown.map((f) => f.changes.map((c) => [c.type, c.op]))).toEqual([
    [[CALENDAR_EVENT_TYPE, "upsert"]],
  ]);
  expect(titles(p1)).toContain("Wedding");
  const id = shown[0]?.changes[0]?.id as string;
  const { rev: _rev, ...opened } = event;
  const hidden = await during(p1, () => edit(id, { dmOnly: true }));
  expect(hidden.map((f) => f.changes)).toEqual([[{ type: CALENDAR_EVENT_TYPE, id, op: "delete" }]]);
  expect(titles(p1)).not.toContain("Wedding");
  const after = await during(p1, async () => {
    // A form another tab opened while it was still shown: refused, so it stays hidden (FR-CAL-11).
    const stale = { ...event, id, was: { ...opened, dmOnly: false }, text: "New", dmOnly: false };
    const refused = await reply(dm, dm.intent(CAL_INTENTS.saveEvent, stale));
    expect(refused).toMatchObject({ type: "reject", message: EVENT_CHANGED });
    await edit(id, { title: "CAL-SECRET 3" });
    await ok(dm, CAL_INTENTS.deleteEvent, { id });
  });
  expect(after).toEqual([]);
  expectClean(p1);
});

test("FR-CAL-16 leak: a month change that moves a DM-only event tells players about the shared ones alone; the list goes to the DM", async () => {
  const c = cal(dm) as CalendarRecord;
  // The secret one to the 30th, beside the yearly shared one.
  const secret = secretId();
  await edit(secret, { day: earlyWinter(30), text: "" });
  const shorter = (days: number) => c.months.map((m, i) => (i === 9 ? { ...m, days } : m));
  const months = {
    rev: 1,
    weekdays: c.weekdays,
    suffix: "",
    weekdayOf: { day: earlyWinter(14), weekday: 1 },
  };
  let result: SaveCalendarResult | undefined;
  const frames = await during(p1, async () => {
    result = await ok(dm, CAL_INTENTS.save, { ...months, months: shorter(28) });
  });
  expect(result?.moved.map((m) => m.title).sort()).toEqual([CAL_SECRET, CAL_FOUNDING].sort());
  expect(frames).toHaveLength(1);
  const shared = recordsOf<CalendarEventView>(p1.store, CALENDAR_EVENT_TYPE).map((e) => e.id);
  const changed = frames[0]?.changes.map((x) => x.id) ?? [];
  expect(changed).not.toContain(secret);
  expect(changed.filter((id) => id !== c.id).every((id) => shared.includes(id))).toBe(true);
  expect(frames[0]?.changes[0]).toMatchObject({ type: CALENDAR_TYPE, op: "upsert" });
  expectClean(p1);
  expectClean(p2);
});

test("FR-CAL-10 FR-CAL-01 a reconnect loads the same; off drops window records and lines for everyone, on brings them back", async () => {
  const fresh = await h.live(as("Player 1"));
  await load(fresh);
  expect(titles(fresh)).toEqual(titles(p1));
  expect(cal(fresh)).toEqual(cal(p1) as CalendarRecord);
  expectClean(fresh);
  const lines = (c: TestClient) =>
    recordsOf<GameLogEntryView>(c.store, "game-log-entry").filter((e) => e.kind === "cal.move")
      .length;
  const had = lines(dm);
  expect([lines(p1), lines(fresh)]).toEqual([had, had]);
  await ok(dm, SET_FEATURE_INTENT, { feature: CALENDAR_FEATURE, on: false });
  await until(() => [dm, p1, fresh].every((c) => lines(c) === 0));
  for (const c of [dm, p1, fresh]) {
    expect(c.store.records[CALENDAR_TYPE] ?? {}).toEqual({});
    expect(c.store.records[CALENDAR_EVENT_TYPE] ?? {}).toEqual({});
  }
  await ok(dm, SET_FEATURE_INTENT, { feature: CALENDAR_FEATURE, on: true });
  await until(() => [dm, p1, fresh].every((c) => lines(c) === had));
  await load(fresh);
  expect(titles(fresh)).toEqual([CAL_FOUNDING, CAL_FAIR].sort());
  expectClean(fresh);
});
