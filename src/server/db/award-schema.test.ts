// `party_item.awarded_at` (data model §167, FR-TLINE-22): a DB from before it gains the column
// without losing anything, and its old rows still get the right session: the party's by their
// creation date, a Stores row none.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { awardTimes } from "@shared/party-board/award-times";
import { PartyItemRecord } from "@shared/party-board/schemas";
import { lootPlace, lootRanges } from "@shared/session-timeline/loot-ranges";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { listPartyItems } from "../features/party-board/rows";
import { createSchema, pushSchema } from "./push";
import * as schema from "./schema";

const SESSION = { from: "2026-01-05T18:00:00.000Z", to: "2026-01-05T22:00:00.000Z" };
const DURING = "2026-01-05T20:00:00.000Z";

test("FR-TLINE-22 FR-TLINE-21 a database from before award times: old party items read as their creation date, old Stores items as none", async () => {
  const db = new Database(":memory:", { strict: true });
  await createSchema(db);
  db.run("ALTER TABLE party_item DROP COLUMN awarded_at");
  db.query(
    "INSERT INTO campaign (id, name, active, created_at, updated_at) VALUES ('c1', 'C', 1, ?, ?)",
  ).run(DURING, DURING);
  const put = db.query(
    `INSERT INTO party_item (id, campaign_id, seq, name, qty, notes, stronghold_id, created_at, updated_at)
     VALUES (?, 'c1', ?, ?, 2, 'kept', ?, ?, ?)`,
  );
  put.run("i1", 1, "Rope", null, DURING, DURING);
  put.run("i2", 2, "Lamp", "h1", DURING, DURING);

  expect((await pushSchema(db)).applied).toBeGreaterThan(0);
  const [rope, lamp] = listPartyItems(drizzle(db, { schema }), "c1");
  for (const r of [rope, lamp]) {
    expect(PartyItemRecord.parse(r)).toMatchObject({ qty: 2, notes: "kept", createdAt: DURING });
    expect(r).not.toHaveProperty("awardedAt");
  }
  const ranges = lootRanges([SESSION]);
  const places = (r?: PartyItemRecord) =>
    r && awardTimes(r).map((at) => lootPlace(ranges, at, false));
  expect(places(rope)).toEqual([{ kind: "session", session: SESSION }]);
  expect(places(lamp)).toEqual([]);
  expect((await pushSchema(db)).applied).toBe(0);
  db.close();
});
