// FR-TLINE-22 the pure list rules of `awardedAt`.
import { describe, expect, test } from "bun:test";
import { awardTimes, joinTimes, keepNewest, knownTimes } from "./award-times";
import { AWARD_TIMES_MAX } from "./schemas";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T18:00:00.000Z`;

describe("FR-TLINE-22 award times", () => {
  test("FR-TLINE-22 newest first, equal times once, never more than the quantity or 10", () => {
    expect(keepNewest([at(1), at(3), at(3), at(2)], 9)).toEqual([at(3), at(2), at(1)]);
    expect(keepNewest([at(1), at(3), at(2)], 2)).toEqual([at(3), at(2)]);
    const many = Array.from({ length: 14 }, (_, i) => at(i + 1));
    expect(keepNewest(many, 9_999)).toEqual(many.reverse().slice(0, AWARD_TIMES_MAX));
    expect(keepNewest([], 3)).toEqual([]);
  });

  test("FR-TLINE-22 units that join a row add their times to its own", () => {
    expect(joinTimes([at(2)], [at(3), at(1)], 3)).toEqual([at(3), at(2), at(1)]);
    expect(joinTimes([at(2)], [at(2)], 5)).toEqual([at(2)]);
    expect(joinTimes([], [at(1)], 2)).toEqual([at(1)]);
  });

  test("FR-TLINE-22 a row from before the column: the party's reads as its creation date, a Stores row as none", () => {
    expect(awardTimes({ createdAt: at(1) })).toEqual([at(1)]);
    expect(awardTimes({ createdAt: at(1), strongholdId: "s1" })).toEqual([]);
    // Set but empty (back from a sheet, nothing known) stays empty.
    expect(awardTimes({ createdAt: at(1), awardedAt: [] })).toEqual([]);
    expect(awardTimes({ createdAt: at(1), awardedAt: [at(2)] })).toEqual([at(2)]);
  });
});

test("FR-TLINE-22 not awarded yet (null): stays so among its like, adds nothing to a stack that has times; read by who sees the row", () => {
  const [a, b] = ["2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"];
  expect(joinTimes(null, null, 5)).toBeNull();
  expect(joinTimes(null, [a, b], 5)).toEqual([b, a]);
  expect(joinTimes([a], null, 5)).toEqual([a]);
  expect(joinTimes([], null, 5)).toEqual([]);
  const row = { createdAt: a };
  const stores = { ...row, strongholdId: "h1" };
  expect(knownTimes(row)).toEqual([a]);
  expect(knownTimes(stores)).toEqual([]);
  expect(knownTimes({ ...stores, storesHidden: true })).toBeNull();
  expect(knownTimes({ ...stores, dmOnly: true })).toBeNull();
  expect(knownTimes({ ...stores, storesHidden: true, awardedAt: [b] })).toEqual([b]);
  expect(awardTimes({ ...stores, storesHidden: true })).toEqual([]);
});
