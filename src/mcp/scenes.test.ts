// map-variants §13 Integration (MCP), FR-MVAR-40–42, -44: a real in-process server (port 0) on the
// `map-variants` bundle, a harness-written server.lock, the MCP server on the SDK in-memory
// transport, live player sockets (players never get the list).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBundle } from "@fixtures/index";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import { asset, player, scene } from "@server/db/schema";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { Caller } from "./client";
import { createMcpServer } from "./server";

let h: TestServer;
let db: Db;
let bundleDir: string;
let lockDir: string;
const log = { info: () => {}, warn: () => {}, error: () => {} };
const players: TestClient[] = [];
let harbourId = "";
let maps: Record<string, string> = {};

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
  maps = Object.fromEntries(
    db
      .select({ name: asset.name, id: asset.id })
      .from(asset)
      .all()
      .map((x) => [x.name, x.id]),
  );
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

describe("map-variants MCP tools on a real server", () => {
  test("FR-MVAR-40 scenes_list: scene summaries with variants and player switches", async () => {
    const r = await m.call("scenes_list");
    expect(r.isError).toBe(false);
    expect(m.reaches).toEqual(["ws"]);
    expect(r.json.nextCursor).toBeNull();
    expect(r.json.scenes).toHaveLength(db.select().from(scene).all().length);
    const harbour = r.json.scenes.find((s: { id: string }) => s.id === harbourId);
    expect(harbour).toEqual({
      id: harbourId,
      name: "Harbour",
      active: true,
      mapLocked: false,
      mapAssetId: maps["harbour-day"],
      variants: [
        { id: expect.any(String), name: "Day", assetId: maps["harbour-day"] },
        { id: expect.any(String), name: "Night", assetId: maps["harbour-night"] },
        { id: expect.any(String), name: "Roofs off", assetId: maps["harbour-roofs"] },
      ],
      shownVariantId: harbour.variants[0].id,
      players: { fog: true, tokens: true, props: true, structure: true },
    });
    expect((await m.call("scenes_list", { q: "zzz" })).json.scenes).toEqual([]);
  });

  test("FR-MVAR-42 scene_show_variant by name (case-insensitive) and by id; unknown name → not_found naming the variants; both / neither → invalid", async () => {
    const byName = await m.call("scene_show_variant", { sceneId: harbourId, name: "night" });
    expect(byName.isError).toBe(false);
    expect(m.reaches).toEqual(["ws", "intent map.showVariant"]);
    const night = byName.json.scene.variants[1];
    expect(byName.json.scene).toMatchObject({
      shownVariantId: night.id,
      mapAssetId: maps["harbour-night"],
    });
    const day = byName.json.scene.variants[0];
    const byId = await m.call("scene_show_variant", { sceneId: harbourId, variantId: day.id });
    expect(byId.json.scene.shownVariantId).toBe(day.id);

    const unknown = await m.call("scene_show_variant", { sceneId: harbourId, name: "Dusk" });
    expect(unknown.isError).toBe(true);
    expect(unknown.json.code).toBe("not_found");
    expect(unknown.json.message).toContain('"Day", "Night", "Roofs off"');
    expect(m.reaches).toEqual(["ws"]);
    for (const args of [
      { sceneId: harbourId },
      { sceneId: harbourId, name: "Day", variantId: day.id },
    ]) {
      const bad = await m.call("scene_show_variant", args);
      expect([bad.isError, bad.json.code]).toEqual([true, "invalid"]);
    }
    const noScene = await m.call("scene_show_variant", { sceneId: "nope", name: "Day" });
    expect([noScene.isError, noScene.json.code]).toEqual([true, "not_found"]);
  });

  test("FR-MVAR-41 scene_variants_put round trip: rename and reorder keep ids, a new one gets an id; remove shown → conflict", async () => {
    const before = (await m.call("scenes_list")).json.scenes.find(
      (s: { id: string }) => s.id === harbourId,
    );
    const [day, night, roofs] = before.variants;
    const r = await m.call("scene_variants_put", {
      sceneId: harbourId,
      variants: [
        { id: day.id, name: "Day", assetId: day.assetId },
        { id: roofs.id, name: "Roofs off", assetId: roofs.assetId },
        { id: night.id, name: "Dusk", assetId: night.assetId },
        { name: "Night 2", assetId: night.assetId },
      ],
    });
    expect(r.isError).toBe(false);
    expect(m.reaches).toEqual(["ws", "intent map.putVariants"]);
    expect(r.json.scene.variants.map((v: { name: string }) => v.name)).toEqual([
      "Day",
      "Roofs off",
      "Dusk",
      "Night 2",
    ]);
    expect(r.json.scene.variants[2].id).toBe(night.id);
    expect(r.json.scene.shownVariantId).toBe(day.id);

    const refused = await m.call("scene_variants_put", {
      sceneId: harbourId,
      variants: [{ id: night.id, name: "Dusk", assetId: night.assetId }],
    });
    expect([refused.isError, refused.json.code]).toEqual([true, "conflict"]);
    // FR-MVAR-06: players never get the list or a variant's name.
    for (const p of players) {
      expect(p.raw()).not.toContain("Dusk");
      expect(p.raw()).not.toContain("Night 2");
    }
  });

  test("FR-MVAR-44 plan_check: put then show a planned name passes; unknown scene, unknown id and an unplanned name fail; nothing written", async () => {
    const before = db
      .select()
      .from(scene)
      .all()
      .find((s) => s.id === harbourId);
    const vs = before?.mapVariants ?? [];
    const ok = await m.call("plan_check", {
      calls: [
        { tool: "scenes_list", input: {} },
        {
          tool: "scene_variants_put",
          input: {
            sceneId: harbourId,
            variants: [
              ...vs.map((v) => ({ id: v.id, name: v.name, assetId: v.assetId })),
              { name: "Storm", assetId: maps["harbour-night"] },
            ],
          },
        },
        { tool: "scene_show_variant", input: { sceneId: harbourId, name: "storm" } },
      ],
    });
    expect(ok.json).toMatchObject({ ok: true, issues: [] });
    expect(ok.json.would).toHaveLength(3);
    // The skill's flow: show another first, then remove the formerly shown one; twice in a row.
    const shown = before?.shownVariantId;
    const rest = vs.filter((v) => v.id !== shown).map((v) => ({ ...v }));
    const other = rest[0] as { id: string; name: string; assetId: string };
    const swap = await m.call("plan_check", {
      calls: [
        { tool: "scene_show_variant", input: { sceneId: harbourId, variantId: other.id } },
        { tool: "scene_variants_put", input: { sceneId: harbourId, variants: rest } },
        { tool: "scene_variants_put", input: { sceneId: harbourId, variants: rest } },
        { tool: "scene_variants_put", input: { sceneId: harbourId, variants: rest.slice(1) } },
      ],
    });
    expect(swap.json.issues).toEqual([
      { call: 3, path: ["input", "variants"], message: expect.stringContaining("show another") },
    ]);
    expect(swap.json.would[2]).toBe(
      `scene_variants_put: Harbour → ${rest.length} variant(s): ${rest.map((v) => v.name).join(", ")}`,
    );
    const bad = await m.call("plan_check", {
      calls: [
        { tool: "scene_show_variant", input: { sceneId: "nope", name: "Day" } },
        { tool: "scene_show_variant", input: { sceneId: harbourId, variantId: "nope" } },
        { tool: "scene_show_variant", input: { sceneId: harbourId, name: "Storm" } },
        {
          tool: "scene_variants_put",
          input: { sceneId: harbourId, variants: [{ id: "nope", name: "X", assetId: "a" }] },
        },
      ],
    });
    expect(bad.json.ok).toBe(false);
    expect(bad.json.issues.map((i: { call: number; path: unknown[] }) => [i.call, i.path])).toEqual(
      [
        [0, ["input", "sceneId"]],
        [1, ["input", "variantId"]],
        [2, ["input", "name"]],
        [3, ["input", "variants", 0, "id"]],
        [3, ["input", "variants"]],
      ],
    );
    expect(
      db
        .select()
        .from(scene)
        .all()
        .find((s) => s.id === harbourId)?.mapVariants,
    ).toEqual(vs);
  });
});
