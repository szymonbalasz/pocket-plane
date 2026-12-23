// sessions §13 MCP (FR-SESS-24 – -26): the session tools on a real in-process server (port 0) with
// the `sessions-managed` bundle, a harness-written server.lock, the MCP server on the SDK in-memory
// transport, and live DM and player sockets. Each test loads its own copy.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBundle } from "@fixtures/index";
import { SESS } from "@fixtures/units/sessions/sess";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import { encounter, eventLog, lootEntry, note, player, session } from "@server/db/schema";
import { Peer } from "@server/features/linked-notes/testing";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { NOTE_BODY_MAX_BYTES } from "@shared/linked-notes/schemas";
import { eq } from "drizzle-orm";
import { Caller } from "./client";
import { createMcpServer } from "./server";
import { APPEND_RETRIES, recapPace, STILL_TYPING, TEXT_CHANGED } from "./tools/sessions";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
let client: Client;
let players: TestClient[];
/** What the last call reached, and a hook run just before each is sent. */
let reaches: string[];
let onReach: (reach: string) => void;
/** Recap queries come faster than the server answers them. */
let throttled: boolean;
const log = { info: () => {}, warn: () => {}, error: () => {} };

interface Result {
  isError: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: tool results are JSON read field by field in tests
  json: any;
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Result> {
  reaches = [];
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[]).map((c) => c.text).join("");
  return { isError: r.isError === true, json: JSON.parse(text) };
}
const ok = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await call(name, args);
  expect({ name, error: r.isError ? r.json : null }).toEqual({ name, error: null });
  return r.json;
};
const refused = async (name: string, args: Record<string, unknown>) => {
  const r = await call(name, args);
  expect(r.isError).toBe(true);
  return [r.json.code, r.json.message];
};

const rowOf = (name: string) => {
  const row = db.select().from(session).where(eq(session.name, name)).get();
  if (!row) throw new Error(`no session ${name}`);
  return row;
};
const idOf = (name: string) => rowOf(name).id;
const run = (name: string, input: unknown) =>
  h.s.commands.run(name, input, {
    actor: { role: "dm", playerId: null, campaignId: rowOf(SESS.one).campaignId },
  });
const eventCount = () => db.select().from(eventLog).all().length;

beforeEach(async () => {
  const loaded = await loadBundle("sessions-managed", { dmSecret: TEST_SECRET, testMode: true });
  bundleDir = loaded.dir;
  db = openFileDb(loaded.config.dbPath);
  h = await startTestServer({ db });
  lockDir = mkdtempSync(path.join(os.tmpdir(), "pp-mcp-sess-"));
  writeFileSync(
    path.join(lockDir, "server.lock"),
    JSON.stringify({
      owner: "server",
      pid: process.pid,
      port: Number(new URL(h.http).port),
      startedAt: "2026-03-01T00:00:00Z",
    }),
  );
  players = [];
  for (const p of db.select().from(player).all()) {
    players.push(await h.live({ role: "player", token: p.linkToken }));
  }
  reaches = [];
  onReach = () => {};
  throttled = false;
  recapPace.gapMs = 0;
  recapPace.retryMs = 0;
  const caller = new Caller({
    dataDir: lockDir,
    profile: "verify",
    dmSecret: TEST_SECRET,
    log,
    trace: (r) => {
      reaches.push(r);
      // The server's clock stands still: a second passes before each recap query.
      if (r === "intent recap.query" && !throttled) h.clock.advance(1000);
      onReach(r);
    },
  });
  const server = createMcpServer({ caller, log, dmSecret: TEST_SECRET });
  client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
});

afterEach(async () => {
  await client.close();
  await h.stop();
  closeDb(db);
  for (const d of [bundleDir, lockDir]) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  }
});

describe("FR-SESS-24 reading sessions", () => {
  test("FR-SESS-24 sessions_list: newest first, upcoming included, Session notes without a session", async () => {
    run("notes.create", { title: "The first job", category: "session" });
    run("notes.create", { title: "Someone", category: "npc" });
    const r = await ok("sessions_list");
    expect(r.sessions.map((s: { name: string }) => s.name)).toEqual([
      SESS.next,
      SESS.three,
      SESS.two,
      SESS.one,
    ]);
    expect(r.sessions[0]).toEqual({
      id: idOf(SESS.next),
      name: SESS.next,
      date: SESS.nextDate,
      linkedDays: [],
      upcoming: true,
      recapNoteId: null,
    });
    expect(r.sessions[3]).toMatchObject({
      upcoming: false,
      recapNoteId: rowOf(SESS.one).recapNoteId,
    });
    expect(r.notesWithoutSession.map((n: { title: string }) => n.title)).toEqual(["The first job"]);
    expect(r.nextCursor).toBeNull();
    const q = await ok("sessions_list", { q: "session 2" });
    expect(q.sessions.map((s: { name: string }) => s.name)).toEqual([SESS.two]);
  });

  test("FR-SESS-24 session_get: recap and DM note with versions; none, a binned recap → version 0; unknown → not_found", async () => {
    const one = await ok("session_get", { id: idOf(SESS.one) });
    const recapNoteId = rowOf(SESS.one).recapNoteId as string;
    expect(one.session).toMatchObject({ name: SESS.one, recapNoteId });
    expect(one.recap).toEqual({ text: SESS.oneRecap, version: expect.any(Number) });
    expect(one.recap.version).toBeGreaterThan(0);
    expect(one.dmNote).toEqual({ version: 0, text: "" });
    const next = await ok("session_get", { id: idOf(SESS.next) });
    expect(next.recap).toEqual({ version: 0, text: "" });
    expect(next.dmNote).toEqual({ version: 1, text: SESS.note });

    run("notes.delete", { noteId: recapNoteId });
    const binned = await ok("session_get", { id: idOf(SESS.one) });
    expect(binned.session.recapNoteId).toBeNull();
    expect(binned.recap).toEqual({ version: 0, text: "" });
    expect((await refused("session_get", { id: "nope" }))[0]).toBe("not_found");
  });

  const lootIds = (r: { loot: { rows: { id: string }[] } }) => r.loot.rows.map((x) => x.id);

  test("FR-SESS-24 session_get: loot rows and fights with the ids session_relink takes, moves included", async () => {
    const [one, two, three] = [SESS.one, SESS.two, SESS.three].map(idOf) as [
      string,
      string,
      string,
    ];
    const fight = db.select().from(encounter).get()?.id as string;
    const first = await ok("session_get", { id: one });
    expect(first.played).toBe(true);
    expect(first.fights).toEqual({
      rows: [{ id: fight, label: SESS.fight, status: "ended", rounds: expect.any(Number) }],
    });
    expect(first.loot).toEqual({ rows: [] });
    const second = await ok("session_get", { id: two });
    expect(second.fights.rows).toEqual([{ ...first.fights.rows[0], continued: true }]);
    const box = second.loot.rows.find((x: { text: string }) => x.text === SESS.strongbox);
    expect(box).toMatchObject({ kind: "coins", holder: { kind: "party" }, coins: { gp: 420 } });
    expect(second.loot.rows.find((x: { text: string }) => x.text === SESS.potion)).toMatchObject({
      kind: "item",
      qty: 1,
    });

    await ok("session_relink", { loot: box.id, sessionId: three });
    await ok("session_relink", { fight, sessionId: two });
    const after = await ok("session_get", { id: three });
    expect(after).toMatchObject({ played: false, fights: { rows: [] } });
    expect(lootIds(after)).toEqual([box.id]);
    expect(lootIds(await ok("session_get", { id: two }))).not.toContain(box.id);
    expect((await ok("session_get", { id: one })).fights.rows).toEqual([]);
    const next = await ok("session_get", { id: idOf(SESS.next) });
    expect(next).toMatchObject({ played: false, fights: { rows: [] }, loot: { rows: [] } });
  });

  test("FR-SESS-24 session_get: `more` past 60 loot rows", async () => {
    const two = idOf(SESS.two);
    for (let i = 0; i < 60; i++) {
      const { entryId } = run("loot.add", { text: `Coin ${i}`, gp: 1 }) as { entryId: string };
      run("sessions.relink", { loot: entryId, sessionId: two });
    }
    const { loot } = await ok("session_get", { id: two });
    expect(loot.rows).toHaveLength(60);
    expect(loot.more).toBe(2);
  });

  test("FR-SESS-24 session_get: a refused recap query is asked again, then the refusal passes on", async () => {
    const queries = () => reaches.filter((r) => r === "intent recap.query").length;
    throttled = true;
    await ok("session_get", { id: idOf(SESS.one) });
    await ok("session_get", { id: idOf(SESS.two) });
    onReach = (r) => {
      if (r === "intent recap.query" && queries() === 2) h.clock.advance(1000);
    };
    await ok("session_get", { id: idOf(SESS.three) });
    expect(queries()).toBe(2);
    onReach = () => {};
    await ok("session_get", { id: idOf(SESS.next) });
    run("loot.add", { text: "Late", gp: 1 });
    const made = (await ok("session_save", { date: "2020-01-01" })).session.id;
    expect((await refused("session_get", { id: made }))[0]).toBe("conflict");
    expect(queries()).toBe(3);
  });

  test("FR-SESS-24 session_get: queries of one process keep their distance", async () => {
    recapPace.gapMs = 60;
    recapPace.next = 0;
    const from = performance.now();
    const ids = [SESS.one, SESS.two, SESS.three].map(idOf);
    await Promise.all(ids.map((id) => ok("session_get", { id })));
    expect(performance.now() - from).toBeGreaterThanOrEqual(115);
  });
});

describe("FR-SESS-25 session_save", () => {
  test("FR-SESS-25 new with the suggested name and today, then renamed and re-dated; clashes → conflict", async () => {
    const made = (await ok("session_save")).session;
    expect(made).toMatchObject({ name: "Session 4", upcoming: false, linkedDays: [] });
    expect(reaches).toContain("intent sessions.save");
    const two = idOf(SESS.two);
    const renamed = (await ok("session_save", { id: two, name: "The cellar" })).session;
    const noteId = rowOf("The cellar").recapNoteId as string;
    expect(renamed).toMatchObject({ id: two, name: "The cellar", recapNoteId: noteId });
    expect(db.select().from(note).where(eq(note.id, noteId)).get()?.title).toBe("The cellar");
    const clash = await refused("session_save", { id: made.id, name: "THE CELLAR" });
    expect(clash).toEqual(["conflict", "A session with that name exists"]);
    const date = rowOf("The cellar").date;
    const held = await refused("session_save", { id: made.id, date });
    expect(held).toEqual(["conflict", expect.stringContaining("The cellar is already on")]);
    expect((await refused("session_save", { date: "2026-02-30" }))[0]).toBe("invalid");
  });

  test("FR-SESS-08 an upcoming session and a DM note made by the tools reach no player, connected or reconnected", async () => {
    const id = (await ok("session_save", { name: "SECRET-PLAN", date: "2098-05-01" })).session.id;
    await ok("session_write", { id, part: "dmNote", mode: "append", text: "SECRET-TEXT" });
    await ok("session_get", { id });
    const back = await Promise.all(
      db
        .select()
        .from(player)
        .all()
        .map((p) => h.live({ role: "player", token: p.linkToken })),
    );
    expect(back).toHaveLength(players.length);
    for (const p of [...players, ...back]) {
      p.load("session");
      await p.next("ack");
      // The DM note's own type is refused, naming nothing.
      p.load("session-dm-note", [id]);
      expect((await p.next("reject")).code).toBe("forbidden");
      for (const word of ["SECRET-PLAN", "SECRET-TEXT", "2098-05-01", SESS.next, SESS.note]) {
        expect(p.raw()).not.toContain(word);
      }
      expect(p.raw()).toContain(SESS.two);
    }
  });
});

describe("FR-SESS-26 session_write", () => {
  const recap = async (id: string) => (await ok("session_get", { id })).recap;

  test("FR-SESS-26 append to a recap: a paragraph of its own, through open / push / close only", async () => {
    const id = idOf(SESS.one);
    const { version } = await recap(id);
    const r = await ok("session_write", {
      id,
      part: "recap",
      mode: "append",
      text: "Next day:\r\n- we slept 🛏\n",
    });
    expect(reaches.filter((x) => x.startsWith("intent notes."))).toEqual([
      "intent notes.open",
      "intent notes.push",
      "intent notes.close",
    ]);
    expect(r).toMatchObject({ part: "recap", version: version + 1 });
    const text = `${SESS.oneRecap}\n\nNext day:\n- we slept 🛏\n`;
    expect(await recap(id)).toEqual({ version: version + 1, text });
    await ok("session_write", { id, part: "recap", mode: "append", text: "End." });
    expect((await recap(id)).text).toBe(`${text}\nEnd.`);
  });

  test("FR-SESS-26 append while two people type: every text is there and all three agree", async () => {
    const id = idOf(SESS.one);
    const noteId = rowOf(SESS.one).recapNoteId as string;
    const [a, b] = players.map((c, i) => new Peer(c, noteId, `peer-${i}`)) as [Peer, Peer];
    await a.open();
    await b.open();
    let typing = true;
    const type = async (p: Peer, at: number | "end", word: string) => {
      let n = 0;
      while (typing) {
        p.type(at, `${word}${n++} `);
        await p.flush();
        // Editors push at most every 100 ms; without any pause two of them starve each other.
        await Bun.sleep(4);
      }
      return n;
    };
    const typed = Promise.all([type(a, 0, "ay"), type(b, "end", "bee")]);
    for (const text of ["First 🎲 line\nsecond line", "Another paragraph"]) {
      // Nothing was written on that conflict, so the call is safe to repeat.
      let r = await call("session_write", { id, part: "recap", mode: "append", text });
      while (r.isError && r.json.message === STILL_TYPING) {
        r = await call("session_write", { id, part: "recap", mode: "append", text });
      }
      expect(r.isError).toBe(false);
    }
    typing = false;
    const [na, nb] = await typed;
    expect(Math.min(na as number, nb as number)).toBeGreaterThan(0);
    for (const p of [a, b, a]) {
      await p.flush();
      await p.settle();
    }
    const { text } = await recap(id);
    expect(a.doc).toBe(text);
    expect(b.doc).toBe(text);
    expect(text.match(/ay\d+ /g)).toHaveLength(na as number);
    expect(text.match(/bee\d+ /g)).toHaveLength(nb as number);
    for (const once of ["First 🎲 line\nsecond line", "Another paragraph"]) {
      expect(text.split(once)).toHaveLength(2);
    }
    // The tool's editor is gone again.
    const here = await a.open();
    expect(here.here.map((x) => x.clientId).sort()).toEqual(["peer-0", "peer-1"]);
  });

  /** Changes the recap's text just before each push of the tool's, as a link's rename does. */
  function changeBeforePush(times: number) {
    let n = 0;
    const { noteId } = run("notes.create", { title: "Place 0", category: "location" }) as {
      noteId: string;
    };
    onReach = (reach) => {
      if (reach !== "intent notes.push" || n >= times) return;
      n += 1;
      run("notes.rename", { noteId, title: `Place ${n}` });
    };
  }
  const pushes = () => reaches.filter((x) => x === "intent notes.push").length;

  test("FR-SESS-26 append reads again after a stale push, up to 3 times, then conflict with nothing written", async () => {
    const id = idOf(SESS.one);
    const append = (text: string) => ({ id, part: "recap", mode: "append", text });
    await ok("session_write", append("At [[Place 0]]."));
    changeBeforePush(APPEND_RETRIES);
    await ok("session_write", append("Late."));
    expect(pushes()).toBe(APPEND_RETRIES + 1);
    expect((await recap(id)).text).toBe(`${SESS.oneRecap}\n\nAt [[Place 3]].\n\nLate.`);
  });

  test("FR-SESS-26 append gives up after the third re-read", async () => {
    const id = idOf(SESS.one);
    const append = (text: string) => ({ id, part: "recap", mode: "append", text });
    await ok("session_write", append("At [[Place 0]]."));
    changeBeforePush(99);
    expect(await refused("session_write", append("Late."))).toEqual(["conflict", STILL_TYPING]);
    expect(pushes()).toBe(APPEND_RETRIES + 1);
    onReach = () => {};
    expect((await recap(id)).text).not.toContain("Late.");
  });

  test("FR-SESS-26 replace needs the version; changed since, before or during the call → conflict, nothing written", async () => {
    const id = idOf(SESS.one);
    const write = (text: string, version?: number) => ({
      id,
      part: "recap",
      mode: "replace",
      text,
      ...(version === undefined ? {} : { version }),
    });
    expect((await refused("session_write", write("x")))[0]).toBe("invalid");
    const read = await recap(id);
    const r = await ok("session_write", write("At [[Place 0]].", read.version));
    expect(r.version).toBe(read.version + 1);
    expect(await recap(id)).toEqual({ version: r.version, text: "At [[Place 0]]." });
    expect(await refused("session_write", write("Old", read.version))).toEqual([
      "conflict",
      TEXT_CHANGED,
    ]);
    changeBeforePush(1);
    expect((await refused("session_write", write("Old", r.version)))[0]).toBe("conflict");
    expect(pushes()).toBe(1);
    const now = await recap(id);
    expect(now.text).toBe("At [[Place 1]].");
    // The same text: nothing to push. Then emptied.
    expect((await ok("session_write", write(now.text, now.version))).version).toBe(now.version);
    expect(pushes()).toBe(0);
    await ok("session_write", write("", now.version));
    expect((await recap(id)).text).toBe("");
  });

  test("FR-SESS-26 a session without a recap gets one, a binned one is left alone; upcoming → invalid", async () => {
    const id = idOf(SESS.three);
    const replace = { id, part: "recap", mode: "replace", text: "We talked." };
    expect(await refused("session_write", { ...replace, version: 4 })).toEqual([
      "conflict",
      TEXT_CHANGED,
    ]);
    expect(rowOf(SESS.three).recapNoteId).toBeNull();
    const first = await ok("session_write", { ...replace, version: 0 });
    expect(first.noteId).toBe(rowOf(SESS.three).recapNoteId);
    expect((await recap(id)).text).toBe("We talked.");
    run("notes.delete", { noteId: first.noteId });
    const again = await ok("session_write", { ...replace, mode: "append", text: "Again." });
    expect(again.noteId).not.toBe(first.noteId);
    expect((await recap(id)).text).toBe("Again.");
    const next = { ...replace, id: idOf(SESS.next), mode: "append" };
    expect(await refused("session_write", next)).toEqual([
      "invalid",
      `${SESS.next} hasn't been played yet`,
    ]);
  });

  test("FR-SESS-26 the 32 KiB cap: refused, nothing written, the editor closed again", async () => {
    const id = idOf(SESS.one);
    const before = await recap(id);
    const big = { id, part: "recap", mode: "append", text: "x".repeat(NOTE_BODY_MAX_BYTES) };
    expect(await refused("session_write", big)).toEqual(["invalid", "Note is full"]);
    expect(reaches.at(-1)).toBe("intent notes.close");
    expect(await recap(id)).toEqual(before);
    expect((await refused("session_write", { ...big, text: `${big.text}x` }))[0]).toBe("invalid");
    // JSON writes a line break as two bytes or more: a frame the server would close on isn't sent.
    const breaks = { ...big, text: `x${"\n".repeat(NOTE_BODY_MAX_BYTES - 1)}` };
    expect((await refused("session_write", breaks))[0]).toBe("invalid");
    expect(reaches).not.toContain("intent notes.push");
    expect(await recap(id)).toEqual(before);
  });

  test("FR-SESS-18 FR-SESS-26 the DM note: append, replace by version, a stale one → conflict", async () => {
    const id = idOf(SESS.next);
    const w = { id, part: "dmNote" };
    const r = await ok("session_write", { ...w, mode: "append", text: "And a dragon." });
    expect(r).toMatchObject({ part: "dmNote", version: 2 });
    const get = async () => (await ok("session_get", { id })).dmNote;
    expect(await get()).toEqual({ version: 2, text: `${SESS.note}\n\nAnd a dragon.` });
    expect(
      await refused("session_write", { ...w, mode: "replace", text: "x", version: 1 }),
    ).toEqual(["conflict", TEXT_CHANGED]);
    await ok("session_write", { ...w, mode: "replace", text: "No dragon.", version: 2 });
    let n = 0;
    onReach = (reach) => {
      if (reach !== "intent sessions.saveDmNote" || n++ > 0) return;
      run("sessions.saveDmNote", { id, version: 3, text: "The DM typed." });
    };
    await ok("session_write", { ...w, mode: "append", text: "Late." });
    expect(await get()).toEqual({ version: 5, text: "The DM typed.\n\nLate." });
  });
});

describe("FR-SESS-25 merge, delete, relink", () => {
  const list = () => ok("sessions_list");
  const looseDays = async () =>
    (await list()).daysWithoutSession.map((d: { day: string }) => d.day);

  test("FR-SESS-24 FR-SESS-25 a day in no session is listed, moved to a session and back", async () => {
    const [day] = await looseDays();
    expect((await list()).daysWithoutSession).toEqual([
      { day, lines: expect.any(Number), players: 0 },
    ]);
    const three = idOf(SESS.three);
    const moved = await ok("session_relink", { day, sessionId: three });
    expect(moved).toMatchObject({ moved: { day }, session: { id: three, linkedDays: [day] } });
    expect(await looseDays()).toEqual([]);
    const undone = await ok("session_relink", { day, sessionId: null });
    expect(undone).toMatchObject({ moved: { day }, session: null });
    expect(await looseDays()).toEqual([day]);
  });

  test("FR-SESS-25 loot and a fight move by ID and go back by date; upcoming, two things, none → refused", async () => {
    const [one, two, next] = [idOf(SESS.one), idOf(SESS.two), idOf(SESS.next)];
    const loot = db.select().from(lootEntry).where(eq(lootEntry.text, SESS.strongbox)).get()
      ?.id as string;
    const fight = db.select().from(encounter).get()?.id as string;
    const linked = () => [
      db.select().from(lootEntry).where(eq(lootEntry.id, loot)).get()?.sessionId,
      db.select().from(encounter).where(eq(encounter.id, fight)).get()?.sessionId,
    ];
    await ok("session_relink", { loot, sessionId: one });
    expect(reaches).toContain("intent sessions.relink");
    await ok("session_relink", { fight, sessionId: two });
    expect(linked()).toEqual([one, two]);
    await ok("session_relink", { loot, sessionId: null });
    await ok("session_relink", { fight, sessionId: null });
    expect(linked()).toEqual([null, null]);
    expect((await refused("session_relink", { loot, sessionId: next }))[0]).toBe("invalid");
    expect((await refused("session_relink", { loot: "nope", sessionId: one }))[0]).toBe(
      "not_found",
    );
    expect((await refused("session_relink", { loot, fight, sessionId: one }))[0]).toBe("invalid");
    expect((await refused("session_relink", { sessionId: one }))[0]).toBe("invalid");
    expect(reaches).toEqual([]);
  });

  test("FR-SESS-17 FR-SESS-25 a Session note becomes a recap and is taken off again", async () => {
    const three = idOf(SESS.three);
    const { noteId } = run("notes.create", { title: "The first job", category: "session" }) as {
      noteId: string;
    };
    const set = await ok("session_relink", { note: noteId, sessionId: three });
    expect(set.session).toMatchObject({ id: three, recapNoteId: noteId });
    expect((await ok("session_get", { id: three })).recap.text).toContain("The first job");
    const taken = await refused("session_relink", { note: noteId, sessionId: idOf(SESS.one) });
    expect(taken[0]).toBe("conflict");
    await ok("session_relink", { note: noteId, sessionId: null });
    expect(rowOf(SESS.three).recapNoteId).toBeNull();
    expect((await list()).notesWithoutSession.map((n: { id: string }) => n.id)).toEqual([noteId]);
    // Taken off already: nothing to do. No such note: said so.
    await ok("session_relink", { note: noteId, sessionId: null });
    expect(reaches.filter((r) => r === "intent sessions.setRecap")).toEqual([]);
    expect((await refused("session_relink", { note: "nope", sessionId: null }))[0]).toBe(
      "not_found",
    );
  });

  test("FR-SESS-11 FR-SESS-25 merge: the name must match; days and both recaps end up in the target", async () => {
    const [one, two, next] = [rowOf(SESS.one), idOf(SESS.two), idOf(SESS.next)];
    const merge = { id: one.id, name: SESS.one, intoId: two };
    const wrong = await refused("session_merge", { ...merge, name: SESS.two });
    expect(wrong).toEqual(["invalid", expect.stringContaining(`is "${SESS.one}"`)]);
    expect(reaches).not.toContain("intent sessions.merge");
    expect((await refused("session_merge", { ...merge, intoId: one.id }))[0]).toBe("invalid");
    expect((await refused("session_merge", { ...merge, intoId: next }))[0]).toBe("invalid");
    const r = await ok("session_merge", merge);
    expect(r).toMatchObject({
      merged: { id: one.id, name: SESS.one },
      session: { id: two, linkedDays: [one.date] },
    });
    const { text } = (await ok("session_get", { id: two })).recap;
    expect(text).toContain(SESS.oneRecap);
    expect(text).toContain(SESS.twoRecap);
    expect((await refused("session_get", { id: one.id }))[0]).toBe("not_found");
  });

  test("FR-SESS-12 FR-SESS-25 delete: the name must match; the recap stays, its day is set aside", async () => {
    const one = rowOf(SESS.one);
    const wrong = await refused("session_delete", { id: one.id, name: "Session one" });
    expect(wrong[0]).toBe("invalid");
    expect(rowOf(SESS.one).id).toBe(one.id);
    const r = await ok("session_delete", { id: one.id, name: SESS.one });
    expect(r.deleted).toEqual({ id: one.id, name: SESS.one });
    const after = await list();
    expect(after.sessions.map((s: { name: string }) => s.name)).not.toContain(SESS.one);
    expect(after.notesWithoutSession.map((n: { id: string }) => n.id)).toEqual([one.recapNoteId]);
    expect(await looseDays()).toContain(one.date);
  });
});

describe("FR-SESS-25 plan_check on session tools", () => {
  test("FR-SESS-25 merge, delete and relink follow the plan's earlier calls", async () => {
    const [one, two, three, next] = [SESS.one, SESS.two, SESS.three, SESS.next].map(idOf);
    const { noteId } = run("notes.create", { title: "The first job", category: "session" }) as {
      noteId: string;
    };
    const { noteId: npc } = run("notes.create", { title: "Someone", category: "npc" }) as {
      noteId: string;
    };
    const loot = db.select().from(lootEntry).where(eq(lootEntry.text, SESS.strongbox)).get()?.id;
    const date = (name: string) => rowOf(name).date;
    const [day] = (await ok("sessions_list")).daysWithoutSession.map((d: { day: string }) => d.day);
    const fight = db.select().from(encounter).get()?.id;
    const { id: planned } = run("cbt.createEncounter", {
      name: "Not yet",
      partyCharacterIds: null,
      entries: [],
    }) as { id: string };
    const before = eventCount();
    const good = await ok("plan_check", {
      calls: [
        { tool: "session_relink", input: { note: noteId, sessionId: three } },
        { tool: "session_relink", input: { loot, sessionId: one } },
        { tool: "session_relink", input: { day, sessionId: three } },
        { tool: "session_relink", input: { fight, sessionId: two } },
        { tool: "session_merge", input: { id: one, name: SESS.one, intoId: two } },
        { tool: "session_delete", input: { id: two, name: SESS.two } },
        { tool: "session_save", input: { name: SESS.two, date: date(SESS.two) } },
        { tool: "session_relink", input: { note: noteId, sessionId: null } },
      ],
    });
    expect(good.issues).toEqual([]);
    expect(good.would).toEqual([
      `session_relink: note "The first job" → ${SESS.three}`,
      `session_relink: loot "${SESS.strongbox}" → ${SESS.one}`,
      `session_relink: day ${day} → ${SESS.three}`,
      `session_relink: fight "${SESS.fight}" → ${SESS.two}`,
      `session_merge: ${SESS.one} (${date(SESS.one)}) into ${SESS.two} (${date(SESS.two)})`,
      `session_delete: ${SESS.two} (${date(SESS.two)}), its DM note is lost`,
      `session_save: new session "${SESS.two}" on ${date(SESS.two)}`,
      `session_relink: note "The first job" → no session`,
    ]);
    const bad = await ok("plan_check", {
      calls: [
        { tool: "session_merge", input: { id: one, name: "x", intoId: next } },
        { tool: "session_merge", input: { id: two, name: SESS.two, intoId: two } },
        { tool: "session_relink", input: { note: noteId, sessionId: two } },
        { tool: "session_relink", input: { note: npc, sessionId: three } },
        { tool: "session_relink", input: { loot, sessionId: next } },
        { tool: "session_relink", input: { day: date(SESS.two), sessionId: three } },
        { tool: "session_delete", input: { id: three, name: SESS.three } },
        { tool: "session_relink", input: { day, sessionId: three } },
        { tool: "session_relink", input: { note: rowOf(SESS.one).recapNoteId, sessionId: two } },
        { tool: "session_relink", input: { fight: planned, sessionId: two } },
        // Undoing is always allowed.
        { tool: "session_relink", input: { fight: planned, sessionId: null } },
        { tool: "session_delete", input: { id: two, name: "x" } },
      ],
    });
    expect(bad.issues.map((i: { call: number; path: string[] }) => [i.call, i.path[1]])).toEqual([
      [0, "name"],
      [0, "intoId"],
      [1, "intoId"],
      [2, "sessionId"],
      [3, "note"],
      [4, "sessionId"],
      [5, "day"],
      [7, "sessionId"],
      [8, "sessionId"],
      [8, "note"],
      [9, "fight"],
      [11, "name"],
    ]);
    expect(eventCount()).toBe(before);
  });

  test("FR-SESS-25 FR-SESS-26 follows the plan's own changes and writes nothing", async () => {
    const [one, two, next] = [idOf(SESS.one), idOf(SESS.two), idOf(SESS.next)];
    const before = eventCount();
    const good = await ok("plan_check", {
      calls: [
        { tool: "session_save", input: { id: one, name: "The cellar", date: "2020-01-02" } },
        { tool: "session_save", input: { name: SESS.one, date: rowOf(SESS.one).date } },
        { tool: "session_write", input: { id: one, part: "recap", mode: "append", text: "Hi" } },
        { tool: "session_write", input: { id: next, part: "dmNote", mode: "append", text: "Hi" } },
        { tool: "session_get", input: { id: one } },
      ],
    });
    expect(good.issues).toEqual([]);
    expect(good.would).toEqual([
      `session_save: ${SESS.one}: renamed "The cellar", ${rowOf(SESS.one).date} → 2020-01-02`,
      `session_save: new session "${SESS.one}" on ${rowOf(SESS.one).date}`,
      "session_write: append 2 characters, The cellar's recap (players see it)",
      `session_write: append 2 characters, ${SESS.next}'s DM note`,
      "session_get: read only",
    ]);
    const append = { id: next, part: "recap", mode: "append", text: "Hi" };
    const bad = await ok("plan_check", {
      calls: [
        { tool: "session_save", input: { id: "nope", name: "X" } },
        { tool: "session_save", input: { name: "session 2", date: rowOf(SESS.one).date } },
        { tool: "session_write", input: append },
        { tool: "session_write", input: { ...append, id: two } },
        {
          tool: "session_write",
          input: { ...append, id: two, mode: "replace", version: 1 },
        },
        { tool: "session_write", input: { ...append, id: two, text: " " } },
        { tool: "session_write", input: { ...append, id: "nope" } },
      ],
    });
    expect(bad.issues.map((i: { call: number; path: string[] }) => [i.call, i.path[1]])).toEqual([
      [0, "id"],
      [1, "date"],
      [1, "name"],
      [2, "part"],
      [4, "version"],
      [5, "text"],
      [6, "id"],
    ]);
    expect(eventCount()).toBe(before);
  });
});
