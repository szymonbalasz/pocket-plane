// HREP FR-HREP-46, -47: averages, what counts in 30 days, what a planned room would change.
import { expect, test } from "bun:test";
import { ZERO_COINS } from "../party-loot/schemas";
import { FacilityDetailInput, type StrongholdDetailView } from "./details";
import { averageRoll, daysCovered, type MoneyHold, moneyOf, moneyWith } from "./money";

const room = (id: string, more: Partial<MoneyHold["facilities"][0]> = {}) => ({
  id,
  name: id,
  state: "built" as const,
  upkeep: null,
  incomeDice: null,
  replacesId: null,
  ...more,
});
const head = { campaignId: "c", strongholdId: "s" };
const about = (id: string, more: Partial<FacilityDetailInput>): StrongholdDetailView => ({
  ...head,
  ...FacilityDetailInput.parse({}),
  id,
  kind: "facility",
  daysDone: null,
  ...more,
});
const heads = (id: string, count: number): StrongholdDetailView => ({
  ...head,
  id,
  kind: "staff",
  about: "",
  count,
  fights: false,
});

/** Every outcome counted, to check the formula for kept dice against. */
function counted(count: number, faces: number, keep: (sorted: number[]) => number[]): number {
  let sum = 0;
  const total = faces ** count;
  for (let i = 0; i < total; i++) {
    const dice = Array.from({ length: count }, (_, d) => (Math.floor(i / faces ** d) % faces) + 1);
    sum += keep(dice.sort((a, b) => a - b)).reduce((n, x) => n + x, 0);
  }
  return sum / total;
}

test("FR-HREP-46 the average of a roll, kept dice included", () => {
  expect(averageRoll("1d10")).toBe(5.5);
  expect(averageRoll("2d6+3-1d4")).toBe(7.5);
  expect(averageRoll("4d6kh3")).toBeCloseTo(
    counted(4, 6, (d) => d.slice(1)),
    9,
  );
  expect(averageRoll("3d8kl2")).toBeCloseTo(
    counted(3, 8, (d) => d.slice(0, 2)),
    9,
  );
  expect(averageRoll("nonsense")).toBe(0);
});

test("FR-HREP-46 built rooms and wages in 30 days, with morale and a room's own bonus", () => {
  const hold: MoneyHold = {
    facilities: [
      room("forge", { incomeDice: "1d10", upkeep: 5 }),
      room("beds", { incomeDice: "1d4", upkeep: 1 }),
      room("baths", { upkeep: 2 }),
      room("ale", { state: "planned", incomeDice: "1d12", upkeep: 4 }),
      room("old", { state: "replaced", incomeDice: "1d12", upkeep: 50 }),
      room("hall"),
    ],
    staff: [
      { id: "steward", name: "Steward", wage: 3 },
      { id: "porters", name: "Porters", wage: 1 },
      { id: "guest", name: "Guest", wage: null },
    ],
  };
  const details = [
    about("forge", { incomeTimes: 46 }),
    about("beds", { incomeTimes: 90, incomeDays: 10, bonus: { percent: 30, facilityId: "forge" } }),
    about("baths", { bonus: { percent: 10, facilityId: null } }),
    heads("porters", 10),
  ];
  const m = moneyOf(hold, details);
  expect(m.rows.map((r) => [r.id, r.income, r.costs, r.roll, r.heads])).toEqual([
    // 5.5 × 46 = 253, +40 %.
    ["forge", 354, 150, "1d10 × 46 gp, +40 %", 1],
    // 2.5 × 90 = 225, +10 %, three times in 30 days.
    ["beds", 743, 30, "1d4 × 90 gp, +10 %, every 10 days", 1],
    ["baths", 0, 60, null, 1],
    ["steward", 0, 90, null, 1],
    ["porters", 0, 300, null, 10],
  ]);
  expect([m.income, m.costs, m.costsPerDay]).toEqual([1097, 630, 21]);
});

test("FR-HREP-46 a DM-only room's bonus never counts, as in the reports", () => {
  const facilities = [
    room("forge", { incomeDice: "1d10" }),
    room("vault", { dmOnly: true, upkeep: 2 }),
  ];
  const details = [about("vault", { bonus: { percent: 50, facilityId: null } })];
  const m = moneyOf({ facilities, staff: [] }, details);
  expect(m.rows.map((r) => [r.id, r.income, r.dmOnly])).toEqual([
    ["forge", 6, false],
    ["vault", 0, true],
  ]);
});

test("FR-HREP-47 a planned room: its bonuses, and an upgrade less the rooms it stands for", () => {
  const hold: MoneyHold = {
    facilities: [
      room("smithy", { incomeDice: "1d10", upkeep: 5 }),
      room("masterworks", {
        state: "planned",
        replacesId: "smithy",
        incomeDice: "1d20",
        upkeep: 7,
      }),
      room("heart", {
        state: "planned",
        replacesId: "masterworks",
        incomeDice: "3d20",
        upkeep: 10,
      }),
      room("feast", { state: "planned", upkeep: 1 }),
      room("dig", { state: "planned" }),
      room("beds"),
    ],
    staff: [],
  };
  const details = [
    ...["smithy", "masterworks", "heart"].map((id) => about(id, { incomeTimes: 10 })),
    about("feast", { bonus: { percent: 100, facilityId: null } }),
    about("beds", { bonus: { percent: 100, facilityId: "smithy" } }),
  ];
  const adds = (id: string) => moneyWith(hold, details, id);
  // The smithy earns 55 × 2 = 110 and costs 150; masterworks 105 × 2 and 210.
  expect(adds("masterworks")).toBe(210 - 210 - (110 - 150));
  // The upgrade of the upgrade stands for both: 315 × 2 and 300.
  expect(adds("heart")).toBe(630 - 300 - (110 - 150));
  expect(adds("feast")).toBe(55 - 30);
  expect(adds("dig")).toBe(0);
});

test("FR-HREP-46 how long the Stores last", () => {
  const coins = { ...ZERO_COINS, gp: 200 };
  expect(daysCovered(coins, 11)).toBe(18);
  expect(daysCovered({ ...ZERO_COINS, pp: 1, sp: 10 }, 11)).toBe(1);
  expect(daysCovered({ ...ZERO_COINS, gp: -5 }, 11)).toBe(0);
  expect(daysCovered(coins, 0)).toBeNull();
});
