import { afterAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { closeDb } from "@server/db/client";
import { asset, prop, scene } from "@server/db/schema";
import { asc } from "drizzle-orm";
import { loadBundle } from "../../index";
import { HARBOUR } from "../map-variants/harbour";
import { PROPX_CANOPY } from "./canopy";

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

describe("prop-tools fixtures (PROPX §13)", () => {
  test("PROPX §13 bundle `prop-tools` loads from empty: barrel, chest, map-covering over-token canopy on Harbour; same IDs twice", async () => {
    const load = async () => {
      const r = await loadBundle("prop-tools");
      dirs.push(r.dir);
      const db = r.openDb();
      const out = {
        manifest: r.manifest.fixtures,
        scenes: db.select().from(scene).all(),
        assets: db.select().from(asset).orderBy(asc(asset.seq)).all(),
        props: db.select().from(prop).orderBy(asc(prop.seq)).all(),
      };
      closeDb(db);
      return out;
    };
    const a = await load();
    expect(a.manifest.slice(-2)).toEqual(["harbour", "propx-canopy"]);
    const img = Object.fromEntries(a.assets.map((x) => [x.name, x]));
    expect(img["prop-canopy"]).toMatchObject({ width: 1400, height: 980 });
    const harbour = a.scenes.find((s) => s.name === HARBOUR.scene);
    expect(harbour?.active).toBe(true);
    const onHarbour = a.props.filter((p) => p.sceneId === harbour?.id);
    expect(onHarbour.map((p): unknown[] => [p.assetId, p.col, p.row, p.w, p.h])).toEqual([
      [img["prop-barrel"]?.id, HARBOUR.barrel.col, HARBOUR.barrel.row, 1, 1],
      [img["prop-chest"]?.id, PROPX_CANOPY.chest.col, PROPX_CANOPY.chest.row, 1, 1],
      // FR-PROPX-02: the map's cells (1400 × 980 at 70 px = 20 × 14).
      [img["prop-canopy"]?.id, 0, 0, 20, 14],
    ]);
    const canopy = onHarbour[2];
    expect(canopy).toMatchObject({
      coversMap: true,
      overhead: true,
      hidden: false,
      dmHidden: false,
      fogged: false,
    });
    expect(canopy?.seenBy?.length).toBe(2);
    // The chest sits in the revealed half: both players see it.
    expect(onHarbour[1]).toMatchObject({ overhead: false, coversMap: false, fogged: false });
    const b = await load();
    expect(b.props.map((p) => p.id)).toEqual(a.props.map((p) => p.id));
  });
});
