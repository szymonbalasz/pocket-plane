// FR-TLINE-22 leak check over real sockets: a player never learns when the DM put something in a
// DM-only Stores, or stashed a DM-only item, also once the stronghold is shown. Everything the DM
// does out of sight has a minute of its own that nothing else uses, so the raw frames (live events,
// snapshots, `sync.load` acks) can be searched for it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PARTY_ITEM_TYPE, type PartyItemRecord } from "@shared/party-board/schemas";
import { LOOT_ENTRY_TYPE, type PlayerLootEntryRecord } from "@shared/party-loot/schemas";
import type { Credential } from "@shared/protocol/frames";
import { eq } from "drizzle-orm";
import { player } from "../../db/schema";
import type { Actor } from "../../events/types";
import {
  startTestServer,
  TEST_SECRET,
  type TestClient,
  type TestServer,
} from "../../testing/harness";
import { type RsSeed, seedRs } from "../strongholds/testing";

const PARTY = { kind: "party" } as const;
const stores = (strongholdId: string) => ({ kind: "stores" as const, strongholdId });
const HOURS = 61 * 60 * 1000;

let h: TestServer;
let t: RsSeed;
let token: string;
let dm: TestClient;
let p1: TestClient;
/** The minutes of what players must not learn, `YYYY-MM-DDTHH:MM`. */
const stashed: string[] = [];
const secretly = (minute: string) => {
  stashed.push(minute);
};

const P1 = (): Credential => ({ role: "player", token });
async function load(c: TestClient) {
  const id = c.load(PARTY_ITEM_TYPE);
  for (;;) {
    const f = await c.next(undefined, 3000);
    if ((f.type === "ack" || f.type === "reject") && f.intentId === id) {
      expect(f.type).toBe("ack");
      return;
    }
  }
}
async function until(pred: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("condition not reached in time");
    await Bun.sleep(5);
  }
}
/** A command at a minute of its own; that minute. */
function run(name: string, input: unknown, actor: Actor = t.dm): string {
  h.clock.advance(HOURS);
  t.run(name, input, { actor });
  return h.clock.iso().slice(0, 16);
}
const stash = (name: string, strongholdId: string, dmOnly = false) =>
  secretly(run("party.addItem", { name, qty: 1, notes: "", holder: stores(strongholdId), dmOnly }));
const show = (strongholdId: string, shown = true) =>
  run("hold.update", { strongholdId, dmOnly: !shown });
const log = (c: TestClient) =>
  (Object.values(c.store.records[LOOT_ENTRY_TYPE] ?? {}) as PlayerLootEntryRecord[])
    .map((e) => ({ text: e.text, gp: e.gp, from: e.from.kind, at: e.createdAt }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
const items = (c: TestClient) =>
  Object.values(c.store.records[PARTY_ITEM_TYPE] ?? {}) as PartyItemRecord[];
const held = (c: TestClient, name: string) => items(c).find((i) => i.name === name);
const idOf = (name: string) =>
  (t.load(t.dmV, PARTY_ITEM_TYPE) as PartyItemRecord[]).find((i) => i.name === name)?.id as string;
/** The player holds `name`, awarded and created at `minute` only; no stash minute in any frame. */
async function expectShown(name: string, minute: string) {
  await until(() => held(p1, name) !== undefined);
  const row = held(p1, name) as PartyItemRecord;
  expect([name, ...(row.awardedAt ?? []), row.createdAt].map((x) => x.slice(0, 16))).toEqual([
    name.slice(0, 16),
    minute,
    minute,
  ]);
  expectClean(p1);
}
const expectClean = (c: TestClient) =>
  expect(stashed.filter((minute) => c.raw().includes(minute))).toEqual([]);

beforeAll(async () => {
  h = await startTestServer();
  t = seedRs(h.s);
  token = h.db.select().from(player).where(eq(player.id, t.p1.id)).get()?.linkToken as string;
  dm = await h.live({ role: "dm", secret: TEST_SECRET });
  p1 = await h.live(P1());
  await load(dm);
  await load(p1);
});
afterAll(() => h.stop());

describe("FR-TLINE-22 leak check", () => {
  test("FR-TLINE-22 no player frame holds a stash time, however the item reaches them", async () => {
    const vault = t.hold("LEAK-VAULT");
    const second = t.hold("Second");
    const doomed = t.hold("LEAK-DOOMED");
    const keep = t.hold("Keep", true);

    // Out of a DM-only Stores to the party.
    stash("Crown", vault);
    const move = (name: string, from: string, to: unknown) =>
      run("party.moveItem", { from: stores(from), to, qty: 1, itemId: idOf(name) });
    await expectShown("Crown", move("Crown", vault, PARTY));

    // A DM-only item in a shown Stores: moved out, or no longer DM only.
    stash("Orb", keep, true);
    await expectShown("Orb", move("Orb", keep, PARTY));
    stash("Lens", keep, true);
    // Party items added between the stash and the reveal: a lower `seq` would date the stash.
    const reveal = (name: string) => {
      run("party.addItem", { name: `Before ${name}`, qty: 1, notes: "" });
      return run("party.editItem", { itemId: idOf(name), name, qty: 1, notes: "", dmOnly: false });
    };
    const expectNewer = (name: string) =>
      expect(held(p1, name)?.seq).toBeGreaterThan(held(p1, `Before ${name}`)?.seq as number);
    await expectShown("Lens", reveal("Lens"));
    expectNewer("Lens");

    // A hideout stocked out of sight, then found: an item, coins, one through another DM-only
    // Stores, one no longer DM only, one corrected. Everything reads the minute it was shown.
    stash("Idol", second);
    secretly(run("loot.move", { from: { kind: "world" }, to: stores(second), gp: 50 }));
    stash("Chalice", vault);
    secretly(move("Chalice", vault, stores(second)));
    stash("Mask", second, true);
    secretly(reveal("Mask"));
    stash("Rug", second);
    secretly(run("party.editItem", { itemId: idOf("Rug"), name: "Rug", qty: 1, notes: "red" }));
    await until(() => held(p1, "Before Mask") !== undefined);
    const before = log(p1);
    expect(["Idol", "Chalice", "Mask", "Rug"].filter((n) => held(p1, n))).toEqual([]);
    const found = show(second);
    for (const name of ["Idol", "Chalice", "Mask", "Rug"]) await expectShown(name, found);
    for (const name of ["Idol", "Chalice", "Mask", "Rug"])
      expect(held(p1, name)?.seq).toBeGreaterThan(held(p1, "Before Mask")?.seq as number);
    expect(held(p1, "Rug")?.updatedAt.slice(0, 16)).toBe(found);
    expect(p1.store.records["stores-coin"]?.[second]).toMatchObject({ gp: 50 });
    expect(log(p1)).toEqual(before);

    // Hidden, stocked, shown again: only the new thing is new, and the log is as it was.
    run("party.addItem", { name: "Lamp", qty: 1, notes: "", holder: stores(second) });
    await until(() => held(p1, "Lamp") !== undefined);
    const seen = log(p1);
    expect(seen).toHaveLength(before.length + 1);
    show(second, false);
    await until(() => held(p1, "Lamp") === undefined);
    stash("Relic", second);
    const again = show(second);
    await until(() => held(p1, "Relic") !== undefined);
    expect(["Relic", "Idol"].map((n) => held(p1, n)?.awardedAt?.[0]?.slice(0, 16))).toEqual([
      again,
      found,
    ]);
    expect(log(p1)).toEqual(seen);
    expectClean(p1);

    // A DM-only stronghold deleted.
    stash("Sceptre", doomed);
    await expectShown("Sceptre", run("hold.delete", { strongholdId: doomed }));

    // To a sheet, and back by the player.
    stash("Amulet", vault);
    const out = move("Amulet", vault, { kind: "character", characterId: t.miraId });
    const sheet = t.snapshot(t.dmV)["creature-sheet"] as unknown as {
      entityId: string;
      items: { id: string; name: string }[];
    }[];
    const rowId = sheet
      .find((s) => s.entityId === t.miraId)
      ?.items.find((i) => i.name === "Amulet")?.id;
    run(
      "party.moveItem",
      { from: { kind: "character", characterId: t.miraId }, to: PARTY, qty: 1, rowId },
      t.p1Actor,
    );
    await until(() => held(p1, "Amulet") !== undefined);
    expect(held(p1, "Amulet")?.awardedAt?.map((x) => x.slice(0, 16))).toEqual([out]);
    expectClean(p1);

    // A fresh page and a hard restart read the same rows, as clean.
    const rows = (c: TestClient) =>
      items(c)
        .map((i) => ({ name: i.name, seq: i.seq, awardedAt: i.awardedAt }))
        .sort((a, b) => a.seq - b.seq);
    const mine = rows(p1);
    const fresh = async () => {
      const c = await h.live(P1());
      await load(c);
      expect(rows(c)).toEqual(mine);
      expect(log(c)).toEqual(log(p1));
      expectClean(c);
    };
    await fresh();
    await h.restart();
    await fresh();

    // The search finds what it looks for: the DM's frames hold every stash time.
    expect(stashed).toHaveLength(14);
    expect(stashed.filter((minute) => !dm.raw().includes(minute))).toEqual([]);
  });
});
