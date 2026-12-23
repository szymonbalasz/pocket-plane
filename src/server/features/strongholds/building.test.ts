// HREP §13, slice 2: building and upgrading (FR-HREP-08 – -13, -44): what may start, its payment,
// what finishing moves, days of work done, and what a player learns of a hidden room's work.
import { describe, expect, test } from "bun:test";
import { LOOT_ENTRY_TYPE, type LootEntryRecord } from "@shared/party-loot/schemas";
import {
  countOf,
  STRONGHOLD_DETAIL_TYPE,
  type StrongholdDetailRecord,
} from "@shared/strongholds/details";
import { STRONGHOLD_TYPE, type StrongholdRecord } from "@shared/strongholds/schemas";
import { partyPot, storesCoinOf } from "../party-loot/rows";
import { detailsByIds, detailsOf } from "./details";
import { getStronghold } from "./rows";
import { codeOf, coinConservation, errorOf, seedRs } from "./testing";

function seed(shown = true) {
  const t = seedRs();
  const id = t.hold("Greystone Keep", shown);
  const run = (name: string, input: object) =>
    t.run(name, { strongholdId: id, ...input }, { actor: t.dm });
  const save = (facility: Record<string, unknown>, detail?: object) =>
    (
      run("hold.saveFacility", { facility, ...(detail ? { detail } : {}) }) as {
        facilityId: string;
      }
    ).facilityId;
  const staff = (m: Record<string, unknown>, detail?: object) =>
    (run("hold.saveStaff", { staff: m, ...(detail ? { detail } : {}) }) as { staffId: string })
      .staffId;
  const hold = () => getStronghold(t.s.db, t.campaignId, id) as StrongholdRecord;
  const room = (f: string) => hold().facilities.find((x) => x.id === f);
  const states = () => hold().facilities.map((f) => f.state);
  const start = (facilityId: string, pay?: object) =>
    run("hold.startWork", { facilityId, ...(pay ? { pay } : {}) });
  const finish = (facilityId: string) => run("hold.finishWork", { facilityId });
  const detail = (x: string) => detailsByIds(t.s.db, [x])[0];
  const stores = () => storesCoinOf(t.s.db, t.campaignId, id)?.gp ?? 0;
  const pot = () => partyPot(t.s.db, t.campaignId).gp;
  const entries = (v = t.dmV) =>
    (t.s.records.snapshot(t.src, v)[LOOT_ENTRY_TYPE] ?? []) as LootEntryRecord[];
  /** Forge Hall is built, the Great Forge planned in its place. */
  const pair = (more: Record<string, unknown> = {}) => {
    const old = save({ name: "Forge Hall", state: "built", upkeep: 5 });
    const next = save({
      name: "Great Forge",
      state: "planned",
      cost: 900,
      buildDays: 15,
      replacesId: old,
      ...more,
    });
    return { old, next };
  };
  return {
    ...{ t, id, run, save, staff, hold, room, states, start, finish },
    ...{ detail, stores, pot, entries, pair },
  };
}

describe("HREP §13 building", () => {
  test("FR-HREP-10 start: planned → building, the old room stays built; one event, no gold", () => {
    const x = seed();
    const { old, next } = x.pair();
    const [n, lines] = [x.t.events.length, x.entries().length];
    x.start(next);
    expect(x.states()).toEqual(["built", "building"]);
    expect(x.t.since(n).map((e) => [e.event.type, e.event.changes.map((c) => c.type)])).toEqual([
      ["StrongholdUpdated", [STRONGHOLD_TYPE]],
    ]);
    expect(x.entries()).toHaveLength(lines);
    expect(errorOf(() => x.start(next))).toEqual({
      code: "conflict",
      message: "Great Forge isn't planned",
    });
    expect(codeOf(() => x.start("nope"))).toBe("not_found");
    expect(x.room(old)?.state).toBe("built");
  });

  test("FR-HREP-10 order of upgrades: the old room must be built, one successor in work at a time", () => {
    const x = seed();
    const a = x.save({ name: "Forge Hall", state: "planned" });
    const b = x.save({ name: "Great Forge", state: "planned", replacesId: a });
    const c = x.save({ name: "Star Forge", state: "planned", replacesId: a });
    const why = (id: string) => errorOf(() => x.start(id))?.message;
    expect(why(b)).toBe("Build Forge Hall first");
    x.start(a);
    expect(why(b)).toBe("Finish Forge Hall first");
    x.finish(a);
    x.start(b);
    expect(why(c)).toBe("Great Forge is already being built in place of Forge Hall");
    x.finish(b);
    expect(why(c)).toBe("Forge Hall is already replaced");
    expect(x.states()).toEqual(["replaced", "built", "planned"]);
  });

  test("FR-HREP-10 paid from the Stores or the party pot: one line each, below zero allowed", () => {
    const x = seed();
    const { next } = x.pair();
    const beds = x.save({ name: "Herb Beds", state: "planned", cost: 40 });
    const [stores, pot, n] = [x.stores(), x.pot(), x.entries().length];
    x.start(next, { from: "stores", gp: 900 });
    x.start(beds, { from: "party", gp: 40 });
    expect([x.stores(), x.pot()]).toEqual([stores - 900, pot - 40]);
    const made = x.entries().slice(n - x.entries().length);
    expect(made).toHaveLength(2);
    const by = (text: string) => x.entries().find((e) => e.text === text);
    expect(by("Great Forge: building")).toMatchObject({
      kind: "move",
      from: { kind: "stores", strongholdId: x.id },
      to: { kind: "world" },
      gp: 900,
    });
    expect(by("Herb Beds: building")).toMatchObject({
      kind: "loot",
      from: { kind: "world" },
      to: { kind: "party" },
      gp: -40,
    });
    const [held, outside] = coinConservation(x.t.s.db, x.t.campaignId);
    expect(held).toEqual(outside);
  });

  test("FR-HREP-09 a payment that would name something hidden is refused; nothing is written", () => {
    const x = seed();
    const { next } = x.pair({ dmOnly: true });
    const n = x.t.events.length;
    for (const from of ["stores", "party"])
      expect(codeOf(() => x.start(next, { from, gp: 5 }))).toBe("invalid");
    expect(codeOf(() => x.start(next, { from: "stores", gp: 0 }))).toBe("invalid");
    expect(x.t.since(n)).toEqual([]);
    expect(x.room(next)?.state).toBe("planned");
    x.start(next);
    expect(x.room(next)?.state).toBe("building");

    // In a DM-only stronghold the pot would tell; its Stores don't, not even once it is shown.
    const h = seed(false);
    const room = h.pair().next;
    expect(codeOf(() => h.start(room, { from: "party", gp: 5 }))).toBe("invalid");
    h.start(room, { from: "stores", gp: 5 });
    const read = () => JSON.stringify(h.entries(h.t.p1V));
    expect(read()).not.toContain("Great Forge");
    h.run("hold.update", { dmOnly: false });
    expect(read()).not.toContain("Great Forge");
    expect(JSON.stringify(h.entries())).toContain("Great Forge: building");
  });

  test("FR-HREP-12 finish: old replaced, staff and bonuses move along, one event", () => {
    const x = seed();
    const { old, next } = x.pair();
    const smith = x.staff({ name: "Brenna", facilityId: old });
    const cook = x.staff({ name: "Tobin" });
    const bonus = (facilityId: string) => ({ bonus: { percent: 20, facilityId } });
    const coal = x.save({ name: "Coal Cellar", state: "built" }, bonus(old));
    x.run("hold.saveFacility", { facility: { ...x.room(next) }, detail: bonus(old) });
    x.start(next);
    const n = x.t.events.length;
    x.finish(next);
    expect(x.t.since(n)).toHaveLength(1);
    expect(x.states()).toEqual(["replaced", "built", "built"]);
    const works = (id: string) => x.hold().staff.find((m) => m.id === id)?.facilityId;
    expect([works(smith), works(cook)]).toEqual([next, null]);
    // The new room's own bonus for the old one is for itself now.
    for (const id of [coal, next])
      expect(x.detail(id)).toMatchObject({ bonus: { percent: 20, facilityId: next } });
    expect(errorOf(() => x.finish(next))?.message).toBe("Great Forge isn't being built");
  });

  test("FR-HREP-11 no build days are done at the start; paid and finished in one event", () => {
    const x = seed();
    const { next } = x.pair({ buildDays: 0 });
    const n = x.t.events.length;
    x.start(next, { from: "stores", gp: 10 });
    expect(x.states()).toEqual(["replaced", "built"]);
    expect(x.t.since(n)).toHaveLength(1);
  });

  test("FR-HREP-10 FR-HREP-13 days done: kept by an edit of the card, gone when it isn't building", () => {
    const x = seed();
    const f = x.save({ name: "Herb Beds", state: "building", buildDays: 20 });
    const days = () => (x.detail(f) as { daysDone?: number | null } | undefined)?.daysDone;
    x.run("hold.saveDaysDoneByName", { room: "Herb Beds", daysDone: 10 });
    expect(days()).toBe(10);
    x.save({ ...x.room(f) }, { rules: "Harvest." });
    expect(x.detail(f)).toMatchObject({ rules: "Harvest.", daysDone: 10 });
    x.save({ ...x.room(f) }, {});
    // Emptied details keep the row for its days; players see how far it is.
    expect(days()).toBe(10);
    const seen = (x.t.s.records.load(x.t.src, x.t.p1V, STRONGHOLD_DETAIL_TYPE, [f])[
      STRONGHOLD_DETAIL_TYPE
    ] ?? [])[0];
    expect(seen).toMatchObject({ daysDone: 10 });
    x.save({ ...x.room(f), state: "planned" });
    expect(x.detail(f)).toBeUndefined();
  });

  test("FR-HREP-12 FR-HREP-35 a hidden successor: players see the old room replaced, nothing of the new", () => {
    const x = seed();
    const { old, next } = x.pair({ name: "HOLD-SECRET-FORGE", dmOnly: true });
    x.staff({ name: "Brenna", facilityId: old });
    const coal = x.save(
      { name: "Coal Cellar", state: "built" },
      { bonus: { percent: 20, facilityId: old } },
    );
    x.run("hold.saveFacility", {
      facility: { ...x.room(next) },
      detail: { rules: "HOLD-SECRET-RULES" },
    });
    const n = x.t.events.length;
    x.start(next);
    x.finish(next);
    const sent = x.t
      .since(n)
      .flatMap((e) => x.t.s.records.filterChanges(e.event.changes, x.t.p1V).changes);
    const loaded = [
      ...x.t.load(x.t.p1V, STRONGHOLD_TYPE),
      ...(x.t.s.records.load(x.t.src, x.t.p1V, STRONGHOLD_DETAIL_TYPE, [old, next, coal])[
        STRONGHOLD_DETAIL_TYPE
      ] ?? []),
    ];
    const all = JSON.stringify([sent, loaded]);
    expect(all).toContain('"replaced"');
    for (const secret of ["HOLD-SECRET", next]) expect(all).not.toContain(secret);
    expect(detailsOf(x.t.s.db, x.id).find((d) => d.id === coal)).toMatchObject({
      bonus: { percent: 20, facilityId: next },
      bonusHidden: true,
    });
  });

  test("FR-HREP-10 players can't start or finish work", () => {
    const x = seed();
    const { next } = x.pair();
    const p = { actor: x.t.p1Actor };
    for (const name of ["hold.startWork", "hold.finishWork"])
      expect(codeOf(() => x.t.run(name, { strongholdId: x.id, facilityId: next }, p))).toBe(
        "forbidden",
      );
  });

  test("FR-HREP-44 a staff row counts several people; 1 is no row, and players see the number", () => {
    const x = seed();
    const m = x.staff({ name: "Porters", wage: 1 }, { count: 10 });
    const seen = (x.t.s.records.load(x.t.src, x.t.p1V, STRONGHOLD_DETAIL_TYPE, [m])[
      STRONGHOLD_DETAIL_TYPE
    ] ?? []) as StrongholdDetailRecord[];
    expect(seen[0]).toMatchObject({ count: 10 });
    expect([countOf(seen, m), countOf(seen, "other")]).toEqual([10, 1]);
    expect(codeOf(() => x.staff({ name: "None" }, { count: 0 }))).toBe("invalid");
    x.run("hold.saveStaff", { staff: { id: m, name: "Porters" }, detail: { count: 1 } });
    expect(x.detail(m)).toBeUndefined();
  });
});
