// HREP §13, slice 1: room and staff details (FR-HREP-01 – -07, -35, -37): saved with their row,
// defaults = no row, the DM-only copies through every flip, what a player gets, morale, the links
// (image, creature) and what goes with a removed row or stronghold.
import { describe, expect, test } from "bun:test";
import {
  DEFENCE_NAME_MAX,
  DEFENCE_NOTES_MAX,
  DEFENCE_STATS_MAX,
  DEFENCES_MAX,
} from "@shared/strongholds/defences";
import {
  bonusSources,
  bonusSum,
  NO_FACILITY_DETAIL,
  ROOM_DESCRIPTION_MAX,
  ROOM_REQUIREMENTS_MAX,
  ROOM_RULES_MAX,
  ROOM_STAFFING_MAX,
  STAFF_ABOUT_MAX,
  STRONGHOLD_DETAIL_TYPE,
  type StrongholdDetailRecord,
} from "@shared/strongholds/details";
import { FACILITIES_MAX, STAFF_MAX } from "@shared/strongholds/schemas";
import { asset, assetSeqNext, strongholdDetail } from "../../db/schema";
import type { Viewer } from "../../ws/records";
import { assetUses } from "../assets-pipeline/manage";
import { goblinBlock } from "../entities/testing";
import { detailsByIds, detailsOf } from "./details";
import { getStronghold } from "./rows";
import { codeOf, type RsSeed, seedRs } from "./testing";

const dm = (t: RsSeed, name: string, input: unknown) => t.run(name, input, { actor: t.dm });
const roomsOf = (t: RsSeed, id: string) =>
  getStronghold(t.s.db, t.campaignId, id)?.facilities ?? [];
const detail = (t: RsSeed, id: string) => detailsByIds(t.s.db, [id])[0];
/** What a viewer's `sync.load` of these ids answers. */
const loadIds = (t: RsSeed, v: Viewer, ids: string[]) =>
  (t.s.records.load(t.src, v, STRONGHOLD_DETAIL_TYPE, ids)[STRONGHOLD_DETAIL_TYPE] ??
    []) as StrongholdDetailRecord[];

function seedHold(shown = true) {
  const t = seedRs();
  const id = t.hold("Greystone Keep", shown);
  const save = (facility: Record<string, unknown>, d?: Record<string, unknown>) =>
    (
      dm(t, "hold.saveFacility", { strongholdId: id, facility, ...(d ? { detail: d } : {}) }) as {
        facilityId: string;
      }
    ).facilityId;
  const staff = (m: Record<string, unknown>, d?: Record<string, unknown>) =>
    (
      dm(t, "hold.saveStaff", { strongholdId: id, staff: m, ...(d ? { detail: d } : {}) }) as {
        staffId: string;
      }
    ).staffId;
  return { t, id, save, staff };
}

describe("HREP §13 details", () => {
  test("FR-HREP-01 FR-HREP-03 saved with the room in one event; absent = unchanged; defaults = no row", () => {
    const { t, save } = seedHold();
    const n = t.events.length;
    const room = { name: "Herb Beds", state: "built" };
    const f = save(room, { rules: "Harvest herbs.", incomeTimes: 90 });
    const made = t.since(n);
    expect(made.map((e) => [e.event.type, e.event.changes.map((c) => c.type)])).toEqual([
      ["StrongholdUpdated", ["stronghold", STRONGHOLD_DETAIL_TYPE]],
    ]);
    expect(detail(t, f)).toMatchObject({
      ...NO_FACILITY_DETAIL,
      rules: "Harvest herbs.",
      incomeTimes: 90,
      incomeDays: 30,
      hidden: false,
    });
    // Without `detail` the room changes and its details stay.
    save({ ...room, id: f, upkeep: 1 });
    expect(detail(t, f)).toMatchObject({ rules: "Harvest herbs." });
    // Only the details change: one event with one change; the same again: none.
    const m = t.events.length;
    save({ ...room, id: f, upkeep: 1 }, { rules: "Harvest more." });
    save({ ...room, id: f, upkeep: 1 }, { rules: "Harvest more." });
    expect(t.since(m).map((e) => e.event.changes.map((c) => c.type))).toEqual([
      [STRONGHOLD_DETAIL_TYPE],
    ]);
    save({ ...room, id: f, upkeep: 1 }, {});
    expect(detail(t, f)).toBeUndefined();
  });

  test("FR-HREP-01 bounds, a bonus for itself, unknown room, image and creature write nothing", () => {
    const { t, id, save, staff } = seedHold();
    const f = save({ name: "Herb Beds", state: "built" });
    const bad: [Record<string, unknown>, string][] = [
      [{ incomeTimes: 0 }, "invalid"],
      [{ rules: "x".repeat(2_001) }, "invalid"],
      [{ bonus: { percent: 201, facilityId: null } }, "invalid"],
      [{ bonus: { percent: 10, facilityId: "nope" } }, "not_found"],
      [{ imageAssetId: "nope" }, "not_found"],
    ];
    for (const [d, code] of bad)
      expect([
        d,
        codeOf(() => save({ id: f, name: "Changed", state: "built" }, d)),
        roomsOf(t, id)[0]?.name,
      ]).toEqual([d, code, "Herb Beds"]);
    expect(codeOf(() => staff({ name: "Brenna" }, { creatureId: "nope" }))).toBe("not_found");
    expect(detailsOf(t.s.db, id)).toEqual([]);
  });

  test("FR-HREP-02 the creature link is the DM's and empties when the creature is deleted", () => {
    const { t, staff } = seedHold();
    const { id: guard } = dm(t, "entities.create", {
      kind: "monster",
      name: "Guard",
      statBlock: goblinBlock,
    }) as { id: string };
    const m = staff({ name: "Brenna" }, { about: "Keeps the keys.", creatureId: guard });
    expect(loadIds(t, t.dmV, [m])[0]).toMatchObject({ creatureId: guard });
    const seen = loadIds(t, t.p1V, [m])[0];
    expect(seen).toMatchObject({ about: "Keeps the keys." });
    expect(Object.keys(seen ?? {})).not.toContain("creatureId");
    dm(t, "entities.delete", { id: guard });
    expect(detail(t, m)).toMatchObject({ creatureId: null, about: "Keeps the keys." });
  });

  test("FR-HREP-35 FR-HREP-37 a player gets nothing of a DM-only room, nor a bonus for one", () => {
    const { t, id, save } = seedHold();
    const vault = save(
      { name: "HOLD-SECRET-VAULT", state: "built", dmOnly: true },
      { rules: "HOLD-SECRET-RULES" },
    );
    const beds = save(
      { name: "Herb Beds", state: "built" },
      { bonus: { percent: 30, facilityId: vault } },
    );
    // Only that bonus: no record at all (an empty one would tell there is a secret).
    expect(loadIds(t, t.p1V, [vault, beds])).toEqual([]);
    save(
      { id: beds, name: "Herb Beds", state: "built" },
      { staffing: "One gardener", bonus: { percent: 30, facilityId: vault } },
    );
    expect(loadIds(t, t.p1V, [vault, beds])).toEqual([
      {
        ...NO_FACILITY_DETAIL,
        staffing: "One gardener",
        id: beds,
        campaignId: t.campaignId,
        strongholdId: id,
        kind: "facility",
        daysDone: null,
      } as never,
    ]);
    expect(loadIds(t, t.dmV, [vault, beds])).toHaveLength(2);
    // Shown: both follow in the same event. Hidden again: the copies are back.
    const n = t.events.length;
    save({ id: vault, name: "HOLD-SECRET-VAULT", state: "built" });
    expect(
      t.since(n)[0]?.event.changes.filter((c) => c.type === STRONGHOLD_DETAIL_TYPE),
    ).toHaveLength(2);
    expect(loadIds(t, t.p1V, [vault, beds])).toHaveLength(2);
    dm(t, "hold.update", { strongholdId: id, dmOnly: true });
    expect(loadIds(t, t.p1V, [vault, beds])).toEqual([]);
    dm(t, "hold.update", { strongholdId: id, dmOnly: false });
    expect(loadIds(t, t.p1V, [vault, beds])).toHaveLength(2);
  });

  test("FR-HREP-03 details go with their room, staff member and stronghold; a bonus for a removed room empties", () => {
    const { t, id, save, staff } = seedHold();
    const brew = save({ name: "Ale Hall", state: "planned" }, { rules: "Ale." });
    const beds = save(
      { name: "Herb Beds", state: "built" },
      { rules: "Herbs.", bonus: { percent: 30, facilityId: brew } },
    );
    const m = staff({ name: "Brenna" }, { about: "Smith." });
    dm(t, "hold.removeFacility", { strongholdId: id, facilityId: brew });
    expect(detail(t, brew)).toBeUndefined();
    expect(detail(t, beds)).toMatchObject({ rules: "Herbs.", bonus: null });
    dm(t, "hold.removeStaff", { strongholdId: id, staffId: m });
    expect(detail(t, m)).toBeUndefined();
    dm(t, "hold.delete", { strongholdId: id });
    expect(t.s.db.select().from(strongholdDetail).all()).toEqual([]);
  });

  test("FR-HREP-01 a room's image counts as in use", () => {
    const { t, save } = seedHold();
    t.s.db
      .insert(asset)
      .values({
        id: "imgBeds_aaaaaaaaaaaaaa",
        campaignId: t.campaignId,
        seq: assetSeqNext,
        name: "beds",
        hash: "hash-beds",
        mime: "image/png",
        bytes: 100,
        width: 10,
        height: 10,
        displayWidth: 10,
        displayHeight: 10,
        createdAt: "2026-01-01T00:00:00.000Z",
      })
      .run();
    const img = { id: "imgBeds_aaaaaaaaaaaaaa" };
    save({ name: "Herb Beds", state: "built" }, { imageAssetId: img.id });
    expect(t.s.db.transaction((tx) => assetUses(tx, img.id))).toContainEqual({
      kind: "stronghold room",
      name: "Greystone Keep",
    });
  });

  test("FR-HREP-05 FR-HREP-06 bonuses add up, only from rooms that are built and not DM only", () => {
    const { t, id, save } = seedHold();
    const all = (percent: number) => ({ bonus: { percent, facilityId: null } });
    const forge = save({ name: "Forge Hall", state: "built" });
    save({ name: "Steam Rooms", state: "built" }, all(10));
    save({ name: "Long Table", state: "built" }, all(25));
    save({ name: "Ale Hall", state: "building" }, all(10));
    save({ name: "Vault", state: "built", dmOnly: true }, all(50));
    save({ name: "Bellows", state: "built" }, { bonus: { percent: 30, facilityId: forge } });
    const sources = bonusSources(roomsOf(t, id), detailsOf(t.s.db, id), null);
    expect(sources.map((s) => [s.name, s.percent])).toEqual([
      ["Steam Rooms", 10],
      ["Long Table", 25],
    ]);
    expect(bonusSum(sources)).toBe(35);
    expect(bonusSum(bonusSources(roomsOf(t, id), detailsOf(t.s.db, id), forge))).toBe(30);
  });

  test("FR-HREP-35 CON-44 sizes at the caps: a full load, and hiding sends a player only deletes", () => {
    const { t, id, save, staff } = seedHold();
    const x = (n: number) => "x".repeat(n);
    const ids = [
      ...Array.from({ length: FACILITIES_MAX }, (_, i) =>
        save(
          { name: `Room ${i}`, state: "built" },
          {
            description: x(ROOM_DESCRIPTION_MAX),
            rules: x(ROOM_RULES_MAX),
            requirements: x(ROOM_REQUIREMENTS_MAX),
            staffing: x(ROOM_STAFFING_MAX),
          },
        ),
      ),
      ...Array.from({ length: STAFF_MAX }, (_, i) =>
        staff({ name: `Staff ${i}` }, { about: x(STAFF_ABOUT_MAX) }),
      ),
    ];
    // FR-HREP-48: the stronghold's own row, full too.
    for (let i = 0; i < DEFENCES_MAX; i++)
      dm(t, "hold.saveDefence", {
        strongholdId: id,
        defence: {
          name: x(DEFENCE_NAME_MAX),
          stats: x(DEFENCE_STATS_MAX),
          notes: x(DEFENCE_NOTES_MAX),
          better: { facilityId: ids[0], stats: x(DEFENCE_STATS_MAX) },
        },
      });
    ids.push(id);
    const loadBytes = JSON.stringify(loadIds(t, t.dmV, ids)).length;
    // FR-SYNC-34: a lazy row reaches whoever may see it, loaded or not, so showing sends them all.
    const flip = (dmOnly: boolean) => {
      const n = t.events.length;
      dm(t, "hold.update", { strongholdId: id, dmOnly });
      const changes = (t.since(n)[0]?.event.changes ?? []).filter(
        (c) => c.type === STRONGHOLD_DETAIL_TYPE,
      );
      const sent = (v: Viewer) => t.s.records.filterChanges(changes, v).changes;
      const bytes = (v: Viewer) => JSON.stringify(sent(v)).length;
      return { player: sent(t.p1V), dmBytes: bytes(t.dmV), playerBytes: bytes(t.p1V) };
    };
    const hide = flip(true);
    const show = flip(false);
    console.log(
      `HREP details at caps: load ${loadBytes} B; hide DM ${hide.dmBytes} B, player ` +
        `${hide.playerBytes} B; show DM ${show.dmBytes} B, player ${show.playerBytes} B`,
    );
    for (const n of [loadBytes, hide.dmBytes, show.dmBytes, show.playerBytes])
      expect(n).toBeLessThanOrEqual(190_000);
    expect(hide.playerBytes).toBeLessThanOrEqual(19_000);
    const seen = hide.player;
    expect(seen).toHaveLength(ids.length);
    expect(seen.every((c) => c.op === "delete")).toBe(true);
  });
});
