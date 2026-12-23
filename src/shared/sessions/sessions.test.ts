// The pure rules of sessions (SESS §6.1): names, play days, what belongs to a session.
import { describe, expect, test } from "bun:test";
import { freeName, incremented, isOnlyDate, suggestedName } from "./names";
import {
  isUpcoming,
  lootAnchors,
  playDay,
  sessionOfLine,
  sessionOfTime,
  stretchesOf,
} from "./rules";
import { addition, headingAbove } from "./texts";

const on = (name: string, date = "2026-12-06") => ({ name, date });

describe("FR-SESS-02 the next name", () => {
  test("adds one to the last number, padding kept", () => {
    expect(incremented("Session 38")).toBe("Session 39");
    expect(incremented("Ep. 04")).toBe("Ep. 05");
    expect(incremented("Ep. 09")).toBe("Ep. 10");
    expect(incremented("Ep. 99")).toBe("Ep. 100");
    expect(incremented("7")).toBe("8");
  });
  test("a name without a number of its own has no next one", () => {
    for (const name of [
      "The burnt ledger",
      "Session 3 (part two)",
      "12 Dec 2026",
      "Session 12 Dec 2026",
      "Session Dec 6",
      "6 December, 2026",
      "2026-12-06",
      "Session 6.12",
      "6/12/26",
    ])
      expect(incremented(name)).toBeNull();
  });
  test("from the newest session that has a number, until the name is free", () => {
    expect(suggestedName([on("Session 37", "2026-11-01"), on("Session 38")], "2027-01-10")).toBe(
      "Session 39",
    );
    expect(suggestedName([on("Session 38", "2026-11-01"), on("Intermezzo")], "2027-01-10")).toBe(
      "Session 39",
    );
    expect(
      suggestedName(
        [on("SESSION 39", "2026-10-01"), on("Session 40", "2026-10-02"), on("Session 38")],
        "2027-01-10",
      ),
    ).toBe("Session 41");
  });
  test("none, or too long: the date, then (2)", () => {
    expect(suggestedName([], "2027-01-10")).toBe("10 Jan 2027");
    expect(suggestedName([on("10 jan 2027")], "2027-01-10")).toBe("10 Jan 2027 (2)");
    expect(suggestedName([on(`${"x".repeat(99)}9`)], "2027-01-10")).toBe("10 Jan 2027");
  });
  test("a free name stays within a title's length", () => {
    const name = "x".repeat(100);
    expect(freeName(name, (f) => f === name)).toBe(`${"x".repeat(96)} (2)`);
  });
});

describe("FR-SESS-03 the play day", () => {
  /** The date at a fixed offset, so the test doesn't depend on this machine's zone. */
  const zone = (hours: number) => (iso: string) =>
    new Date(Date.parse(iso) + hours * 3_600_000).toISOString().slice(0, 10);
  const s = {
    from: "2026-12-05T20:00:00Z",
    publicFrom: "2026-12-06T18:30:00Z",
    playerFrom: "2026-12-06T23:30:00Z",
  };
  test("the first public line by a player, in the server's zone", () => {
    expect(playDay(s, zone(0))).toBe("2026-12-06");
    expect(playDay(s, zone(1))).toBe("2026-12-07");
  });
  test("else the first public line, else the first line", () => {
    expect(playDay({ ...s, playerFrom: null }, zone(1))).toBe("2026-12-06");
    expect(playDay({ ...s, playerFrom: null, publicFrom: null }, zone(1))).toBe("2026-12-05");
  });
});

test("FR-SESS-04 a stretch without a player's line is left out when another one that day has one", () => {
  const stretches = [
    { id: "prep", day: "2026-12-06", byPlayer: false },
    { id: "play", day: "2026-12-06", byPlayer: true },
    { id: "alone", day: "2026-12-07", byPlayer: false },
    { id: "other", day: "2026-12-08", byPlayer: true },
  ];
  const ids = (...days: string[]) => stretchesOf(stretches, new Set(days)).map((s) => s.id);
  expect(ids("2026-12-06")).toEqual(["play"]);
  expect(ids("2026-12-06", "2026-12-07")).toEqual(["play", "alone"]);
  expect(ids("2026-12-09")).toEqual([]);
});

test("FR-SESS-05 loot belongs to the latest session that began by then", () => {
  const day = (d: string, counts = true) => ({
    day: d,
    startsAt: counts ? `${d}T00:00:00Z` : null,
  });
  const a = { id: "a", days: [day("2026-12-01"), day("2026-12-10")] };
  const b = { id: "b", days: [day("2026-12-05"), day("2026-12-07", false)] };
  const next = { id: "next", upcoming: true, days: [day("2026-12-12")] };
  const anchors = lootAnchors([b, next, a]);
  const at = (iso: string) => sessionOfTime(anchors, iso)?.id ?? null;
  expect(at("2026-11-30T23:59:59Z")).toBeNull();
  expect(at("2026-12-01T00:00:00Z")).toBe("a");
  expect(at("2026-12-08T12:00:00Z")).toBe("b");
  expect(at("2026-12-20T12:00:00Z")).toBe("a");
});

test("FR-SESS-20 a log line's session, by its number", () => {
  const list = [
    { id: "a", play: [{ fromN: 1, toN: 9 }] },
    { id: "b", play: [{ fromN: 20, toN: null }] },
  ];
  const of = (n: number) => sessionOfLine(list, n)?.id ?? null;
  expect([1, 9, 10, 19, 20, 900].map(of)).toEqual(["a", "a", null, null, "b", "b"]);
});

test("FR-SESS-08 upcoming: after today, and nothing on it", () => {
  const s = {
    date: "2027-01-10",
    today: "2027-01-09",
    publicLine: false,
    recap: false,
    moved: false,
  };
  expect(isUpcoming(s)).toBe(true);
  expect(isUpcoming({ ...s, today: "2027-01-10" })).toBe(false);
  for (const k of ["publicLine", "recap", "moved"] as const)
    expect(isUpcoming({ ...s, [k]: true })).toBe(false);
});

test("FR-SESS-17 titles that only say a day aren't kept as a heading", () => {
  for (const t of ["12 Dec 2026", "Session 12 Dec 2026", "2026-12-12", "12 Dec 2026 (2)", "6 Dec"])
    expect([t, isOnlyDate(t)]).toEqual([t, true]);
  for (const t of ["Session 12", "The 12 Dec job", "12 Dec 2026: the heist", "Marching", "6"])
    expect([t, isOnlyDate(t)]).toEqual([t, false]);
});

test("FR-SESS-11 a text is added below a heading, with one blank line between; nothing to add → nothing", () => {
  expect(addition("One", "Session 2", "Two")).toBe("\n\n## Session 2\n\nTwo");
  expect(addition("One\n", "Session 2", "Two")).toBe("\n## Session 2\n\nTwo");
  expect(addition("", "Session 2", "Two")).toBe("## Session 2\n\nTwo");
  expect(addition("One", "Session 2", " \n")).toBe("");
  expect(headingAbove("Old", "Text")).toBe("## Old\n\n");
});
