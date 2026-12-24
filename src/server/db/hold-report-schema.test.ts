// Stronghold reports (HREP §8, data model §172): push adds both tables to an older DB, a real
// campaign's included, and keeps its strongholds; one number per stronghold.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createSchema, pushSchema } from "./push";

const AT = "2026-01-01T00:00:00.000Z";

test("FR-HREP-21 FR-HREP-23 push adds the settings and report tables to a DB without them", async () => {
  const db = new Database(":memory:");
  await createSchema(db);
  db.run("DROP TABLE stronghold_report");
  db.run("DROP TABLE stronghold_plan");
  db.query(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
  ).run(AT, AT);
  db.query(
    "INSERT INTO stronghold (id, campaign_id, seq, name, dm_only, defenders, defenders_dm_only, notes, notes_dm_only, facilities, staff, created_at, updated_at) VALUES ('h1', 'c1', 1, 'Keep', 0, 0, 0, '', 0, '[]', '[]', ?, ?)",
  ).run(AT, AT);
  await pushSchema(db);
  expect(db.query("SELECT name FROM stronghold").all()).toEqual([{ name: "Keep" }]);
  expect(db.query("SELECT * FROM stronghold_plan").all()).toEqual([]);
  const add = (id: string, number: number) =>
    db
      .query(
        "INSERT INTO stronghold_report (id, campaign_id, stronghold_id, number, state, days, when_text, share_percent, steward, lines, text, hidden) VALUES (?, 'c1', 'h1', ?, 'draft', 30, '', 0, '', '[]', '', 0)",
      )
      .run(id, number);
  add("r1", 1);
  expect(() => add("r2", 1)).toThrow();
  add("r2", 2);
});
