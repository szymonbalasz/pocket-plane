// Report forms and texts (HREP §6.4, §7): what a line's and the settings' form send, what is wrong
// with them, and what Approve says before the gold moves.
import { describe, expect, test } from "bun:test";
import { NO_PLAN, ReportLineInput, reportTotals } from "@shared/strongholds/reports";
import {
  approveBody,
  leftOut,
  lineDraft,
  lineErrors,
  linePayload,
  newCost,
  planDraft,
  planErrors,
  planPayload,
  type ReportLineView,
  reportTitle,
  shareLabel,
} from "./report-logic";

const LINE: ReportLineView = {
  id: "l1",
  kind: "income",
  label: "Forge Hall",
  dice: "2d6",
  times: 20,
  percent: 10,
  period: 30,
  days: 30,
  roll: null,
  typed: null,
};

describe("reports in the Money tab", () => {
  test("FR-HREP-23 FR-HREP-29 title and the share's label", () => {
    expect(reportTitle({ number: 3, days: 30, when: "Days 28–58" })).toBe(
      "Report 3 · 30 days · Days 28–58",
    );
    expect(reportTitle({ number: 1, days: 1, when: "" })).toBe("Report 1 · 1 day");
    expect(shareLabel({ steward: "Brenna", sharePercent: 10 })).toBe("Brenna's share, 10 %");
    expect(shareLabel({ steward: "", sharePercent: 5 })).toBe("Steward's share, 5 %");
  });

  test("FR-HREP-31 a line sends only what changed; a number is needed where there is no sum", () => {
    const d = lineDraft(LINE);
    expect(linePayload(d, LINE)).toEqual({ id: "l1" });
    expect(linePayload({ ...d, days: "10", typed: "200" }, LINE)).toEqual({
      id: "l1",
      days: 10,
      typed: 200,
    });
    const typed = { ...LINE, typed: 200 };
    expect(linePayload({ ...lineDraft(typed), typed: "" }, typed)).toEqual({
      id: "l1",
      typed: null,
    });
    expect(lineErrors({ ...d, typed: "" }, LINE)).toEqual({});
    expect(
      Object.keys(lineErrors({ ...d, typed: "1e3", days: "-1", label: " " }, LINE)).sort(),
    ).toEqual(["days", "label", "typed"]);
    const own = { ...LINE, dice: null, times: 0, typed: 5 };
    expect(lineErrors({ ...lineDraft(own), typed: "" }, own).typed).toBe(
      "This line needs a number",
    );
    const added = { kind: "cost" as const, label: "Bribe", days: "", typed: "25" };
    expect(lineErrors(added, null)).toEqual({});
    expect(ReportLineInput.parse(linePayload(added, null))).toEqual({
      kind: "cost",
      label: "Bribe",
      typed: 25,
    });
    expect(lineErrors({ ...added, typed: "" }, null).typed).toBeDefined();
  });

  test("FR-HREP-21 settings: a number is gp, anything else dice; each cost says what is wrong", () => {
    const plan = {
      ...NO_PLAN,
      sharePercent: 10,
      costs: [
        { label: "Repairs", gp: 100, dice: null, everyDays: 30 },
        { label: "Ore", gp: null, dice: "1d100+50", everyDays: 15 },
      ],
    };
    const d = planDraft(plan);
    expect(d.costs.map((c) => c.amount)).toEqual(["100", "1d100+50"]);
    expect(planPayload(d)).toEqual(plan);
    expect(planErrors(d)).toEqual({ costs: {} });
    const bad = planErrors({
      ...d,
      share: "51",
      costs: [
        newCost("a"),
        { ...newCost("b"), label: "Ore", amount: "some" },
        { ...newCost("c"), label: "Ore", amount: "1 000", every: "0" },
        { ...newCost("d"), label: "Ore", amount: "" },
      ],
    });
    expect(bad.share).toBeDefined();
    expect(bad.costs[0]).toBe("Give this cost a name");
    expect(bad.costs[1]).toContain("1d100+50");
    expect(bad.costs[2]).toContain("1 to 999");
    expect(bad.costs[3]).toContain("Give gp");
  });

  test("FR-HREP-32 the confirm says what moves, what is left and who reads it", () => {
    const sum = reportTotals(
      [
        { ...LINE, typed: 360 },
        { ...LINE, kind: "cost", typed: 199 },
      ],
      10,
    );
    expect(approveBody({ sum, gold: 120, hidden: false })).toBe(
      "360 gp go into the Stores, 215 gp come out of them (+145). That leaves 265 gp there. " +
        "Players can then read the report. It can't be changed after that.",
    );
    const loss = reportTotals([{ ...LINE, kind: "cost", typed: 1500 }], 10);
    const text = approveBody({ sum: loss, gold: 120, hidden: true });
    expect(text).toStartWith("1 500 gp come out of the Stores (−1 500). That leaves −1 380 gp");
    expect(text).toContain("below zero");
    expect(text).toContain("once you show the stronghold");
    expect(approveBody({ sum: reportTotals([], 0), gold: 0, hidden: false })).toStartWith(
      "No gold moves. Players",
    );
  });

  test("FR-HREP-24 the note on what is left out counts only rows that would have had a line", () => {
    const room = { state: "built", incomeDice: null, upkeep: 5, dmOnly: true };
    const hold = (f: object[], m: object[] = []) =>
      leftOut({ facilities: f, staff: m } as unknown as Parameters<typeof leftOut>[0]);
    expect(hold([room])).toBe(true);
    expect(hold([{ ...room, dmOnly: false }])).toBe(false);
    expect(hold([{ ...room, state: "planned" }])).toBe(false);
    expect(hold([{ ...room, upkeep: null }])).toBe(false);
    expect(hold([], [{ dmOnly: true, wage: 5 }])).toBe(true);
    expect(hold([], [{ dmOnly: true, wage: null }])).toBe(false);
  });
});
