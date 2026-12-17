// MAPN §13 integration over real sockets on `map-notes`: DM + two players, one named test per
// server-side FR. Leak scans cover snapshots, live frames, acks, rejects, loads and reconnects.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import { ASSET_MANAGE_INTENTS } from "@shared/assets-pipeline/manage";
import { FOG_INTENTS } from "@shared/fog-of-war/schemas";
import {
  MAPN_INTENTS as I,
  MAP_NOTE_ICONS,
  MAP_NOTE_TYPE,
  type MapNoteRecord,
  NOTES_PER_SCENE_MAX,
  TEXT_MAX,
} from "@shared/map-notes/schemas";
import { OVW_INTENTS } from "@shared/overview-scenes/schemas";
import { MAP_INTENTS, type SceneRecord } from "@shared/scenes-map/schemas";
import { asc, eq } from "drizzle-orm";
import { closeDb, type Db, openFileDb } from "../../db/client";
import {
  asset,
  gameLogEntry,
  mapNote,
  notification,
  overview,
  player,
  scene,
} from "../../db/schema";
import { readEventLog } from "../../events/log";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { leakScan } from "../../ws/testing/convergence";
import { renamePlayer } from "../campaign-management/commands";
import { MAP_REST } from "../scenes-map/commands";
import { insertNotes } from "./testing";

const DM = { role: "dm" as const, secret: TEST_SECRET };
/** CON-44: DM 1.5 MiB (#256), players 512 KiB. */
const CEILING = { dm: 1.5 * 1024 * 1024, player: 512 * 1024 };

const barrier = async (c: TestClient) => {
  c.send({ type: "ping" });
  await c.next("pong");
};
async function intent(c: TestClient, name: string, payload: unknown) {
  const id = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === id) return f;
  }
}
async function ok<R = unknown>(c: TestClient, name: string, payload: unknown): Promise<R> {
  const f = await intent(c, name, payload);
  if (f.type !== "ack") throw new Error(`${name} rejected: ${JSON.stringify(f)}`);
  return f.result as R;
}
const code = async (c: TestClient, name: string, payload: unknown) => {
  const f = await intent(c, name, payload);
  return f.type === "reject" ? (f.code as string) : "ack";
};
const resynced = async (c: TestClient) => {
  await c.next("snapshot", 3000);
  await barrier(c);
};
const notes = (c: TestClient) =>
  Object.values(c.store.records[MAP_NOTE_TYPE] ?? {}) as MapNoteRecord[];
const noteIn = (c: TestClient, id: string) =>
  c.store.records[MAP_NOTE_TYPE]?.[id] as MapNoteRecord | undefined;
/** Map-note changes in the event frames a client got since `from`. */
const noteOps = (c: TestClient, from: number) =>
  c.frames
    .slice(from)
    .flatMap((f) => (f.type === "event" ? f.changes : []))
    .filter((ch) => ch.type === MAP_NOTE_TYPE)
    .map((ch) => `${ch.op}:${ch.id}`);

interface World {
  h: TestServer;
  db: Db;
  dir: string;
  campaignId: string;
  town: SceneRecord;
  phandalin: string;
  links: Record<string, string>;
  playerIds: Record<string, string>;
  /** `images` assets in fixture order (IMG: town, battlemap, mira, goblin, wolf, elite, …). */
  images: string[];
  trap: string;
  mill: string;
  chest: string;
}

async function world(): Promise<World> {
  const loaded = await loadBundle("map-notes", { dmSecret: TEST_SECRET, testMode: true });
  const db = openFileDb(loaded.config.dbPath);
  const players = db.select().from(player).all();
  const town = db.select().from(scene).where(eq(scene.name, "Town")).get() as SceneRecord;
  const byTitle = (t: string) =>
    (db.select().from(mapNote).where(eq(mapNote.title, t)).get() as { id: string }).id;
  const w: World = {
    h: await startTestServer({ db, fake: false, testMode: true }),
    db,
    dir: loaded.dir,
    campaignId: town.campaignId,
    town,
    phandalin: (db.select().from(overview).get() as { id: string }).id,
    links: Object.fromEntries(players.map((p) => [p.name, p.linkToken])),
    playerIds: Object.fromEntries(players.map((p) => [p.name, p.id])),
    images: db
      .select()
      .from(asset)
      .orderBy(asc(asset.seq))
      .all()
      .map((a) => a.id),
    trap: byTitle("Pressure plate"),
    mill: byTitle("The Old Mill"),
    chest: byTitle("Locked chest"),
  };
  return w;
}

async function stop(w: World) {
  await w.h.stop();
  closeDb(w.db);
  try {
    rmSync(w.dir, { recursive: true, force: true });
  } catch {
    // Windows may hold the WAL briefly; a leftover temp dir is harmless.
  }
}

describe("map notes over WS (map-notes)", () => {
  let w: World;
  const pc = (name: string) => ({ role: "player" as const, token: w.links[name] as string });
  /** Town's columns and rows (FR-MAPN-02), from its map and grid. */
  const grid = () => ({
    cols: (w.town.mapWidth - w.town.gridOffsetX) / w.town.gridCellSize,
    rows: (w.town.mapHeight - w.town.gridOffsetY) / w.town.gridCellSize,
  });
  const place = (c: TestClient, over: object = {}) =>
    intent(c, I.place, { sceneId: w.town.id, x: 3, y: 3, title: "Note", ...over });
  const placed = async (c: TestClient, over: object = {}) => {
    const f = await place(c, over);
    if (f.type !== "ack") throw new Error(`place rejected: ${JSON.stringify(f)}`);
    return (f.result as { noteId: string }).noteId;
  };
  const row = (id: string) => w.db.select().from(mapNote).where(eq(mapNote.id, id)).get();

  beforeAll(async () => {
    w = await world();
  }, 60_000);
  afterAll(() => stop(w));

  test("FR-MAPN-01 the bundle: DM sees all three notes; a player the shown scene's visible ones", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    // DM window: the active scene's notes in the snapshot; the overview's load with sync.loadScene.
    expect(
      notes(dm)
        .map((n) => n.title)
        .sort(),
    ).toEqual(["Locked chest", "Pressure plate"]);
    expect(noteIn(dm, w.trap)).toMatchObject({
      hidden: true,
      authorPlayerId: null,
      icon: "danger",
    });
    dm.loadScene(w.phandalin);
    await dm.next("ack", 3000);
    expect(noteIn(dm, w.mill)).toMatchObject({
      hidden: false,
      imageAssetIds: [w.images[1], w.images[4]],
    });
    expect(notes(p1).map((n) => n.title)).toEqual(["Locked chest"]);
    expect(leakScan(w.h.s, dm)).toEqual([]);
    expect(leakScan(w.h.s, p1)).toEqual([]);
    dm.close();
    p1.close();
  });

  test("FR-MAPN-01 place: DM and player; the ack carries the ID only; everyone sees it live", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const f = await place(p1, { title: "  Secret door?  ", text: "Knock twice", icon: "eye" });
    expect(f).toMatchObject({ type: "ack" });
    const id = (f as { result: { noteId: string } }).result.noteId;
    expect(Object.keys((f as { result: object }).result)).toEqual(["noteId"]);
    for (const c of [dm, p1, p2]) {
      await barrier(c);
      expect(noteIn(c, id)).toMatchObject({
        sceneId: w.town.id,
        x: 3,
        y: 3,
        title: "Secret door?",
        text: "Knock twice",
        icon: "eye",
        authorPlayerId: w.playerIds["Player 1"],
        authorName: "Player 1",
        hidden: false,
        imageAssetIds: [],
      });
    }
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-02 position: inside the battle map (edges in), ±16384 on an overview, ≤ 2 decimals", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const { cols, rows } = grid();
    expect(await code(dm, I.place, { sceneId: w.town.id, x: 0, y: 0, title: "Corner" })).toBe(
      "ack",
    );
    expect(await code(dm, I.place, { sceneId: w.town.id, x: cols, y: rows, title: "Far" })).toBe(
      "ack",
    );
    for (const [x, y] of [
      [-0.01, 1],
      [1, -0.01],
      [cols + 0.01, 1],
      [1, rows + 0.01],
    ]) {
      expect(await code(dm, I.place, { sceneId: w.town.id, x, y, title: "Out" })).toBe("invalid");
    }
    expect(await code(dm, I.place, { sceneId: w.town.id, x: 1.234, y: 1, title: "3 dp" })).toBe(
      "invalid",
    );
    const ov = { sceneId: w.phandalin, title: "Edge" };
    expect(await code(dm, I.place, { ...ov, x: -16384, y: 16384 })).toBe("ack");
    expect(await code(dm, I.place, { ...ov, x: 16384.01, y: 0 })).toBe("invalid");
    // Move: the same bounds, also for a player's own note.
    const own = await placed(p1);
    expect(await code(p1, I.move, { noteId: own, x: cols + 1, y: 1 })).toBe("invalid");
    expect(await code(p1, I.move, { noteId: own, x: 2.5, y: 7.25 })).toBe("ack");
    expect(row(own)).toMatchObject({ x: 2.5, y: 7.25 });
    dm.close();
    p1.close();
  });

  test("FR-MAPN-03 title 1–60 one line, trimmed; text 0–4,000 with line breaks kept", async () => {
    const dm = await w.h.live(DM);
    expect(await code(dm, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "x".repeat(61) })).toBe(
      "invalid",
    );
    expect(await code(dm, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "   " })).toBe(
      "invalid",
    );
    expect(await code(dm, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "a\nb" })).toBe(
      "invalid",
    );
    expect(
      await code(dm, I.place, {
        sceneId: w.town.id,
        x: 1,
        y: 1,
        title: "Long",
        text: "x".repeat(TEXT_MAX + 1),
      }),
    ).toBe("invalid");
    const id = await placed(dm, { title: "y".repeat(60), text: "line 1\r\nline 2\n\nline 4" });
    expect(row(id)).toMatchObject({ title: "y".repeat(60), text: "line 1\nline 2\n\nline 4" });
    dm.close();
  });

  test("FR-MAPN-04 icon: the six, default pin; anything else invalid", async () => {
    const dm = await w.h.live(DM);
    expect(row(await placed(dm))?.icon).toBe("pin");
    for (const icon of MAP_NOTE_ICONS) expect(row(await placed(dm, { icon }))?.icon).toBe(icon);
    expect(
      await code(dm, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "t", icon: "skull" }),
    ).toBe("invalid");
    dm.close();
  });

  test("FR-MAPN-05 edit: a player their own only; the DM any note; no change → no event", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const own = await placed(p1, { title: "Mine" });
    const shownDm = await placed(dm, { title: "Shown", hidden: false });
    await barrier(p2);
    expect(await code(p1, I.update, { noteId: own, title: "Mine, edited", icon: "flag" })).toBe(
      "ack",
    );
    expect(row(own)).toMatchObject({ title: "Mine, edited", icon: "flag" });
    expect(await code(p2, I.update, { noteId: own, title: "Theirs" })).toBe("forbidden");
    expect(await code(p1, I.update, { noteId: shownDm, title: "Hijack" })).toBe("forbidden");
    expect(await code(dm, I.update, { noteId: own, text: "DM was here" })).toBe("ack");
    expect(row(own)?.text).toBe("DM was here");
    const logged = readEventLog(w.db).length;
    expect(await code(dm, I.update, { noteId: own, text: "DM was here", icon: "flag" })).toBe(
      "ack",
    );
    expect(readEventLog(w.db).length).toBe(logged);
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-06 move: who may edit may move; a drop reaches everyone; same point → no event", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const own = await placed(p1);
    expect(await code(p2, I.move, { noteId: own, x: 5, y: 5 })).toBe("forbidden");
    expect(await code(p1, I.move, { noteId: own, x: 5, y: 5 })).toBe("ack");
    await barrier(p2);
    expect(noteIn(p2, own)).toMatchObject({ x: 5, y: 5 });
    expect(await code(dm, I.move, { noteId: own, x: 6, y: 6.5 })).toBe("ack");
    await barrier(p1);
    expect(noteIn(p1, own)).toMatchObject({ x: 6, y: 6.5 });
    const logged = readEventLog(w.db).length;
    expect(await code(dm, I.move, { noteId: own, x: 6, y: 6.5 })).toBe("ack");
    expect(readEventLog(w.db).length).toBe(logged);
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-07 delete: a player their own, the DM any; gone for everyone", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const a = await placed(p1);
    const b = await placed(p1);
    expect(await code(p2, I.delete, { noteId: a })).toBe("forbidden");
    expect(await code(p1, I.delete, { noteId: a })).toBe("ack");
    expect(await code(dm, I.delete, { noteId: b })).toBe("ack");
    for (const c of [dm, p1, p2]) {
      await barrier(c);
      expect(noteIn(c, a)).toBeUndefined();
      expect(noteIn(c, b)).toBeUndefined();
    }
    expect(row(a)).toBeUndefined();
    expect(await code(dm, I.delete, { noteId: a })).toBe("not_found");
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-09 DM notes start hidden; Show / Hide; same state → no event", async () => {
    const dm = await w.h.live(DM);
    const id = await placed(dm);
    expect(row(id)?.hidden).toBe(true);
    expect(row(await placed(dm, { hidden: false }))?.hidden).toBe(false);
    expect(await code(dm, I.setHidden, { noteId: id, hidden: false })).toBe("ack");
    expect(row(id)?.hidden).toBe(false);
    const logged = readEventLog(w.db).length;
    expect(await code(dm, I.setHidden, { noteId: id, hidden: false })).toBe("ack");
    expect(readEventLog(w.db).length).toBe(logged);
    expect(await code(dm, I.setHidden, { noteId: id, hidden: true })).toBe("ack");
    expect(row(id)?.hidden).toBe(true);
    dm.close();
  });

  test("FR-MAPN-10 player notes are never hidden: `hidden` from a player → forbidden; Hide a player's note → invalid", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    expect(
      await code(p1, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "t", hidden: false }),
    ).toBe("forbidden");
    expect(
      await code(p1, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "t", hidden: true }),
    ).toBe("forbidden");
    const own = await placed(p1);
    expect(await code(dm, I.setHidden, { noteId: own, hidden: true })).toBe("invalid");
    expect(await code(p1, I.setHidden, { noteId: own, hidden: true })).toBe("forbidden");
    expect(row(own)?.hidden).toBe(false);
    dm.close();
    p1.close();
  });

  test("FR-MAPN-11 hidden note never reaches a player: snapshot, live, ack, reject, load, reconnect", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    // Two images no player gets anywhere else in the bundle (goblin, elite).
    const secretImages = [w.images[3] as string, w.images[5] as string];
    const hidden = await placed(dm, {
      title: "Sealed vault",
      text: "Password is mellon",
      imageAssetIds: [secretImages[0]],
    });
    // Pictures added to a hidden note, and to the fixture's hidden trap.
    await ok(dm, I.update, { noteId: hidden, imageAssetIds: secretImages });
    await ok(dm, I.update, { noteId: w.trap, imageAssetIds: [secretImages[1]] });
    await ok(dm, I.move, { noteId: hidden, x: 9, y: 9 });
    // A player naming them gets not_found, the same as an unknown ID.
    expect(await code(p1, I.update, { noteId: hidden, title: "x" })).toBe("not_found");
    // DM loads of the shown and another scene: DM only.
    dm.loadScene(w.town.id);
    await dm.next("ack", 3000);
    // Reconnect: a fresh snapshot.
    const p1b = await w.h.live(pc("Player 1"));
    const secrets = [hidden, w.trap, "Sealed vault", "mellon", "Pressure plate", ...secretImages];
    for (const c of [p1, p2, p1b]) {
      await barrier(c);
      expect(secrets.filter((s) => c.raw().includes(s))).toEqual([]);
      expect(leakScan(w.h.s, c)).toEqual([]);
    }
    expect(noteIn(dm, hidden)).toMatchObject({ imageAssetIds: secretImages });
    expect(leakScan(w.h.s, dm)).toEqual([]);
    for (const c of [dm, p1, p2, p1b]) c.close();
  });

  test("FR-MAPN-11 a player naming a hidden note gets not_found on every intent (no existence leak)", async () => {
    const p1 = await w.h.live(pc("Player 1"));
    for (const [name, payload] of [
      [I.update, { noteId: w.trap, title: "x" }],
      [I.update, { noteId: w.trap, imageAssetIds: [] }],
      [I.move, { noteId: w.trap, x: 1, y: 1 }],
      [I.setHidden, { noteId: w.trap, hidden: false }],
      [I.delete, { noteId: w.trap }],
      [I.delete, { noteId: "no-such-note" }],
    ] as const) {
      expect(await code(p1, name, payload)).toBe("not_found");
    }
    expect(row(w.trap)).toMatchObject({ hidden: true, title: "Pressure plate" });
    expect(p1.raw()).not.toContain("Pressure plate");
    p1.close();
  });

  test("FR-MAPN-11 scene gate: a player places on and sees the shown battle scene or overview only", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    // Phandalin isn't shown: no place, no mill, no note there by ID.
    expect(await code(p1, I.place, { sceneId: w.phandalin, x: 1, y: 1, title: "t" })).toBe(
      "not_found",
    );
    expect(await code(p1, I.place, { sceneId: "no-such-scene", x: 1, y: 1, title: "t" })).toBe(
      "not_found",
    );
    expect(await code(p1, I.delete, { noteId: w.mill })).toBe("not_found");
    expect(noteIn(p1, w.mill)).toBeUndefined();
    // Show the overview: the mill (shown, two pictures) arrives; Town's notes leave.
    dm.intent(OVW_INTENTS.show, { overviewId: w.phandalin });
    await resynced(p1);
    expect(notes(p1).map((n) => n.id)).toEqual([w.mill]);
    expect(noteIn(p1, w.mill)?.imageAssetIds).toEqual([
      w.images[1] as string,
      w.images[4] as string,
    ]);
    const there = await placed(p1, { sceneId: w.phandalin, x: -200.5, y: 300 });
    expect(row(there)).toMatchObject({ sceneId: w.phandalin, hidden: false });
    // Town is no longer shown: the player's own Town note answers not_found.
    expect(await code(p1, I.update, { noteId: w.chest, title: "x" })).toBe("not_found");
    expect(leakScan(w.h.s, p1)).toEqual([]);
    dm.intent(MAP_INTENTS.activateScene, { sceneId: w.town.id });
    await resynced(p1);
    expect(noteIn(p1, w.mill)).toBeUndefined();
    expect(noteIn(p1, w.chest)).toBeDefined();
    dm.close();
    p1.close();
  });

  test("FR-MAPN-12 fog doesn't apply: a shown note under full fog still reaches players", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const id = await placed(dm, { hidden: false, title: "Under the fog" });
    await ok(dm, FOG_INTENTS.setAll, { sceneId: w.town.id, fogged: true });
    const p1b = await w.h.live(pc("Player 1"));
    for (const c of [p1, p1b]) {
      await barrier(c);
      expect(noteIn(c, id)?.title).toBe("Under the fog");
    }
    await ok(dm, FOG_INTENTS.setAll, { sceneId: w.town.id, fogged: false });
    for (const c of [dm, p1, p1b]) c.close();
  });

  test("FR-MAPN-13 Hide → delete, Show → upsert for every player", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const id = await placed(dm, { title: "Clue", imageAssetIds: [w.images[2]] });
    const from = [p1.frames.length, p2.frames.length];
    await ok(dm, I.setHidden, { noteId: id, hidden: false });
    for (const c of [p1, p2]) {
      await barrier(c);
      expect(noteIn(c, id)).toMatchObject({ title: "Clue", imageAssetIds: [w.images[2]] });
    }
    await ok(dm, I.setHidden, { noteId: id, hidden: true });
    for (const [i, c] of [p1, p2].entries()) {
      await barrier(c);
      expect(noteIn(c, id)).toBeUndefined();
      expect(noteOps(c, from[i] as number)).toEqual([`upsert:${id}`, `delete:${id}`]);
    }
    // While hidden, an edit reaches no player.
    const quiet = [p1.frames.length, p2.frames.length];
    await ok(dm, I.update, { noteId: id, title: "Clue, edited" });
    for (const [i, c] of [p1, p2].entries()) {
      await barrier(c);
      expect(noteOps(c, quiet[i] as number)).toEqual([]);
    }
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-14 pictures: DM only, ≤ 4, the campaign's images; used → can't delete, listed in Used in", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const own = await placed(p1);
    expect(
      await code(p1, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "t", imageAssetIds: [] }),
    ).toBe("forbidden");
    expect(await code(p1, I.update, { noteId: own, imageAssetIds: [w.images[0]] })).toBe(
      "forbidden",
    );
    // The DM may add pictures to a player's note.
    expect(await code(dm, I.update, { noteId: own, imageAssetIds: [w.images[0]] })).toBe("ack");
    expect(row(own)?.imageAssetIds).toEqual([w.images[0] as string]);
    const five = w.images.slice(0, 5);
    expect(five.length).toBe(5);
    expect(await code(dm, I.update, { noteId: own, imageAssetIds: five })).toBe("invalid");
    expect(
      await code(dm, I.update, { noteId: own, imageAssetIds: [w.images[0], w.images[0]] }),
    ).toBe("invalid");
    expect(await code(dm, I.update, { noteId: own, imageAssetIds: ["no-such-asset"] })).toBe(
      "not_found",
    );
    expect(await code(dm, I.update, { noteId: own, imageAssetIds: w.images.slice(0, 4) })).toBe(
      "ack",
    );
    // The mill's wolf picture: in use, named by the note's title.
    const wolf = w.images[4] as string;
    const uses = await ok<{ uses: { kind: string; name: string }[] }>(
      dm,
      ASSET_MANAGE_INTENTS.uses,
      {
        assetId: wolf,
      },
    );
    expect(uses.uses).toContainEqual({ kind: "map note", name: "The Old Mill" });
    const del = await intent(dm, ASSET_MANAGE_INTENTS.delete, { assetId: wolf });
    expect(del).toMatchObject({ type: "reject", code: "conflict" });
    expect((del as { message: string }).message).toContain("The Old Mill (map note)");
    await ok(dm, I.update, { noteId: own, imageAssetIds: [] });
    dm.close();
    p1.close();
  });

  test("FR-MAPN-23 deleting a scene or an overview deletes its notes, in the same event", async () => {
    const dm = await w.h.live(DM);
    const run = <R>(name: string, input: unknown) =>
      w.h.s.commands.run(name, input, {
        actor: { role: "dm", playerId: null, campaignId: w.campaignId },
      }) as R;
    const cellar = run<SceneRecord>(MAP_REST.duplicateScene, { id: w.town.id });
    const a = await placed(dm, { sceneId: cellar.id });
    const b = await placed(dm, { sceneId: cellar.id, hidden: false });
    await barrier(dm);
    // The copy brought Town's DM notes (FR-MAPN-24); all of them go with the scene.
    const onCellar = w.db
      .select()
      .from(mapNote)
      .where(eq(mapNote.sceneId, cellar.id))
      .all()
      .map((n) => `delete:${n.id}`);
    expect(onCellar.length).toBeGreaterThanOrEqual(2);
    const from = dm.frames.length;
    run(MAP_REST.deleteScene, { id: cellar.id });
    await barrier(dm);
    expect(dm.frames.slice(from).filter((f) => f.type === "event").length).toBe(1);
    expect(noteOps(dm, from).sort()).toEqual(onCellar.sort());
    expect(row(a)).toBeUndefined();
    expect(row(b)).toBeUndefined();
    expect(w.db.select().from(mapNote).where(eq(mapNote.sceneId, cellar.id)).all()).toEqual([]);

    const { overviewId } = await ok<{ overviewId: string }>(dm, OVW_INTENTS.create, {
      name: "Region",
    });
    const c = await placed(dm, { sceneId: overviewId, x: 10, y: 10 });
    await ok(dm, OVW_INTENTS.delete, { overviewId });
    expect(row(c)).toBeUndefined();
    dm.close();
  });

  test("FR-MAPN-24 duplicating a scene or an overview copies the DM's notes, hidden kept; players' stay", async () => {
    const dm = await w.h.live(DM);
    const run = <R>(name: string, input: unknown) =>
      w.h.s.commands.run(name, input, {
        actor: { role: "dm", playerId: null, campaignId: w.campaignId },
      }) as R;
    const src = w.db.select().from(mapNote).where(eq(mapNote.sceneId, w.town.id)).all();
    const copy = run<SceneRecord>(MAP_REST.duplicateScene, { id: w.town.id });
    const copied = w.db.select().from(mapNote).where(eq(mapNote.sceneId, copy.id)).all();
    const dmSrc = src.filter((n) => n.authorPlayerId === null);
    expect(copied.length).toBe(dmSrc.length);
    expect(copied.every((n) => n.authorPlayerId === null)).toBe(true);
    const sig = (n: (typeof src)[number]) =>
      `${n.title}|${n.hidden}|${n.x},${n.y}|${n.imageAssetIds}`;
    expect(copied.map(sig).sort()).toEqual(dmSrc.map(sig).sort());
    expect(copied.some((n) => n.hidden)).toBe(true);
    expect(copied.map((n) => n.id).filter((id) => src.some((s) => s.id === id))).toEqual([]);
    run(MAP_REST.deleteScene, { id: copy.id });

    // Overview: the mill (DM) comes along, the player's stays behind.
    dm.intent(OVW_INTENTS.show, { overviewId: w.phandalin });
    await barrier(dm);
    const p1 = await w.h.live(pc("Player 1"));
    await placed(p1, { sceneId: w.phandalin, x: 1, y: 1, title: "Ours" });
    const { overviewId } = await ok<{ overviewId: string }>(dm, OVW_INTENTS.duplicate, {
      overviewId: w.phandalin,
    });
    const on = (id: string) => w.db.select().from(mapNote).where(eq(mapNote.sceneId, id)).all();
    const onCopy = on(overviewId);
    const dmOnSource = on(w.phandalin).filter((n) => n.authorPlayerId === null);
    expect(onCopy.map(sig).sort()).toEqual(dmOnSource.map(sig).sort());
    expect(onCopy.map((n) => n.title)).not.toContain("Ours");
    expect(onCopy.find((n) => n.title === "The Old Mill")).toMatchObject({
      hidden: false,
      imageAssetIds: [w.images[1], w.images[4]],
    });
    await ok(dm, OVW_INTENTS.delete, { overviewId });
    dm.intent(MAP_INTENTS.activateScene, { sceneId: w.town.id });
    await resynced(p1);
    dm.close();
    p1.close();
  });

  test("FR-MAPN-25 a note keeps its author's name as placed", async () => {
    const p2 = await w.h.live(pc("Player 2"));
    const id = await placed(p2, { title: "From two" });
    w.h.s.commands.run(
      renamePlayer.name,
      { id: w.playerIds["Player 2"], name: "Player Two" },
      { actor: { role: "dm", playerId: null, campaignId: w.campaignId } },
    );
    expect(row(id)).toMatchObject({
      authorPlayerId: w.playerIds["Player 2"],
      authorName: "Player 2",
    });
    expect(row(w.chest)?.authorName).toBe("Player 1");
    expect(row(w.trap)?.authorName).toBe("DM");
    w.h.s.commands.run(
      renamePlayer.name,
      { id: w.playerIds["Player 2"], name: "Player 2" },
      { actor: { role: "dm", playerId: null, campaignId: w.campaignId } },
    );
    p2.close();
  });

  test("FR-MAPN-26 every intent: one logged event each; nothing in the game log or notifications", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const log0 = readEventLog(w.db).length;
    const game0 = w.db.select().from(gameLogEntry).all().length;
    const notes0 = w.db.select().from(notification).all().length;
    const id = await placed(dm);
    await ok(dm, I.update, { noteId: id, title: "Renamed" });
    await ok(dm, I.move, { noteId: id, x: 4, y: 4 });
    await ok(dm, I.setHidden, { noteId: id, hidden: false });
    await ok(dm, I.delete, { noteId: id });
    const own = await placed(p1);
    await ok(p1, I.delete, { noteId: own });
    const types = readEventLog(w.db)
      .slice(log0)
      .map((e) => e.type);
    expect(types).toEqual([
      "MapNotePlaced",
      "MapNoteUpdated",
      "MapNoteMoved",
      "MapNoteVisibilitySet",
      "MapNoteDeleted",
      "MapNotePlaced",
      "MapNoteDeleted",
    ]);
    expect(w.db.select().from(gameLogEntry).all().length).toBe(game0);
    expect(w.db.select().from(notification).all().length).toBe(notes0);
    dm.close();
    p1.close();
  });
});

describe("map note caps and CON-44 (map-notes)", () => {
  let w: World;
  const pc = (name: string) => ({ role: "player" as const, token: w.links[name] as string });

  beforeAll(async () => {
    w = await world();
  }, 60_000);
  afterAll(() => stop(w));

  test("FR-MAPN-08 caps counted apart: 100 DM notes refuse the DM's 101st; a player's first still goes in", async () => {
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const p2 = await w.h.live(pc("Player 2"));
    const dmHeld = w.db.select().from(mapNote).where(eq(mapNote.sceneId, w.town.id)).all();
    const dmOnTown = dmHeld.filter((n) => n.authorPlayerId === null).length;
    const pOnTown = dmHeld.length - dmOnTown;
    insertNotes(w.db, {
      prefix: "cap-dm",
      count: NOTES_PER_SCENE_MAX - dmOnTown,
      campaignId: w.campaignId,
      sceneId: w.town.id,
    });
    const place = (c: TestClient) =>
      intent(c, I.place, { sceneId: w.town.id, x: 1, y: 1, title: "One more" });
    expect(await place(dm)).toMatchObject({
      type: "reject",
      code: "conflict",
      message: "This map has 100 notes",
    });
    expect(await place(p1)).toMatchObject({ type: "ack" });
    // Players fill their own 100; the refusal says nothing about the DM's hidden notes.
    insertNotes(w.db, {
      prefix: "cap-p",
      count: NOTES_PER_SCENE_MAX - pOnTown - 1,
      campaignId: w.campaignId,
      sceneId: w.town.id,
      authorPlayerId: w.playerIds["Player 2"],
      authorName: "Player 2",
    });
    expect(await place(p2)).toMatchObject({
      type: "reject",
      code: "conflict",
      message: "This map has 100 notes",
    });
    // Another scene has room per scene; the campaign cap (2,000 DM notes) still counts apart.
    expect(await code(dm, I.place, { sceneId: w.phandalin, x: 1, y: 1, title: "Room here" })).toBe(
      "ack",
    );
    const dmTotal = w.db
      .select()
      .from(mapNote)
      .all()
      .filter((n) => n.authorPlayerId === null).length;
    insertNotes(w.db, {
      prefix: "cap-campaign",
      count: 2000 - dmTotal,
      campaignId: w.campaignId,
      sceneId: "elsewhere",
    });
    const f = await intent(dm, I.place, { sceneId: w.phandalin, x: 2, y: 2, title: "Too many" });
    expect(f).toMatchObject({
      type: "reject",
      code: "conflict",
      message: "This campaign has 2,000 notes",
    });
    w.db.delete(mapNote).where(eq(mapNote.sceneId, "elsewhere")).run();
    for (const c of [dm, p1, p2]) c.close();
  });

  test("FR-MAPN-08 FR-TRAP-14 CON-44 at the caps: 100 DM + 100 player notes, longest text, 4 pictures and a trap each", async () => {
    // Town at both caps with the widest rows: 60-char titles, 4,000-char text, DM rows with 4 images.
    w.db.delete(mapNote).where(eq(mapNote.sceneId, w.town.id)).run();
    const images = w.images.slice(0, 4);
    insertNotes(w.db, {
      prefix: "con44-dm",
      count: NOTES_PER_SCENE_MAX,
      campaignId: w.campaignId,
      sceneId: w.town.id,
      hidden: false,
      title: "t".repeat(60),
      text: "x".repeat(TEXT_MAX),
      imageAssetIds: images,
      // TRAP §12: the widest trap (a custom roll, exhaustion; ≤ 300 B), DM notes only.
      trap: {
        roll: { kind: "custom", key: null, expression: "1d20+10+1d4+1d6+1d8+1d10+1d12" },
        dc: 40,
        dcShown: true,
        mode: "disadvantage",
        results: "public",
        outcome: {
          damage: { expression: "10d10+10d12+999", type: "bludgeoning" },
          onSuccess: "half",
          condition: { key: "exhaustion", level: 6 },
        },
      },
    });
    insertNotes(w.db, {
      prefix: "con44-p",
      count: NOTES_PER_SCENE_MAX,
      campaignId: w.campaignId,
      sceneId: w.town.id,
      authorPlayerId: w.playerIds["Player 1"],
      authorName: "Player 1",
      title: "t".repeat(60),
      text: "x".repeat(TEXT_MAX),
    });
    const dm = await w.h.live(DM);
    const p1 = await w.h.live(pc("Player 1"));
    const bytes = (o: unknown) => Buffer.byteLength(JSON.stringify(o), "utf8");
    const snap = (c: TestClient) => bytes(c.frames.find((x) => x.type === "snapshot"));
    const dmNotes = notes(dm);
    const widest = Math.max(...dmNotes.map(bytes));
    const measured = {
      dmSnapshot: snap(dm),
      playerSnapshot: snap(p1),
      dmNotesPart: bytes(dm.store.records[MAP_NOTE_TYPE]),
      playerNotesPart: bytes(p1.store.records[MAP_NOTE_TYPE]),
      widest,
      notes: dmNotes.length,
    };
    // MAPN §12 (#478): a row ≤ 4.5 KB (measured 1,495 B at 1,000 characters, #477). 200 notes
    // at every cap, every text full ≈ 900 KB: accepted by the DM as a worst case nobody reaches,
    // so the snapshot figures are recorded against CON-44's ceilings, not failed on.
    expect(measured.notes).toBe(200);
    expect(notes(p1).length).toBe(200);
    // TRAP §12: + a trap on each DM row (the widest measured 4,786 B with one, build/traps).
    expect(measured.widest).toBeLessThan(4900);
    console.log(
      "MAPN CON-44 (recorded, #478)",
      JSON.stringify({ ...measured, ceilingDm: CEILING.dm, ceilingPlayer: CEILING.player }),
    );
    dm.close();
    p1.close();
  }, 30_000);
});
