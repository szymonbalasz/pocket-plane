// SET §13 Integration, over real sockets: the options shown in two places (Settings and the fog bar,
// Ruler panel, Game log gear) are one record each, so a change reaches every DM tab; Party vision
// and Diagonals work with no scene open; a player is refused every campaign option; and no raw frame
// a player gets, through all of it, holds the reference folder.
import { afterEach, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { loadBundle } from "@fixtures/index";
import { GEMS_FEATURE } from "@shared/campaign-management/features";
import { SET_ALERT_SOUND_INTENT } from "@shared/campaign-management/table-state";
import { categoryPublic, type GameLogSettingsRecord } from "@shared/dice-roll-log/schemas";
import { FOG_INTENTS } from "@shared/fog-of-war/schemas";
import { SCN_INTENTS } from "@shared/scene-tools/schemas";
import { eq } from "drizzle-orm";
import { closeDb, openFileDb } from "../../db/client";
import { campaign, player } from "../../db/schema";
import { startTestServer, type TestClient } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { SET_FEATURE_INTENT } from "./features";

const DM = { role: "dm" as const, secret: TEST_SECRET };
const SET_CATEGORY = "dice.setCategoryPublic";
const FOLDER = "/srv/secret-notes-of-the-vale";

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

async function start(bundle: string) {
  const loaded = await loadBundle(bundle, { dmSecret: TEST_SECRET, testMode: true });
  const db = openFileDb(loaded.config.dbPath);
  const cid = db.select().from(campaign).where(eq(campaign.active, true)).get()?.id as string;
  db.update(campaign).set({ referenceDir: FOLDER }).where(eq(campaign.id, cid)).run();
  const token = db.select().from(player).where(eq(player.name, "Player 1")).get()
    ?.linkToken as string;
  const h = await startTestServer({ db, fake: false });
  stops.push(async () => {
    await h.stop();
    closeDb(db);
    try {
      rmSync(loaded.dir, { recursive: true, force: true });
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  });
  return { h, cid, P1: { role: "player" as const, token } };
}

async function answer(c: TestClient, name: string, payload: unknown) {
  const id = c.intent(name, payload);
  for (;;) {
    const f = await c.next(undefined, 1500);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === id) return f;
  }
}

async function until(pred: () => boolean, ms = 1000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(10);
  }
}

const rows = (c: TestClient, type: string) =>
  Object.values(c.store.records[type] ?? {}) as Record<string, unknown>[];
const partyVision = (c: TestClient) => rows(c, "fog-settings")[0]?.partyVision === true;
const diagonals = (c: TestClient) => rows(c, "map-settings")[0]?.diagonalRule;
const attackPublic = (c: TestClient) => {
  const row = rows(c, "game-log-settings")[0] as unknown as GameLogSettingsRecord | undefined;
  return row ? categoryPublic(row, "attack") : undefined;
};

describe("Settings → Campaign over WS (SET §13)", () => {
  test("FR-SET-10 two places, one record; FR-SET-12 no scene: Party vision, Diagonals and a roll kind set in one DM tab show in the other within a second, with no scene open", async () => {
    const { h } = await start("base");
    const a = await h.live(DM);
    const b = await h.live(DM);
    expect(rows(a, "scene")).toEqual([]);
    const was = attackPublic(b);
    for (const on of [true, false]) {
      expect((await answer(a, FOG_INTENTS.setPartyVision, { on })).type).toBe("ack");
      await until(() => partyVision(a) === on && partyVision(b) === on);
    }
    expect((await answer(b, SCN_INTENTS.setDiagonalRule, { rule: "5" })).type).toBe("ack");
    await until(() => diagonals(a) === "5" && diagonals(b) === "5");
    const next = !was;
    expect((await answer(a, SET_CATEGORY, { category: "attack", public: next })).type).toBe("ack");
    await until(() => attackPublic(a) === next && attackPublic(b) === next);
    // One row each: no second copy of any value.
    for (const type of ["fog-settings", "map-settings", "game-log-settings"]) {
      expect(`${type}: ${rows(a, type).length}`).toBe(`${type}: 1`);
    }
  });

  test("SET §10 §13 leak: a player is refused every campaign option; no raw frame they get (snapshot, events, rejects, resync, reconnect) holds the reference folder", async () => {
    const { h, P1 } = await start("settings");
    const dm = await h.live(DM);
    const p1 = await h.live(P1);
    const options: [string, unknown][] = [
      [SET_FEATURE_INTENT, { feature: GEMS_FEATURE, on: true }],
      [SET_CATEGORY, { category: "attack", public: true }],
      [FOG_INTENTS.setPartyVision, { on: true }],
      [SCN_INTENTS.setDiagonalRule, { rule: "5" }],
      [SET_ALERT_SOUND_INTENT, { alert: "turn", sound: "none" }],
    ];
    for (const [name, payload] of options) {
      expect(await answer(p1, name, payload)).toMatchObject({ type: "reject", code: "forbidden" });
    }
    for (const [name, payload] of options) {
      expect(`${name}: ${(await answer(dm, name, payload)).type}`).toBe(`${name}: ack`);
    }
    await until(() => partyVision(p1) && diagonals(p1) === "5");
    const again = await h.live(P1);
    for (const c of [p1, again]) {
      expect(c.raw().length).toBeGreaterThan(0);
      expect(c.raw()).not.toContain("secret-notes-of-the-vale");
      expect(c.raw()).not.toContain("referenceDir");
    }
  });
});
