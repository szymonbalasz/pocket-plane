// SESS §13 leak check for stats and recap over real sockets, on the `sessions-managed` bundle: every
// raw frame, ack and refusal a player gets, before and after a reconnect, holds nothing of the
// upcoming session or the DM's midweek rolls, whatever they ask and whatever the DM moves.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { SESS } from "@fixtures/units/sessions/sess";
import type { Credential } from "@shared/protocol/frames";
import { recordsOf } from "@shared/protocol/store";
import {
  type DmRecap,
  type PlayerRecap,
  RECAP_QUERY_INTENT,
  RECAP_SHARE_INTENT,
} from "@shared/session-recap/schemas";
import { dayOf } from "@shared/session-timeline/days";
import {
  SESSION_TYPE,
  SESSIONS_INTENTS,
  type SessionDaysResult,
  type SessionView,
} from "@shared/sessions/schemas";
import {
  type DmLuckResult,
  STATS_QUERY_INTENT,
  STATS_SHOW_AWARDS_INTENT,
} from "@shared/stats/schemas";
import { DAY_IN_NO_SESSION } from "@shared/stats/session-ref";
import { closeDb, type Db } from "../../db/client";
import { encounter, gameLogEntry, player } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { leakScan } from "../../ws/testing/convergence";

const FORBIDDEN = ["SESS-SECRET", SESS.nextDate, "upcoming"];

let h: TestServer;
let db: Db;
let cleanup: () => void;
let p1Credential: Credential;
let dm: TestClient;
let p1: TestClient;
let ids: Record<string, string>;

async function reply(c: TestClient, intentId: string) {
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
/** An answer, or the refusal; a rate-limited one is asked again (4 and 2 answers a second). */
async function ask(c: TestClient, name: string, payload: unknown) {
  for (;;) {
    const f = await reply(c, c.intent(name, payload));
    if (f.type !== "reject" || f.code !== "conflict") return f;
    await Bun.sleep(150);
  }
}
async function ok<R>(c: TestClient, name: string, payload: unknown): Promise<R> {
  const f = await ask(c, name, payload);
  if (f.type !== "ack") throw new Error(JSON.stringify(f));
  return f.result as R;
}
const recap = async <R extends DmRecap | PlayerRecap = PlayerRecap>(c: TestClient, id?: string) =>
  (await ok<{ recap: R }>(c, RECAP_QUERY_INTENT, id ? { sessionId: id } : {})).recap;
const rolls = async (c: TestClient, sessionId: string) =>
  (await ok<DmLuckResult>(c, STATS_QUERY_INTENT, { scope: "luck", sessionId })).luck.rows.reduce(
    (n, r) => n + r.rolls,
    0,
  );

/** Everything a player can ask of stats and recap, for every session they can and can't name. */
async function askAll(c: TestClient) {
  for (const input of [
    { scope: "fight" },
    { scope: "campaign" },
    { scope: "luck", campaign: true },
  ])
    await ask(c, STATS_QUERY_INTENT, input);
  const refused: string[] = [];
  for (const sessionId of [undefined, ...Object.values(ids), "nope"]) {
    const ref = sessionId === undefined ? {} : { sessionId };
    for (const [name, input] of [
      [STATS_QUERY_INTENT, { scope: "session", ...ref }],
      [STATS_QUERY_INTENT, { scope: "luck", ...ref }],
      [RECAP_QUERY_INTENT, ref],
    ] as const) {
      const f = await ask(c, name, input);
      if (f.type === "reject") refused.push(`${sessionId}|${f.code}|${f.message}`);
    }
  }
  return refused;
}
const expectClean = (c: TestClient) => {
  const raw = c.raw();
  expect(FORBIDDEN.filter((s) => raw.includes(s))).toEqual([]);
  expect(leakScan(h.s, c)).toEqual([]);
};
const unknownOnly = () =>
  [ids[SESS.next], "nope"].flatMap((id) =>
    Array.from({ length: 3 }, () => `${id}|not_found|Session not found`),
  );

beforeAll(async () => {
  const loaded = await loadBundle("sessions-managed", { testMode: true, dmSecret: TEST_SECRET });
  cleanup = loaded.cleanup;
  db = loaded.openDb();
  const row = db
    .select()
    .from(player)
    .all()
    .find((x) => x.name === "Player 1");
  p1Credential = { role: "player", token: row?.linkToken as string };
  h = await startTestServer({ db, testMode: true, fake: false });
  dm = await h.live({ role: "dm", secret: TEST_SECRET });
  p1 = await h.live(p1Credential);
  for (const c of [dm, p1]) await reply(c, c.load(SESSION_TYPE));
  ids = Object.fromEntries(
    recordsOf<SessionView>(dm.store, SESSION_TYPE).map((s) => [s.name, s.id]),
  );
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

test("FR-SESS-08 whatever a player asks of stats and recap, an upcoming session's ID gets an unknown one's answer, and no answer names it", async () => {
  expect(await askAll(p1)).toEqual(unknownOnly());
  expectClean(p1);
  const again = await h.live(p1Credential);
  expect(await askAll(again)).toEqual(unknownOnly());
  expectClean(again);
  again.close();
}, 30_000);

test("SESS §9 a share and awards reach a player with the session and its date only; the refusals for an upcoming one reach nobody else", async () => {
  for (const [name, more] of [
    [RECAP_SHARE_INTENT, { omit: [] }],
    [STATS_SHOW_AWARDS_INTENT, {}],
  ] as const) {
    const f = await ask(dm, name, { sessionId: ids[SESS.next], ...more });
    expect(f).toMatchObject({ type: "reject", code: "invalid" });
    await ok(dm, name, { sessionId: ids[SESS.two], ...more });
  }
  const two = await recap(p1, ids[SESS.two]);
  expect(two).toMatchObject({ played: true, shared: { omit: [] } });
  expect(p1.raw()).toContain("Session awards: Session 2");
  expectClean(p1);
}, 30_000);

test("FR-SESS-05 FR-SESS-13 the DM adds the day of hidden rolls and moves the fight: the DM's numbers change, a player's answers hold nothing of the rolls", async () => {
  const two = ids[SESS.two] as string;
  const three = ids[SESS.three] as string;
  const [dmBefore, p1Before] = [await rolls(dm, two), await rolls(p1, two)];
  const { days } = await ok<SessionDaysResult>(dm, SESSIONS_INTENTS.days, {});
  const prep = days[0]?.day;
  await ok(dm, SESSIONS_INTENTS.relink, { day: prep, sessionId: two });
  expect(await rolls(dm, two)).toBe(dmBefore + 2);
  expect(await rolls(p1, two)).toBe(p1Before);
  expect((await recap(p1, two)).span).not.toBeNull();

  // A notification's reference with a guessed day, or a guessed line, answers as any empty day does.
  const hidden = db
    .select()
    .from(gameLogEntry)
    .all()
    .filter((e) => dayOf(e.at) === prep);
  expect(hidden).toHaveLength(2);
  const probe = async (c: TestClient, notice: Record<string, unknown>) => {
    const out: unknown[] = [];
    for (const [name, input] of [
      [STATS_QUERY_INTENT, { scope: "session", notice }],
      [RECAP_QUERY_INTENT, { notice }],
    ] as const) {
      const f = await ask(c, name, input);
      out.push(f.type === "reject" ? [f.code, f.message] : f.type);
    }
    return out;
  };
  const nowhere = await probe(p1, { day: "2001-01-01" });
  expect(nowhere).toEqual([
    ["not_found", DAY_IN_NO_SESSION],
    ["not_found", DAY_IN_NO_SESSION],
  ]);
  expect(await probe(dm, { day: prep })).toEqual(["ack", "ack"]);
  for (const notice of [{ day: prep }, { fromN: hidden[0]?.n }, { day: SESS.nextDate }])
    expect(await probe(p1, notice)).toEqual(nowhere);

  const fight = db.select().from(encounter).get()?.id as string;
  await ok(dm, SESSIONS_INTENTS.relink, { fight, sessionId: three });
  expect(await recap(p1, three)).toMatchObject({
    played: true,
    fights: [{ key: fight, label: "Fight 1 · Session 3" }],
  });
  expect((await recap(p1, two)).fights).toEqual([]);
  expect(await askAll(p1)).toEqual(unknownOnly());
  expectClean(p1);
  const again = await h.live(p1Credential);
  expect(await askAll(again)).toEqual(unknownOnly());
  expectClean(again);
  again.close();
}, 30_000);
