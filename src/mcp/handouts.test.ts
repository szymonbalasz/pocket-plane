// AGENT §13 slice 8 (handouts), FR-AGENT-50 – -54: a real in-process server (port 0) on the
// `party-s5` bundle, a harness-written server.lock, the MCP server on the SDK in-memory transport,
// live player sockets (who a handout isn't shared with never gets anything of it).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBundle } from "@fixtures/index";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import { campaign, eventLog, handout, handoutPresent, player } from "@server/db/schema";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import {
  HANDOUT_BODY_TYPE,
  HANDOUT_LIMIT_MESSAGE,
  HANDOUT_MAX,
  HANDOUT_TYPE,
} from "@shared/party-board/schemas";
import { and, eq } from "drizzle-orm";
import { Caller } from "./client";
import { createMcpServer } from "./server";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
const log = { info: () => {}, warn: () => {}, error: () => {} };
/** `Player 1`, `Player 2` of the active campaign. */
const ids: string[] = [];
const players: TestClient[] = [];
let campaignId = "";
let foreignPlayerId = "";
const NOBODY = { mode: "none", playerIds: [] };

interface Result {
  isError: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: tool results are JSON read field by field in tests
  json: any;
}

async function mcp() {
  const reaches: string[] = [];
  const caller = new Caller({
    dataDir: lockDir,
    profile: "verify",
    dmSecret: TEST_SECRET,
    log,
    trace: (r) => reaches.push(r),
  });
  const server = createMcpServer({ caller, log, dmSecret: TEST_SECRET });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    reaches,
    async call(name: string, args: Record<string, unknown> = {}): Promise<Result> {
      reaches.length = 0;
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content as { text: string }[]).map((c) => c.text).join("");
      return { isError: r.isError === true, json: JSON.parse(text) };
    },
    close: () => client.close(),
  };
}

let m: Awaited<ReturnType<typeof mcp>>;

const rowOf = (title: string) => {
  const row = db
    .select()
    .from(handout)
    .where(and(eq(handout.campaignId, campaignId), eq(handout.title, title)))
    .get();
  if (!row) throw new Error(`no handout ${title}`);
  return row;
};
const eventCount = () => db.select().from(eventLog).all().length;
const only = (playerId: string | undefined) => ({ mode: "players", playerIds: [playerId] });
const plan = async (...calls: { tool: string; input: unknown }[]) =>
  (await m.call("plan_check", { calls })).json;
/** Every handout id a player's socket can load now. */
async function loadable(c: TestClient, type: string, want?: string[]): Promise<string[]> {
  const intentId = c.load(type, want);
  for (;;) {
    const f = await c.next("ack");
    if (f.intentId !== intentId) continue;
    const { records } = f.result as { records: Record<string, { id: string }[]> };
    return (records[type] ?? []).map((r) => r.id);
  }
}

beforeAll(async () => {
  const loaded = await loadBundle("party-s5", { dmSecret: TEST_SECRET, testMode: true });
  bundleDir = loaded.dir;
  db = openFileDb(loaded.config.dbPath);
  campaignId = db.select().from(campaign).where(eq(campaign.active, true)).get()?.id as string;
  const all = db.select().from(player).all();
  const mine = all
    .filter((p) => p.campaignId === campaignId)
    .sort((a, b) => a.name.localeCompare(b.name));
  foreignPlayerId = all.find((p) => p.campaignId !== campaignId)?.id as string;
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
  // Live for the whole file: the leak scans read every frame they get.
  for (const p of mine.slice(0, 2)) {
    ids.push(p.id);
    players.push(await h.live({ role: "player", token: p.linkToken }));
  }
  m = await mcp();
});

afterAll(async () => {
  await m.close();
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

describe("handout MCP tools on a real server", () => {
  test("FR-AGENT-50 handouts_list: this campaign's, newest first, no text; q filters by title", async () => {
    const r = await m.call("handouts_list");
    expect(r.isError).toBe(false);
    expect(m.reaches).toEqual(["ws", "intent sync.load"]);
    const stored = db.select().from(handout).where(eq(handout.campaignId, campaignId)).all();
    expect(r.json.handouts.map((x: { id: string }) => x.id)).toEqual(
      stored.sort((a, b) => b.seq - a.seq).map((x) => x.id),
    );
    expect(r.json.nextCursor).toBeNull();
    const letter = r.json.handouts.find((x: { title: string }) => x.title === "Mayor's Letter");
    expect(Object.keys(letter).sort()).toEqual([
      "createdAt",
      "id",
      "imageAssetIds",
      "rev",
      "sharedAt",
      "sharedWith",
      "title",
      "updatedAt",
    ]);
    expect(letter.sharedWith).toEqual({ mode: "all", playerIds: [] });
    const found = await m.call("handouts_list", { q: "ransom" });
    expect(found.json.handouts.map((x: { title: string }) => x.title)).toEqual(["Ransom Note"]);
  });

  test("FR-AGENT-51 handout_get: the header plus its text; unknown and another campaign's → not_found", async () => {
    const row = rowOf("Mayor's Letter");
    const r = await m.call("handout_get", { handoutId: row.id });
    expect(m.reaches).toEqual(["ws", "intent sync.load", "intent sync.load"]);
    expect(r.json.handout).toMatchObject({ id: row.id, title: row.title, body: row.body });
    const foreign = db
      .select()
      .from(handout)
      .all()
      .find((x) => x.campaignId !== campaignId);
    expect(foreign).toBeDefined();
    for (const handoutId of ["nope", foreign?.id]) {
      const bad = await m.call("handout_get", { handoutId });
      expect(bad.isError).toBe(true);
      expect(bad.json.code).toBe("not_found");
      expect(bad.json.message).toContain("handouts_list");
    }
  });

  test("FR-AGENT-52 handout_create: unshared, an item's attached image works; nothing of it reaches a player", async () => {
    const [image] = rowOf("Ransom Note").imageAssetIds;
    const r = await m.call("handout_create", {
      title: "  MCP-NOTE  ",
      body: "MCP-SECRET-1\r\nMeet her at the shrine.\n— E.",
      imageAssetIds: [image],
    });
    expect(r.isError).toBe(false);
    expect(m.reaches.slice(0, 2)).toEqual(["ws", "intent party.createHandout"]);
    expect(r.json.handout).toMatchObject({
      title: "MCP-NOTE",
      body: "MCP-SECRET-1\nMeet her at the shrine.\n— E.",
      imageAssetIds: [image],
      sharedWith: NOBODY,
      sharedAt: null,
      rev: 1,
    });
    const { id } = r.json.handout;
    for (const p of players) {
      expect(await loadable(p, HANDOUT_TYPE)).not.toContain(id);
      expect(await loadable(p, HANDOUT_BODY_TYPE, [id])).toEqual([]);
      for (const s of ["MCP-NOTE", "MCP-SECRET-1", image as string]) {
        expect(p.raw()).not.toContain(s);
      }
    }
    // Only a title is needed.
    const bare = await m.call("handout_create", { title: "Bare" });
    expect(bare.json.handout).toMatchObject({ body: "", imageAssetIds: [] });
  });

  test("FR-AGENT-52 handout_create: bad input isn't sent; an unknown image → the server's not_found, nothing made", async () => {
    const before = eventCount();
    for (const args of [
      { title: " " },
      { title: "x".repeat(81) },
      { title: "x", body: "x".repeat(10_001) },
      { title: "x", sharedWith: NOBODY },
    ]) {
      const bad = await m.call("handout_create", args);
      expect(bad.json.code).toBe("invalid");
      expect(m.reaches).toEqual([]);
    }
    const image = await m.call("handout_create", {
      title: "x",
      imageAssetIds: ["AAAAAAAAAAAAAAAAAAAAAA"],
    });
    expect(image.json).toMatchObject({ code: "not_found", message: "Asset not found" });
    expect(eventCount()).toBe(before);
  });

  test("FR-AGENT-53 handout_edit: only what is given changes; the same values write nothing; nothing given → invalid", async () => {
    const was = rowOf("MCP-NOTE");
    const renamed = await m.call("handout_edit", { handoutId: was.id, title: "MCP-LETTER" });
    expect(m.reaches).toContain("intent party.updateHandout");
    expect(renamed.json.handout).toMatchObject({
      title: "MCP-LETTER",
      body: was.body,
      imageAssetIds: was.imageAssetIds,
      sharedWith: NOBODY,
      rev: 2,
    });
    const text = await m.call("handout_edit", { handoutId: was.id, body: "MCP-SECRET-2" });
    expect(text.json.handout).toMatchObject({
      title: "MCP-LETTER",
      body: "MCP-SECRET-2",
      imageAssetIds: was.imageAssetIds,
    });
    const cleared = await m.call("handout_edit", { handoutId: was.id, imageAssetIds: [] });
    expect(cleared.json.handout).toMatchObject({ body: "MCP-SECRET-2", imageAssetIds: [] });
    const before = eventCount();
    const same = await m.call("handout_edit", { handoutId: was.id, title: "MCP-LETTER" });
    expect(same.isError).toBe(false);
    expect(eventCount()).toBe(before);

    const empty = await m.call("handout_edit", { handoutId: was.id });
    expect(empty.json.code).toBe("invalid");
    expect(m.reaches).toEqual([]);
    expect((await m.call("handout_edit", { handoutId: "nope", title: "x" })).json.code).toBe(
      "not_found",
    );
    expect(m.reaches).not.toContain("intent party.updateHandout");
  });

  test("FR-AGENT-54 handout_share: one player gets it, the other nothing; then unshared; no screen is opened", async () => {
    const { id } = rowOf("MCP-LETTER");
    const presents = db.select().from(handoutPresent).all().length;
    const r = await m.call("handout_share", { handoutId: id, sharedWith: only(ids[0]) });
    expect(r.isError).toBe(false);
    expect(m.reaches.slice(0, 2)).toEqual(["ws", "intent party.shareHandout"]);
    expect(r.json.handout).toMatchObject({ id, sharedWith: only(ids[0]) });
    expect(r.json.handout.sharedAt).not.toBeNull();

    const [first, second] = players as [TestClient, TestClient];
    expect(await loadable(first, HANDOUT_BODY_TYPE, [id])).toEqual([id]);
    expect(first.raw()).toContain("MCP-SECRET-2");
    expect(await loadable(second, HANDOUT_TYPE)).not.toContain(id);
    expect(await loadable(second, HANDOUT_BODY_TYPE, [id])).toEqual([]);
    for (const s of [id, "MCP-LETTER", "MCP-SECRET-2"]) {
      // Its own load request isn't in what it received.
      expect(second.raw()).not.toContain(s);
    }
    expect(db.select().from(handoutPresent).all()).toHaveLength(presents);

    const off = await m.call("handout_share", { handoutId: id, sharedWith: NOBODY });
    expect(off.json.handout.sharedWith).toEqual(NOBODY);
    expect(await loadable(first, HANDOUT_TYPE)).not.toContain(id);
  });

  test("FR-AGENT-54 handout_share: another campaign's player → not_found; a present key or a list that doesn't fit the mode → invalid", async () => {
    const { id } = rowOf("MCP-LETTER");
    const foreign = await m.call("handout_share", {
      handoutId: id,
      sharedWith: only(foreignPlayerId),
    });
    expect(foreign.json).toMatchObject({ code: "not_found", message: "Player not found" });
    for (const args of [
      { sharedWith: { mode: "all", playerIds: [] }, present: true },
      { sharedWith: { mode: "players", playerIds: [] } },
      { sharedWith: { mode: "all", playerIds: [ids[0]] } },
    ]) {
      expect((await m.call("handout_share", { handoutId: id, ...args })).json.code).toBe("invalid");
      expect(m.reaches).toEqual([]);
    }
    expect(rowOf("MCP-LETTER").sharedWith).toEqual({ mode: "none", playerIds: [] });
  });

  test("FR-AGENT-19 plan_check: what each call would do, following earlier shares; writes nothing", async () => {
    const { id } = rowOf("MCP-LETTER");
    const before = eventCount();
    const r = await plan(
      { tool: "handout_create", input: { title: "New one", body: "abc" } },
      { tool: "handout_create", input: { title: "New one" } },
      { tool: "handout_edit", input: { handoutId: id, title: "Quiet" } },
      { tool: "handout_share", input: { handoutId: id, sharedWith: only(ids[0]) } },
      { tool: "handout_edit", input: { handoutId: id, body: "abcd", imageAssetIds: [] } },
      {
        tool: "handout_share",
        input: { handoutId: id, sharedWith: { mode: "all", playerIds: [] } },
      },
    );
    expect(r).toEqual({
      ok: true,
      issues: [],
      would: [
        'handout_create: "New one", 3 characters, 0 images, unshared',
        'handout_create: "New one", 0 characters, 0 images, unshared (there is already a handout with this title)',
        'handout_edit: "MCP-LETTER": title "Quiet"',
        'handout_share: "MCP-LETTER": nobody → Player 1',
        'handout_edit: "MCP-LETTER": text (4 characters), images (0), players see it at once',
        'handout_share: "MCP-LETTER": Player 1 → everyone',
      ],
    });
    expect(eventCount()).toBe(before);
  });

  test("FR-AGENT-19 plan_check: unknown handouts and players, and the 200 cap with planned ones", async () => {
    const { id } = rowOf("MCP-LETTER");
    const bad = await plan(
      { tool: "handout_edit", input: { handoutId: "nope", title: "x" } },
      { tool: "handout_share", input: { handoutId: "nope", sharedWith: only("nobody") } },
      { tool: "handout_share", input: { handoutId: id, sharedWith: only(foreignPlayerId) } },
    );
    expect(bad.ok).toBe(false);
    expect(bad.issues.map((i: { call: number; path: unknown[] }) => [i.call, i.path])).toEqual([
      [0, ["input", "handoutId"]],
      [1, ["input", "handoutId"]],
      [1, ["input", "sharedWith", "playerIds", 0]],
      [2, ["input", "sharedWith", "playerIds", 0]],
    ]);
    const has = db.select().from(handout).where(eq(handout.campaignId, campaignId)).all().length;
    const template = rowOf("Bare");
    const spare = HANDOUT_MAX - has - 1;
    db.insert(handout)
      .values(
        Array.from({ length: spare }, (_, i) => ({ ...template, id: `cap-${i}`, seq: 10_000 + i })),
      )
      .run();
    const full = await plan(
      { tool: "handout_create", input: { title: "Last" } },
      { tool: "handout_create", input: { title: "One too many" } },
    );
    expect(full.issues).toEqual([{ call: 1, path: ["input"], message: HANDOUT_LIMIT_MESSAGE }]);
    // 50 a page, newest first.
    const first = await m.call("handouts_list");
    expect(first.json.handouts).toHaveLength(50);
    expect(first.json.handouts[0].id).toBe(`cap-${spare - 1}`);
    const next = await m.call("handouts_list", { cursor: first.json.nextCursor });
    expect(next.json.handouts[0].id).toBe(`cap-${spare - 51}`);
  });
});
