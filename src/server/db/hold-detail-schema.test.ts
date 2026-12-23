// Stronghold details, slices 2 and 2b (HREP §8, data model §172): push adds the days of work done, the
// head count, who can fight and the defences to an older DB, a real campaign's included, with its rows and texts kept.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createSchema, pushSchema } from "./push";

const AT = "2026-01-01T00:00:00.000Z";
const NEW = ["days_done", "head_count", "fights", "defences"];

test("FR-HREP-10 FR-HREP-44 FR-HREP-48 push adds the new columns empty and keeps every row", async () => {
  const db = new Database(":memory:");
  await createSchema(db);
  for (const c of NEW) db.run(`ALTER TABLE stronghold_detail DROP COLUMN ${c}`);
  db.query(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
  ).run(AT, AT);
  db.query(
    "INSERT INTO stronghold (id, campaign_id, seq, name, dm_only, defenders, defenders_dm_only, notes, notes_dm_only, facilities, staff, created_at, updated_at) VALUES ('h1', 'c1', 1, 'Keep', 0, 0, 0, '', 0, '[]', '[]', ?, ?)",
  ).run(AT, AT);
  for (const [id, kind] of [
    ["f1", "facility"],
    ["m1", "staff"],
  ] as const)
    db.query(
      "INSERT INTO stronghold_detail (id, campaign_id, stronghold_id, kind, description, rules, requirements, staffing, about, income_times, income_days, hidden, bonus_hidden) VALUES (?, 'c1', 'h1', ?, 'Old text', '', '', '', '', 90, 30, 0, 0)",
    ).run(id, kind);
  await pushSchema(db);
  expect(
    db
      .query(
        "SELECT id, description, income_times, days_done, head_count, fights, defences FROM stronghold_detail ORDER BY id",
      )
      .all(),
  ).toEqual(
    ["f1", "m1"].map((id) => ({
      id,
      description: "Old text",
      income_times: 90,
      days_done: null,
      head_count: null,
      fights: null,
      defences: null,
    })),
  );
});
