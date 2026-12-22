// CAL §13 unit: day arithmetic, the log line, events reached, presets, the remap table.
import { describe, expect, test } from "bun:test";
import { lineText } from "../dice-roll-log/kind-types";
import { formatEntry } from "../dice-roll-log/line";
import { entryCopyText, rowAction } from "../dice-roll-log/row";
import {
  type CalendarMonth,
  type CalendarShape,
  dateOfDay,
  dateText,
  dayOfDate,
  distanceText,
  eventsReached,
  inYears,
  longDateText,
  movedDates,
  nextDayOf,
  occursOn,
  remap,
  weekdayOfDay,
  weekOffsetFor,
  YEAR_MAX,
  yearLength,
} from "./dates";
import { calMoveKind, moveLine, moveText } from "./log-kind";
import { applyPreset, PRESETS } from "./presets";
import { SaveCalendarIntent } from "./schemas";

const months = (...days: [string, number][]): CalendarMonth[] =>
  days.map(([name, d]) => ({ id: name.toLowerCase(), name, days: d }));

/** Dawn 10, Feast 1, Dusk 20: a year of 31 days. */
const SMALL = months(["Dawn", 10], ["Feast", 1], ["Dusk", 20]);
const shape = (m: CalendarMonth[], o: Partial<CalendarShape> = {}): CalendarShape => ({
  months: m,
  weekdays: ["One", "Two", "Three"],
  suffix: "",
  weekOffset: 0,
  ...o,
});
const on = (m: CalendarMonth[], year: number, month: number, day: number) =>
  dayOfDate(m, { year, month, day });

describe("FR-CAL-07 dates", () => {
  test("FR-CAL-07 dates: there and back for every day around year 0, at both limits, and one-day months", () => {
    for (let day = -100; day <= 100; day++) {
      const d = dateOfDay(SMALL, day);
      expect(dayOfDate(SMALL, d)).toBe(day);
      expect(d.day).toBeGreaterThanOrEqual(1);
      expect(d.day).toBeLessThanOrEqual((SMALL[d.month] as CalendarMonth).days);
    }
    expect(dateOfDay(SMALL, 0)).toEqual({ year: 0, month: 0, day: 1 });
    expect(dateOfDay(SMALL, -1)).toEqual({ year: -1, month: 2, day: 20 });
    expect(dateOfDay(SMALL, 10)).toEqual({ year: 0, month: 1, day: 1 });
    const first = on(SMALL, -YEAR_MAX, 0, 1);
    const last = on(SMALL, YEAR_MAX, 2, 20);
    expect(dateOfDay(SMALL, first)).toEqual({ year: -YEAR_MAX, month: 0, day: 1 });
    expect(dateOfDay(SMALL, last)).toEqual({ year: YEAR_MAX, month: 2, day: 20 });
    expect([first - 1, first, last, last + 1].map((d) => inYears(SMALL, d))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    const single = months(["Only", 1]);
    expect(dateOfDay(single, -3)).toEqual({ year: -3, month: 0, day: 1 });
  });

  test("FR-CAL-07 weekdays run on through every month and below day 0", () => {
    const c = shape(SMALL, { weekOffset: weekOffsetFor(["One", "Two", "Three"], -7, 2) });
    expect(weekdayOfDay(c, -7)).toBe(2);
    for (let d = -20; d < 20; d++)
      expect(weekdayOfDay(c, d + 1)).toBe((weekdayOfDay(c, d) + 1) % 3);
  });

  test("FR-CAL-03 texts: weekday and date, a one-day month without its number, the suffix, years below 0", () => {
    const c = shape(SMALL, { suffix: "DR" });
    expect(longDateText(c, on(SMALL, 1492, 2, 14))).toMatch(/^(One|Two|Three) 14 Dusk 1492 DR$/);
    expect(dateText(c, on(SMALL, 1492, 1, 1))).toBe("Feast 1492 DR");
    expect(dateText(shape(SMALL), on(SMALL, -5, 0, 2))).toBe("2 Dawn −5");
    expect([0, 1, 12, 1234, -1, -12].map((n) => distanceText(n, 0))).toEqual([
      "today",
      "tomorrow",
      "in 12 days",
      "in 1,234 days",
      "yesterday",
      "12 days ago",
    ]);
  });
});

describe("FR-CAL-08 line", () => {
  test("FR-CAL-08 line: on, one day, back; the finished texts", () => {
    const c = shape(SMALL);
    const t = on(SMALL, 1492, 2, 14);
    expect(moveText(c, t - 3, t)).toBe("3 days pass. It is 14 Dusk 1492.");
    expect(moveText(c, t - 1, t)).toBe("A day passes. It is 14 Dusk 1492.");
    expect(moveText(c, t + 3, t)).toBe("The date goes back 3 days. It is 14 Dusk 1492.");
    expect(moveText(c, t + 1, t)).toBe("The date goes back a day. It is 14 Dusk 1492.");
    expect(moveText(c, t - 3100, t)).toBe("3,100 days pass. It is 14 Dusk 1492.");
  });

  test("FR-CAL-08 the payload fits its schema at every bound", () => {
    const long = [{ id: "m", name: "M".repeat(30), days: 100 }];
    const c = shape(long, { suffix: "S".repeat(12) });
    const last = on(long, YEAR_MAX, 0, 100);
    const first = on(long, -YEAR_MAX, 0, 1);
    const events = Array.from({ length: 9 }, (_, i) => ({
      id: `e${i}`,
      title: "T".repeat(60),
      day: first + 1 + i,
      yearly: false,
      dmOnly: i % 2 === 0,
    }));
    for (const [from, to] of [
      [first, last],
      [last, first],
    ] as const) {
      const l = moveLine(c, events, from, to);
      expect(calMoveKind.payload.safeParse(l.payload).success).toBe(true);
      if (l.dmPayload) expect(calMoveKind.dmPayload?.safeParse(l.dmPayload).success).toBe(true);
    }
  });
});

describe("FR-CAL-09 reached", () => {
  const len = yearLength(SMALL);
  const ev = (id: string, day: number, yearly = false) => ({ id, title: id, day, yearly });

  test("FR-CAL-09 reached: the old day out, the new day in, by date then title; back reaches nothing", () => {
    const events = [ev("b", 5), ev("a", 5), ev("old", 2), ev("new", 7), ev("later", 8)];
    expect(eventsReached(events, 2, 7, len).map((e) => e.id)).toEqual(["a", "b", "new"]);
    expect(eventsReached(events, 7, 2, len)).toEqual([]);
  });

  test("FR-CAL-09 reached: a yearly one over several years once, on the latest day, sorted by it; never before its first year", () => {
    const y = ev("yearly", 4, true);
    const single = ev("single", 3 * len);
    const r = eventsReached([y, single], 0, 5 * len + 3, len);
    expect(r.map((e) => [e.id, e.day])).toEqual([
      ["single", 3 * len],
      ["yearly", 4 * len + 4],
    ]);
    expect(eventsReached([y], -3 * len, 3, len)).toEqual([]);
    expect(eventsReached([y], 3, 4, len).map((e) => e.day)).toEqual([4]);
    expect(eventsReached([y], 4, len + 3, len)).toEqual([]);
    expect([4, len + 4, len + 5, 4 - len].map((d) => occursOn(y, d, len))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect([0, 4, 5].map((d) => nextDayOf(y, d, len))).toEqual([4, 4, len + 4]);
    expect(nextDayOf(ev("once", 4), 5, len)).toBeNull();
  });

  test("FR-CAL-09 the line: at most 5 names then +N more, an earlier one with its date, another year's in full; the DM's part apart", () => {
    const c = shape(SMALL);
    const to = on(SMALL, 10, 2, 5);
    const at = (title: string, day: number, dmOnly = false) => ({
      id: title,
      title,
      day,
      yearly: false,
      dmOnly,
    });
    const events = [
      at("Last year", on(SMALL, 9, 0, 3)),
      at("Feast day", on(SMALL, 10, 1, 1)),
      at("Fair", to),
      at("CAL-SECRET", to, true),
    ];
    const line = moveLine(c, events, on(SMALL, 9, 0, 1), to);
    const player = formatEntry({ kind: "cal.move", actorName: "DM", payload: line.payload });
    expect(lineText(player.segments)).toBe(
      "35 days pass. It is 5 Dusk 10. Fair, Last year (3 Dawn 9), Feast day (Feast).".replace(
        "35",
        String(to - on(SMALL, 9, 0, 1)),
      ),
    );
    const dm = formatEntry({ kind: "cal.move", actorName: "DM", ...line });
    expect(lineText(dm.segments)).toBe(`${lineText(player.segments)} DM only: CAL-SECRET.`);
    // A copy leaves the DM's part out, for the DM too; the row shows the DM the whole line.
    const entry = { kind: "cal.move", actorName: "DM", ...line };
    expect(entryCopyText(entry)).toBe(lineText(player.segments));
    expect(rowAction(entry)).toEqual({ actor: null, text: lineText(dm.segments) });
    const many = Array.from({ length: 7 }, (_, i) => at(`E${i}`, to));
    const l = moveLine(c, [...many, ...many.map((e) => ({ ...e, dmOnly: true }))], to - 1, to);
    expect(l.payload).toMatchObject({ events: ["E0", "E1", "E2", "E3", "E4"], more: 2 });
    expect(l.dmPayload).toEqual({ events: ["E0", "E1", "E2", "E3", "E4"], more: 2 });
    // A long jump over many: the new day's own are named first, the others by date after them.
    const fair = Array.from({ length: 6 }, (_, i) => at(`F${i}`, to - 6 + i));
    expect(moveLine(c, [...fair, at("Lanterns", to)], to - 7, to).payload).toMatchObject({
      events: ["Lanterns", "F0 (10 Dawn)", "F1 (Feast)", "F2 (1 Dusk)", "F3 (2 Dusk)"],
      more: 2,
    });
    // Only a DM-only event reached: the public part is the one of a move that reaches nothing.
    const hidden = events.filter((e) => e.dmOnly);
    expect(moveLine(c, hidden, to - 1, to).payload).toEqual(moveLine(c, [], to - 1, to).payload);
    expect(moveLine(c, [], to - 1, to).dmPayload).toBeNull();
  });
});

describe("FR-CAL-15 presets", () => {
  test("FR-CAL-15 presets: both are valid, weekdays differ in three letters, months keep their IDs by position", () => {
    for (const p of PRESETS) {
      const r = SaveCalendarIntent.safeParse({
        rev: null,
        months: applyPreset(p, []),
        weekdays: p.weekdays,
        weekdayOf: { day: 0, weekday: 0 },
        suffix: "",
        today: 0,
      });
      expect(r.success).toBe(true);
      expect(new Set(p.weekdays.map((w) => w.slice(0, 3))).size).toBe(p.weekdays.length);
    }
    const [simple, ours] = PRESETS as [(typeof PRESETS)[0], (typeof PRESETS)[0]];
    expect(simple.months).toHaveLength(12);
    expect(simple.months.every((m) => m.days === 30)).toBe(true);
    expect(ours.months.reduce((n, m) => n + m.days, 0)).toBe(365);
    const three = [{ id: "a" }, { id: "b" }, {}];
    const filled = applyPreset(ours, three);
    expect(filled.slice(0, 3).map((m) => m.id)).toEqual(["a", "b", undefined]);
    expect(filled[1]).toEqual({ id: "b", name: "February", days: 28 });
  });
});

describe("FR-CAL-16 remap", () => {
  const go = (before: CalendarMonth[], after: CalendarMonth[], date: [number, number, number]) => {
    const r = remap(before, after, on(before, ...date));
    const d = dateOfDay(after, r.day);
    return [d.year, after[d.month]?.id, d.day, r.moved];
  };
  const [dawn, feast, dusk] = SMALL as [CalendarMonth, CalendarMonth, CalendarMonth];

  test("FR-CAL-16 remap: renamed, moved up or down, made longer → the same day, not moved", () => {
    const after = [dusk, { ...dawn, name: "Morning", days: 15 }, feast];
    expect(go(SMALL, after, [7, 0, 10])).toEqual([7, "dawn", 10, false]);
    expect(go(SMALL, after, [-7, 2, 20])).toEqual([-7, "dusk", 20, false]);
  });

  test("FR-CAL-16 remap: made shorter → the same day, or the new last day", () => {
    const after = [{ ...dawn, days: 8 }, feast, dusk];
    expect(go(SMALL, after, [7, 0, 8])).toEqual([7, "dawn", 8, false]);
    expect(go(SMALL, after, [7, 0, 10])).toEqual([7, "dawn", 8, true]);
  });

  test("FR-CAL-16 remap: removed → the last day of the nearest kept month before it (old order), none → the first day of the year; several at once", () => {
    expect(go(SMALL, [dawn, dusk], [7, 1, 1])).toEqual([7, "dawn", 10, true]);
    expect(go(SMALL, [dawn], [7, 2, 5])).toEqual([7, "dawn", 10, true]);
    expect(go(SMALL, [dusk, feast], [7, 0, 5])).toEqual([7, "dusk", 1, true]);
    // The kept month before it is now last, and shorter.
    expect(go(SMALL, [feast, { ...dawn, days: 4 }], [7, 2, 5])).toEqual([7, "feast", 1, true]);
    expect(go(SMALL, [dusk, { ...dawn, days: 4 }], [7, 1, 1])).toEqual([7, "dawn", 4, true]);
  });

  test("FR-CAL-16 the list: today apart, events by their old date, one month name for both ends", () => {
    const after = [{ ...dawn, days: 8 }, { ...dusk }];
    const ev = (title: string, day: number) => ({ id: title, title, day });
    const r = movedDates(SMALL, after, on(SMALL, 5, 0, 10), [
      ev("Feast day", on(SMALL, 5, 1, 1)),
      ev("Fair", on(SMALL, 5, 0, 9)),
      ev("Stays", on(SMALL, 5, 2, 2)),
    ]);
    expect(r).toEqual({
      today: { from: "10", to: "8 Dawn" },
      moved: [
        { title: "Fair", from: "9", to: "8 Dawn" },
        { title: "Feast day", from: "Feast", to: "8 Dawn" },
      ],
    });
    expect(movedDates(SMALL, SMALL, 0, [ev("x", 3)])).toEqual({ moved: [] });
  });
});
