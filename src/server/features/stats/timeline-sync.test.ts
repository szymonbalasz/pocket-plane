// TLINE §13 leak check over real sockets on the `sessions` bundle (DM, player-1, player-2): raw
// player frames and acks hold no row, time or day of the prep night and nothing of the hidden
// stronghold's Crown; `table` times equal the player's own; a recap reaches everyone. After a reconnect and a hard restart too.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { TLINE, TLINE_AGO } from "@fixtures/units/session-timeline/tline";
import { NOTE_TYPE, type WriteRecapResult } from "@shared/linked-notes/schemas";
import { PARTY_ITEM_TYPE } from "@shared/party-board/schemas";
import type { Credential } from "@shared/protocol/frames";
import {
  type DmRecapResult,
  type PlayerRecapResult,
  RECAP_QUERY_INTENT,
} from "@shared/session-recap/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { SESSION_TYPE, type SessionView } from "@shared/sessions/schemas";
import { PlayerSessionsResult, SessionsResult, STATS_QUERY_INTENT } from "@shared/stats/schemas";
import { FIXTURE_INSTANT, fixedClock } from "../../commands/context";
import { closeDb, type Db } from "../../db/client";
import { gameLogEntry, lootEntry, partyItem, player } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { NOTES_INTENTS } from "../linked-notes/commands";

let h: TestServer;
let db: Db;
let cleanup: () => void;
let tokens: string[];

const DM: Credential = { role: "dm", secret: TEST_SECRET };
const as = (i: number): Credential => ({ role: "player", token: tokens[i] as string });
const ago = (minutes: number) => fixedClock(Date.parse(FIXTURE_INSTANT) - minutes * 60_000).iso();

beforeAll(async () => {
  const loaded = await loadBundle("sessions", { testMode: true, dmSecret: TEST_SECRET });
  cleanup = loaded.cleanup;
  db = loaded.openDb();
  const players = db.select().from(player).all();
  tokens = ["Player 1", "Player 2"].map(
    (name) => players.find((p) => p.name === name)?.linkToken as string,
  );
  h = await startTestServer({ db, testMode: true });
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

async function result<R>(c: TestClient, name: string, payload: unknown): Promise<R> {
  const intentId = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) {
      if (f.type !== "ack") throw new Error(JSON.stringify(f));
      return f.result as R;
    }
  }
}
const lazy = async (c: TestClient, type: string) => {
  const id = c.load(type);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === id) return;
  }
};
async function until(pred: () => boolean, ms = 1000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(5);
  }
}

/** Texts and times no player may ever read, from the DB itself. */
function secrets(): string[] {
  const prep = db
    .select()
    .from(gameLogEntry)
    .all()
    .filter((e) => e.at === ago(TLINE_AGO.prep));
  const crown = db
    .select()
    .from(partyItem)
    .all()
    .find((i) => i.name === TLINE.crown);
  const stash = db
    .select()
    .from(lootEntry)
    .all()
    .find((e) => e.text === TLINE.crown);
  expect([prep.length, crown?.id, stash?.id]).toEqual([1, expect.any(String), expect.any(String)]);
  return [
    "TLINE-SECRET",
    `"${TLINE.crown}"`,
    ago(TLINE_AGO.prep),
    dayOf(ago(TLINE_AGO.prep)),
    prep[0]?.id as string,
    crown?.id as string,
    stash?.id as string,
    stash?.createdAt as string,
  ];
}
const leaks = (c: TestClient) => secrets().filter((x) => c.raw().includes(x));

/** Everything the timeline asks for: the list, every session's recap, notes and party items. */
async function look(c: TestClient) {
  h.clock.advance(1_050);
  const list = await result<SessionsResult>(c, STATS_QUERY_INTENT, { scope: "sessions" });
  const recaps = [];
  for (const s of list.sessions) {
    h.clock.advance(1_050);
    recaps.push(
      await result<DmRecapResult | PlayerRecapResult>(c, RECAP_QUERY_INTENT, { n: s.fromN }),
    );
  }
  await lazy(c, NOTE_TYPE);
  await lazy(c, PARTY_ITEM_TYPE);
  return { list, recaps };
}

describe("the sessions bundle over real sockets", () => {
  test("FR-TLINE-01 FR-TLINE-02 leak check: players get the three table sessions with their own times, never the prep night or the Crown", async () => {
    const dm = await h.live(DM);
    const seen = await look(dm);
    expect(SessionsResult.parse(seen.list).sessions.map((s) => s.table?.day ?? null)).toEqual([
      dayOf(ago(TLINE_AGO.last.open)),
      null,
      dayOf(ago(TLINE_AGO.ledger.open)),
      dayOf(ago(TLINE_AGO.first.open)),
    ]);
    // The scan finds what it looks for in the DM's frames.
    expect(dm.raw()).toContain("TLINE-SECRET");
    expect(dm.raw()).toContain(`"${TLINE.crown}"`);
    const check = async (cred: Credential) => {
      const c = await h.live(cred);
      const { list, recaps } = await look(c);
      const rows = PlayerSessionsResult.parse(list).sessions;
      expect(rows.map((s) => s.table)).toEqual(
        seen.list.sessions.flatMap((s) => (s.table ? [s.table] : [])),
      );
      for (const s of rows) expect([s.from, s.to]).toEqual([s.table.from, s.table.to]);
      expect(leaks(c)).toEqual([]);
      c.close();
      return { list, recaps };
    };
    const first = await check(as(0));
    expect(await check(as(1))).toEqual(first);
    // Reconnect, then a hard restart: the same answers, still clean.
    expect(await check(as(0))).toEqual(first);
    await h.restart();
    expect(await check(as(0))).toEqual(first);
    dm.close();
  });

  test("FR-SESS-15 a recap reaches everyone within a second, without a date; the old date intent is unknown", async () => {
    const [dm, p1, p2] = [await h.live(DM), await h.live(as(0)), await h.live(as(1))];
    const all = [dm, p1, p2];
    for (const c of all) for (const type of [NOTE_TYPE, SESSION_TYPE]) await lazy(c, type);
    const last = (c: TestClient) =>
      (Object.values(c.store.records[SESSION_TYPE] ?? {}) as SessionView[]).find(
        (x) => x.name === TLINE.lastSession,
      );
    const sessionId = last(p1)?.id;
    const made = await result<WriteRecapResult>(p1, NOTES_INTENTS.writeRecap, { sessionId });
    expect(made.created).toBe(true);
    await until(() => all.every((c) => last(c)?.recapNoteId === made.noteId));
    await until(() => all.every((c) => c.store.records[NOTE_TYPE]?.[made.noteId] !== undefined));
    expect(await result<WriteRecapResult>(p2, NOTES_INTENTS.writeRecap, { sessionId })).toEqual({
      noteId: made.noteId,
      created: false,
    });
    // A page from before stored sessions.
    const old = result(p2, "notes.setPlayedOn", { noteId: made.noteId, playedOn: null });
    expect(await old.catch(String)).toContain("unknown_intent");
    for (const c of all) expect(c.raw()).not.toContain("playedOn");
    for (const c of [p1, p2]) expect(leaks(c)).toEqual([]);
    for (const c of all) c.close();
  });
});
