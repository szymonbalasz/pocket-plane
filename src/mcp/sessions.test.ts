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
import { eventLog, note, player, session } from "@server/db/schema";
import { Peer } from "@server/features/linked-notes/testing";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { NOTE_BODY_MAX_BYTES } from "@shared/linked-notes/schemas";
import { eq } from "drizzle-orm";
import { Caller } from "./client";
import { createMcpServer } from "./server";
import { APPEND_RETRIES, STILL_TYPING, TEXT_CHANGED } from "./tools/sessions";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
let client: Client;
let players: TestClient[];
/** What the last call reached, and a hook run just before each is sent. */
let reaches: string[];
let onReach: (reach: string) => void;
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
  const caller = new Caller({
    dataDir: lockDir,
    profile: "verify",
    dmSecret: TEST_SECRET,
    log,
    trace: (r) => {
      reaches.push(r);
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

  test("FR-SESS-08 an upcoming session and a DM note made by the tools reach no player", async () => {
    const id = (await ok("session_save", { name: "SECRET-PLAN", date: "2098-05-01" })).session.id;
    await ok("session_write", { id, part: "dmNote", mode: "append", text: "SECRET-TEXT" });
    await ok("session_get", { id });
    for (const p of players) {
      p.load("session");
      await Bun.sleep(50);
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

describe("FR-SESS-25 plan_check on session tools", () => {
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
