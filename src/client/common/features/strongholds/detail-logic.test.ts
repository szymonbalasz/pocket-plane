// HREP §13 slice 1, client rules: the income line, what a room gives, the editors' drafts.
import { describe, expect, test } from "bun:test";
import { FacilityDetailInput, type FacilityDetailView } from "@shared/strongholds/details";
import {
  blockedLine,
  bonusLine,
  defenceDraft,
  defenceErrors,
  defencePayload,
  incomeLine,
  moraleTip,
  ROOM_FIELDS,
  roomDetailDraft,
  roomDetailErrors,
  roomDetailPayload,
  staffDetailDraft,
  staffDetailErrors,
  staffDetailPayload,
} from "./detail-logic";
import { mergeKept } from "./kept";

const detail = (more: Partial<FacilityDetailInput> = {}): FacilityDetailView => ({
  ...FacilityDetailInput.parse({}),
  id: "f",
  campaignId: "c",
  strongholdId: "s",
  kind: "facility",
  daysDone: null,
  ...more,
});

describe("room and staff details", () => {
  test("FR-HREP-04 income reads dice × gp every … days; FR-HREP-06 with the room's own extra", () => {
    expect(incomeLine("1d4", detail({ incomeTimes: 90 }), 0)).toBe(
      "Income 1d4 × 90 gp every 30 days",
    );
    expect(incomeLine("2d6", undefined, 0)).toBe("Income 2d6 gp every 30 days");
    expect(incomeLine("2d6", detail({ incomeDays: 1 }), 50)).toBe(
      "Income 2d6 gp every day · Income +50 %",
    );
  });

  test("FR-HREP-05 a room says what it gives, and that it doesn't yet", () => {
    const names = new Map([["ale", "Ale Hall"]]);
    const all = detail({ bonus: { percent: 10, facilityId: null } });
    expect(bonusLine(all, "built", names)).toBe("+10 % income for every room");
    expect(bonusLine(all, "building", names)).toBe("+10 % income for every room once built");
    expect(bonusLine(all, "replaced", names)).toBeNull();
    // The vault's own row (DM): it never counts while hidden.
    expect(bonusLine(all, "built", names, true)).toBe(
      "+10 % income for every room once shown to players",
    );
    const one = detail({ bonus: { percent: 30, facilityId: "ale" } });
    expect(bonusLine(one, "built", names)).toBe("+30 % income for Ale Hall");
    expect(bonusLine(one, "built", new Map())).toBeNull();
    expect(moraleTip([{ facilityId: "a", name: "Steam Rooms", percent: 10 }])).toBe(
      "More income in every room: Steam Rooms +10 %",
    );
  });

  test("FR-HREP-01 the editor's draft goes there and back; empty numbers are the defaults", () => {
    const d = detail({
      rules: "Harvest",
      incomeTimes: 90,
      bonus: { percent: 30, facilityId: "ale" },
    });
    const back = roomDetailPayload(roomDetailDraft(d));
    expect(back).toEqual({
      ...FacilityDetailInput.parse({}),
      rules: "Harvest",
      incomeTimes: 90,
      bonus: { percent: 30, facilityId: "ale" },
    });
    const blank = { ...roomDetailDraft(), incomeTimes: "", incomeDays: "" };
    expect(roomDetailPayload(blank)).toEqual(FacilityDetailInput.parse({}));
    expect(roomDetailErrors(blank)).toEqual({});
    expect(roomDetailErrors({ ...blank, incomeTimes: "0", bonusPercent: "x" })).toEqual({
      incomeTimes: "A whole number, 1 to 999",
      bonus: "A whole number, 1 to 200",
    });
    expect(staffDetailDraft()).toEqual({
      about: "",
      creatureId: null,
      count: "1",
      fights: false,
    });
  });

  test("FR-HREP-44 how many: a whole number; a new row starts at 1, an emptied field isn't one person", () => {
    const draft = staffDetailDraft();
    expect(staffDetailPayload(draft)).toMatchObject({ count: 1 });
    expect(staffDetailPayload({ ...draft, count: "10" })).toMatchObject({ count: 10 });
    expect(staffDetailPayload({ ...draft, fights: true })).toMatchObject({ fights: true });
    for (const count of ["ten", "", " ", "0", "1e2", "1000"])
      expect(staffDetailErrors({ ...draft, count })).toEqual({ count: "A whole number, 1 to 999" });
  });

  test("FR-HREP-48 a defence's draft goes there and back; a room needs the stats it brings", () => {
    const d = {
      id: "d",
      name: "Wall bow",
      count: 4,
      stats: "+5 to hit",
      notes: "On the north wall",
      better: { facilityId: "forge", stats: "+7 to hit" },
      dmOnly: true,
      betterHidden: false,
    };
    const { betterHidden: _b, ...sent } = d;
    expect(defencePayload(defenceDraft(d), "d")).toEqual(sent);
    expect(defenceErrors(defenceDraft(d))).toEqual({});
    expect(defenceErrors({ ...defenceDraft(d), betterStats: " " }).betterStats).toBeDefined();
    expect(defenceErrors({ ...defenceDraft(null), count: "" })).toMatchObject({
      name: expect.any(String),
      count: "A whole number, 1 to 999",
    });
  });

  test("FR-HREP-03 the editor says which fields keep Save off", () => {
    const errors = roomDetailErrors({ ...roomDetailDraft(), incomeDays: "0", bonusPercent: "201" });
    expect(blockedLine({ name: "x", ...errors }, ROOM_FIELDS)).toBe(
      "To save, check: Name, Income: every … days, Gives income",
    );
  });

  test("FR-HOLD-34 while a reload is under way the kept rows fill in; a loaded one wins", () => {
    const old = [
      { id: "a", v: 1 },
      { id: "b", v: 1 },
    ];
    expect(mergeKept([], old, true)).toEqual(old);
    expect(mergeKept([{ id: "a", v: 2 }], old, true)).toEqual([
      { id: "a", v: 2 },
      { id: "b", v: 1 },
    ]);
    // Loaded: what is gone is gone.
    expect(mergeKept([{ id: "a", v: 2 }], old, false)).toEqual([{ id: "a", v: 2 }]);
  });
});
