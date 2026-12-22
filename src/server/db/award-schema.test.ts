// `party_item.awarded_at` and `loot_entry.seen_before_hide` (data model §167, FR-TLINE-22): a DB from
// before them gains the columns without losing anything. Its old rows still get the right session:
// the party's by their creation date, a Stores row none; a hidden Stores tells nothing once shown.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { awardTimes } from "@shared/party-board/award-times";
import { PARTY_ITEM_TYPE, PartyItemRecord } from "@shared/party-board/schemas";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import { lootPlace, lootRanges } from "@shared/session-timeline/loot-ranges";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { listPartyItems } from "../features/party-board/rows";
import { seedRs } from "../features/strongholds/testing";
import { createTestServices } from "../testing/services";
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

test("FR-TLINE-22 FR-LOOT-32 a database from before both columns with a stocked, hidden Stores: shown, its items are new and its old entries stay the DM's", async () => {
  const s = createTestServices();
  const t = seedRs(s);
  const vault = t.hold("Vault");
  const holder = { kind: "stores", strongholdId: vault };
  t.run("party.addItem", { name: "Idol", qty: 1, notes: "", holder }, { actor: t.dm });
  t.run("loot.move", { from: { kind: "world" }, to: holder, gp: 50 }, { actor: t.dm });
  const db = s.db.$client;
  db.run("UPDATE party_item SET created_at = ?, updated_at = ?", [DURING, DURING]);
  db.run("UPDATE loot_entry SET created_at = ?", [DURING]);
  db.run("ALTER TABLE party_item DROP COLUMN awarded_at");
  db.run("ALTER TABLE loot_entry DROP COLUMN seen_before_hide");
  expect((await pushSchema(db)).applied).toBeGreaterThan(0);

  t.run("hold.update", { strongholdId: vault, dmOnly: false }, { actor: t.dm });
  const [idol] = t.load(t.p1V, PARTY_ITEM_TYPE) as PartyItemRecord[];
  expect(idol?.awardedAt).toEqual([idol?.createdAt as string]);
  const player = JSON.stringify([idol, t.snapshot(t.p1V)]);
  expect(player).toContain("Idol");
  expect(player).not.toContain(DURING);
  expect(t.snapshot(t.p1V)[LOOT_ENTRY_TYPE] ?? []).toEqual([]);
  expect(t.snapshot(t.dmV)[LOOT_ENTRY_TYPE]).toHaveLength(2);
});
