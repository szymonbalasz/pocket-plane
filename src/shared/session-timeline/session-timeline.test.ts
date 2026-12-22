// The timeline's pure rules (TLINE §13 unit level): days, table sessions and loot ranges.
import { afterEach, describe, expect, test } from "bun:test";
import { extendSessions, type SessionBounds, type TimelineEntry } from "@shared/stats/rules";
import { Day, dayOf, dayText, recapTitle } from "./days";
import { lootPlace, lootRanges } from "./loot-ranges";
import { tableSessions } from "./table-sessions";

const at = (d: string) => `2026-12-${d}:00.000Z`;
const span = (from: string, to: string) => ({ from: at(from), to: at(to) });

describe("FR-TLINE-16 loot ranges", () => {
  // P ends 12 Dec 23:00; N starts 19 Dec 18:00.
  const P = span("12T18:00", "12T23:00");
  const N = span("19T18:00", "19T22:00");
  const where = (t: string, tables = [P, N], olderTo: string | null = null) => {
    const place = lootPlace(lootRanges(tables, olderTo), t, olderTo !== null);
    if (place.kind !== "session") return place.kind;
    return place.session === P ? "P" : "N";
  };

  test.each([
    ["during P", at("12T20:00"), "P"],
    ["less than 6 h after P", at("13T04:59"), "P"],
    ["6 h or more after P, N starts within 6 h", at("19T12:01"), "N"],
    ["6 h or more after P, N starts later than that", at("16T12:00"), "P"],
    ["during N", at("19T19:00"), "N"],
    ["less than 6 h after the newest", at("20T03:59"), "N"],
    ["6 h or more after the newest", at("21T12:00"), "since"],
    ["less than 6 h before the first", at("12T12:01"), "P"],
    ["more than 6 h before the first", at("11T12:00"), "before"],
  ])("FR-TLINE-16 %s", (_, t, want) => expect(where(t)).toBe(want));

  test("FR-TLINE-16 both 6 h edges: the start is included, the end is not", () => {
    expect(where(at("19T12:00"))).toBe("N");
    expect(where("2026-12-19T11:59:59.999Z")).toBe("P");
    expect(where("2026-12-20T03:59:59.999Z")).toBe("N");
    expect(where(at("20T04:00"))).toBe("since");
    expect(where(at("12T12:00"))).toBe("P");
    expect(where("2026-12-12T11:59:59.999Z")).toBe("before");
  });

  test("FR-TLINE-16 sessions 8 h apart: P keeps its 6 h, N gets the 2 h left", () => {
    const M = span("13T07:00", "13T09:00");
    const place = (t: string) => lootPlace(lootRanges([P, M]), t, false);
    expect(place("2026-12-13T04:59:59.999Z")).toMatchObject({ session: P });
    expect(place(at("13T05:00"))).toMatchObject({ session: M });
  });

  test("FR-TLINE-16 an empty list: before the first session", () => {
    expect(where(at("12T20:00"), [])).toBe("before");
  });

  test("FR-TLINE-16 a cut list: earlier, and `olderTo` gives the ranges of the whole list", () => {
    expect(where(at("11T12:00"), [N], P.to)).toBe("earlier");
    // Before N's range but after P's end: P's own, which this list doesn't hold.
    expect(where(at("16T12:00"), [N], P.to)).toBe("earlier");
    expect(lootRanges([N], P.to)).toEqual(lootRanges([P, N]).slice(1));
    const M = span("13T07:00", "13T09:00");
    expect(lootRanges([M, N], P.to)).toEqual(lootRanges([P, M, N]).slice(1));
  });
});

describe("FR-TLINE-01 table sessions", () => {
  const line = (n: number, t: string, pub: boolean, feature: string | null = null) =>
    ({ n, at: t, public: pub, feature }) satisfies TimelineEntry;
  const sessionsOf = (lines: TimelineEntry[]) => {
    const out: SessionBounds[] = [];
    extendSessions(out, lines);
    return out;
  };

  test("FR-TLINE-01 the players' first and last line; DM-only and switched-off lines don't count", () => {
    const sessions = sessionsOf([
      line(1, at("12T17:00"), false),
      line(2, at("12T18:00"), true),
      line(3, at("12T19:00"), true),
      line(4, at("12T20:00"), false),
      // A prep night.
      line(5, at("15T20:00"), false),
      // Only a gem line.
      line(6, at("18T20:00"), true, "gems"),
    ]);
    expect(tableSessions(sessions, [])).toEqual([
      { fromN: 1, day: dayOf(at("12T18:00")), ...span("12T18:00", "12T19:00"), hour: true },
    ]);
    expect(tableSessions(sessions, ["gems"]).map((s) => [s.fromN, s.hour])).toEqual([
      [1, true],
      [6, false],
    ]);
  });
});

describe("days", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  test("FR-TLINE-02 day across midnight is the server's local date", () => {
    process.env.TZ = "America/New_York";
    expect(dayOf("2026-12-13T03:30:00.000Z")).toBe("2026-12-12");
    expect(dayOf("2026-12-13T05:00:00.000Z")).toBe("2026-12-13");
    process.env.TZ = "Asia/Tokyo";
    expect(dayOf("2026-12-13T03:30:00.000Z")).toBe("2026-12-13");
    expect(dayOf("2026-12-12T15:00:00.000Z")).toBe("2026-12-13");
  });

  test("FR-TLINE-07 texts come from the day itself, whatever the zone; the year when it isn't this one", () => {
    for (const tz of ["America/New_York", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(dayText("2026-12-01", 2026)).toBe("1 Dec");
      expect(dayText("2026-12-01", 2027)).toBe("1 Dec 2026");
      expect(recapTitle("2026-12-12")).toBe("Session 12 Dec 2026");
    }
  });

  test("FR-TLINE-13 a day is a real date, 2000–2099", () => {
    const ok = ["2026-12-12", "2024-02-29", "2000-02-29", "2099-12-31"];
    const bad = [
      "2026-02-30",
      "2026-02-29",
      "2026-04-31",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "1999-12-31",
      "2100-01-01",
      "2026-1-1",
      "2026-12-12T00:00:00Z",
      " 2026-12-12",
      "",
    ];
    expect(ok.filter((d) => !Day.safeParse(d).success)).toEqual([]);
    expect(bad.filter((d) => Day.safeParse(d).success)).toEqual([]);
  });
});
