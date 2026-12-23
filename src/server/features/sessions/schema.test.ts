// Sessions schema (SESS §8, data model §171): two new tables and three nullable columns; an old DB
// gets them empty and keeps its rows.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createSchema, pushSchema } from "../../db/push";

test("SESS §8 push adds the tables and columns to an old DB without touching a row", async () => {
  const db = new Database(":memory:", { strict: true });
  await createSchema(db);
  db.run("DROP TABLE session");
  db.run("DROP TABLE session_day");
  db.run("ALTER TABLE campaign DROP COLUMN sessions_made_at");
  db.run("ALTER TABLE loot_entry DROP COLUMN session_id");
  db.run("ALTER TABLE encounter DROP COLUMN session_id");
  db.run("PRAGMA foreign_keys = ON");
  const at = "2026-01-01T00:00:00.000Z";
  db.query(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
  ).run(at, at);
  expect((await pushSchema(db)).applied).toBeGreaterThan(0);
  expect(db.query("SELECT name, sessions_made_at FROM campaign").all()).toEqual([
    { name: "C", sessions_made_at: null },
  ]);
  const columns = (t: string) =>
    db
      .query<{ name: string }, []>(`PRAGMA table_info(${t})`)
      .all()
      .map((c) => c.name);
  expect(columns("session_day")).toEqual(["campaign_id", "day", "session_id", "known"]);
  expect(columns("session")).toContain("dm_note_version");
  for (const t of ["loot_entry", "encounter"]) expect(columns(t)).toContain("session_id");
  expect((await pushSchema(db)).applied).toBe(0);
  db.close();
});
