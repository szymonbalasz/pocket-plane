// area-spells §8 (data model §169): drizzle push adds `card_saves` and `hp_change.save_step` to a
// DB from before them, without touching its rows; one record per card, gone with its encounter.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createSchema, pushSchema } from "./push";

const AT = "2026-01-01T00:00:00.000Z";
const names = (db: Database, table: string) =>
  db
    .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
    .all()
    .map((c) => c.name);

async function seeded(old: boolean) {
  const db = new Database(":memory:", { strict: true });
  await createSchema(db);
  if (old) {
    db.run("DROP TABLE card_saves");
    db.run("ALTER TABLE hp_change DROP COLUMN save_step");
  }
  db.run("PRAGMA foreign_keys = ON");
  const ins = (sql: string, ...v: string[]) => db.query(sql).run(...v);
  ins(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO encounter (id, campaign_id, seq, name, status, created_at, updated_at) VALUES ('e1', 'c1', 1, 'E', 'started', ?, ?)",
    AT,
    AT,
  );
  ins(
    "INSERT INTO notification (id, campaign_id, seq, kind, audience, text, payload, state, created_at, updated_at) VALUES ('n1', 'c1', 1, 'damage-card', 'dm', 'x', '{}', 'pending', ?, ?)",
    AT,
    AT,
  );
  return { db, ins };
}

test("FR-AREA-13 FR-AREA-19 push adds card_saves and hp_change.save_step to an older DB; a second boot changes nothing", async () => {
  const { db } = await seeded(true);
  expect((await pushSchema(db)).applied).toBeGreaterThan(0);
  expect(names(db, "card_saves")).toEqual([
    "id",
    "campaign_id",
    "encounter_id",
    "card_id",
    "targets",
    "created_at",
  ]);
  expect(names(db, "hp_change")).toContain("save_step");
  expect(db.query("SELECT count(*) AS n FROM notification").get()).toEqual({ n: 1 });
  expect((await pushSchema(db)).applied).toBe(0);
  db.close();
});

test("FR-AREA-13 one card-saves record per card; it goes with its encounter", async () => {
  const { db, ins } = await seeded(false);
  const saves = (id: string) =>
    ins(
      "INSERT INTO card_saves (id, campaign_id, encounter_id, card_id, targets, created_at) VALUES (?, 'c1', 'e1', 'n1', '[]', ?)",
      id,
      AT,
    );
  saves("s1");
  expect(() => saves("s2")).toThrow();
  db.run("DELETE FROM encounter WHERE id = 'e1'");
  expect(db.query("SELECT count(*) AS n FROM card_saves").get()).toEqual({ n: 0 });
  db.close();
});
