// SESS §13 leak check over real sockets on the `sessions-managed` bundle: every raw frame, ack and
// load a player gets, before and after a reconnect, holds nothing of the upcoming session, the DM
// note or the DM's midweek rolls.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { SESS } from "@fixtures/units/sessions/sess";
import type { Credential } from "@shared/protocol/frames";
import { recordsOf } from "@shared/protocol/store";
import {
  SESSION_DM_NOTE_TYPE,
  SESSION_TYPE,
  SESSIONS_INTENTS,
  type SessionDaysResult,
  type SessionView,
} from "@shared/sessions/schemas";
import { closeDb, type Db } from "../../db/client";
import { encounter, lootEntry, player } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { leakScan } from "../../ws/testing/convergence";
import { ROLL } from "../dice-roll-log/commands";
import { NOTES_INTENTS } from "../linked-notes/commands";

const DM: Credential = { role: "dm", secret: TEST_SECRET };
const FORBIDDEN = ["SESS-SECRET", SESS.nextDate, "upcoming", "dmNote"];

let h: TestServer;
let db: Db;
let cleanup: () => void;
let tokens: Record<string, string>;
let dm: TestClient;
let p1: TestClient;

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
const list = (c: TestClient) =>
  recordsOf<SessionView>(c.store, SESSION_TYPE).sort((a, b) => (a.date < b.date ? -1 : 1));
const named = (c: TestClient, name: string) => list(c).find((s) => s.name === name) as SessionView;
async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(5);
  }
}
const expectClean = (c: TestClient) => {
  const raw = c.raw();
  expect(FORBIDDEN.filter((s) => raw.includes(s))).toEqual([]);
  expect(leakScan(h.s, c)).toEqual([]);
};

beforeAll(async () => {
  const loaded = await loadBundle("sessions-managed", { testMode: true, dmSecret: TEST_SECRET });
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
  for (const c of [dm, p1]) await reply(c, c.load(SESSION_TYPE));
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

test("SESS §13 the bundle as each role loads it", () => {
  expect(list(dm).map((s) => s.name)).toEqual([SESS.one, SESS.two, SESS.three, SESS.next]);
  expect(named(dm, SESS.next).upcoming).toBe(true);
  expect(list(p1).map((s) => s.name)).toEqual([SESS.one, SESS.two, SESS.three]);
  expect(named(p1, SESS.one).play).toHaveLength(1);
  expect(named(p1, SESS.three).play).toEqual([]);
  // The DM's midweek rolls are in no session, for the DM either.
  expect(named(dm, SESS.two).play[0]?.toN).toBeNumber();
  expectClean(p1);
});

test("FR-SESS-08 FR-SESS-18 the upcoming session and its note never reach a player", async () => {
  const { id } = named(dm, SESS.next);
  expect((await reply(p1, p1.load(SESSION_DM_NOTE_TYPE, [id]))).type).toBe("reject");
  const loaded = await reply(p1, p1.load(SESSION_TYPE, [id]));
  expect(loaded).toMatchObject({ type: "ack", result: { records: { [SESSION_TYPE]: [] } } });
  await reply(p1, p1.load(SESSION_TYPE));

  await ok(dm, SESSIONS_INTENTS.save, { id, name: "SESS-SECRET-RENAMED" });
  await ok(dm, SESSIONS_INTENTS.saveDmNote, { id, version: 1, text: "SESS-SECRET-MORE" });
  await ok(dm, SESSIONS_INTENTS.save, { id, name: SESS.next });
  // SESS §9: whatever a player asks about it, the answer is an unknown session's.
  const other = named(p1, SESS.one).id;
  const asks: [string, (id: string) => Record<string, unknown>][] = [
    [NOTES_INTENTS.writeRecap, (sessionId) => ({ sessionId })],
    [SESSIONS_INTENTS.save, (x) => ({ id: x, name: "Mine" })],
    [SESSIONS_INTENTS.saveDmNote, (x) => ({ id: x, version: 0, text: "" })],
    [SESSIONS_INTENTS.relink, (sessionId) => ({ day: "2026-01-01", sessionId })],
    [SESSIONS_INTENTS.setRecap, (x) => ({ id: x, noteId: null })],
    [SESSIONS_INTENTS.merge, (x) => ({ id: x, intoId: other })],
    [SESSIONS_INTENTS.merge, (x) => ({ id: other, intoId: x })],
    [SESSIONS_INTENTS.delete, (x) => ({ id: x })],
    [SESSIONS_INTENTS.days, () => ({})],
  ];
  for (const [name, payload] of asks) {
    const refusal = async (x: string) => {
      const f = await reply(p1, p1.intent(name, payload(x)));
      return f.type === "reject" ? { code: f.code, message: f.message } : null;
    };
    const [upcoming, unknown] = [await refusal(id), await refusal("nope")];
    expect([name, upcoming]).not.toEqual([name, null]);
    expect([name, upcoming]).toEqual([name, unknown]);
  }
  expectClean(p1);
});

test("FR-SESS-08 an upcoming session's whole life, and hidden rolls, send players no frame, not even an empty one", async () => {
  await reply(p1, p1.load(SESSION_TYPE, ["none"]));
  const n = p1.frames.length;
  const { sessionId: id } = await ok<{ sessionId: string }>(dm, SESSIONS_INTENTS.save, {
    name: "SESS-SECRET-PLAN",
    date: "2099-03-01",
  });
  await ok(dm, SESSIONS_INTENTS.save, { id, name: "SESS-SECRET-PLAN-2", date: "2099-03-02" });
  await ok(dm, SESSIONS_INTENTS.saveDmNote, { id, version: 0, text: "SESS-SECRET-TEXT" });
  await ok(dm, SESSIONS_INTENTS.saveDmNote, { id: named(dm, SESS.one).id, version: 0, text: "x" });
  await ok(dm, SESSIONS_INTENTS.delete, { id });
  // Begins a stretch of its own on the server's real clock, long after the bundle's play.
  const hidden = { expression: "1d20", category: "other", manual: { diceTotal: 9 }, public: false };
  await ok(dm, ROLL, hidden);
  const { days } = await ok<SessionDaysResult>(dm, SESSIONS_INTENTS.days, {});
  const today = days.find((d) => d.players === 0)?.day;
  await ok(dm, SESSIONS_INTENTS.relink, { day: today, sessionId: named(dm, SESS.three).id });
  await ok(dm, SESSIONS_INTENTS.relink, { day: today, sessionId: null });
  await p1.expectNoFrame(100);
  expect(p1.frames.slice(n)).toEqual([]);
  expectClean(p1);
});

test("FR-SESS-14 a rename reaches players, live and after a reconnect", async () => {
  const { id } = named(dm, SESS.three);
  await ok(dm, SESSIONS_INTENTS.save, { id, name: "The long talk" });
  await until(() => list(p1).some((s) => s.name === "The long talk"));
  await ok(p1, ROLL, { expression: "1d20", category: "other", manual: { diceTotal: 9 } });

  const again = await h.live(as("Player 1"));
  await reply(again, again.load(SESSION_TYPE));
  expect(list(again)).toEqual(list(p1));
  for (const c of [p1, again]) expectClean(c);
});

test("FR-SESS-14 a moved fight changes no record, but everyone gets a frame that names the cause", async () => {
  const fight = db.select().from(encounter).all()[0]?.id as string;
  const to = named(dm, SESS.one).id;
  const from = new Map([dm, p1].map((c) => [c, c.frames.length]));
  const frames = (c: TestClient) =>
    c.frames
      .slice(from.get(c))
      .filter((f) => f.type === "event" && f.cause.name === "SessionRelinked");
  for (const [i, sessionId] of [to, null].entries()) {
    await ok(dm, SESSIONS_INTENTS.relink, { fight, sessionId });
    for (const c of [dm, p1]) {
      await until(() => frames(c).length === i + 1);
      expect(frames(c).at(-1)).toMatchObject({ changes: [] });
    }
  }
  expectClean(p1);
});

test("SESS §8 hiding a stronghold takes the time of loot moved out of its Stores off everyone's session, showing it brings it back", async () => {
  const { strongholdId } = await ok<{ strongholdId: string }>(dm, "hold.create", { name: "Keep" });
  await ok(dm, "hold.update", { strongholdId, dmOnly: false });
  const holder = { kind: "stores", strongholdId };
  await ok(dm, "party.addItem", { name: "Orb", qty: 1, notes: "", holder });
  const entry = db
    .select()
    .from(lootEntry)
    .all()
    .find((e) => e.text === "Orb");
  const id = named(dm, SESS.one).id;
  const at = entry?.createdAt as string;
  const times = (c: TestClient) => list(c).find((x) => x.id === id)?.movedLoot;
  await ok(dm, SESSIONS_INTENTS.relink, { loot: entry?.id, sessionId: id });
  for (const c of [dm, p1]) await until(() => times(c)?.includes(at) === true);

  await ok(dm, "hold.update", { strongholdId, dmOnly: true });
  for (const c of [dm, p1]) await until(() => times(c)?.length === 0);
  // A page opened now never gets the time, nor what was stored.
  const later = await h.live(as("Player 2"));
  await reply(later, later.load(SESSION_TYPE));
  expect(times(later)).toEqual([]);
  expect(later.raw()).not.toContain(at);
  expect(later.raw()).not.toContain("Orb");
  expectClean(later);

  await ok(dm, "hold.update", { strongholdId, dmOnly: false });
  for (const c of [dm, p1, later]) await until(() => times(c)?.includes(at) === true);
  await ok(dm, SESSIONS_INTENTS.relink, { loot: entry?.id, sessionId: null });
});

test("SESS §13 a merge, a session moved to the future and a delete leave nothing of it with a player", async () => {
  const again = await h.live(as("Player 2"));
  await reply(again, again.load(SESSION_TYPE));
  const [one, two] = [named(dm, SESS.one).id, named(dm, SESS.two).id];
  const { days } = await ok<SessionDaysResult>(dm, SESSIONS_INTENTS.days, {});
  const prep = days.find((d) => d.players === 0);
  expect(prep?.lines).toBeGreaterThan(0);
  // A linked day of the DM's rolls: the DM's record has it, no player's frame does.
  await ok(dm, SESSIONS_INTENTS.relink, { day: prep?.day, sessionId: two });
  await until(() => list(dm).some((s) => s.days.some((d) => d.day === prep?.day)));
  await ok(dm, SESSIONS_INTENTS.merge, { id: one, intoId: two });
  await until(() => !list(p1).some((s) => s.id === one));
  expect(list(p1).find((s) => s.id === two)?.play).toHaveLength(2);
  for (const c of [p1, again]) {
    expect(list(c).flatMap((x) => x.days.map((d) => d.day))).not.toContain(prep?.day as string);
    expect(c.raw()).not.toContain(`"${prep?.day}"`);
    expectClean(c);
  }

  const { sessionId } = await ok<{ sessionId: string }>(dm, SESSIONS_INTENTS.save, {
    name: "Shown at first",
    date: "2026-02-20",
  });
  await until(() => list(again).some((s) => s.id === sessionId));
  await ok(dm, SESSIONS_INTENTS.save, {
    id: sessionId,
    name: "SESS-SECRET-LATER",
    date: "2099-02-01",
  });
  await until(() => !list(again).some((s) => s.id === sessionId));
  await ok(dm, SESSIONS_INTENTS.delete, { id: sessionId });
  await ok(p1, ROLL, { expression: "1d20", category: "other", manual: { diceTotal: 9 } });
  for (const c of [p1, again]) {
    expect(c.raw()).not.toContain("2099-02-01");
    expectClean(c);
  }
});
