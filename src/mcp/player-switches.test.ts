// map-variants §13 Integration (MCP), FR-MVAR-43, -44 (player switches): a real in-process server
// (port 0) on the `map-variants` bundle, a harness-written server.lock, the MCP server on the SDK
// in-memory transport, live player sockets (a switched-off category leaves them).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBundle } from "@fixtures/index";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import { player, scene, token } from "@server/db/schema";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { TOKEN_TYPE } from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import { Caller } from "./client";
import { createMcpServer } from "./server";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
const log = { info: () => {}, warn: () => {}, error: () => {} };
const players: TestClient[] = [];
let harbourId = "";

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

beforeAll(async () => {
  const loaded = await loadBundle("map-variants", { dmSecret: TEST_SECRET, testMode: true });
  bundleDir = loaded.dir;
  db = openFileDb(loaded.config.dbPath);
  harbourId = db
    .select()
    .from(scene)
    .all()
    .find((s) => s.name === "Harbour")?.id as string;
  const tokens = db.select().from(player).all();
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
  for (const p of tokens) players.push(await h.live({ role: "player", token: p.linkToken }));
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

const harbour = () => db.select().from(scene).where(eq(scene.id, harbourId)).get();
const held = (c: TestClient) => Object.keys(c.store.records[TOKEN_TYPE] ?? {});

async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(10);
  }
}

describe("player switches MCP tool on a real server", () => {
  test("FR-MVAR-43 scene_player_switches: Tokens off → summary, both players lose their tokens; on → back; no switch → invalid; unknown scene → not_found", async () => {
    for (const p of players) await until(() => held(p).length > 0);
    const off = await m.call("scene_player_switches", { sceneId: harbourId, tokens: false });
    expect(off.isError).toBe(false);
    expect(m.reaches).toEqual(["ws", "intent map.setPlayerSwitches"]);
    expect(off.json.scene).toMatchObject({
      id: harbourId,
      players: { fog: true, tokens: false, props: true, structure: true },
    });
    expect(harbour()?.playersTokens).toBe(false);
    for (const t of db.select().from(token).where(eq(token.sceneId, harbourId)).all()) {
      expect(t.playersOff).toBe(true);
    }
    for (const p of players) await until(() => held(p).length === 0);
    const on = await m.call("scene_player_switches", { sceneId: harbourId, tokens: true });
    expect(on.json.scene.players.tokens).toBe(true);
    for (const p of players) await until(() => held(p).length > 0);

    const none = await m.call("scene_player_switches", { sceneId: harbourId });
    expect([none.isError, none.json.code]).toEqual([true, "invalid"]);
    const unknown = await m.call("scene_player_switches", { sceneId: "nope", fog: false });
    expect([unknown.isError, unknown.json.code]).toEqual([true, "not_found"]);
  });

  test("FR-MVAR-44 plan_check: switches on a known scene pass with a summary; an unknown scene and no switch fail; nothing written", async () => {
    const ok = await m.call("plan_check", {
      calls: [
        { tool: "scene_player_switches", input: { sceneId: harbourId, fog: false, props: false } },
      ],
    });
    expect(ok.json).toMatchObject({ ok: true, issues: [] });
    expect(ok.json.would).toEqual(["scene_player_switches: Harbour → fog off, props off"]);
    const bad = await m.call("plan_check", {
      calls: [
        { tool: "scene_player_switches", input: { sceneId: "nope", fog: false } },
        { tool: "scene_player_switches", input: { sceneId: harbourId } },
      ],
    });
    expect(bad.json.ok).toBe(false);
    expect(bad.json.issues.map((i: { call: number }) => i.call)).toEqual([0, 1]);
    expect(harbour()).toMatchObject({ playersFog: true, playersProps: true });
  });
});
