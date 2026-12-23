// Days as the server and both clients write them (TLINE §13 unit level).
import { afterEach, describe, expect, test } from "bun:test";
import { Day, dayOf, dayText, recapTitle } from "./days";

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
