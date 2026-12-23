// SESS §9 Midnight and FR-SESS-08 over real sockets with a manual clock: an upcoming session appears for
// players within a minute of its date, is removed again when the clock goes back, and nothing of it is in
// any frame before.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Credential } from "@shared/protocol/frames";
import { recordsOf } from "@shared/protocol/store";
import { dayOf } from "@shared/session-timeline/days";
import { SESSION_TYPE, SESSIONS_INTENTS, type SessionView } from "@shared/sessions/schemas";
import { fixedClock } from "../../commands/context";
import { openTestDb } from "../../db/testing";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { createTestServices } from "../../testing/services";
import { seedLoot } from "../party-loot/testing";
import { startOfDay } from "./build";
import { HOUR } from "./testing";

const MINUTE = 60_000;
let h: TestServer;
/** The day after the test clock's start, and when it begins here. */
let next: string;
let midnight: number;
let player: Credential;

async function answer(c: TestClient, intentId: string) {
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
async function joined(cred: Credential): Promise<TestClient> {
  const c = await h.live(cred);
  await answer(c, c.load(SESSION_TYPE));
  return c;
}
const names = (c: TestClient) => recordsOf<SessionView>(c.store, SESSION_TYPE).map((s) => s.name);
async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(5);
  }
}
const save = (c: TestClient, input: Record<string, unknown>) =>
  answer(c, c.intent(SESSIONS_INTENTS.save, input));
/** A round trip: whatever was sent before it has arrived. */
const settle = (c: TestClient) => answer(c, c.load(SESSION_TYPE, ["none"]));

beforeAll(async () => {
  const db = openTestDb();
  const seed = seedLoot(createTestServices({ db }));
  player = { role: "player", token: seed.p1.linkToken };
  h = await startTestServer({ db });
  next = dayOf(fixedClock(h.clock.now() + 24 * HOUR).iso());
  midnight = Date.parse(startOfDay(next));
});
afterAll(() => h.stop());

test("before its date nothing, then the session, ≤ 1 minute after midnight; back again when the clock is", async () => {
  h.timers.advance(midnight - 3 * MINUTE - h.clock.now());
  const dm = await joined({ role: "dm", secret: TEST_SECRET });
  const p = await joined(player);
  /** Time passes with both pages open: they ping, or the server closes them as silent. */
  const pass = async (ms: number) => {
    for (let left = ms; left > 0; left -= 10_000) {
      h.timers.advance(Math.min(left, 10_000));
      for (const c of [dm, p]) await settle(c);
    }
  };
  await save(dm, { name: "SESS-SECRET", date: next });
  await pass(midnight - 1000 - h.clock.now());
  expect(p.raw()).not.toContain("SESS-SECRET");
  expect(p.raw()).not.toContain(`"${next}"`);

  // Something else is saved after midnight, before the job runs: the plan still arrives.
  h.clock.set(midnight + 1);
  await save(dm, { name: "Another", date: "2026-02-02" });
  await until(() => names(p).includes("Another"));
  await pass(MINUTE);
  await until(() => names(p).includes("SESS-SECRET"));
  expect(recordsOf<SessionView>(dm.store, SESSION_TYPE).some((s) => s.upcoming)).toBe(false);

  h.clock.set(midnight - 5 * HOUR);
  // The fake timers' next minute lies ahead: the job itself, as the hub runs it.
  for (const job of h.s.minuteJobs) job.fn();
  await until(() => !names(p).includes("SESS-SECRET"));
  expect(names(p)).toEqual(["Another"]);
});

test("a server that was off at midnight shows it from its start", async () => {
  const dm = await joined({ role: "dm", secret: TEST_SECRET });
  await save(dm, { name: "SESS-SECRET-2", date: "2026-03-20" });
  h.clock.set(Date.parse(startOfDay("2026-03-21")));
  await h.restart();
  const p = await joined(player);
  expect(names(p)).toContain("SESS-SECRET-2");
});
