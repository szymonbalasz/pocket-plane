// FR-TLINE-22: every row of the spec's `awardedAt` table, through the commands, a day between any two
// (equal times are kept once, so a standing clock would hide a gain).
import { describe, expect, test } from "bun:test";
import type { ItemRow } from "@shared/character-sheet/sheet";
import { awardTimes } from "@shared/party-board/award-times";
import { PARTY_ITEM_TYPE, type PartyItemRecord } from "@shared/party-board/schemas";
import { LOOT_ENTRY_TYPE, type LootEntryRecord } from "@shared/party-loot/schemas";
import { eq } from "drizzle-orm";
import { manualClock } from "../../commands/context";
import { creatureSheet, partyItem } from "../../db/schema";
import type { Actor } from "../../events/types";
import { createTestServices } from "../../testing/services";
import { seedRs } from "../strongholds/testing";

const DAY = 24 * 60 * 60 * 1000;
const PARTY = { kind: "party" } as const;
const stores = (strongholdId: string) => ({ kind: "stores" as const, strongholdId });
type End = ReturnType<typeof stores> | typeof PARTY | { kind: "character"; characterId: string };

function world() {
  const clock = manualClock();
  const t = seedRs(createTestServices({ clock }));
  const mira = { kind: "character" as const, characterId: t.miraId };
  const thorn = { kind: "character" as const, characterId: t.thornId };
  /** Runs a command a day after the last one; returns its result and its time. */
  const run = <R>(name: string, input: unknown, actor: Actor = t.dm) => {
    clock.advance(DAY);
    return { at: clock.iso(), result: t.run(name, input, { actor }) as R };
  };
  const rows = (v = t.dmV) => t.load(v, PARTY_ITEM_TYPE) as PartyItemRecord[];
  const row = (name: string, end: End = PARTY, v = t.dmV) =>
    rows(v).find(
      (r) => r.name === name && r.strongholdId === (end as { strongholdId?: string }).strongholdId,
    );
  const need = (name: string, end: End = PARTY) => {
    const r = row(name, end);
    if (!r) throw new Error(`no ${name}`);
    return r;
  };
  const add = (name: string, qty: number, end: End = PARTY, dmOnly?: true, notes = "") =>
    run("party.addItem", {
      name,
      qty,
      notes,
      ...(end.kind === "stores" ? { holder: end } : {}),
      ...(dmOnly ? { dmOnly } : {}),
    }).at;
  const sheetRow = (name: string, characterId: string) =>
    (
      t.s.db.select().from(creatureSheet).where(eq(creatureSheet.entityId, characterId)).get()
        ?.items as ItemRow[] | undefined
    )?.find((i) => i.name === name)?.id;
  const move = (name: string, from: End, to: End, qty = 1, actor: Actor = t.dm) =>
    run(
      "party.moveItem",
      {
        from,
        to,
        qty,
        ...(from.kind === "character"
          ? { rowId: sheetRow(name, from.characterId) }
          : { itemId: need(name, from).id }),
      },
      actor,
    ).at;
  const edit = (r: PartyItemRecord, over: Record<string, unknown>) =>
    run("party.editItem", { itemId: r.id, name: r.name, qty: r.qty, notes: r.notes, ...over }).at;
  const times = (name: string, end: End = PARTY) => row(name, end)?.awardedAt;
  /** As a row from before the column. */
  const age = (id: string) =>
    t.s.db.update(partyItem).set({ awardedAt: null }).where(eq(partyItem.id, id)).run();
  const flip = (end: ReturnType<typeof stores>, dmOnly: boolean) =>
    run("hold.update", { strongholdId: end.strongholdId, dmOnly }).at;
  /** The log a page opened now gets, a player's unless told. */
  const log = (v = t.p1V) => (t.snapshot(v)[LOOT_ENTRY_TYPE] ?? []) as LootEntryRecord[];
  return { ...t, clock, mira, thorn, run, rows, row, need, add, move, edit, times, age, flip, log };
}

describe("FR-TLINE-22 awardedAt", () => {
  test("FR-TLINE-22 added by the DM: a new row and a merged one gain now, players hold the same", () => {
    const w = world();
    const a = w.add("Potion", 2);
    expect(w.times("Potion")).toEqual([a]);
    const b = w.add("potion", 1);
    expect(w.times("Potion")).toEqual([b, a]);
    expect(w.row("Potion", PARTY, w.p1V)?.awardedAt).toEqual([b, a]);
    // At most the newest 10.
    const more = Array.from({ length: 12 }, () => w.add("Potion", 1));
    expect(w.times("Potion")).toEqual(more.reverse().slice(0, 10));
  });

  test("FR-TLINE-22 moved between the party and a shown Stores: the moved part takes the newest times and joins the target's", () => {
    const w = world();
    const keep = stores(w.hold("Keep", true));
    const a = w.add("Rope", 1);
    const b = w.add("Rope", 1);
    const c = w.add("Rope", 1);
    const s = w.add("Rope", 1, keep);
    w.move("Rope", PARTY, keep, 2);
    expect(w.times("Rope", keep)).toEqual([s, c, b]);
    expect(w.times("Rope")).toEqual([c]);
    w.move("Rope", keep, PARTY, 3, w.p1Actor);
    expect(w.times("Rope")).toEqual([s, c, b]);
    expect(w.row("Rope", keep)).toBeUndefined();
    expect(a < b).toBe(true);
  });

  test("FR-TLINE-22 part taken or removed: what stays keeps the newest, up to the quantity left", () => {
    const w = world();
    w.add("Arrow", 1);
    const b = w.add("Arrow", 1);
    const c = w.add("Arrow", 2);
    w.run("party.removeItem", { itemId: w.need("Arrow").id, qty: 1 });
    expect(w.times("Arrow")).toHaveLength(3);
    w.move("Arrow", PARTY, w.mira, 1, w.p1Actor);
    expect(w.times("Arrow")).toEqual([c, b]);
  });

  test("FR-TLINE-22 edited: kept, cut to the new quantity", () => {
    const w = world();
    const a = w.add("Gem", 1);
    const b = w.add("Gem", 2);
    w.edit(w.need("Gem"), { name: "Ruby", qty: 5 });
    expect(w.times("Ruby")).toEqual([b, a]);
    w.edit(w.need("Ruby"), { qty: 1 });
    expect(w.times("Ruby")).toEqual([b]);
  });

  test("FR-TLINE-22 out of a DM-only Stores: only now, the target's own times kept", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    const own = w.add("Crown", 1);
    w.add("Crown", 2, vault);
    const moved = w.move("Crown", vault, PARTY);
    expect(w.times("Crown")).toEqual([moved, own]);
    expect(w.need("Crown", vault)).not.toHaveProperty("awardedAt");
  });

  test("FR-TLINE-22 put into a DM-only Stores, or as a DM-only item: not awarded yet, no label for the DM", () => {
    const w = world();
    const [vault, second] = [stores(w.hold("Vault")), stores(w.hold("Second"))];
    const keep = stores(w.hold("Keep", true));
    w.add("Crown", 2, vault);
    w.add("Crown", 1, vault);
    w.move("Crown", vault, second);
    w.add("Orb", 1, keep, true);
    w.move("Orb", keep, vault);
    for (const r of [w.need("Crown", vault), w.need("Crown", second), w.need("Orb", vault)]) {
      expect(r).not.toHaveProperty("awardedAt");
      expect(awardTimes(r)).toEqual([]);
    }
  });

  test("FR-TLINE-22 from the party or a shown Stores into a DM-only one: the moved part keeps its times; what the DM adds changes none", () => {
    const w = world();
    const [vault, keep] = [stores(w.hold("Vault")), stores(w.hold("Keep", true))];
    const a = w.add("Rope", 1);
    const b = w.add("Rope", 1, keep);
    w.move("Rope", PARTY, vault);
    w.move("Rope", keep, vault);
    expect(w.times("Rope", vault)).toEqual([b, a]);
    w.add("Rope", 3, vault);
    expect(w.times("Rope", vault)).toEqual([b, a]);
    // The other way round: they join a stack that wasn't awarded yet.
    w.add("Lamp", 1, vault);
    const c = w.add("Lamp", 1);
    w.move("Lamp", PARTY, vault);
    expect(w.times("Lamp", vault)).toEqual([c]);
    // Out again: only now, as anything out of a DM-only Stores.
    const out = w.move("Rope", vault, PARTY);
    expect(w.times("Rope")).toEqual([out]);
  });

  test("FR-TLINE-22 a DM-only item: moved out it counts as awarded now; no longer DM only in a shown Stores too, in place", () => {
    const w = world();
    const [keep, tower] = [stores(w.hold("Keep", true)), stores(w.hold("Tower", true))];
    w.add("Orb", 2, keep, true);
    w.move("Orb", keep, tower);
    const out = w.move("Orb", tower, PARTY);
    expect(w.times("Orb")).toEqual([out]);
    const at = w.edit(w.need("Orb", keep), { dmOnly: false });
    expect(w.row("Orb", keep, w.p1V)).toMatchObject({ awardedAt: [at], createdAt: at });
    // One players had seen keeps its times while it is DM only.
    const a = w.add("Ring", 1, keep);
    w.edit(w.need("Ring", keep), { dmOnly: true });
    w.edit(w.need("Ring", keep), { notes: "cursed" });
    expect(w.need("Ring", keep)).toMatchObject({ awardedAt: [a], createdAt: a });
  });

  test("FR-TLINE-22 no longer a DM-only item in a DM-only Stores: still not awarded; showing the stronghold awards it", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    w.add("Orb", 1, vault, true);
    w.edit(w.need("Orb", vault), { dmOnly: false });
    expect(w.need("Orb", vault)).not.toHaveProperty("awardedAt");
    const shown = w.flip(vault, false);
    expect(w.row("Orb", vault, w.p1V)?.awardedAt).toEqual([shown]);
  });

  test("FR-TLINE-22 a stronghold deleted: out of a shown one the times come along, out of a DM-only one only now", () => {
    const w = world();
    const [keep, vault] = [stores(w.hold("Keep", true)), stores(w.hold("Vault"))];
    const rope = w.add("Rope", 1, keep);
    w.add("Orb", 1, keep, true);
    w.add("Crown", 1, vault);
    w.run("hold.delete", { strongholdId: keep.strongholdId });
    expect(w.times("Rope")).toEqual([rope]);
    // SESS §8: exactly its own entry's time, a millisecond after the rope's.
    const entry = w.log().find((e) => e.text === "Orb") as LootEntryRecord;
    expect(w.times("Orb")).toEqual([entry.createdAt]);
    const second = w.run("hold.delete", { strongholdId: vault.strongholdId }).at;
    expect(w.need("Crown")).toMatchObject({ awardedAt: [second], createdAt: second });
  });

  test("FR-TLINE-22 a DM-only stronghold shown to players: its items count as awarded now, and nothing on them is older", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    const known = w.add("Rope", 1);
    w.add("Idol", 1, vault);
    w.add("Gem", 1, vault, true);
    w.move("Rope", PARTY, vault);
    const later = w.add("Bread", 1);
    const shown = w.flip(vault, false);
    const fresh = { createdAt: shown, updatedAt: shown };
    expect(w.row("Idol", vault, w.p1V)).toMatchObject({ ...fresh, awardedAt: [shown] });
    // The party's own rope keeps its day.
    expect(w.row("Rope", vault, w.p1V)).toMatchObject({ ...fresh, awardedAt: [known] });
    // A DM-only item still isn't awarded.
    expect(w.row("Gem", vault, w.p1V)).toBeUndefined();
    expect(w.need("Gem", vault)).toMatchObject(fresh);
    expect(w.need("Gem", vault)).not.toHaveProperty("awardedAt");
    const seqs = ["Idol", "Gem", "Rope"].map((n) => w.need(n, vault).seq);
    expect(new Set(seqs).size).toBe(3);
    expect(Math.min(...seqs)).toBeGreaterThan(w.need("Bread").seq);
    expect(later < shown).toBe(true);
    const out = w.edit(w.need("Gem", vault), { dmOnly: false });
    expect(w.times("Gem", vault)).toEqual([out]);
  });

  test("FR-TLINE-22 hidden and shown by mistake: labels and the players' log as before, but for what was stocked in between", () => {
    const w = world();
    const keep = stores(w.hold("Keep", true));
    const a = w.add("Lamp", 1, keep);
    w.add("Old rope", 1, keep);
    w.age(w.need("Old rope", keep).id);
    w.run("loot.move", { from: { kind: "world" }, to: keep, gp: 5 });
    w.run("loot.move", { from: keep, to: PARTY, gp: 2 });
    const log = w.log();
    expect(log).toHaveLength(4);
    w.flip(keep, true);
    // Seen, day unknown: not a new find when it is shown again.
    expect(w.times("Old rope", keep)).toEqual([]);
    // What players could read of a move to the party stays; the rest is gone.
    expect(w.log().map((e) => [e.from, e.to])).toEqual([[{ kind: "outside" }, PARTY]]);
    w.add("Idol", 1, keep);
    w.run("loot.move", { from: { kind: "world" }, to: keep, gp: 50 });
    const shown = w.flip(keep, false);
    expect([w.times("Lamp", keep), w.times("Old rope", keep), w.times("Idol", keep)]).toEqual([
      [a],
      [],
      [shown],
    ]);
    expect(w.log()).toEqual(log);
  });

  test("FR-LOOT-32 stocked while hidden, shown, hidden and shown again: the DM's entries never appear, seen ones come back each time", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    w.add("Idol", 1, vault);
    w.run("loot.move", { from: { kind: "world" }, to: vault, gp: 50 });
    const found = w.flip(vault, false);
    expect(w.log()).toEqual([]);
    w.add("Lamp", 1, vault);
    const log = w.log();
    expect(log.map((e) => e.text)).toEqual(["Lamp"]);
    for (let i = 0; i < 2; i++) {
      w.flip(vault, true);
      expect(w.log()).toEqual([]);
      w.flip(vault, false);
      expect(w.log()).toEqual(log);
      expect(w.times("Idol", vault)).toEqual([found]);
    }
    // The DM's own log keeps every line.
    expect(w.log(w.dmV)).toHaveLength(3);
  });

  test("FR-LOOT-32 both ends hidden, shown one after the other: the move between them stays the DM's; one with a party side gets the stronghold's name", () => {
    const w = world();
    const [first, second] = [stores(w.hold("First")), stores(w.hold("Second"))];
    w.add("Crown", 2, first);
    w.move("Crown", first, second);
    const out = w.move("Crown", second, PARTY);
    expect(w.log().map((e) => [e.from, e.to])).toEqual([[{ kind: "outside" }, PARTY]]);
    const shown = [w.flip(first, false), w.flip(second, false)];
    expect(w.log().map((e) => [e.from, e.to, e.createdAt])).toEqual([[second, PARTY, out]]);
    expect(w.times("Crown", first)).toEqual([shown[0] as string]);
    // A move between two shown ones, both hidden, then shown again: back once both are.
    w.move("Crown", first, second);
    const log = w.log();
    expect(log).toHaveLength(2);
    for (const end of [first, second]) w.flip(end, true);
    w.flip(second, false);
    expect(w.log()).toHaveLength(1);
    w.flip(first, false);
    expect(w.log()).toEqual(log);
  });

  test("FR-TLINE-22 back from a sheet: the newest time one came from the world, whatever its case or notes", () => {
    const w = world();
    w.add("Élan Ring", 1);
    const b = w.add("élan ring", 1, PARTY, undefined, "engraved");
    w.move("Élan Ring", PARTY, w.mira, 1, w.p1Actor);
    // Passing between characters isn't an award.
    w.move("Élan Ring", w.mira, w.thorn, 1, w.p1Actor);
    w.move("Élan Ring", w.thorn, PARTY, 1, w.p2Actor);
    expect(w.times("Élan Ring")).toEqual([b]);
  });

  test("FR-TLINE-22 back from a sheet, first taken out of a DM-only Stores: when it came out", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    const stashed = w.add("Crown", 2, vault);
    const out = w.move("Crown", vault, w.mira);
    // The DM stashes more later: hidden, so not read.
    w.add("Crown", 1, vault);
    w.move("Crown", w.mira, PARTY, 1, w.p1Actor);
    expect(w.times("Crown")).toEqual([out]);
    // The Stores found later: still the day it was handed over, on another trip to the sheet too.
    w.flip(vault, false);
    w.move("Crown", PARTY, w.mira, 1, w.p1Actor);
    w.move("Crown", w.mira, PARTY, 1, w.p1Actor);
    expect(w.times("Crown")).toEqual([out]);
    expect(JSON.stringify([w.rows(w.p1V), w.snapshot(w.p1V)])).not.toContain(stashed);
  });

  test("FR-TLINE-22 back from a sheet, first taken out of a shown Stores players never saw it go into: when it came out", () => {
    const w = world();
    const keep = stores(w.hold("Keep", true));
    const stashed = w.add("Orb", 1, keep, true);
    const out = w.move("Orb", keep, w.mira);
    w.move("Orb", w.mira, keep, 1, w.p1Actor);
    expect(w.times("Orb", keep)).toEqual([out]);
    // Now they saw it go in: taking it out again isn't a new award.
    w.move("Orb", keep, w.mira, 1, w.p1Actor);
    w.move("Orb", w.mira, PARTY, 1, w.p1Actor);
    expect(w.times("Orb")).toEqual([out]);
    expect(JSON.stringify([w.rows(w.p1V), w.snapshot(w.p1V)])).not.toContain(stashed);
  });

  test("FR-TLINE-22 back from a sheet, first added to a shown Stores: when it was added", () => {
    const w = world();
    const keep = stores(w.hold("Keep", true));
    const added = w.add("Rope", 1, keep);
    w.move("Rope", keep, w.mira, 1, w.p1Actor);
    w.move("Rope", w.mira, PARTY, 1, w.p1Actor);
    expect(w.times("Rope")).toEqual([added]);
  });

  test("FR-TLINE-22 back from a sheet, no entry players can see: an empty list, stashed twin or not; other times join as usual", () => {
    const w = world();
    const vault = stores(w.hold("Vault"));
    for (const name of ["Locket", "Crown"]) {
      if (name === "Crown") w.add("Crown", 1, vault);
      w.run("char.putRow", { creatureId: w.miraId, list: "items", row: { name, qty: 2 } });
      w.move(name, w.mira, PARTY, 1, w.p1Actor);
      expect([name, w.times(name)]).toEqual([name, []]);
    }
    const a = w.add("Locket", 1);
    expect(w.times("Locket")).toEqual([a]);
    // Into a sheet that has none: the sheet keeps no times.
    w.move("Locket", PARTY, w.thorn, 2);
    expect(w.row("Locket")).toBeUndefined();
  });

  test("FR-TLINE-22 a row from before the column: the party's keeps its creation date when it gains; a Stores row brings none along", () => {
    const w = world();
    const keep = stores(w.hold("Keep", true));
    const made = w.add("Rope", 2);
    w.age(w.need("Rope").id);
    expect(w.need("Rope")).not.toHaveProperty("awardedAt");
    const b = w.add("Rope", 1);
    expect(w.times("Rope")).toEqual([b, made]);
    w.add("Lamp", 2, keep);
    w.age(w.need("Lamp", keep).id);
    w.move("Lamp", keep, PARTY, 1, w.p1Actor);
    expect([w.times("Lamp"), w.times("Lamp", keep)]).toEqual([[], []]);
  });
});
