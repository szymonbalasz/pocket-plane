// TRAP §13 leak scan over real sockets (bundle `traps`, DM + Player 1 with Mira + Player 2 with
// Brakka): FR-TRAP-03 (no outcome in any player frame, record or ack before Apply), FR-TRAP-14
// (no `trap` on a shown note), FR-TRAP-09 (after Apply each player gets their PC's line, hidden
// results), and the same after a reconnect.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import { DICEX_REQUEST_INTENTS as R, ROLL_REQUEST_TYPE } from "@shared/dice-extras/requests";
import type { GameLogEntryRecord } from "@shared/dice-roll-log/schemas";
import { MAP_NOTE_TYPE, MAPN_INTENTS, type MapNoteRecord } from "@shared/map-notes/schemas";
import type { Credential } from "@shared/protocol/frames";
import { LOG_KIND_OUTCOME } from "@shared/traps/outcome-kind";
import { eq } from "drizzle-orm";
import { closeDb, type Db, openFileDb } from "../../db/client";
import { entity, mapNote, player } from "../../db/schema";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { leakScan } from "../../ws/testing/convergence";

const DM: Credential = { role: "dm", secret: TEST_SECRET };
const barrier = async (c: TestClient) => {
  c.send({ type: "ping" });
  await c.next("pong");
};
async function ok<T>(c: TestClient, name: string, payload: unknown): Promise<T> {
  const id = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === id) {
      expect([name, f.type, f.type === "reject" ? f : null]).toEqual([name, "ack", null]);
      return (f as { result: T }).result;
    }
  }
}

/** Sentinels: none of them may reach a player before Apply. */
const OUTCOME = {
  damage: { expression: "7d7+1", type: "necrotic" },
  onSuccess: "none",
  condition: { key: "petrified" },
} as const;
/** Quoted: a bare "7d7" can sit inside a random UUID. */
const BEFORE_APPLY = ['"7d7+1"', '"necrotic"', '"petrified"', '"trap"', '"outcome":{', '"applied"'];
/** The record type as a change or snapshot key (the prompt's notification kind shares the name). */
const ALWAYS = [
  '"7d7+1"',
  '"3d6"',
  '"trap"',
  '"outcome":{',
  '"applied"',
  `"type":"${ROLL_REQUEST_TYPE}"`,
  `"${ROLL_REQUEST_TYPE}":[`,
];

describe("TRAP leak scan over sockets (traps)", () => {
  let h: TestServer;
  let db: Db;
  let dir: string;
  let links: Record<string, string>;
  const cred = (name: string): Credential => ({ role: "player", token: links[name] as string });
  const id = (name: string) => db.select().from(entity).where(eq(entity.name, name)).get()?.id;
  const wire = (c: TestClient) => JSON.stringify(c.frames);
  const found = (c: TestClient, words: readonly string[]) =>
    words.filter((w) => wire(c).includes(w));
  const outcomeLines = (c: TestClient) =>
    (Object.values(c.store.records["game-log-entry"] ?? {}) as GameLogEntryRecord[]).filter(
      (e) => e.kind === LOG_KIND_OUTCOME,
    );

  beforeAll(async () => {
    const loaded = await loadBundle("traps", { dmSecret: TEST_SECRET, testMode: true });
    dir = loaded.dir;
    db = openFileDb(loaded.config.dbPath);
    links = Object.fromEntries(
      db
        .select()
        .from(player)
        .all()
        .map((p) => [p.name, p.linkToken]),
    );
    h = await startTestServer({ db, fake: false, testMode: true });
  }, 60_000);
  afterAll(async () => {
    await h.stop();
    closeDb(db);
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows may hold the WAL briefly.
    }
  });

  test("FR-TRAP-03 FR-TRAP-14 FR-TRAP-09 no outcome or trap in any player frame or ack; lines after Apply", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(cred("Player 1"));
    const p2 = await h.live(cred("Player 2"));
    // FR-TRAP-14: the Fire jet shown: players get the pin and title, no trap.
    const jet = db.select().from(mapNote).where(eq(mapNote.title, "Fire jet")).get()?.id as string;
    await ok(dm, MAPN_INTENTS.setHidden, { noteId: jet, hidden: false });
    for (const c of [p1, p2]) {
      await barrier(c);
      const rec = c.store.records[MAP_NOTE_TYPE]?.[jet] as MapNoteRecord | undefined;
      expect(rec?.title).toBe("Fire jet");
      expect(Object.keys(rec ?? {})).not.toContain("trap");
    }
    const dmJet = dm.store.records[MAP_NOTE_TYPE]?.[jet] as MapNoteRecord | undefined;
    expect(dmJet?.trap?.dc).toBe(13);

    // FR-TRAP-03: a hidden request with an outcome; the prompts carry none of it.
    const { requestId } = await ok<{ requestId: string }>(dm, R.request, {
      roll: { kind: "save", key: "dex", expression: null },
      characterIds: [id("Mira"), id("Brakka")],
      dc: 19,
      dcShown: false,
      mode: "normal",
      results: "hidden",
      label: "Gas vent",
      outcome: OUTCOME,
    });
    await ok(p1, R.answerRequest, {
      requestId,
      characterId: id("Mira"),
      mode: "normal",
      manual: { diceTotal: 10 },
    });
    await ok(p2, R.declineRequest, { requestId, characterId: id("Brakka") });
    for (const c of [p1, p2]) await barrier(c);
    expect(found(p1, BEFORE_APPLY)).toEqual([]);
    expect(found(p2, BEFORE_APPLY)).toEqual([]);
    expect(p1.store.records[ROLL_REQUEST_TYPE]).toBeUndefined();

    await ok(dm, R.applyOutcome, {
      requestId,
      damageTotal: 9,
      rows: [
        { characterId: id("Mira"), save: "full", defense: "normal", condition: true },
        { characterId: id("Brakka"), save: "full", defense: "normal", condition: true },
      ],
    });
    for (const c of [dm, p1, p2]) await barrier(c);
    // FR-TRAP-09: hidden results → each player their own PC's line.
    expect(outcomeLines(p1).map((e) => e.actorName)).toEqual(["Mira"]);
    expect(outcomeLines(p2).map((e) => e.actorName)).toEqual(["Brakka"]);
    expect(outcomeLines(dm).map((e) => e.actorName)).toEqual(["Mira", "Brakka"]);
    expect(found(p1, ALWAYS)).toEqual([]);
    expect(found(p2, ALWAYS)).toEqual([]);
    expect(leakScan(h.s, p1)).toEqual([]);
    expect(leakScan(h.s, p2)).toEqual([]);
    const dmReq = dm.store.records[ROLL_REQUEST_TYPE]?.[requestId] as
      | { applied: unknown }
      | undefined;
    expect(dmReq?.applied).toMatchObject({ damageTotal: 9 });

    // A fresh snapshot: the same.
    for (const c of [p1, p2]) c.close();
    const q1 = await h.live(cred("Player 1"));
    const q2 = await h.live(cred("Player 2"));
    expect(found(q1, ALWAYS)).toEqual([]);
    expect(found(q2, ALWAYS)).toEqual([]);
    expect(outcomeLines(q1).map((e) => e.actorName)).toEqual(["Mira"]);
    expect(leakScan(h.s, q1)).toEqual([]);
    expect(leakScan(h.s, q2)).toEqual([]);
    for (const c of [dm, q1, q2]) c.close();
  }, 30_000);
  test("FR-TRAP-09 public results: the DM's DM-only damage roll reaches players only at Apply", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(cred("Player 1"));
    const p2 = await h.live(cred("Player 2"));
    const { requestId } = await ok<{ requestId: string }>(dm, R.request, {
      roll: { kind: "save", key: "dex", expression: null },
      characterIds: [id("Mira"), id("Brakka")],
      dc: 12,
      dcShown: true,
      mode: "normal",
      results: "public",
      label: "Dart wall",
      outcome: {
        damage: { expression: "2d4", type: "piercing" },
        onSuccess: "none",
        condition: null,
      },
    });
    await ok(dm, R.closeRequest, { requestId });
    const roll = await ok<{ entryId: string }>(dm, "dice.roll", {
      expression: "2d10",
      label: "Dart wall damage",
      purpose: "damage",
      public: false,
      manual: { diceTotal: 6 },
    });
    for (const c of [p1, p2]) await barrier(c);
    const entryIn = (c: TestClient) => c.store.records["game-log-entry"]?.[roll.entryId];
    expect([entryIn(p1), entryIn(p2)]).toEqual([undefined, undefined]);
    await ok(dm, R.applyOutcome, {
      requestId,
      damageEntryId: roll.entryId,
      rows: [
        { characterId: id("Mira"), save: "full", defense: "normal", condition: false },
        { characterId: id("Brakka"), save: "full", defense: "normal", condition: false },
      ],
    });
    for (const c of [p1, p2]) {
      await barrier(c);
      expect((entryIn(c) as GameLogEntryRecord | undefined)?.public).toBe(true);
      expect(
        outcomeLines(c).filter((e) => (e.payload as { label: string }).label === "Dart wall")
          .length,
      ).toBe(2);
      expect(found(c, ALWAYS)).toEqual([]);
      expect(leakScan(h.s, c)).toEqual([]);
    }
    for (const c of [dm, p1, p2]) c.close();
  }, 30_000);
});
