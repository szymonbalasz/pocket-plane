// Map variants (MVAR §6.1, §13): `map.putVariants` / `map.showVariant` in-process on the scenes
// seed, then the `map-variants` bundle over real sockets for the player wire (FR-MVAR-06).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import { ASSET_MANAGE_INTENTS } from "@shared/assets-pipeline/manage";
import { SceneUpdated } from "@shared/events/scenes-map";
import {
  MAP_INTENTS as I,
  type PlayerSceneRecord,
  SCENE_TYPE,
  type SceneRecord,
} from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import { realContext } from "../../commands/context";
import { closeDb, type Db, openFileDb } from "../../db/client";
import { asset, player, scene } from "../../db/schema";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { leakScan } from "../../ws/testing/convergence";
import { backfillAssetTags } from "../assets-pipeline/backfill";
import { assetUses } from "../assets-pipeline/manage";
import { MAP_REST as R } from "../scenes-map/commands";
import { toSceneRecord } from "../scenes-map/rows";
import { addAsset, scenesSetup } from "../scenes-map/testing";

function setup() {
  const t = scenesSetup();
  addAsset(t.s, "map-night", t.h.campaignId, { w: 1400, h: 980 });
  addAsset(t.s, "map-roofs", t.h.campaignId, { w: 1400, h: 980 });
  addAsset(t.s, "map-big", t.h.campaignId, { w: 2800, h: 1960 });
  const sc = t.run<SceneRecord>(R.createScene, { name: "Harbour", mapAssetId: "map-battle" });
  const read = (): SceneRecord =>
    toSceneRecord(
      t.s.db.select().from(scene).where(eq(scene.id, sc.id)).get() as typeof scene.$inferSelect,
    );
  const put = (variants: { id?: string; name: string; assetId: string }[], actor = t.h.dm) =>
    t.run(I.putVariants, { sceneId: sc.id, variants }, actor);
  const show = (variantId: string, actor = t.h.dm) =>
    t.run(I.showVariant, { sceneId: sc.id, variantId }, actor);
  const idOf = (name: string) => read().mapVariants.find((v) => v.name === name)?.id as string;
  const lastSceneEvents = () => t.events.filter((e) => e.event.type === SceneUpdated.type);
  return { ...t, sc, read, put, show, idOf, lastSceneEvents };
}

describe("FR-MVAR map variants (server)", () => {
  test("FR-MVAR-02 invariant: a non-empty list always has a shown variant whose asset is the scene's map; empty → null, map kept", () => {
    const t = setup();
    const holds = () => {
      const s = t.read();
      if (s.mapVariants.length === 0) return expect(s.shownVariantId).toBeNull();
      const shown = s.mapVariants.find((v) => v.id === s.shownVariantId);
      expect(shown?.assetId).toBe(s.mapAssetId);
    };
    holds();
    t.put([{ name: "Night", assetId: "map-night" }]);
    holds();
    t.show(t.idOf("Night"));
    holds();
    t.run(I.setSceneMap, { sceneId: t.sc.id, mapAssetId: "map-roofs" });
    holds();
    expect(t.read().mapVariants.find((v) => v.name === "Night")?.assetId).toBe("map-roofs");
    const night = t.idOf("Night");
    t.put([
      { id: night, name: "Night", assetId: "map-big" },
      { id: t.idOf("Map"), name: "Map", assetId: "map-battle" },
    ]);
    holds();
    expect([t.read().mapWidth, t.read().mapHeight]).toEqual([2800, 1960]);
    t.put([]);
    holds();
    expect(t.read().mapAssetId).toBe("map-big");
  });

  test("FR-MVAR-03 first save prepends the current map as the shown variant; ids kept; whole replace", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    const s1 = t.read();
    expect(s1.mapVariants.map((v) => [v.name, v.assetId])).toEqual([
      ["Map", "map-battle"],
      ["Night", "map-night"],
    ]);
    expect(s1.shownVariantId).toBe(t.idOf("Map"));
    expect(s1.mapAssetId).toBe("map-battle");
    // Rename + reorder + add, ids kept.
    const night = t.idOf("Night");
    const day = t.idOf("Map");
    t.put([
      { id: night, name: "Night", assetId: "map-night" },
      { id: day, name: "Day", assetId: "map-battle" },
      { name: "Roofs off", assetId: "map-roofs" },
    ]);
    const s2 = t.read();
    expect(s2.mapVariants.map((v) => v.name)).toEqual(["Night", "Day", "Roofs off"]);
    expect(t.idOf("Night")).toBe(night);
    expect(t.idOf("Day")).toBe(day);
    expect(s2.shownVariantId).toBe(day);
  });

  test("FR-MVAR-03 a first list already holding the current map: no extra variant; a taken name 'Map' is made unique", () => {
    const t = setup();
    t.put([
      { name: "Night", assetId: "map-night" },
      { name: "Day", assetId: "map-battle" },
    ]);
    expect(t.read().mapVariants.map((v) => v.name)).toEqual(["Night", "Day"]);
    expect(t.read().shownVariantId).toBe(t.idOf("Day"));
    expect(t.read().mapAssetId).toBe("map-battle");

    const u = setup();
    u.put([{ name: "map", assetId: "map-night" }]);
    expect(u.read().mapVariants.map((v) => v.name)).toEqual(["Map 2", "map"]);
  });

  test("FR-MVAR-03 refusals: remove shown → conflict, unknown id → invalid, assets checked, 8 with the prepend → invalid, players forbidden", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    const night = t.idOf("Night");
    expect(t.err(() => t.put([{ id: night, name: "Night", assetId: "map-night" }])).code).toBe(
      "conflict",
    );
    expect(t.err(() => t.put([{ id: "nope", name: "X", assetId: "map-night" }])).code).toBe(
      "invalid",
    );
    expect(t.err(() => t.put([{ name: "X", assetId: "art-other" }])).code).toBe("not_found");
    expect(t.err(() => t.put([], t.player(t.h.p1))).code).toBe("forbidden");
    expect(t.err(() => t.show(night, t.player(t.h.p1))).code).toBe("forbidden");

    const u = setup();
    const eight = Array.from({ length: 8 }, (_, i) => ({ name: `V${i}`, assetId: "map-night" }));
    expect(u.err(() => u.put(eight)).code).toBe("invalid");
    expect(u.read().mapVariants).toEqual([]);
  });

  test("FR-MVAR-03 emptying the list: no shown variant, the shown map stays; same list → no event", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    t.show(t.idOf("Night"));
    const list = t.read().mapVariants;
    const n = t.lastSceneEvents().length;
    t.put(list.map((v) => ({ ...v })));
    expect(t.lastSceneEvents()).toHaveLength(n);
    t.put([]);
    expect(t.read()).toMatchObject({
      mapVariants: [],
      shownVariantId: null,
      mapAssetId: "map-night",
    });
  });

  test("FR-MVAR-05 show sets the map and size; same variant → no event; allowed while locked; unknown → invalid", () => {
    const t = setup();
    t.put([
      { name: "Night", assetId: "map-night" },
      { name: "Big", assetId: "map-big" },
    ]);
    t.run(I.setLocked, { sceneId: t.sc.id, locked: true });
    const n = t.lastSceneEvents().length;
    t.show(t.idOf("Night"));
    expect(t.read()).toMatchObject({
      shownVariantId: t.idOf("Night"),
      mapAssetId: "map-night",
      mapWidth: 1400,
      mapHeight: 980,
      mapLocked: true,
    });
    // Same size: the event carries the scene row only (no `mapChanged` rows).
    const ev = t.lastSceneEvents().at(-1);
    expect(t.lastSceneEvents()).toHaveLength(n + 1);
    expect(ev?.event.changes.map((c) => c.type)).toEqual([SCENE_TYPE]);
    t.show(t.idOf("Night"));
    expect(t.lastSceneEvents()).toHaveLength(n + 1);
    // A different size rewrites the stored size (FR-MVAR-04 only warns, client side).
    t.show(t.idOf("Big"));
    expect(t.read()).toMatchObject({ mapAssetId: "map-big", mapWidth: 2800, mapHeight: 1960 });
    expect(t.err(() => t.show("nope")).code).toBe("invalid");
    // A setSceneMap on a scene with variants keeps the invariant: the shown variant follows.
    t.run(I.setLocked, { sceneId: t.sc.id, locked: false });
    t.run(I.setSceneMap, { sceneId: t.sc.id, mapAssetId: "map-roofs" });
    const s = t.read();
    expect(s.mapVariants.find((v) => v.id === s.shownVariantId)?.assetId).toBe("map-roofs");
  });

  test("FR-MVAR-03 the shown variant's image changed in a put → the shown map follows", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    const list = t.read().mapVariants;
    t.put(list.map((v) => (v.name === "Map" ? { ...v, assetId: "map-big" } : v)));
    expect(t.read()).toMatchObject({ mapAssetId: "map-big", mapWidth: 2800 });
  });

  test("FR-MVAR-07 a listed variant's image is in use: delete refused", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    expect(assetUses(t.s.db, "map-night")).toEqual([{ kind: "scene map", name: "Harbour" }]);
    expect(t.err(() => t.run(ASSET_MANAGE_INTENTS.delete, { assetId: "map-night" })).code).toBe(
      "conflict",
    );
    // Shown and listed by one scene: one use.
    expect(assetUses(t.s.db, "map-battle")).toEqual([{ kind: "scene map", name: "Harbour" }]);
    t.put([{ id: t.idOf("Map"), name: "Map", assetId: "map-battle" }]);
    t.run(ASSET_MANAGE_INTENTS.delete, { assetId: "map-night" });
    expect(
      t.s.db
        .select()
        .from(asset)
        .all()
        .some((a) => a.id === "map-night"),
    ).toBe(false);
  });

  test("FR-MVAR-07 the tag backfill reads a variant's image as a map", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    t.s.db.update(asset).set({ tags: null }).where(eq(asset.id, "map-night")).run();
    expect(backfillAssetTags(t.s.db, realContext())).toBeGreaterThan(0);
    expect(t.s.db.select().from(asset).where(eq(asset.id, "map-night")).get()?.tags).toEqual([
      "Maps",
    ]);
  });

  test("FR-MVAR-08 scene duplicate copies the list and the shown variant with new ids", () => {
    const t = setup();
    t.put([{ name: "Night", assetId: "map-night" }]);
    t.show(t.idOf("Night"));
    const src = t.read();
    const copy = t.run<SceneRecord>(R.duplicateScene, { id: src.id });
    expect(copy.mapVariants.map((v) => [v.name, v.assetId])).toEqual(
      src.mapVariants.map((v) => [v.name, v.assetId]),
    );
    const srcIds = new Set(src.mapVariants.map((v) => v.id));
    expect(copy.mapVariants.some((v) => srcIds.has(v.id))).toBe(false);
    expect(copy.mapVariants.find((v) => v.id === copy.shownVariantId)?.name).toBe("Night");
    expect(copy.mapAssetId).toBe("map-night");
  });
});

// ---------- the player wire (FR-MVAR-06) ----------

const DM = { role: "dm" as const, secret: TEST_SECRET };

async function answer(c: TestClient, intentId: string) {
  for (;;) {
    const f = await c.next(undefined, 1500);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
async function until(pred: () => boolean, ms = 1500) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(10);
  }
}

describe("FR-MVAR-06 map-variants bundle over WS", () => {
  let h: TestServer;
  let db: Db;
  let dir: string;
  let links: Record<string, string>;
  let harbour: SceneRecord;
  let maps: Record<string, string>;
  const p = (name: string) => ({ role: "player" as const, token: links[name] as string });

  beforeAll(async () => {
    const loaded = await loadBundle("map-variants", { dmSecret: TEST_SECRET, testMode: true });
    dir = loaded.dir;
    db = openFileDb(loaded.config.dbPath);
    links = Object.fromEntries(
      db
        .select({ name: player.name, token: player.linkToken })
        .from(player)
        .all()
        .map((r) => [r.name, r.token]),
    );
    harbour = db
      .select()
      .from(scene)
      .all()
      .find((s) => s.name === "Harbour") as SceneRecord;
    maps = Object.fromEntries(
      db
        .select({ name: asset.name, id: asset.id })
        .from(asset)
        .all()
        .map((a) => [a.name, a.id]),
    );
    h = await startTestServer({ db, fake: false });
  });

  afterAll(async () => {
    await h.stop();
    closeDb(db);
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  });

  test("FR-MVAR-06 players: no variants, no switches, no unshown image ids, in the snapshot and live; DM: the list", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(p("Player 1"));
    const p2 = await h.live(p("Player 2"));
    const dmScene = () => dm.store.records[SCENE_TYPE]?.[harbour.id] as SceneRecord | undefined;
    const pScene = (c: TestClient) =>
      c.store.records[SCENE_TYPE]?.[harbour.id] as PlayerSceneRecord | undefined;
    expect(dmScene()?.mapVariants.map((v) => v.name)).toEqual(["Day", "Night", "Roofs off"]);
    for (const c of [p1, p2]) {
      expect(pScene(c)?.mapAssetId).toBe(maps["harbour-day"] as string);
      expect(pScene(c)).not.toHaveProperty("mapVariants");
      expect(pScene(c)).not.toHaveProperty("shownVariantId");
      expect(pScene(c)).not.toHaveProperty("playersTokens");
    }
    const night = dmScene()?.mapVariants.find((v) => v.name === "Night")?.id as string;
    expect(
      (await answer(dm, dm.intent(I.showVariant, { sceneId: harbour.id, variantId: night }))).type,
    ).toBe("ack");
    for (const c of [p1, p2]) {
      await until(() => pScene(c)?.mapAssetId === maps["harbour-night"]);
      expect(pScene(c)).not.toHaveProperty("mapVariants");
      const raw = c.raw();
      expect(raw).not.toContain(maps["harbour-roofs"] as string);
      expect(raw).not.toContain("Roofs off");
      expect(raw).not.toContain(night);
      expect(leakScan(h.s, c)).toEqual([]);
    }
    expect(dmScene()?.shownVariantId).toBe(night);
    // Players are refused both intents.
    expect(
      await answer(p1, p1.intent(I.putVariants, { sceneId: harbour.id, variants: [] })),
    ).toMatchObject({ type: "reject", code: "forbidden" });
    expect(
      await answer(p1, p1.intent(I.showVariant, { sceneId: harbour.id, variantId: night })),
    ).toMatchObject({ type: "reject", code: "forbidden" });
    dm.close();
    p1.close();
    p2.close();
  });
});
