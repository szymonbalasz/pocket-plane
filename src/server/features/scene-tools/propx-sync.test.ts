// PROPX §13 integration over real sockets on the `prop-tools` bundle: `dmHidden` never in a
// player-1 / player-2 frame and their rows unchanged on a flip (FR-PROPX-12); `overhead` /
// `coversMap` in player rows of visible props (FR-PROPX-30); a grid recalibration rewrites the
// covering canopy and every client ends with one final row equal to a fresh snapshot (FR-PROPX-04);
// Players off drops it for players only (FR-PROPX-11); restart → identical snapshots.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import {
  type PlayerScenePropRecord,
  SCN_INTENTS as S,
  SCENE_PROP_TYPE,
  type ScenePropRecord,
} from "@shared/scene-tools/schemas";
import { MAP_INTENTS as I } from "@shared/scenes-map/schemas";
import { closeDb, type Db, openFileDb } from "../../db/client";
import { asset, player, prop, scene } from "../../db/schema";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { convergence, leakScan } from "../../ws/testing/convergence";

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
const propsOf = (c: TestClient) =>
  (c.store.records[SCENE_PROP_TYPE] ?? {}) as Record<
    string,
    ScenePropRecord | PlayerScenePropRecord
  >;

describe("prop tools over WS (PROPX §13)", () => {
  let h: TestServer;
  let db: Db;
  let dir: string;
  let links: Record<string, string>;
  let harbourId: string;
  let canopy: string;
  let chest: string;
  const p = (name: string) => ({ role: "player" as const, token: links[name] as string });

  beforeAll(async () => {
    const loaded = await loadBundle("prop-tools", { dmSecret: TEST_SECRET, testMode: true });
    dir = loaded.dir;
    db = openFileDb(loaded.config.dbPath);
    links = Object.fromEntries(
      db
        .select({ name: player.name, token: player.linkToken })
        .from(player)
        .all()
        .map((r) => [r.name, r.token]),
    );
    harbourId = db
      .select()
      .from(scene)
      .all()
      .find((s) => s.name === "Harbour")?.id as string;
    const byName = Object.fromEntries(
      db
        .select()
        .from(asset)
        .all()
        .map((a) => [a.id, a.name]),
    );
    const rows = db.select().from(prop).all();
    canopy = rows.find((r) => byName[r.assetId] === "prop-canopy")?.id as string;
    chest = rows.find((r) => byName[r.assetId] === "prop-chest")?.id as string;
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

  test("FR-PROPX-30 players get the canopy with overhead and coversMap; never dmHidden", async () => {
    for (const name of ["Player 1", "Player 2"]) {
      const c = await h.live(p(name));
      expect(propsOf(c)[canopy]).toMatchObject({ overhead: true, coversMap: true, w: 20, h: 14 });
      expect(propsOf(c)[chest]).not.toHaveProperty("overhead");
      c.close();
    }
  });

  test("FR-PROPX-12 a Me flip reaches the DM only; players' rows unchanged, no dmHidden anywhere", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(p("Player 1"));
    const p2 = await h.live(p("Player 2"));
    const before = [structuredClone(propsOf(p1)), structuredClone(propsOf(p2))];
    expect(
      (await answer(dm, dm.intent(S.updateProp, { propId: canopy, dmHidden: true }))).type,
    ).toBe("ack");
    await until(() => (propsOf(dm)[canopy] as ScenePropRecord).dmHidden === true);
    await Bun.sleep(100);
    expect([propsOf(p1), propsOf(p2)]).toEqual(before);
    for (const c of [p1, p2]) {
      expect(c.raw()).not.toContain("dmHidden");
      expect(leakScan(h.s, c)).toEqual([]);
    }
    await answer(dm, dm.intent(S.updateProp, { propId: canopy, dmHidden: false }));
    await until(() => (propsOf(dm)[canopy] as ScenePropRecord).dmHidden === undefined);
    for (const c of [p1, p2]) expect(c.raw()).not.toContain("dmHidden");
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-PROPX-04 grid recalibration: every client ends with the canopy on the map's new cells", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(p("Player 1"));
    const p2 = await h.live(p("Player 2"));
    const grid = (cellSize: number, offset: number) =>
      answer(
        dm,
        dm.intent(I.setGrid, {
          sceneId: harbourId,
          cellSize,
          offsetX: offset,
          offsetY: offset,
          visible: true,
          color: "#000000",
          opacity: 0.5,
        }),
      );
    expect((await grid(64, 10)).type).toBe("ack");
    // 1400 × 980 at 64 px, offset 10: cells −1..21 × −1..15.
    for (const c of [dm, p1, p2]) {
      await until(() => propsOf(c)[canopy]?.w === 23);
      expect(propsOf(c)[canopy]).toMatchObject({ col: -1, row: -1, w: 23, h: 17, coversMap: true });
      const fresh = await h.live(c === dm ? DM : p(c === p1 ? "Player 1" : "Player 2"));
      const conv = convergence(h.s, c, fresh);
      expect(conv.live).toEqual(conv.fresh);
      fresh.close();
    }
    expect((await grid(70, 0)).type).toBe("ack");
    await until(() => propsOf(p2)[canopy]?.w === 20);
    expect(propsOf(p2)[canopy]).toMatchObject({ col: 0, row: 0, w: 20, h: 14 });
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-PROPX-11 Players off: gone for both players, still on the DM's store", async () => {
    const dm = await h.live(DM);
    const p1 = await h.live(p("Player 1"));
    const p2 = await h.live(p("Player 2"));
    await answer(dm, dm.intent(S.setPropHidden, { propId: canopy, hidden: true }));
    await until(() => propsOf(p1)[canopy] === undefined && propsOf(p2)[canopy] === undefined);
    expect(propsOf(dm)[canopy]).toMatchObject({ hidden: true, overhead: true, coversMap: true });
    await answer(dm, dm.intent(S.setPropHidden, { propId: canopy, hidden: false }));
    await until(() => propsOf(p1)[canopy] !== undefined);
    for (const c of [dm, p1, p2]) c.close();
  });

  test("PROPX §11 restart → identical snapshots", async () => {
    const snap = async () => {
      const out: Record<string, unknown> = {};
      for (const [k, cred] of Object.entries({ dm: DM, p1: p("Player 1"), p2: p("Player 2") })) {
        const c = await h.live(cred);
        out[k] = c.store.records[SCENE_PROP_TYPE];
        c.close();
      }
      return out;
    };
    const before = await snap();
    await h.restart();
    expect(await snap()).toEqual(before);
  });
});
