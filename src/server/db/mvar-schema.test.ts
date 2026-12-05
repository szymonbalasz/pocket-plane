// Map variants and player switches (MVAR §8, data model §162): drizzle push adds the scene columns
// and the server-only copies to an old DB without data loss; defaults keep today's behaviour;
// the copies ride the server records only, so no wire carries them (DM included).
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { SceneRecord, TokenRecord } from "@shared/scenes-map/schemas";
import { redactFog } from "../features/fog-of-war/records";
import { dmFogRecord, toFogRecord } from "../features/fog-of-war/rows";
import {
  dmStructureRecord,
  toPropRecord,
  toStructureRecord,
  withoutSeenBy,
} from "../features/scene-tools/rows";
import { redactProp, redactStructure } from "../features/scene-tools/visibility";
import { dmTokenRecord, toTokenRecord } from "../features/scenes-map/rows";
import { redactToken } from "../features/scenes-map/visibility";
import { toMirrorRecord } from "../features/token-mirrors/rows";
import { dmMirrorRecord, redactMirror } from "../features/token-mirrors/visibility";
import type { Viewer } from "../ws/records";
import { createSchema, pushSchema } from "./push";
import { prop, scene, sceneFog, sceneStructure, token, tokenMirror } from "./schema";
import { openTestDb } from "./testing";

const AT = "2026-01-01T00:00:00.000Z";

const ADDED = {
  scene: [
    "map_variants",
    "shown_variant_id",
    "players_fog",
    "players_tokens",
    "players_props",
    "players_structure",
  ],
  token: ["players_off"],
  token_mirror: ["players_off"],
  prop: ["players_off"],
  scene_structure: ["doors_off"],
  scene_fog: ["players_off"],
} as const;

const columns = (db: Database, table: string) =>
  db
    .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
    .all()
    .map((c) => c.name);

function seedRows(db: Database) {
  const ins = (sql: string, ...v: (string | number | null)[]) => db.query(sql).run(...v);
  ins(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO asset (id, campaign_id, seq, name, hash, mime, bytes, width, height, display_width, display_height, created_at) VALUES ('m', 'c1', 1, 'm', 'h', 'image/png', 1, 1, 1, 1, 1, ?)",
    AT,
  );
  ins(
    "INSERT INTO entity (id, kind, campaign_id, name, stat_block, created_at, updated_at) VALUES ('gob', 'monster', 'c1', 'Goblin', '{}', ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO scene (id, campaign_id, seq, name, map_asset_id, map_width, map_height, grid_cell_size, grid_offset_x, grid_offset_y, grid_visible, grid_color, grid_opacity, created_at, updated_at) VALUES ('s1', 'c1', 1, 'S', 'm', 1, 1, 70, 0, 0, 1, '#000000', 0.5, ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO token (id, campaign_id, scene_id, definition_id, seq, name, size, col, row, created_at, updated_at) VALUES ('t1', 'c1', 's1', 'gob', 1, 'Goblin', 'small', 3, 4, ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO token_mirror (id, campaign_id, scene_id, token_id, seq, col, row, mode, name, size, shape, created_at, updated_at) VALUES ('mi1', 'c1', 's1', 't1', 1, 5, 6, 'copy', 'Goblin', 'small', 'round', ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO prop (id, campaign_id, scene_id, seq, asset_id, col, row, w, h, created_at, updated_at) VALUES ('p1', 'c1', 's1', 1, 'm', 1, 1, 1, 1, ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO scene_structure (scene_id, campaign_id, rev, next_n, walls, doors, updated_at) VALUES ('s1', 'c1', 1, 2, '[]', '[]', ?)",
    AT,
  );
  ins(
    "INSERT INTO scene_fog (scene_id, campaign_id, fill, col0, row0, cols, rows, runs, updated_at) VALUES ('s1', 'c1', 'fogged', 0, 0, 1, 1, '', ?)",
    AT,
  );
}

describe("map variants and player switches schema (MVAR §8)", () => {
  test("FR-MVAR-01 / -20 / -26 push adds the columns to an old DB: no data loss, defaults on", async () => {
    const db = new Database(":memory:", { strict: true });
    await createSchema(db);
    for (const [table, cols] of Object.entries(ADDED)) {
      for (const c of cols) db.run(`ALTER TABLE ${table} DROP COLUMN ${c}`);
    }
    db.run("PRAGMA foreign_keys = ON");
    seedRows(db);
    const { applied } = await pushSchema(db);
    expect(applied).toBeGreaterThan(0);
    for (const [table, cols] of Object.entries(ADDED)) {
      expect(columns(db, table)).toEqual(expect.arrayContaining([...cols]));
    }
    expect(
      db
        .query(
          "SELECT name, map_variants, shown_variant_id, players_fog, players_tokens, players_props, players_structure FROM scene",
        )
        .get(),
    ).toEqual({
      name: "S",
      map_variants: "[]",
      shown_variant_id: null,
      players_fog: 1,
      players_tokens: 1,
      players_props: 1,
      players_structure: 1,
    });
    for (const t of ["token", "token_mirror", "prop", "scene_fog"]) {
      expect(db.query(`SELECT players_off FROM ${t}`).get()).toEqual({ players_off: 0 });
    }
    expect(db.query("SELECT doors_off FROM scene_structure").get()).toEqual({ doors_off: 0 });
    expect((await pushSchema(db)).applied).toBe(0);
    db.close();
  });

  test("FR-MVAR-01 / -06 a stored scene parses as the DM scene record, variants round-trip", () => {
    const d = openTestDb();
    seedRows(d.$client);
    const v = [{ id: "v1", name: "Day", assetId: "m" }];
    d.update(scene).set({ mapVariants: v, shownVariantId: "v1", playersTokens: false }).run();
    const row = d.select().from(scene).get();
    const rec = SceneRecord.parse({ ...row });
    expect(rec).toMatchObject({
      mapVariants: v,
      shownVariantId: "v1",
      playersFog: true,
      playersTokens: false,
    });
  });

  test("FR-MVAR-26 the server-only copies ride the server records only (when on): the DM wire and the player wire never carry them", () => {
    const d = openTestDb();
    seedRows(d.$client);
    d.update(token).set({ playersOff: true }).run();
    d.update(tokenMirror).set({ playersOff: true }).run();
    d.update(prop).set({ playersOff: true }).run();
    d.update(sceneStructure).set({ doorsOff: true }).run();
    d.update(sceneFog).set({ playersOff: true }).run();
    const tok = toTokenRecord(d.select().from(token).get() as typeof token.$inferSelect);
    expect(TokenRecord.safeParse(tok).success).toBe(true);
    const mir = toMirrorRecord(
      d.select().from(tokenMirror).get() as typeof tokenMirror.$inferSelect,
    );
    const pr = toPropRecord(d.select().from(prop).get() as typeof prop.$inferSelect);
    const st = toStructureRecord(
      d.select().from(sceneStructure).get() as typeof sceneStructure.$inferSelect,
    );
    // Server records: the visibility fns read the copy (ADR-0021, as `seenBy`).
    for (const r of [tok, mir, pr]) expect(r).toHaveProperty("playersOff", true);
    expect(st).toHaveProperty("doorsOff", true);
    const v: Viewer = { connId: "c", campaignId: "c1", role: "player", playerId: "p1" };
    const wires: object[] = [
      dmTokenRecord(tok),
      redactToken(tok, v),
      dmMirrorRecord(mir),
      redactMirror(mir),
      withoutSeenBy(pr),
      redactProp(pr),
      dmStructureRecord(st),
      redactStructure(st, v),
    ];
    for (const w of wires) {
      expect(w).not.toHaveProperty("playersOff");
      expect(w).not.toHaveProperty("doorsOff");
    }
    // FR-MVAR-22: the fog row's copy: on the server record, on no wire.
    const fog = toFogRecord(d.select().from(sceneFog).get() as typeof sceneFog.$inferSelect);
    expect(fog).toHaveProperty("playersOff", true);
    expect(dmFogRecord(fog)).not.toHaveProperty("playersOff");
    expect(redactFog(fog, v)).not.toHaveProperty("playersOff");
    // Off copies are absent from the server record too (only when true).
    d.update(token).set({ playersOff: false }).run();
    expect(
      toTokenRecord(d.select().from(token).get() as typeof token.$inferSelect),
    ).not.toHaveProperty("playersOff");
  });
});
