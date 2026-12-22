// In-game calendar schema (CAL §8, data model §170): two new tables, nothing else changes; an old
// DB gets them empty and keeps its rows.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createSchema, pushSchema } from "./push";

test("CAL §8 push adds calendar and calendar_event to an old DB without touching a row", async () => {
  const db = new Database(":memory:", { strict: true });
  await createSchema(db);
  db.run("DROP TABLE calendar_event");
  db.run("DROP TABLE calendar");
  db.run("PRAGMA foreign_keys = ON");
  const at = "2026-01-01T00:00:00.000Z";
  db.query(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
  ).run(at, at);
  expect((await pushSchema(db)).applied).toBeGreaterThan(0);
  expect(db.query("SELECT name FROM campaign").all()).toEqual([{ name: "C" }]);
  const columns = (t: string) =>
    db
      .query<{ name: string }, []>(`PRAGMA table_info(${t})`)
      .all()
      .map((c) => c.name);
  expect(columns("calendar")).toEqual([
    "id",
    "rev",
    "months",
    "weekdays",
    "suffix",
    "week_offset",
    "today",
  ]);
  expect(columns("calendar_event")).toEqual([
    "id",
    "campaign_id",
    "day",
    "title",
    "text",
    "yearly",
    "dm_only",
  ]);
  expect((await pushSchema(db)).applied).toBe(0);
  db.close();
});
