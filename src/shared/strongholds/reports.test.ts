// HREP §6.4: the one sum behind a report's lines, its totals, a draft's lines and what players get.
import { expect, test } from "bun:test";
import { FacilityDetailInput, StaffDetailInput, type StrongholdDetailRecord } from "./details";
import { moneyOf } from "./money";
import {
  draftLines,
  lineGp,
  lineSum,
  PlanInput,
  type ReportLine,
  redactReportBody,
  reportTotals,
} from "./reports";
import { FacilityInput, StaffInput } from "./schemas";

const line = (more: Partial<ReportLine>): ReportLine => ({
  id: "l",
  kind: "income",
  label: "Herb Beds",
  source: null,
  dice: "1d4",
  times: 90,
  percent: 0,
  period: 30,
  days: 30,
  roll: 3,
  typed: null,
  ...more,
});

test("FR-HREP-25 amount: times, bonuses and days, rounded down once; a typed number stands", () => {
  const cases: [Partial<ReportLine>, number | null, string][] = [
    [{}, 270, "3 × 90 = 270"],
    [{ percent: 20 }, 324, "3 × 90 = 270, +20 %"],
    [{ days: 10 }, 90, "3 × 90 = 270, 10 of 30 days"],
    [{ days: 60 }, 540, "3 × 90 = 270, 60 days instead of 30"],
    // 7 × 46 = 322, × 1.15 = 370.3, × 10 / 30 = 123.43
    [{ roll: 7, times: 46, percent: 15, days: 10 }, 123, "7 × 46 = 322, +15 %, 10 of 30 days"],
    [{ days: 0 }, 0, "3 × 90 = 270, 0 of 30 days"],
    [{ roll: null }, null, "1d4 × 90"],
    [{ roll: null, percent: 20 }, null, "1d4 × 90, +20 %"],
    [{ dice: "1d100+50", times: 1, roll: 87 }, 87, "1d100+50: 87"],
    [{ dice: "1d4-3", times: 10, roll: -2 }, 0, "-2 × 10 = -20"],
    [{ roll: null, typed: 200 }, 200, "typed"],
    [{ typed: 0 }, 0, "typed"],
    // A wage by the day, a cost every so many days.
    [{ dice: null, times: 11, period: 1, roll: null }, 330, "11 gp a day, 30 days"],
    [{ dice: null, times: 1, period: 1, days: 1 }, 1, "1 gp a day, 1 day"],
    [{ dice: null, times: 100, days: 45 }, 150, "100 gp every 30 days, for 45 days"],
  ];
  for (const [more, gp, sum] of cases)
    expect([more, lineGp(line(more)), lineSum(line(more))]).toEqual([more, gp, sum]);
});

test("FR-HREP-29 totals: the share only from a profit, rounded down; lines without a number are counted", () => {
  const cost = (typed: number) => line({ kind: "cost", typed });
  expect(reportTotals([line({}), cost(75)], 10)).toEqual({
    income: 270,
    costs: 75,
    share: 19,
    net: 176,
    open: 0,
  });
  expect(reportTotals([cost(75), line({ roll: null })], 10)).toEqual({
    income: 0,
    costs: 75,
    share: 0,
    net: -75,
    open: 1,
  });
});

const room = (id: string, more: object) => ({
  ...FacilityInput.parse({ name: id, state: "built", ...more }),
  id,
});
const person = (id: string, more: object) => ({ ...StaffInput.parse({ name: id, ...more }), id });
const head = { campaignId: "c", strongholdId: "s", hidden: false };
const about = (id: string, more: object): StrongholdDetailRecord => ({
  ...head,
  ...FacilityDetailInput.parse(more),
  id,
  kind: "facility",
  daysDone: null,
  bonusHidden: false,
});

const hold = {
  facilities: [
    room("Forge", { incomeDice: "1d10", upkeep: 5 }),
    room("Beds", { incomeDice: "1d4", upkeep: 1 }),
    room("Baths", { upkeep: 2 }),
    room("Ale", { state: "planned", incomeDice: "1d12", upkeep: 4 }),
    room("Vault", { incomeDice: "9d10", upkeep: 9, dmOnly: true }),
  ],
  staff: [
    person("Steward", { wage: 3 }),
    person("Porters", { wage: 1 }),
    person("Guest", {}),
    person("Spy", { wage: 5, dmOnly: true }),
  ],
};
const details = [
  about("Forge", { incomeTimes: 46 }),
  about("Beds", {
    incomeTimes: 90,
    incomeDays: 10,
    bonus: { percent: 30, facilityId: "Forge" },
  }),
  about("Baths", { bonus: { percent: 10, facilityId: null } }),
  about("Vault", { bonus: { percent: 50, facilityId: null } }),
  {
    ...head,
    ...StaffDetailInput.parse({ count: 10 }),
    id: "Porters",
    kind: "staff" as const,
  },
];

test("FR-HREP-24 a draft's lines: built rooms, every head, extra costs; nothing of DM-only rows", () => {
  let n = 0;
  const { costs } = PlanInput.parse({
    costs: [
      { label: "Repairs", gp: 100 },
      { label: "Raw materials", dice: "1D100 + 50", everyDays: 15 },
    ],
  });
  const lines = draftLines(hold, details, costs, 30, () => `l${n++}`);
  expect(
    lines.map((l) => [l.kind, l.label, l.dice, l.times, l.percent, l.period, l.days, lineGp(l)]),
  ).toEqual([
    ["income", "Forge", "1d10", 46, 40, 30, 30, null],
    ["income", "Beds", "1d4", 90, 10, 10, 30, null],
    ["cost", "Forge, upkeep", null, 5, 0, 1, 30, 150],
    ["cost", "Beds, upkeep", null, 1, 0, 1, 30, 30],
    ["cost", "Baths, upkeep", null, 2, 0, 1, 30, 60],
    ["cost", "Steward, wages", null, 3, 0, 1, 30, 90],
    ["cost", "Porters ×10, wages", null, 10, 0, 1, 30, 300],
    ["cost", "Repairs", null, 100, 0, 30, 30, 100],
    ["cost", "Raw materials", "1d100+50", 1, 0, 15, 30, null],
  ]);
  expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
  expect(JSON.stringify(lines)).not.toMatch(/Vault|Spy/);

  // The Money tab says the same of the same rooms and wages: its averages, but for the rounding.
  const seen = {
    facilities: hold.facilities.filter((f) => !f.dmOnly),
    staff: hold.staff.filter((m) => !m.dmOnly),
  };
  const money = moneyOf(seen, details);
  const average: Record<string, number> = { "1d10": 5.5, "1d4": 2.5 };
  const rolled = lines.slice(0, 7).map((l) => ({ ...l, roll: average[l.dice ?? ""] ?? null }));
  const sum = reportTotals(rolled, 0);
  expect(sum.costs).toBe(money.costs);
  expect([sum.income, money.income]).toEqual([354 + 742, 354 + 743]);
});

test("FR-HREP-36 players: the income to roll while it is asked for, all of it once approved", () => {
  const body = {
    id: "r",
    campaignId: "c",
    strongholdId: "s",
    lines: [
      line({ id: "a", source: { list: "facilities", id: "f" } }),
      line({ id: "b", dice: null, typed: 5, label: "A gift" }),
      line({ id: "c", kind: "cost", dice: "1d6" }),
    ],
    sharePercent: 10,
    stewardId: "m",
    steward: "Brenna",
    text: "All is well.",
    hidden: false,
  };
  const open = redactReportBody({ ...body, state: "rolling" });
  expect(open).toMatchObject({ sharePercent: 0, steward: "", text: "" });
  expect(open.lines.map((l) => l.id)).toEqual(["a"]);
  const done = redactReportBody({ ...body, state: "approved" });
  expect(done).toMatchObject({ sharePercent: 10, steward: "Brenna", text: "All is well." });
  expect(done.lines.map((l) => l.id)).toEqual(["a", "b", "c"]);
  for (const r of [open, done])
    for (const key of ["source", "stewardId", "hidden"])
      expect(JSON.stringify(r)).not.toContain(`"${key}"`);
});

test("FR-HREP-21 settings: gp or dice, never both; a share up to 50 %", () => {
  for (const [bad, ok] of [
    [{ costs: [{ label: "A" }] }, false],
    [{ costs: [{ label: "A", gp: 1, dice: "1d4" }] }, false],
    [{ costs: [{ label: "A", dice: "nonsense" }] }, false],
    [{ sharePercent: 51 }, false],
    [{ costs: Array(11).fill({ label: "A", gp: 1 }) }, false],
    [{ sharePercent: 50, costs: [{ label: "A", gp: 0 }] }, true],
    [{}, true],
  ] as const)
    expect([bad, PlanInput.safeParse(bad).success]).toEqual([bad, ok]);
});
