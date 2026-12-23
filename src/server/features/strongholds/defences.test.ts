// HREP §13, slice 2b: what defends a stronghold (FR-HREP-48 – -50): saved, edited, removed, the
// improving room's changes, and what a player learns of a hidden row or a hidden room.
import { describe, expect, test } from "bun:test";
import { DEFENCES_MAX, defenceStats } from "@shared/strongholds/defences";
import { defencesOf, STRONGHOLD_DETAIL_TYPE } from "@shared/strongholds/details";
import type { StrongholdRecord } from "@shared/strongholds/schemas";
import type { Viewer } from "../../ws/records";
import { detailsByIds, detailsOf } from "./details";
import { getStronghold } from "./rows";
import { codeOf, errorOf, seedRs } from "./testing";

function seed(shown = true) {
  const t = seedRs();
  const id = t.hold("Greystone Keep", shown);
  const run = (name: string, input: object) =>
    t.run(name, { strongholdId: id, ...input }, { actor: t.dm });
  const put = (defence: object) =>
    (run("hold.saveDefence", { defence }) as { defenceId: string }).defenceId;
  const room = (facility: object) =>
    (run("hold.saveFacility", { facility }) as { facilityId: string }).facilityId;
  const stored = () => defencesOf(detailsByIds(t.s.db, [id]), id);
  /** What a viewer's `sync.load` answers. */
  const seen = (v: Viewer) =>
    t.s.records.load(t.src, v, STRONGHOLD_DETAIL_TYPE, [id])[STRONGHOLD_DETAIL_TYPE] ?? [];
  /** What the events since `n` send a player. */
  const sent = (n: number) =>
    t.since(n).flatMap((e) => t.s.records.filterChanges(e.event.changes, t.p1V).changes);
  const hold = () => getStronghold(t.s.db, t.campaignId, id) as StrongholdRecord;
  return { t, id, run, put, room, stored, seen, sent, hold };
}

const BOW = { name: "Wall bow", count: 4, stats: "+5 to hit" };

describe("HREP §13 defences", () => {
  test("FR-HREP-48 add, edit, remove: one event with one change; the last one drops the row", () => {
    const x = seed();
    const n = x.t.events.length;
    const bow = x.put(BOW);
    const gate = x.put({ name: "Iron gate" });
    expect(x.stored()).toMatchObject([
      { id: bow, ...BOW, notes: "", better: null, dmOnly: false },
      { id: gate, name: "Iron gate", count: 1 },
    ]);
    x.put({ id: bow, ...BOW, count: 6 });
    expect(x.stored().map((d) => [d.name, d.count])).toEqual([
      ["Wall bow", 6],
      ["Iron gate", 1],
    ]);
    expect(x.t.since(n).map((e) => [e.event.type, e.event.changes.map((c) => c.type)])).toEqual(
      Array.from({ length: 3 }, () => ["StrongholdUpdated", [STRONGHOLD_DETAIL_TYPE]]),
    );
    // The same again: nothing.
    const m = x.t.events.length;
    x.put({ id: bow, ...BOW, count: 6 });
    expect(x.t.since(m)).toEqual([]);
    for (const defenceId of [bow, gate]) x.run("hold.removeDefence", { defenceId });
    expect(detailsOf(x.t.s.db, x.id)).toEqual([]);
    expect(codeOf(() => x.run("hold.removeDefence", { defenceId: bow }))).toBe("not_found");
    expect(codeOf(() => x.put({ id: bow, ...BOW }))).toBe("not_found");
  });

  test("FR-HREP-48 bounds, an unknown room and the cap write nothing", () => {
    const x = seed();
    for (const [bad, code] of [
      [{ name: "" }, "invalid"],
      [{ ...BOW, count: 0 }, "invalid"],
      [{ ...BOW, stats: "x".repeat(161) }, "invalid"],
      [{ ...BOW, better: { facilityId: "nope", stats: "+7" } }, "not_found"],
      [{ ...BOW, better: { facilityId: "nope", stats: "" } }, "invalid"],
    ] as const)
      expect([bad, codeOf(() => x.put(bad))]).toEqual([bad, code]);
    expect(x.stored()).toEqual([]);
    for (let i = 0; i < DEFENCES_MAX; i++) x.put({ name: `Bow ${i}` });
    expect(errorOf(() => x.put(BOW))).toEqual({
      code: "conflict",
      message: `Defence limit reached (${DEFENCES_MAX})`,
    });
  });

  test("FR-HREP-48 better while the room is built; an upgrade takes it over; a removed room ends it", () => {
    const x = seed();
    const shop = x.room({ name: "Workshop", state: "planned" });
    x.put({ ...BOW, better: { facilityId: shop, stats: "+7 to hit" } });
    const now = () => {
      const [d] = x.stored();
      if (!d) throw new Error("no defence");
      return defenceStats(d, x.hold().facilities);
    };
    expect(now()).toEqual({
      stats: "+5 to hit",
      improvedBy: null,
      would: { room: "Workshop", stats: "+7 to hit" },
    });
    x.run("hold.startWork", { facilityId: shop });
    expect(now().improvedBy).toBeNull();
    x.run("hold.finishWork", { facilityId: shop });
    expect(now()).toEqual({ stats: "+7 to hit", improvedBy: "Workshop", would: null });
    const yard = x.room({ name: "Siege Yard", state: "planned", replacesId: shop });
    x.run("hold.startWork", { facilityId: yard });
    x.run("hold.finishWork", { facilityId: yard });
    expect(now()).toMatchObject({ stats: "+7 to hit", improvedBy: "Siege Yard" });
    x.run("hold.removeFacility", { facilityId: yard });
    expect(x.stored()).toMatchObject([{ ...BOW, better: null }]);
  });

  test("FR-HREP-50 a player gets no DM-only row, nor what a DM-only room does; edits of them are silent", () => {
    const x = seed();
    const vault = x.room({ name: "Vault", state: "built", dmOnly: true });
    // Only a secret one: not even an empty record.
    const pit = x.put({ name: "SECRET-PIT", dmOnly: true });
    expect(x.seen(x.t.p1V)).toEqual([]);
    const gate = x.put({
      name: "Iron gate",
      stats: "AC 19",
      better: { facilityId: vault, stats: "SECRET-BOLTS" },
    });
    expect(x.seen(x.t.p1V)).toEqual([
      {
        id: x.id,
        campaignId: x.t.campaignId,
        strongholdId: x.id,
        kind: "hold",
        defences: [
          { id: gate, name: "Iron gate", count: 1, stats: "AC 19", notes: "", better: null },
        ],
      },
    ]);
    const n = x.t.events.length;
    x.put({ id: pit, name: "SECRET-PIT", stats: "4d6", dmOnly: true });
    x.put({
      id: gate,
      name: "Iron gate",
      stats: "AC 19",
      better: { facilityId: vault, stats: "SECRET-BOLTS, 90 hit points" },
    });
    expect(x.sent(n)).toEqual([]);
    // The room is shown: the improvement comes with it, the pit doesn't.
    const m = x.t.events.length;
    x.run("hold.saveFacility", { facility: { id: vault, name: "Vault", state: "built" } });
    const shown = JSON.stringify(x.sent(m));
    expect(shown).toContain("SECRET-BOLTS");
    expect(shown).not.toContain("SECRET-PIT");
    // Hidden again, and hidden with the whole stronghold.
    x.run("hold.saveFacility", {
      facility: { id: vault, name: "Vault", state: "built", dmOnly: true },
    });
    expect(JSON.stringify(x.seen(x.t.p1V))).not.toContain("SECRET");
    x.run("hold.update", { dmOnly: true });
    expect(x.seen(x.t.p1V)).toEqual([]);
    expect(JSON.stringify(x.seen(x.t.dmV))).toContain("SECRET-PIT");
  });

  test("FR-HREP-49 who can fight: off by default, kept by other edits, seen by players, not of DM-only staff", () => {
    const x = seed();
    const staff = (staff: object, detail?: object) =>
      (run("hold.saveStaff", { staff, ...(detail ? { detail } : {}) }) as { staffId: string })
        .staffId;
    const { run } = x;
    const fights = (v: Viewer, id: string) =>
      (x.t.s.records.load(x.t.src, v, STRONGHOLD_DETAIL_TYPE, [id])[STRONGHOLD_DETAIL_TYPE] ??
        []) as unknown as { fights?: boolean }[];
    const cook = staff({ name: "Cook" }, { about: "Makes soup." });
    const guard = staff({ name: "Guard" }, { fights: true });
    const spy = staff({ name: "SECRET-SPY", dmOnly: true }, { fights: true });
    expect(fights(x.t.p1V, cook)).toMatchObject([{ fights: false }]);
    expect(fights(x.t.p1V, guard)).toMatchObject([{ fights: true }]);
    expect(fights(x.t.p1V, spy)).toEqual([]);
    expect(fights(x.t.dmV, spy)).toMatchObject([{ fights: true }]);
    staff({ id: guard, name: "Captain" });
    expect(fights(x.t.dmV, guard)).toMatchObject([{ fights: true }]);
    staff({ id: guard, name: "Captain" }, { fights: false });
    expect(fights(x.t.dmV, guard)).toEqual([]);
  });

  test("FR-HREP-48 only the DM; gone with the stronghold", () => {
    const x = seed();
    x.put(BOW);
    const asPlayer = () =>
      x.t.run(
        "hold.saveDefence",
        { strongholdId: x.id, defence: BOW },
        { actor: { ...x.t.dm, role: "player", playerId: x.t.p1V.playerId } as never },
      );
    expect(codeOf(asPlayer)).toBe("forbidden");
    x.run("hold.delete", {});
    expect(detailsOf(x.t.s.db, x.id)).toEqual([]);
  });
});
