import { afterAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { closeDb } from "@server/db/client";
import { asset, player, prop, scene, sceneFog, sceneStructure, token } from "@server/db/schema";
import { asc } from "drizzle-orm";
import { loadBundle } from "../../index";
import { HARBOUR } from "./harbour";

const dirs: string[] = [];
afterAll(() => {
  Bun.gc(true);
  for (const d of dirs) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      // Windows: a closed SQLite handle can linger until GC; a leftover OS temp dir is harmless.
    }
  }
});

describe("map-variants fixtures (MVAR §13)", () => {
  test("MVAR §13 bundle `map-variants` loads from empty: Harbour active on the day map, Mira (player-1), Goblin, barrel, wall + door, partial fog; same IDs twice", async () => {
    const load = async () => {
      const r = await loadBundle("map-variants");
      dirs.push(r.dir);
      const db = r.openDb();
      const out = {
        manifest: r.manifest.fixtures,
        scenes: db.select().from(scene).all(),
        assets: db.select().from(asset).orderBy(asc(asset.seq)).all(),
        players: db.select().from(player).all(),
        tokens: db.select().from(token).orderBy(asc(token.seq)).all(),
        props: db.select().from(prop).all(),
        structure: db.select().from(sceneStructure).all(),
        fog: db.select().from(sceneFog).all(),
      };
      closeDb(db);
      return out;
    };
    const a = await load();
    expect(a.manifest.at(-1)).toBe("harbour");
    expect(a.players.map((p) => p.name).sort()).toEqual(["Player 1", "Player 2"]);

    // Three same-size maps, by name.
    const maps = Object.fromEntries(a.assets.map((x) => [x.name, x]));
    for (const n of ["harbour-day", "harbour-night", "harbour-roofs"]) {
      expect(maps[n]).toMatchObject({ width: 1400, height: 980 });
    }

    const harbour = a.scenes.find((s) => s.name === HARBOUR.scene);
    expect(harbour).toMatchObject({
      active: true,
      mapAssetId: maps["harbour-day"]?.id,
      mapWidth: 1400,
      mapHeight: 980,
      // FR-MVAR-20: switches default on.
      playersFog: true,
      playersTokens: true,
      playersProps: true,
      playersStructure: true,
    });

    // FR-MVAR-01 / -02: Day (shown, the current map), Night, Roofs off.
    expect(harbour?.mapVariants.map((v) => [v.name, v.assetId])).toEqual([
      ["Day", maps["harbour-day"]?.id as string],
      ["Night", maps["harbour-night"]?.id as string],
      ["Roofs off", maps["harbour-roofs"]?.id as string],
    ]);
    expect(harbour?.shownVariantId).toBe(harbour?.mapVariants[0]?.id as string);

    const p1 = a.players.find((p) => p.name === "Player 1");
    const onHarbour = a.tokens.filter((t) => t.sceneId === harbour?.id);
    expect(
      onHarbour.map(({ name, col, row, ownerPlayerId, playersOff }) => ({
        name,
        col,
        row,
        ownerPlayerId,
        playersOff,
      })),
    ).toEqual([
      { name: "Mira", ...HARBOUR.mira, ownerPlayerId: p1?.id as string, playersOff: false },
      { name: "Goblin", ...HARBOUR.goblin, ownerPlayerId: null, playersOff: false },
    ]);
    // Partial fog: Mira (column 4) seen by both players, the Goblin (column 14) by none.
    expect(onHarbour[0]?.seenBy?.length).toBe(2);
    expect(onHarbour[1]?.seenBy).toEqual([]);

    expect(a.props).toHaveLength(1);
    expect(a.props[0]).toMatchObject({ sceneId: harbour?.id, ...HARBOUR.barrel, hidden: false });
    const st = a.structure.find((s) => s.sceneId === harbour?.id);
    expect(st?.walls.map(([, ...seg]) => seg)).toEqual(HARBOUR.walls.map((w) => [...w]));
    expect(st?.doors.map(([, x1, y1, x2, y2]) => [x1, y1, x2, y2])).toEqual([[...HARBOUR.door]]);
    expect(st?.doorsOff).toBe(false);
    expect(a.fog.find((f) => f.sceneId === harbour?.id)?.playersOff).toBe(false);

    // FR-FIX-08: a second load gives the same IDs.
    const b = await load();
    expect(b.scenes.map((s) => s.id)).toEqual(a.scenes.map((s) => s.id));
    expect(b.tokens.map((t) => t.id)).toEqual(a.tokens.map((t) => t.id));
    expect(b.assets.map((x) => x.id)).toEqual(a.assets.map((x) => x.id));
  }, 60_000);
});
