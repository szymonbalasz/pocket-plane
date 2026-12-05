// MVAR §13 integration (server): the player switches over real sockets on bundle `map-variants`
// (DM, player-1 owns Mira, player-2): Harbour active; Mira (4, 7) and the barrel (8, 8) in the
// revealed half, the Goblin (14, 7) fogged; a wall at x = 10 with a closed door (10, 6)–(10, 7).
// Each switch off → both players get deletes, on → upserts; a fresh connection converges; the DM
// wire never carries a copy; own `hidden` untouched; walls still block; writes while off take the
// copy; crash before commit → old state.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import { HARBOUR } from "@fixtures/units/map-variants/harbour";
import { armCrashHook } from "@server/commands/crash";
import { closeDb, type Db, openFileDb } from "@server/db/client";
import {
  fogExplored,
  player,
  prop,
  scene,
  sceneFog,
  sceneStructure,
  token,
  tokenMirror,
} from "@server/db/schema";
import { readEventLog } from "@server/events/log";
import type { Actor } from "@server/events/types";
import { startTestServer, type TestClient, type TestServer } from "@server/testing/harness";
import { TEST_SECRET } from "@server/testing/services";
import { convergence, leakScan } from "@server/ws/testing/convergence";
import { FOG_EXPLORED_TYPE, FOG_INTENTS, FOG_TYPE, VISION_TYPE } from "@shared/fog-of-war/schemas";
import type { ServerFrame } from "@shared/protocol/frames";
import {
  DOOR_CLOSED,
  DOOR_OPEN,
  SCENE_PROP_TYPE,
  SCENE_STRUCTURE_TYPE,
  SCN_INTENTS,
  type SceneStructureRecord,
} from "@shared/scene-tools/schemas";
import { MAP_INTENTS as I, MAP_SIGNALS, SCENE_TYPE, TOKEN_TYPE } from "@shared/scenes-map/schemas";
import { MIR_INTENTS, TOKEN_MIRROR_TYPE } from "@shared/token-mirrors/schemas";
import { and, eq } from "drizzle-orm";
import { createScene, duplicateScene } from "../scenes-map/commands";
import { setPlayerSwitches } from "./switches-command";

const DM = { role: "dm" as const, secret: TEST_SECRET };
type Who = "p1" | "p2";
const WHO: Who[] = ["p1", "p2"];
const SECRET_KEYS = ['"playersOff"', '"doorsOff"', '"seenBy"', '"doorSeen"'];

async function answer(c: TestClient, intentId: string) {
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}

async function until(pred: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(10);
  }
}

describe("MVAR §6.2 player switches (map-variants, player-1, player-2)", () => {
  let loaded: Awaited<ReturnType<typeof loadBundle>>;
  let db: Db;
  let h: TestServer;
  let dm: TestClient;
  const c = {} as Record<Who, TestClient>;
  const cred = {} as Record<Who, { role: "player"; token: string }>;
  const pid = {} as Record<Who, string>;
  let sceneId = "";
  let campaignId = "";
  let miraId = "";
  let goblinId = "";
  let barrelId = "";
  let mirrorId = "";

  const send = async (cl: TestClient, name: string, input: object) =>
    (await answer(cl, cl.intent(name, input))) as Extract<ServerFrame, { type: "ack" | "reject" }>;
  const ok = async (cl: TestClient, name: string, input: object) => {
    const a = await send(cl, name, input);
    if (a.type !== "ack") throw new Error(`${name} rejected: ${JSON.stringify(a)}`);
    return (a as { result: Record<string, unknown> }).result;
  };
  const switches = (s: Partial<Record<"fog" | "tokens" | "props" | "structure", boolean>>) =>
    ok(dm, I.setPlayerSwitches, { sceneId, ...s });
  const held = (cl: TestClient, type: string) => Object.keys(cl.store.records[type] ?? {}).sort();
  const doorsOf = (cl: TestClient) =>
    (cl.store.records[SCENE_STRUCTURE_TYPE]?.[sceneId] as { doors: unknown[] } | undefined)
      ?.doors ?? [];
  const mark = () => ({ p1: c.p1.frames.length, p2: c.p2.frames.length, dm: dm.frames.length });
  const events = (cl: TestClient, from: number, cause: string) =>
    cl.frames
      .slice(from)
      .filter(
        (f): f is Extract<ServerFrame, { type: "event" }> =>
          f.type === "event" && f.cause.name === cause,
      );
  const doorN = () =>
    db.select().from(sceneStructure).where(eq(sceneStructure.sceneId, sceneId)).get()
      ?.doors[0]?.[0] as number;
  const dmActor = (): Actor => ({ role: "dm", playerId: null, campaignId });

  /** Every player: no leak, no copy key on any frame; a fresh connection converges. */
  async function expectClean(extra: string[] = []) {
    for (const w of WHO) {
      expect(leakScan(h.s, c[w])).toEqual([]);
      const raw = c[w].raw();
      for (const k of SECRET_KEYS) expect(raw).not.toContain(k);
      const fresh = await h.live(cred[w]);
      const conv = convergence(h.s, c[w], fresh);
      for (const type of [
        TOKEN_TYPE,
        TOKEN_MIRROR_TYPE,
        SCENE_PROP_TYPE,
        SCENE_STRUCTURE_TYPE,
        ...extra,
      ]) {
        expect(conv.live[type] ?? {}).toEqual(conv.fresh[type] ?? {});
      }
      fresh.close();
    }
    const raw = dm.raw();
    for (const k of SECRET_KEYS) expect(raw).not.toContain(k);
  }

  beforeAll(async () => {
    loaded = await loadBundle("map-variants", { dmSecret: TEST_SECRET, testMode: true });
    db = openFileDb(loaded.config.dbPath);
    const players = db.select().from(player).all();
    const link = (n: string) => players.find((p) => p.name === n)?.linkToken as string;
    cred.p1 = { role: "player", token: link("Player 1") };
    cred.p2 = { role: "player", token: link("Player 2") };
    pid.p1 = players.find((p) => p.name === "Player 1")?.id as string;
    pid.p2 = players.find((p) => p.name === "Player 2")?.id as string;
    const harbour = db
      .select()
      .from(scene)
      .all()
      .find((s) => s.name === HARBOUR.scene) as typeof scene.$inferSelect;
    sceneId = harbour.id;
    campaignId = harbour.campaignId;
    const toks = db.select().from(token).where(eq(token.sceneId, sceneId)).all();
    miraId = toks.find((t) => t.name === "Mira")?.id as string;
    goblinId = toks.find((t) => t.name === "Goblin")?.id as string;
    barrelId = db.select().from(prop).where(eq(prop.sceneId, sceneId)).get()?.id as string;
    h = await startTestServer({ db, fake: false });
    dm = await h.live(DM);
    expect((await answer(dm, dm.loadScene(sceneId))).type).toBe("ack");
    // FR-MVAR-23 needs a mirror: Mira's, in the revealed half at (2, 3).
    mirrorId = (await ok(dm, MIR_INTENTS.create, { tokenId: miraId, col: 2, row: 3 }))
      .mirrorId as string;
    c.p1 = await h.live(cred.p1);
    c.p2 = await h.live(cred.p2);
  });

  afterAll(async () => {
    armCrashHook(null);
    await h.stop();
    closeDb(db);
    try {
      rmSync(loaded.dir, { recursive: true, force: true });
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  });

  test("MVAR §13 baseline: both players hold Mira, her mirror, the barrel and the door; not the Goblin", async () => {
    for (const w of WHO) {
      await until(() => held(c[w], TOKEN_TYPE).join() === [miraId].join());
      expect(held(c[w], TOKEN_MIRROR_TYPE)).toEqual([mirrorId]);
      expect(held(c[w], SCENE_PROP_TYPE)).toEqual([barrelId]);
      expect(doorsOf(c[w])).toHaveLength(1);
    }
    await expectClean();
  });

  test("FR-MVAR-21 guards: a player → forbidden; no switch → invalid; unknown scene → not_found; same value → ack, no event", async () => {
    const r = await send(c.p1, I.setPlayerSwitches, { sceneId, tokens: false });
    expect(r.type === "reject" && r.code).toBe("forbidden");
    const none = await send(dm, I.setPlayerSwitches, { sceneId });
    expect(none.type === "reject" && none.code).toBe("invalid");
    const unknown = await send(dm, I.setPlayerSwitches, { sceneId: "nope", tokens: false });
    expect(unknown.type === "reject" && unknown.code).toBe("not_found");
    const m = mark();
    expect(await switches({ tokens: true, fog: true })).toEqual({});
    await Bun.sleep(100);
    expect(events(dm, m.dm, "PlayerSwitchesSet")).toHaveLength(0);
    expect(readEventLog(db).filter((e) => e.type === "PlayerSwitchesSet")).toHaveLength(0);
  });

  test("FR-MVAR-23 / -26 Tokens off: one PlayerSwitchesSet; both players delete Mira and her mirror (the owner too); the DM's tokens unchanged, its scene row has the switch; snapshot matches", async () => {
    const m = mark();
    await switches({ tokens: false });
    for (const w of WHO) {
      await until(() => held(c[w], TOKEN_TYPE).length === 0);
      await until(() => held(c[w], TOKEN_MIRROR_TYPE).length === 0);
      expect(held(c[w], SCENE_PROP_TYPE)).toEqual([barrelId]);
      expect(events(c[w], m[w], "PlayerSwitchesSet")).toHaveLength(1);
    }
    const ev = events(dm, m.dm, "PlayerSwitchesSet");
    expect(ev).toHaveLength(1);
    // A copy-only change is identical on the DM wire: only the scene row goes to the DM.
    expect(ev[0]?.changes.map((ch) => ch.type)).toEqual([SCENE_TYPE]);
    expect(
      (dm.store.records[SCENE_TYPE]?.[sceneId] as { playersTokens?: boolean } | undefined)
        ?.playersTokens,
    ).toBe(false);
    expect(held(dm, TOKEN_TYPE)).toEqual(expect.arrayContaining([miraId, goblinId]));
    // Server copies, logged.
    expect(db.select().from(token).where(eq(token.id, miraId)).get()?.playersOff).toBe(true);
    expect(db.select().from(token).where(eq(token.id, goblinId)).get()?.playersOff).toBe(true);
    expect(
      db.select().from(tokenMirror).where(eq(tokenMirror.id, mirrorId)).get()?.playersOff,
    ).toBe(true);
    expect(readEventLog(db).filter((e) => e.type === "PlayerSwitchesSet")).toHaveLength(1);
    await expectClean();
  });

  test("FR-MVAR-23 Tokens off: the owner's move, check and drag of Mira answer not_found", async () => {
    const mv = await send(c.p1, I.moveToken, { tokenId: miraId, col: 5, row: 7 });
    expect(mv.type === "reject" && mv.code).toBe("not_found");
    const ck = await send(c.p1, I.checkMove, { tokenId: miraId, col: 5, row: 7 });
    expect(ck.type === "reject" && ck.code).toBe("not_found");
    // The DM's drag preview of a switched-off token reaches no player.
    const m = mark();
    dm.send({
      type: "signal",
      name: MAP_SIGNALS.drag,
      data: { sceneId, tokenId: miraId, x: 5 * 70, y: 7 * 70 },
    });
    dm.send({
      type: "signal",
      name: MAP_SIGNALS.drag,
      data: { sceneId, tokenId: miraId, end: true },
    });
    await Bun.sleep(150);
    for (const w of WHO) {
      expect(c[w].frames.slice(m[w]).filter((f) => f.type === "signal")).toEqual([]);
    }
  });

  test("FR-MVAR-26 writes while Tokens is off take the copy: a placed Goblin and a new mirror reach no player", async () => {
    const goblinDef = db.select().from(token).where(eq(token.id, goblinId)).get()
      ?.definitionId as string;
    const m = mark();
    const placed = await ok(dm, I.placeToken, { sceneId, definitionId: goblinDef, col: 3, row: 3 });
    const newId = placed.tokenId as string;
    const mir = await ok(dm, MIR_INTENTS.create, { tokenId: miraId, col: 1, row: 1 });
    expect(db.select().from(token).where(eq(token.id, newId)).get()?.playersOff).toBe(true);
    expect(
      db
        .select()
        .from(tokenMirror)
        .where(eq(tokenMirror.id, mir.mirrorId as string))
        .get()?.playersOff,
    ).toBe(true);
    await Bun.sleep(100);
    for (const w of WHO) {
      expect(
        c[w].frames
          .slice(m[w])
          .map((f) => JSON.stringify(f))
          .join(),
      ).not.toContain(newId);
      expect(held(c[w], TOKEN_TYPE)).toEqual([]);
    }
    await ok(dm, I.deleteToken, { tokenId: newId });
    await ok(dm, MIR_INTENTS.delete, { mirrorId: mir.mirrorId });
  });

  test("FR-MVAR-27 own Hide untouched: Mira hidden while Tokens is off stays hidden when it comes back on; the rest returns as upserts", async () => {
    await ok(dm, I.setTokenHidden, { tokenId: miraId, hidden: true });
    const m = mark();
    await switches({ tokens: true });
    for (const w of WHO) {
      // Mira stays hidden, so her mirror is suppressed too (FR-MIR-09): nothing returns.
      await Bun.sleep(100);
      expect(held(c[w], TOKEN_TYPE)).toEqual([]);
      expect(events(c[w], m[w], "PlayerSwitchesSet")).toHaveLength(1);
    }
    const row = db.select().from(token).where(eq(token.id, miraId)).get();
    expect(row?.hidden).toBe(true);
    expect(row?.playersOff).toBe(false);
    const m2 = mark();
    await ok(dm, I.setTokenHidden, { tokenId: miraId, hidden: false });
    for (const w of WHO) {
      await until(() => held(c[w], TOKEN_TYPE).join() === miraId);
      await until(() => held(c[w], TOKEN_MIRROR_TYPE).join() === mirrorId);
      expect(c[w].frames.length).toBeGreaterThan(m2[w]);
    }
    await expectClean();
  });

  test("FR-MVAR-24 Props off: the barrel is deleted for both players; a prop placed while off reaches nobody; on → upsert", async () => {
    await switches({ props: false });
    for (const w of WHO) await until(() => held(c[w], SCENE_PROP_TYPE).length === 0);
    const m = mark();
    const assetId = db.select().from(prop).where(eq(prop.id, barrelId)).get()?.assetId as string;
    const placed = await ok(dm, SCN_INTENTS.placeProp, { sceneId, assetId, col: 2, row: 9 });
    const newId = placed.propId as string;
    expect(db.select().from(prop).where(eq(prop.id, newId)).get()?.playersOff).toBe(true);
    await Bun.sleep(100);
    for (const w of WHO) {
      expect(
        c[w].frames
          .slice(m[w])
          .map((f) => JSON.stringify(f))
          .join(),
      ).not.toContain(newId);
    }
    await expectClean();
    await switches({ props: true });
    for (const w of WHO) {
      await until(() => held(c[w], SCENE_PROP_TYPE).join() === [barrelId, newId].sort().join());
    }
    await ok(dm, SCN_INTENTS.deleteProp, { propId: newId });
    await expectClean();
  });

  test("FR-MVAR-25 Structure off: the door leaves both players' structure row; walls still block Mira's move the same way; on → the door returns", async () => {
    // Through the closed door / wall at x = 10: rejected with Structure on.
    const onTry = await send(c.p1, I.moveToken, { tokenId: miraId, col: 12, row: 7 });
    expect(onTry.type).toBe("reject");
    await switches({ structure: false });
    for (const w of WHO) await until(() => doorsOf(c[w]).length === 0);
    const dmSt = dm.store.records[SCENE_STRUCTURE_TYPE]?.[sceneId] as SceneStructureRecord;
    expect(dmSt.doors).toHaveLength(1);
    expect(dmSt.walls.length).toBeGreaterThan(0);
    const offTry = await send(c.p1, I.moveToken, { tokenId: miraId, col: 12, row: 7 });
    expect(offTry.type).toBe("reject");
    expect(offTry.type === "reject" && offTry.code).toBe(onTry.type === "reject" && onTry.code);
    await expectClean();
    await switches({ structure: true });
    for (const w of WHO) await until(() => doorsOf(c[w]).length === 1);
    await expectClean();
  });

  test("FR-MVAR-25 / -26 a scene's first door, added while Structure is off, is born switched off; scene duplicate copies the switches and the copies", async () => {
    await switches({ structure: false, tokens: false });
    const dup = {
      sceneId: h.s.commands.run(duplicateScene, { id: sceneId }, { actor: dmActor() }).id,
    };
    const copy = db.select().from(scene).where(eq(scene.id, dup.sceneId)).get();
    expect(copy).toMatchObject({ playersTokens: false, playersStructure: false, playersFog: true });
    const copyTokens = db.select().from(token).where(eq(token.sceneId, dup.sceneId)).all();
    expect(copyTokens.length).toBeGreaterThan(0);
    for (const t of copyTokens) expect(t.playersOff).toBe(true);
    for (const m of db
      .select()
      .from(tokenMirror)
      .where(eq(tokenMirror.sceneId, dup.sceneId))
      .all()) {
      expect(m.playersOff).toBe(true);
    }
    expect(
      db.select().from(sceneStructure).where(eq(sceneStructure.sceneId, dup.sceneId)).get()
        ?.doorsOff,
    ).toBe(true);

    // A prep scene with no structure row yet: switch it off, add a door → the row is born off.
    const mapAssetId = copy?.mapAssetId as string;
    const created = {
      sceneId: h.s.commands.run(createScene, { name: "Rooftops", mapAssetId }, { actor: dmActor() })
        .id,
    };
    h.s.commands.run(
      setPlayerSwitches,
      { sceneId: created.sceneId, structure: false },
      { actor: dmActor() },
    );
    await ok(dm, SCN_INTENTS.addDoor, { sceneId: created.sceneId, segment: [2, 2, 2, 3] });
    expect(
      db.select().from(sceneStructure).where(eq(sceneStructure.sceneId, created.sceneId)).get()
        ?.doorsOff,
    ).toBe(true);
    await switches({ structure: true, tokens: true });
    for (const w of WHO) await until(() => held(c[w], TOKEN_TYPE).join() === miraId);
    await expectClean();
  });

  test("FR-MVAR-22 Fog off: both players delete the fog row, their `vision` and `fog-explored`; the Goblin (fogged) and every door now reach both; the DM's Fog badge clears", async () => {
    const fogTypes = [FOG_TYPE, VISION_TYPE, FOG_EXPLORED_TYPE];
    // Baseline: the fog row for both, player-1's sight (Mira) and memory.
    for (const w of WHO) expect(held(c[w], FOG_TYPE)).toEqual([sceneId]);
    expect(held(c.p1, VISION_TYPE)).toEqual([`${sceneId}:${pid.p1}`]);
    expect(held(c.p1, FOG_EXPLORED_TYPE)).toEqual([`${sceneId}:${pid.p1}`]);
    expect(held(c.p1, TOKEN_TYPE)).not.toContain(goblinId);
    const m = mark();
    await switches({ fog: false });
    for (const w of WHO) {
      for (const type of fogTypes) await until(() => held(c[w], type).length === 0);
      await until(() => held(c[w], TOKEN_TYPE).includes(goblinId));
      expect(doorsOf(c[w])).toHaveLength(1);
      expect(events(c[w], m[w], "PlayerSwitchesSet")).toHaveLength(1);
    }
    // DM: the Goblin's `fogged` (Fog badge) clears; the DM's fog row is unchanged on its wire.
    await until(
      () => (dm.store.records[TOKEN_TYPE]?.[goblinId] as { fogged?: boolean })?.fogged !== true,
    );
    expect(dm.store.records[FOG_TYPE]?.[sceneId]).toBeDefined();
    const goblin = db.select().from(token).where(eq(token.id, goblinId)).get();
    expect(goblin?.seenBy?.sort()).toEqual([pid.p1, pid.p2].sort());
    expect(db.select().from(sceneFog).where(eq(sceneFog.sceneId, sceneId)).get()?.playersOff).toBe(
      true,
    );
    await expectClean([FOG_TYPE, VISION_TYPE, FOG_EXPLORED_TYPE]);
  });

  test("FR-MVAR-22 Fog off: memory doesn't grow on a move; a DM fog edit reaches no player; View as player-1 loads no rows; an unowned Invisible Goblin still hides", async () => {
    const shape = () =>
      JSON.stringify(
        db
          .select()
          .from(fogExplored)
          .where(and(eq(fogExplored.sceneId, sceneId), eq(fogExplored.playerId, pid.p1)))
          .get()?.shape,
      );
    const before = shape();
    // The door open and Mira beside it: her sight now crosses x = 10, yet memory stays.
    await ok(dm, SCN_INTENTS.setDoor, { sceneId, n: doorN(), state: DOOR_OPEN });
    await ok(c.p1, I.moveToken, { tokenId: miraId, col: 9, row: 6 });
    expect(shape()).toBe(before);
    const m = mark();
    await ok(dm, FOG_INTENTS.edit, {
      sceneId,
      op: "reveal",
      shape: { kind: "rect", c0: 12, r0: 0, c1: 13, r1: 2 },
    });
    await Bun.sleep(100);
    for (const w of WHO) {
      expect(held(c[w], FOG_TYPE)).toEqual([]);
      expect(
        c[w].frames
          .slice(m[w])
          .map((f) => JSON.stringify(f))
          .join(),
      ).not.toContain(`"${FOG_TYPE}"`);
    }
    // FR-MVAR-28: View as runs the player's visibility fns: no `vision`, no memory.
    const va = await answer(dm, dm.loadViewAs(sceneId, pid.p1));
    expect(va.type).toBe("ack");
    expect(held(dm, VISION_TYPE)).toEqual([]);
    expect(held(dm, FOG_EXPLORED_TYPE)).toEqual([]);
    // Invisible is a token state, not fog (integrator ruling): nobody here sees invisible.
    await ok(dm, FOG_INTENTS.setInvisible, { tokenId: goblinId, invisible: true });
    for (const w of WHO) await until(() => !held(c[w], TOKEN_TYPE).includes(goblinId));
    await ok(dm, FOG_INTENTS.setInvisible, { tokenId: goblinId, invisible: false });
    for (const w of WHO) await until(() => held(c[w], TOKEN_TYPE).includes(goblinId));
    await expectClean([FOG_TYPE, VISION_TYPE, FOG_EXPLORED_TYPE]);
  });

  test("FR-MVAR-22 Fog back on: the fog row, `vision` and memory return as upserts; memory grows from current sight; the Goblin follows sight again", async () => {
    const before = db
      .select()
      .from(fogExplored)
      .where(and(eq(fogExplored.sceneId, sceneId), eq(fogExplored.playerId, pid.p1)))
      .get()?.shape;
    await switches({ fog: true });
    for (const w of WHO) await until(() => held(c[w], FOG_TYPE).join() === sceneId);
    // Sight decides again: player-2 (no source) loses the Goblin in the fog; player-1 sees it
    // through the open door from Mira's cell.
    await until(() => !held(c.p2, TOKEN_TYPE).includes(goblinId));
    expect(held(c.p1, TOKEN_TYPE)).toContain(goblinId);
    await until(() => held(c.p1, VISION_TYPE).length === 1);
    await until(() => held(c.p1, FOG_EXPLORED_TYPE).length === 1);
    const after = db
      .select()
      .from(fogExplored)
      .where(and(eq(fogExplored.sceneId, sceneId), eq(fogExplored.playerId, pid.p1)))
      .get()?.shape;
    // Mira at (9, 6) by the open door while off: what she sees across it now joins her memory.
    expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));
    expect(db.select().from(sceneFog).where(eq(sceneFog.sceneId, sceneId)).get()?.playersOff).toBe(
      false,
    );
    // The DM's own reveal (while off) is on the player's fog row now.
    const fog = c.p1.store.records[FOG_TYPE]?.[sceneId] as { shapes: unknown[] };
    expect(fog.shapes.length).toBeGreaterThan(1);
    await ok(dm, SCN_INTENTS.setDoor, { sceneId, n: doorN(), state: DOOR_CLOSED });
    await ok(c.p1, I.moveToken, { tokenId: miraId, col: HARBOUR.mira.col, row: HARBOUR.mira.row });
    await expectClean([FOG_TYPE, VISION_TYPE, FOG_EXPLORED_TYPE]);
  });

  test("FR-MVAR-21 crash: PP_TEST_CRASH=map.setPlayerSwitches:before-commit → the switches, the copies and the log are as before", async () => {
    let fired = "";
    const logBefore = readEventLog(db).length;
    armCrashHook({ point: "before-commit", target: setPlayerSwitches.name }, (where) => {
      fired = where;
      throw new Error("killed");
    });
    expect(() =>
      h.s.commands.run(
        setPlayerSwitches,
        { sceneId, tokens: false, props: false },
        { actor: dmActor() },
      ),
    ).toThrow();
    armCrashHook(null);
    expect(fired).toBe("map.setPlayerSwitches:before-commit");
    expect(db.select().from(scene).where(eq(scene.id, sceneId)).get()).toMatchObject({
      playersTokens: true,
      playersProps: true,
    });
    for (const t of db.select().from(token).where(eq(token.sceneId, sceneId)).all()) {
      expect(t.playersOff).toBe(false);
    }
    expect(db.select().from(prop).where(eq(prop.id, barrelId)).get()?.playersOff).toBe(false);
    expect(readEventLog(db)).toHaveLength(logBefore);
  });
});
