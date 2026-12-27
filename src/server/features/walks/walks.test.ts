// Walks over real sockets with fake timers: the overview (`overview-scenes`) and a battle scene
// (`spell-fx`: party vision, a running fight).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import type { CombatantRecord } from "@shared/combat-tracker/schemas";
import {
  OVERVIEW_ITEM_TYPE,
  OVW_INTENTS,
  type OverviewItemRecord,
} from "@shared/overview-scenes/schemas";
import type { Credential, ServerFrame } from "@shared/protocol/frames";
import { MAP_INTENTS, TOKEN_TYPE, type TokenRecord } from "@shared/scenes-map/schemas";
import {
  WALK_INTENTS as W,
  WALK_LEG_SIGNAL,
  WALK_TYPE,
  type WalkLeg,
  type WalkRecord,
} from "@shared/walks/schemas";
import { eq } from "drizzle-orm";
import { closeDb, type Db } from "../../db/client";
import { overview, player, scene, token, walk } from "../../db/schema";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";

const DM: Credential = { role: "dm", secret: TEST_SECRET };

async function reply(c: TestClient, name: string, payload: unknown) {
  const intentId = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === intentId) return f;
  }
}
async function ok<R = unknown>(c: TestClient, name: string, payload: unknown): Promise<R> {
  const f = await reply(c, name, payload);
  if (f.type !== "ack") throw new Error(`${name} rejected: ${JSON.stringify(f)}`);
  return f.result as R;
}
async function refused(c: TestClient, name: string, payload: unknown): Promise<string> {
  const f = await reply(c, name, payload);
  if (f.type !== "reject") throw new Error(`${name} went through`);
  return f.code;
}
const barrier = async (c: TestClient) => {
  c.send({ type: "ping" });
  await c.next("pong");
};
const walksOf = (c: TestClient) => Object.values(c.store.records[WALK_TYPE] ?? {}) as WalkRecord[];
const legsOf = (c: TestClient) =>
  c.frames
    .filter((f): f is Extract<ServerFrame, { type: "signal" }> => f.type === "signal")
    .filter((f) => f.name === WALK_LEG_SIGNAL)
    .map((f) => f.data as WalkLeg);

function table(bundle: string) {
  const t = {} as {
    h: TestServer;
    db: Db;
    dm: TestClient;
    p1: TestClient;
    p2: TestClient;
    links: Record<string, string>;
    advance(ms: number): Promise<void>;
  };
  let cleanup = () => {};
  beforeAll(async () => {
    const loaded = await loadBundle(bundle, { testMode: true, dmSecret: TEST_SECRET });
    cleanup = loaded.cleanup;
    t.db = loaded.openDb();
    const rows = t.db.select().from(player).all();
    t.links = Object.fromEntries(rows.map((r) => [r.name, r.linkToken]));
    t.h = await startTestServer({ db: t.db, testMode: true });
    t.dm = await t.h.live(DM);
    t.p1 = await t.h.live({ role: "player", token: t.links["Player 1"] as string });
    t.p2 = await t.h.live({ role: "player", token: t.links["Player 2"] as string });
    // In steps, answering the heartbeat meanwhile.
    t.advance = async (ms) => {
      for (let left = ms; left > 0; left -= 5000) {
        t.h.timers.advance(Math.min(left, 5000));
        for (const c of [t.dm, t.p1, t.p2]) if (!c.isClosed()) await barrier(c);
      }
    };
  }, 60_000);
  afterAll(async () => {
    await t.h.stop();
    closeDb(t.db);
    try {
      cleanup();
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  });
  return t;
}

describe("walks on an overview", () => {
  const t = table("overview-scenes");
  const item = (text: string, c = t.dm) =>
    (Object.values(c.store.records[OVERVIEW_ITEM_TYPE] ?? {}) as OverviewItemRecord[]).find(
      (i) => i.kind === "miniature" && i.text === text,
    ) as OverviewItemRecord;
  const centre = (i: OverviewItemRecord) => ({
    x: i.x + (i.w as number) / 2,
    y: i.y + (i.h as number) / 2,
  });
  const start = async (names: string[], by: { x: number; y: number }[], speed = 1) => {
    const lead = centre(item(names[0] as string));
    const r = await ok<{ walkId: string }>(t.dm, W.start, {
      kind: "overview",
      sceneId: item(names[0] as string).overviewId,
      memberIds: names.map((n) => item(n).id),
      path: by.map((d) => ({ x: lead.x + d.x, y: lead.y + d.y })),
      speed,
    });
    await barrier(t.dm);
    return r.walkId;
  };

  test("FR-WALK-04 FR-WALK-05 a group walks over the waypoint to the end and keeps its shape", async () => {
    const mira = item("Mira");
    const thorn = item("Thorn");
    await start(
      ["Mira", "Thorn"],
      [
        { x: 0, y: -400 },
        { x: 300, y: -400 },
      ],
    );
    expect(walksOf(t.dm)).toHaveLength(1);
    await t.advance(1200);
    const mid = item("Mira");
    expect(mid.x).toBe(mira.x);
    expect(mid.y).toBeLessThan(mira.y);
    expect(mid.y).toBeGreaterThan(mira.y - 400);
    expect(item("Thorn").x - mid.x).toBeCloseTo(thorn.x - mira.x, 1);
    expect(item("Thorn").y - mid.y).toBeCloseTo(thorn.y - mira.y, 1);
    await t.advance(10_000);
    for (const c of [t.dm, t.p1]) {
      expect(item("Mira", c)).toMatchObject({ x: mira.x + 300, y: mira.y - 400 });
      expect(item("Thorn", c)).toMatchObject({ x: thorn.x + 300, y: thorn.y - 400 });
    }
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-08 every move is announced just before it lands, to everyone who sees it", async () => {
    const from = t.p1.frames.length;
    await start(["Mira"], [{ x: 200, y: 0 }]);
    await t.advance(5000);
    const frames = t.p1.frames.slice(from);
    const moves = frames.flatMap((f, i) =>
      f.type === "event" && f.cause.name === "OverviewItemsMoved" ? [i] : [],
    );
    expect(moves.length).toBeGreaterThan(2);
    for (const i of moves) {
      const before = frames.slice(0, i).findLast((f) => f.type !== "pong" && f.type !== "event");
      expect(before).toMatchObject({ type: "signal", name: WALK_LEG_SIGNAL });
    }
    const legs = legsOf(t.p1).slice(-moves.length);
    expect(legs.reduce((n, l) => n + l.dx, 0)).toBeCloseTo(200, 1);
  });

  test("FR-WALK-09 players never get the walk, its path or where it ends", async () => {
    const lead = centre(item("Mira"));
    const id = await start(["Mira"], [{ x: -1234.56, y: 0 }]);
    await t.advance(800);
    await ok(t.dm, W.pause, { walkId: id });
    const late = await t.h.live({ role: "player", token: t.links["Player 1"] as string });
    for (const c of [t.p1, t.p2, late]) {
      expect(c.store.records[WALK_TYPE]).toBeUndefined();
      expect(c.raw()).not.toContain(String(lead.x - 1234.56));
      expect(c.raw()).not.toContain('"path"');
      expect(c.raw()).not.toContain(id);
    }
    late.close();
    expect(await refused(t.p1, W.stop, { walkId: id })).toBe("forbidden");
    await ok(t.dm, W.stop, { walkId: id });
  });

  test("FR-WALK-08 a hidden miniature's legs go to the DM only", async () => {
    const mira = item("Mira");
    const hide = (hidden: boolean) =>
      ok(t.dm, OVW_INTENTS.updateItems, {
        overviewId: mira.overviewId,
        items: [{ itemId: mira.id, hidden }],
      });
    await hide(true);
    await barrier(t.p1);
    const seen = [legsOf(t.dm).length, legsOf(t.p1).length];
    await start(["Mira"], [{ x: 0, y: 200 }]);
    await t.advance(5000);
    expect(legsOf(t.dm).length).toBeGreaterThan(seen[0] as number);
    expect(legsOf(t.p1).length).toBe(seen[1] as number);
    await hide(false);
  });

  test("FR-WALK-10 FR-WALK-11 pause holds them, resume goes on, stop leaves them there", async () => {
    const id = await start(["Mira"], [{ x: 0, y: -900 }]);
    await t.advance(800);
    await ok(t.dm, W.pause, { walkId: id });
    await barrier(t.dm);
    const held = item("Mira");
    expect(walksOf(t.dm)[0]?.state).toBe("paused");
    await t.advance(5000);
    expect(item("Mira").y).toBe(held.y);
    await ok(t.dm, W.resume, { walkId: id });
    await t.advance(800);
    const on = item("Mira");
    expect(on.y).toBeLessThan(held.y);
    await ok(t.dm, W.stop, { walkId: id });
    await t.advance(5000);
    expect(item("Mira").y).toBe(on.y);
    expect(walksOf(t.dm)).toHaveLength(0);
    expect(await refused(t.dm, W.resume, { walkId: id })).toBe("not_found");
  });

  test("FR-WALK-03 a new speed takes effect on the next leg", async () => {
    const id = await start(["Mira"], [{ x: 3000, y: 0 }], 0.5);
    await t.advance(400);
    const slow = legsOf(t.dm).at(-1) as WalkLeg;
    await ok(t.dm, W.setSpeed, { walkId: id, speed: 4 });
    await t.advance(800);
    const fast = legsOf(t.dm).at(-1) as WalkLeg;
    expect(fast.dx / fast.ms).toBeCloseTo((8 * slow.dx) / slow.ms, 1);
    await ok(t.dm, W.stop, { walkId: id });
  });

  test("FR-WALK-12 a move or a lock takes that one out, the rest walk on; a new walk replaces", async () => {
    const id = await start(["Mira", "Thorn"], [{ x: 0, y: 900 }]);
    await t.advance(400);
    const thorn = item("Thorn");
    // Its owner drags it.
    await ok(t.p2, OVW_INTENTS.moveItems, {
      overviewId: thorn.overviewId,
      moves: [{ itemId: thorn.id, x: 50, y: 60 }],
    });
    await barrier(t.dm);
    expect(walksOf(t.dm)[0]?.memberIds).toEqual([item("Mira").id]);
    const y = item("Mira").y;
    await t.advance(800);
    expect(item("Thorn")).toMatchObject({ x: 50, y: 60 });
    expect(item("Mira").y).toBeGreaterThan(y);
    const again = await start(["Mira"], [{ x: 500, y: 0 }]);
    expect(walksOf(t.dm).map((w) => w.id)).toEqual([again]);
    expect(again).not.toBe(id);
    const mira = item("Mira");
    const lock = (locked: boolean) =>
      ok(t.dm, OVW_INTENTS.updateItems, {
        overviewId: mira.overviewId,
        items: [{ itemId: mira.id, locked }],
      });
    await lock(true);
    await barrier(t.dm);
    expect(walksOf(t.dm)).toHaveLength(0);
    expect(
      await refused(t.dm, W.start, {
        kind: "overview",
        sceneId: mira.overviewId,
        memberIds: [mira.id],
        path: [{ x: 0, y: 0 }],
        speed: 1,
      }),
    ).toBe("conflict");
    await lock(false);
  });

  test("FR-WALK-04 refused: out of bounds for anyone, not a miniature, already there, a player", async () => {
    const mira = item("Mira");
    const at = centre(mira);
    const send = (over: object, c = t.dm) =>
      refused(c, W.start, {
        kind: "overview",
        sceneId: mira.overviewId,
        memberIds: [mira.id, item("Thorn").id],
        path: [{ x: 100, y: 100 }],
        speed: 1,
        ...over,
      });
    expect(await send({ path: [{ x: -16384, y: 0 }] })).toBe("invalid");
    expect(await send({ path: [at] })).toBe("invalid");
    expect(await send({ path: [] })).toBe("invalid");
    expect(await send({ speed: 100 })).toBe("invalid");
    expect(await send({ memberIds: ["nobody"] })).toBe("not_found");
    const map = (
      Object.values(t.dm.store.records[OVERVIEW_ITEM_TYPE] ?? {}) as OverviewItemRecord[]
    ).find((i) => i.kind === "image" && !i.locked) as OverviewItemRecord;
    expect(await send({ memberIds: [map.id] })).toBe("invalid");
    expect(await send({}, t.p1)).toBe("forbidden");
  });

  test("FR-WALK-13 after a restart they wait where they stood, and Resume goes on", async () => {
    const id = await start(["Mira"], [{ x: 0, y: -800 }]);
    await t.advance(800);
    const y = item("Mira").y;
    await t.h.restart();
    t.dm = await t.h.live(DM);
    t.p1 = await t.h.live({ role: "player", token: t.links["Player 1"] as string });
    t.p2 = await t.h.live({ role: "player", token: t.links["Player 2"] as string });
    await t.advance(3000);
    expect(walksOf(t.dm)[0]).toMatchObject({ id, state: "paused" });
    expect(item("Mira").y).toBe(y);
    await ok(t.dm, W.resume, { walkId: id });
    await t.advance(10_000);
    expect(item("Mira").y).toBeLessThan(y);
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-12 the walk ends with its overview", async () => {
    await start(["Mira"], [{ x: 3000, y: 0 }]);
    const overviewId = item("Mira").overviewId;
    const other = t.db
      .select()
      .from(overview)
      .all()
      .find((o) => o.id !== overviewId)?.id;
    await ok(t.dm, OVW_INTENTS.show, { overviewId: other });
    await ok(t.dm, OVW_INTENTS.delete, { overviewId });
    await t.advance(1000);
    expect(walksOf(t.dm)).toHaveLength(0);
  });
});

describe("walks on a battle scene", () => {
  const t = table("spell-fx");
  const tok = (name: string, c = t.dm) =>
    (Object.values(c.store.records[TOKEN_TYPE] ?? {}) as TokenRecord[]).find(
      (x) => x.name === name,
    ) as TokenRecord;
  const start = (name: string, path: { x: number; y: number }[]) =>
    ok<{ walkId: string }>(t.dm, W.start, {
      kind: "map",
      sceneId: tok(name).sceneId,
      memberIds: [tok(name).id],
      path,
      speed: 1,
    });

  test("FR-WALK-06 FR-WALK-07 a cell at a time as ordinary moves: feet and trail in a fight count", async () => {
    const m = tok("Mira");
    const feet = () =>
      (Object.values(t.dm.store.records.combatant ?? {}) as CombatantRecord[]).find(
        (c) => c.tokenId === m.id && c.active,
      )?.movedFt as number;
    const before = feet();
    await start("Mira", [{ x: m.col + 3, y: m.row }]);
    await t.advance(600);
    expect(tok("Mira").col).toBe(m.col + 2);
    await t.advance(5000);
    for (const c of [t.dm, t.p1]) expect(tok("Mira", c)).toMatchObject({ col: m.col + 3 });
    expect(feet()).toBe(before + 15);
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-12 the DM's drag of a walking token wins", async () => {
    const m = tok("Mira");
    await start("Mira", [{ x: m.col - 3, y: m.row }]);
    await t.advance(100);
    await ok(t.dm, MAP_INTENTS.moveToken, { tokenId: m.id, col: 1, row: 1 });
    await t.advance(5000);
    expect(tok("Mira")).toMatchObject({ col: 1, row: 1 });
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-04 refused: half a cell, off the map", async () => {
    const m = tok("Mira");
    const send = (path: object[]) =>
      refused(t.dm, W.start, {
        kind: "map",
        sceneId: m.sceneId,
        memberIds: [m.id],
        path,
        speed: 1,
      });
    expect(await send([{ x: 1.5, y: 1 }])).toBe("invalid");
    expect(await send([{ x: 900, y: 1 }])).toBe("invalid");
  });

  const startGroup = (names: string[], path: { x: number; y: number }[]) =>
    ok<{ walkId: string }>(t.dm, W.start, {
      kind: "map",
      sceneId: tok(names[0] as string).sceneId,
      memberIds: names.map((n) => tok(n).id),
      path,
      speed: 1,
    });
  const upserts = (c: TestClient, id: string, from: number) =>
    c.frames
      .slice(from)
      .flatMap((f) => (f.type === "event" ? f.changes : []))
      .filter((x) => x.type === TOKEN_TYPE && x.id === id && x.op !== "delete").length;

  test("FR-WALK-04 FR-WALK-06 neighbours walk in formation, onto each other's cells and diagonally", async () => {
    const a = tok("Goblin Sneak");
    const b = tok("Goblin Sneak 2");
    expect([b.col - a.col, b.row - a.row]).toEqual([1, 0]);
    // The lead's first step lands on the other's cell.
    await startGroup(
      ["Goblin Sneak", "Goblin Sneak 2"],
      [
        { x: a.col + 2, y: a.row },
        { x: a.col, y: a.row - 2 },
      ],
    );
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      await t.advance(150);
      const [x, y] = [tok("Goblin Sneak"), tok("Goblin Sneak 2")];
      expect([y.col - x.col, y.row - x.row]).toEqual([1, 0]);
      seen.add(`${x.col - a.col},${x.row - a.row}`);
    }
    expect([...seen]).toEqual(["1,0", "2,0", "1,-1", "0,-2"]);
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-08 FR-WALK-09 a token in the fog: no leg, no walk, no path, not even its ID", async () => {
    const g = tok("Goblin");
    expect(tok("Goblin", t.p1)).toBeUndefined();
    const [raw, legs, dmLegs] = [t.p1.raw().length, legsOf(t.p1).length, legsOf(t.dm).length];
    const { walkId } = await start("Goblin", [{ x: g.col + 2, y: g.row }]);
    await t.advance(3000);
    expect(tok("Goblin").col).toBe(g.col + 2);
    expect(legsOf(t.dm).length).toBe(dmLegs + 2);
    expect(legsOf(t.p1).length).toBe(legs);
    const sent = t.p1.raw().slice(raw);
    for (const secret of [g.id, walkId, '"path"', "walk"]) expect(sent).not.toContain(secret);
  });

  test("FR-WALK-08 out of a player's sight: a leg only where they see both ends of it", async () => {
    // Beside Mira first, who sees 30 ft.
    const m = tok("Mira");
    const id = tok("Goblin Sneak").id;
    await ok(t.dm, MAP_INTENTS.moveToken, { tokenId: id, col: m.col + 1, row: m.row });
    await barrier(t.p1);
    const g = tok("Goblin Sneak");
    expect(tok("Goblin Sneak", t.p1)).toBeDefined();
    const from = t.p1.frames.length;
    const [mine, all] = [legsOf(t.p1).length, legsOf(t.dm).length];
    await start("Goblin Sneak", [{ x: 13, y: g.row }]);
    await t.advance(10_000);
    expect(tok("Goblin Sneak").col).toBe(13);
    expect(tok("Goblin Sneak", t.p1)).toBeUndefined();
    const seen = legsOf(t.p1).length - mine;
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(legsOf(t.dm).length - all);
    expect(seen).toBe(upserts(t.p1, g.id, from));
  });

  test("FR-WALK-12 one deleted on the way: the other walks on", async () => {
    const o = tok("Cave Ogre");
    const w = tok("Wolf");
    await startGroup(["Cave Ogre", "Wolf"], [{ x: o.col, y: o.row - 4 }]);
    await t.advance(600);
    await ok(t.dm, MAP_INTENTS.deleteToken, { tokenId: w.id });
    await barrier(t.dm);
    expect(walksOf(t.dm)[0]?.memberIds).toEqual([o.id]);
    await t.advance(5000);
    expect(tok("Cave Ogre").row).toBe(o.row - 4);
    expect(walksOf(t.dm)).toHaveLength(0);
  });

  test("FR-WALK-05 a leg one of them can't make moves nobody, and the walk ends there", async () => {
    const a = tok("Goblin 2");
    const b = tok("Goblin Lurker");
    await startGroup(["Goblin 2", "Goblin Lurker"], [{ x: a.col + 2, y: a.row }]);
    await t.advance(100);
    const [a1, b1] = [tok("Goblin 2"), tok("Goblin Lurker")];
    expect(b1.col).toBe(b.col + 1);
    // The map shrinks under them: the lead still fits, the other doesn't.
    const width = (mapWidth: number) =>
      t.db.update(scene).set({ mapWidth }).where(eq(scene.id, a.sceneId)).run();
    width((b1.col + 1) * 70);
    await t.advance(3000);
    expect(tok("Goblin 2")).toMatchObject({ col: a1.col, row: a1.row });
    expect(tok("Goblin Lurker")).toMatchObject({ col: b1.col, row: b1.row });
    expect(walksOf(t.dm)).toHaveLength(0);
    width(1400);
  });

  test("FR-WALK-08 a token a player can't see has no legs for them", async () => {
    const m = tok("Mira");
    await ok(t.dm, MAP_INTENTS.setTokenHidden, { tokenId: m.id, hidden: true });
    await barrier(t.p1);
    const n = legsOf(t.p1).length;
    await start("Mira", [{ x: m.col + 2, y: m.row }]);
    await t.advance(3000);
    expect(tok("Mira").col).toBe(m.col + 2);
    expect(legsOf(t.p1).length).toBe(n);
  });

  test("FR-WALK-12 a walk on a scene not shown goes on, and ends with its scene", async () => {
    const town = t.db.select().from(scene).where(eq(scene.name, "Town")).get();
    if (!town) throw new Error("no Town");
    const mira = () =>
      t.db
        .select()
        .from(token)
        .where(eq(token.sceneId, town.id))
        .all()
        .find((x) => x.name === "Mira");
    const m = mira();
    if (!m) throw new Error("Mira isn't in Town");
    await ok(t.dm, W.start, {
      kind: "map",
      sceneId: town.id,
      memberIds: [m.id],
      path: [{ x: m.col + 6, y: m.row }],
      speed: 1,
    });
    await t.advance(600);
    expect(mira()?.col).toBe(m.col + 2);
    expect(t.db.select().from(walk).all()).toHaveLength(1);
    t.h.s.commands.run(
      "map.deleteScene",
      { id: town.id },
      { actor: { role: "dm", playerId: null, campaignId: town.campaignId } },
    );
    await t.advance(2000);
    expect(t.db.select().from(walk).all()).toHaveLength(0);
    expect(walksOf(t.dm)).toHaveLength(0);
  });
});
