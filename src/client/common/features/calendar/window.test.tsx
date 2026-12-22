// CAL §13, Client: the Calendar window from each viewer's records (static renders) and its pure
// rules. The registries' own checks (goldens, replay sets, label thresholds) list `cal.calendar`
// in each client's play-shell tests; clicks and sizes in the browser: e2e/calendar.e2e.ts.
import { describe, expect, test } from "bun:test";
import { dateText, longDateText, remap } from "@shared/calendar/dates";
import { calMoveKind } from "@shared/calendar/log-kind";
import { type CalendarPreset, PRESETS } from "@shared/calendar/presets";
import { SaveCalendarIntent, SaveEventIntent } from "@shared/calendar/schemas";
import { entryCopyText } from "@shared/dice-roll-log/row";
import { SIZE_TABLE } from "../play-shell/size-table";
import { CalendarForm } from "./CalendarForm";
import CalendarWindow, { calendarBody } from "./CalendarWindow";
import { AllEvents, PickedDay } from "./EventLists";
import {
  allEvents,
  arrowDay,
  calendarChanged,
  calendarDraftOf,
  comingUp,
  dayLabel,
  draftMoves,
  eventChanged,
  eventDraftOf,
  eventsOn,
  firstDraft,
  lengthOf,
  marksOf,
  monthChoices,
  monthOf,
  monthView,
  movesHeading,
  newEventDraft,
  readCalendar,
  readDate,
  readEvent,
  readPassDays,
  rowDateText,
  rowsInView,
  shortWeekday,
  stepMonth,
  withPreset,
} from "./logic";
import { MonthGrid } from "./MonthGrid";
import {
  attrs,
  calendar,
  DM,
  EVENTS,
  event,
  P1,
  recordStore,
  renderWith,
  shape,
  TODAY,
  tags,
  textOf,
  viewOf,
  winter,
} from "./test-store";
import { calendarUi } from "./ui";
import { calendarWindow } from "./window";

const YEAR = lengthOf(calendar());

describe("FR-CAL-02 window", () => {
  test("FR-CAL-02 window: cal.calendar in both clients, 400 × 560, useful 400 × 400, min 320 × 280, launcher after Notes, closed by default; there only while the feature is on; the size table has its row", () => {
    expect(calendarWindow).toMatchObject({
      kind: "cal.calendar",
      title: "Calendar",
      clients: ["dm", "player"],
      defaultSize: { w: 400, h: 560 },
      usefulSize: { w: 400, h: 400 },
      minSize: { w: 320, h: 280 },
      defaultOpen: false,
      launcher: { label: "Calendar", order: 61 },
    });
    for (const you of [DM, P1]) {
      expect(calendarWindow.available?.(recordStore(you))).toBe(true);
      expect(calendarWindow.available?.(recordStore(you, { on: false }))).toBe(false);
    }
    for (const client of ["dm", "player"] as const)
      expect(SIZE_TABLE[client]["cal.calendar"]?.min).toEqual({ w: 320, h: 280 });
  });

  test("FR-CAL-02 window: a campaign switch is a new body (month, pick and open form gone); a close drops a waiting Edit calendar request, and one asked in another campaign names it", () => {
    expect(calendarBody(DM).key).toBe("c");
    expect(calendarBody({ ...DM, campaignId: "c2" }).key).toBe("c2");
    calendarUi.getState().requestEdit("c");
    expect(calendarUi.getState().editFor).toBe("c");
    calendarWindow.onClose?.(DM);
    expect(calendarUi.getState().editFor).toBeNull();
  });

  test("CAL §7 states: skeleton, the error with Retry, not set up (the DM's form, a player's line), nothing coming up, offline readable with the DM's buttons off", () => {
    expect(
      tags(renderWith(DM, <CalendarWindow />, { lazy: "loading" }), "cal-loading"),
    ).toHaveLength(1);
    const failed = renderWith(P1, <CalendarWindow />, { lazy: "error" });
    expect(failed).toContain("Couldn&#x27;t load the calendar");
    expect(tags(failed, "cal-retry")).toHaveLength(1);
    const first = renderWith(DM, <CalendarWindow />, { cal: null, events: [] });
    expect(attrs(first, "cal-form", "data-first")).toEqual(["true"]);
    const waiting = renderWith(P1, <CalendarWindow />, { cal: null, events: [] });
    expect(textOf(waiting, "cal-not-set-up")).toBe("The DM hasn&#x27;t set up the calendar yet");
    expect(tags(waiting, "cal-form")).toHaveLength(0);
    const quiet = renderWith(P1, <CalendarWindow />, { events: [] });
    expect(textOf(quiet, "cal-empty")).toBe("Nothing coming up");
    expect(quiet).not.toContain("Pick a day");
    const offline = renderWith(DM, <CalendarWindow />, { live: false });
    expect(textOf(offline, "cal-date")).toContain("14 Early Winter 1492");
    for (const id of ["cal-day-on", "cal-week-on", "cal-set-date", "cal-menu"])
      expect(tags(offline, id)[0]).toContain('disabled=""');
    expect(tags(offline, "cal-month-next")[0]).not.toContain('disabled=""');
  });

  test("CAL §7 views: the DM has the date buttons and the hidden event; a player has neither, nor any trace of it", () => {
    const dm = renderWith(DM, <CalendarWindow />);
    const player = renderWith(P1, <CalendarWindow />);
    expect(tags(dm, "cal-day-on")).toHaveLength(1);
    expect(dm).toContain("CAL-SECRET");
    for (const id of ["cal-day-on", "cal-week-on", "cal-set-date", "cal-menu"])
      expect(tags(player, id)).toHaveLength(0);
    expect(player).not.toContain("CAL-SECRET");
    expect(player).not.toContain("DM only");
    expect(player).not.toContain("visibility-hidden");
    const at = attrs(player, "cal-day", "data-day").indexOf(String(winter(15)));
    expect(attrs(player, "cal-day", "data-events")[at]).toBe("0");
    expect(attrs(dm, "cal-day", "data-events")[at]).toBe("1");
  });
});

test("FR-CAL-03 header: weekday and date; a month of one day reads without its number; the year's suffix", () => {
  expect(textOf(renderWith(P1, <CalendarWindow />), "cal-date")).toBe(
    "Millday 14 Early Winter 1492",
  );
  const festival = calendar({
    months: [
      { id: "a", name: "Lantern Night", days: 1 },
      { id: "b", name: "Deepfrost", days: 30 },
    ],
    suffix: "AE",
    today: 1492 * 31,
  });
  expect(textOf(renderWith(P1, <CalendarWindow />, { cal: festival }), "cal-date")).toBe(
    longDateText(festival, 1492 * 31),
  );
  expect(dateText(festival, 1492 * 31)).toBe("Lantern Night 1492 AE");
});

const grid = (cal: Parameters<typeof MonthGrid>[0]["cal"], month = 0) =>
  renderWith(
    DM,
    <MonthGrid
      cal={cal}
      today={0}
      events={[]}
      shown={{ year: 0, month }}
      picked={null}
      onShow={() => {}}
      onPick={() => {}}
      onToday={() => {}}
    />,
  );

describe("FR-CAL-04 grid", () => {
  test("FR-CAL-04 grid: one column per weekday sharing the width (1 and 10), three-letter names; a 100-day and a one-day month; the first day under its weekday", () => {
    for (const n of [1, 7, 10]) {
      const html = grid(shape([100, 1, 30], n));
      expect(tags(html, "cal-grid")[0]).toContain(`repeat(${n}, minmax(0, 1fr))`);
      expect(tags(html, "cal-weekday")).toHaveLength(n);
      expect(tags(html, "cal-day")).toHaveLength(100);
      expect(textOf(html, "cal-weekday")).toBe("Wee");
      const one = grid(shape([100, 1, 30], n), 1);
      expect(tags(one, "cal-day")).toHaveLength(1);
      expect(tags(one, "cal-day")[0]).toContain(`grid-column-start:${(100 % n) + 1}`);
    }
    expect(shortWeekday("Élan")).toBe("Éla");
  });

  test("FR-CAL-04 grid: today marked, dots only for held events, a yearly one every later year but none before its first", () => {
    const html = renderWith(DM, <CalendarWindow />);
    expect(tags(html, "cal-day").filter((t) => t.includes('aria-current="date"'))).toHaveLength(1);
    const c = calendar();
    const marks = (year: number, you = DM) => {
      const v = monthView(c, { year, month: 9 });
      return [...marksOf(viewOf(EVENTS, you), v, YEAR)].map(([d, m]) => [d - v.first + 1, m]);
    };
    expect(marks(1492)).toEqual([
      [16, { shared: 1, dmOnly: 0 }],
      [15, { shared: 0, dmOnly: 1 }],
      [30, { shared: 1, dmOnly: 0 }],
    ]);
    expect(marks(1492, P1).map(([d]) => d)).toEqual([16, 30]);
    expect(marks(1480).map(([d]) => d)).toEqual([30]);
    expect(marks(1479)).toEqual([]);
    expect(dayLabel(c, winter(15), TODAY, { shared: 1, dmOnly: 1 })).toBe(
      "Forgeday 15 Early Winter 1492, 2 events, 1 DM only",
    );
  });

  test("FR-CAL-04 grid: ‹ › step over the year's edge and stop at the last year; arrow keys move by a day and a week, over a month's edge too", () => {
    const c = calendar();
    expect(stepMonth(c, { year: 1492, month: 11 }, 1)).toEqual({ year: 1493, month: 0 });
    expect(stepMonth(c, { year: 0, month: 0 }, -1)).toEqual({ year: -1, month: 11 });
    expect(stepMonth(c, { year: 99_999, month: 11 }, 1)).toBeNull();
    expect(stepMonth(c, { year: -99_999, month: 0 }, -1)).toBeNull();
    expect(arrowDay(c, "ArrowRight", winter(30))).toBe(winter(30) + 1);
    expect(monthOf(c, winter(30) + 1)).toEqual({ year: 1492, month: 10 });
    expect(arrowDay(c, "ArrowUp", TODAY)).toBe(TODAY - 7);
    expect(arrowDay(c, "Enter", TODAY)).toBeNull();
    expect(arrowDay(c, "ArrowRight", 100_000 * YEAR - 1)).toBeNull();
  });

  test("FR-CAL-04 grid: a picked day lists its events under its date and distance; only the DM can move the date there", () => {
    const at = (you: typeof DM, day: number, dm?: Parameters<typeof PickedDay>[0]["dm"]) =>
      renderWith(
        you,
        <PickedDay
          cal={calendar()}
          today={TODAY}
          events={viewOf(EVENTS, you)}
          day={day}
          dm={dm}
          error={null}
          onBack={() => {}}
        />,
      );
    const actions = { off: false, move() {}, add() {}, edit() {} };
    const fair = at(P1, winter(16));
    expect(fair).toContain("Roadday 16 Early Winter 1492");
    expect(textOf(fair, "cal-picked-distance")).toBe("in 2 days");
    expect(attrs(fair, "cal-event", "data-record-id")).toEqual(["e-fair"]);
    expect(tags(fair, "cal-move-here")).toHaveLength(0);
    expect(textOf(at(P1, winter(15)), "cal-picked")).toContain("No events on this day");
    expect(textOf(at(DM, winter(15), actions), "cal-move-here")).toBe("Move to this day");
    const past = at(DM, winter(2), actions);
    expect(textOf(past, "cal-move-here")).toBe("Go back to this day");
    expect(textOf(past, "cal-picked-distance")).toBe("12 days ago");
    expect(tags(at(DM, TODAY, actions), "cal-move-here")).toHaveLength(0);
  });
});

describe("FR-CAL-05 lists", () => {
  test("FR-CAL-05 lists: Coming up from a player's records: the next 10, today's first, each with its date and distance", () => {
    const html = renderWith(P1, <CalendarWindow />);
    expect(attrs(html, "cal-event", "data-record-id")).toEqual(["e-fair", "e-founding"]);
    expect(textOf(html, "cal-event")).toBe("16 Early WinterHarvest fairin 2 days");
    expect(attrs(renderWith(DM, <CalendarWindow />), "cal-event", "data-record-id")).toEqual([
      "e-secret",
      "e-fair",
      "e-founding",
    ]);
    const many = Array.from({ length: 15 }, (_, i) =>
      event({ id: `x${i}`, title: `E${i}`, day: TODAY + 14 - i }),
    );
    const next = comingUp(many, TODAY, YEAR);
    expect(next.map((r) => r.day - TODAY)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test("FR-CAL-05 lists: Show all has every event in date order, past ones too, a yearly one on its next day, opened at the first coming one; only the rows in view are drawn", () => {
    const past = event({ id: "e-old", title: "The siege", day: winter(1, 1490) });
    const { rows, firstComing } = allEvents(viewOf([...EVENTS, past], P1), TODAY, YEAR);
    expect(rows.map((r) => [r.event.id, r.day])).toEqual([
      ["e-old", winter(1, 1490)],
      ["e-fair", winter(16)],
      ["e-founding", winter(30)],
    ]);
    expect(firstComing).toBe(1);
    expect(rowDateText(calendar(), winter(1, 1490), TODAY)).toBe("1 Early Winter 1490");
    expect(allEvents([past], TODAY, YEAR).firstComing).toBe(1); // all over: at the end
    expect(rowsInView(2800, 280, 28, 300)).toEqual({ from: 92, to: 118 });
    expect(rowsInView(0, 280, 28, 5)).toEqual({ from: 0, to: 5 });
    const many = Array.from({ length: 300 }, (_, i) =>
      event({ id: `x${i}`, title: `E${i}`, day: TODAY + i }),
    );
    const html = renderWith(
      P1,
      <AllEvents
        cal={calendar()}
        today={TODAY}
        events={many}
        onPick={() => {}}
        onBack={() => {}}
      />,
    );
    expect(attrs(html, "cal-all", "data-count")).toEqual(["300"]);
    expect(tags(html, "cal-event").length).toBeLessThan(50);
  });

  test("FR-CAL-05 lists: a yearly event over for this year is listed next year, and a day shows it again", () => {
    const e = EVENTS.filter((x) => x.id === "e-founding");
    expect(allEvents(e, winter(30) + 1, YEAR).rows[0]?.day).toBe(winter(30, 1493));
    expect(eventsOn(e, winter(30, 1500), YEAR)).toHaveLength(1);
    expect(eventsOn(e, winter(30, 1470), YEAR)).toHaveLength(0);
  });
});

test("FR-CAL-06 pass days: a whole number from 1 to 9,999; a typed date needs a day its month has and a year in range", () => {
  expect(["1", " 9999 ", "11"].map(readPassDays)).toEqual([1, 9999, 11]);
  expect(["", "0", "-3", "1.5", "10000", "ten"].map(readPassDays)).toEqual(Array(6).fill(null));
  const months = monthChoices(calendar().months);
  const read = (day: string, year: string) => readDate(months, { day, month: "m10", year });
  expect(read("14", "1492")).toEqual({ day: TODAY });
  expect(read("1", "-5")).toEqual({ day: winter(1, -5) });
  expect(read("1", "−5")).toEqual({ day: winter(1, -5) });
  expect(read("31", "1492")).toEqual({ error: "Early Winter has days 1 to 30" });
  expect(read("1", "100000")).toEqual({ error: "Years go from −99,999 to 99,999" });
  expect(readDate(months, { day: "1", month: "gone", year: "1" })).toEqual({
    error: "Pick a month",
  });
});

test("FR-CAL-09 copy: the DM's copied line leaves out the DM's part; the line itself shows it", () => {
  const sample = {
    kind: "cal.move",
    payload: { text: "A day passes. It is 15 Early Winter 1492.", events: [], more: 0 },
    dmPayload: { events: ["CAL-SECRET cult strikes"], more: 0 },
  };
  expect(calMoveKind.copyPublic).toBe(true);
  const text = entryCopyText(sample as never);
  expect(text).toContain("It is 15 Early Winter 1492.");
  expect(text).not.toContain("CAL-SECRET");
  expect(text).not.toContain("DM only");
});

describe("FR-CAL-11 event form", () => {
  test("FR-CAL-11 a new event starts DM only on the picked day; the date is read against the months of now, with their rev", () => {
    const d = newEventDraft(calendar(), winter(20));
    expect(d).toMatchObject({ shown: false, yearly: false, date: { day: "20", year: "1492" } });
    expect(readEvent(calendar(), d)).toEqual({ error: "Give it a title" });
    const named = { ...d, title: "Duke's wedding" };
    const read = readEvent(calendar(), named);
    if ("error" in read) throw new Error(read.error);
    expect(read.intent).toMatchObject({ rev: 1, day: winter(20), dmOnly: true });
    expect(SaveEventIntent.safeParse(read.intent).success).toBe(true);
    // Early Spring got 10 days longer meanwhile: the same date, another number, the new rev.
    const longer = calendar({
      rev: 2,
      months: calendar().months.map((m, i) => (i === 0 ? { ...m, days: 40 } : m)),
    });
    const again = readEvent(longer, named);
    if ("error" in again) throw new Error(again.error);
    expect(again.intent.rev).toBe(2);
    expect(dateText(longer, again.intent.day)).toBe("20 Early Winter 1492");
  });
});

test("FR-CAL-11 another tab's change: the open form says so and can't save over it; moved months or the same words are no change", () => {
  const c = calendar();
  const row = event({ id: "w", title: "Wedding", day: winter(20) });
  const d = eventDraftOf(c, row);
  expect(eventChanged(c, d, row)).toBe(false);
  expect(eventChanged(c, { ...d, title: "Mine" }, row)).toBe(false);
  // The walkthrough's case: hidden in the other tab, "Shown to players" still on in this one.
  expect(eventChanged(c, { ...d, text: "Mine" }, { ...row, dmOnly: true })).toBe(true);
  expect(eventChanged(c, { ...d, title: "" }, { ...row, text: "New" })).toBe(true);
  // This form's own save came back after a lost answer.
  expect(eventChanged(c, { ...d, title: "Mine" }, { ...row, title: "Mine" })).toBe(false);
  // Early Spring got longer: the event has another number on the same date.
  const longer = calendar({
    rev: 2,
    months: c.months.map((m, i) => (i === 0 ? { ...m, days: 40 } : m)),
  });
  const day = remap(c.months, longer.months, row.day).day;
  expect(day).not.toBe(row.day);
  expect(eventChanged(longer, d, { ...row, day })).toBe(false);
  const read = readEvent(longer, d);
  if ("error" in read) throw new Error(read.error);
  expect(read.intent.was?.day).toBe(day);
  expect(SaveEventIntent.safeParse(read.intent).success).toBe(true);
});

test("FR-CAL-14 the form shows today's date first, above the months", () => {
  for (const cals of [[], [calendar()]]) {
    const html = renderWith(
      DM,
      <CalendarForm
        base={cals[0] ?? null}
        now={cals[0] ?? null}
        events={[]}
        ready
        onDone={() => {}}
      />,
    );
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    expect(at("cal-form-weekday")).toBeGreaterThan(0);
    expect(at("cal-form-weekday")).toBeLessThan(at("cal-form-month"));
    if (cals.length === 0) expect(at("cal-date-day")).toBeLessThan(at("cal-form-weekday"));
  }
});

describe("FR-CAL-14 calendar form", () => {
  test("FR-CAL-14 the first form is ready to save; later ones carry the rev and the day they were opened on, and no draft key is ever sent as an ID", () => {
    const first = readCalendar(firstDraft(), null);
    if ("error" in first) throw new Error(first.error);
    expect(SaveCalendarIntent.safeParse(first.intent).success).toBe(true);
    expect(first.intent).toMatchObject({ rev: null, today: 360, weekdayOf: { day: 360 } });
    expect(first.intent.months.every((m) => m.id === undefined)).toBe(true);
    const base = calendar({ rev: 7 });
    const d = calendarDraftOf(base);
    expect(calendarChanged(d, base)).toBe(false);
    const added = {
      ...d,
      months: [...d.months, { key: "new-99", name: "Lantern Night", days: "1" }],
    };
    expect(calendarChanged(added, base)).toBe(true);
    const later = readCalendar(added, base);
    if ("error" in later) throw new Error(later.error);
    expect(SaveCalendarIntent.safeParse(later.intent).success).toBe(true);
    expect(later.intent).toMatchObject({ rev: 7, weekdayOf: { day: TODAY, weekday: 1 } });
    expect(later.intent).not.toHaveProperty("today");
    expect(JSON.stringify(later.intent)).not.toContain("new-99");
  });

  test("FR-CAL-14 what is wrong is said before Save", () => {
    const d = calendarDraftOf(calendar());
    const month = (patch: object) =>
      readCalendar(
        { ...d, months: d.months.map((m, i) => (i === 1 ? { ...m, ...patch } : m)) },
        calendar(),
      );
    expect(month({ name: " " })).toEqual({ error: "Give every month a name" });
    expect(month({ name: "early spring" })).toEqual({
      error: "Two months are called early spring",
    });
    expect(month({ days: "101" })).toEqual({ error: "Mid Spring: 1 to 100 days" });
    expect(readCalendar({ ...d, weekdays: [{ key: "w", name: "" }] }, calendar())).toEqual({
      error: "Give every weekday a name",
    });
  });

  test("FR-CAL-15 a preset fills the form and keeps the first months' IDs; the date's month and the weekday stay in range", () => {
    const ours = PRESETS[1] as CalendarPreset;
    const d = withPreset(calendarDraftOf(calendar()), ours);
    expect(d.months.map((m) => m.id)).toEqual(calendar().months.map((m) => m.id));
    expect(d.months[1]).toMatchObject({ id: "m2", name: "February", days: "28" });
    const small = withPreset(
      { ...firstDraft(), weekday: 6 },
      { key: "x", label: "X", months: [{ name: "Only", days: 5 }], weekdays: ["A", "B"] },
    );
    expect(small.weekday).toBe(1);
    expect("intent" in readCalendar(small, null)).toBe(true);
  });

  test("FR-CAL-16 the form lists what will move, today first; nothing while a length isn't a number", () => {
    const d = calendarDraftOf(calendar());
    const winterDays = (days: string) => ({
      ...d,
      months: d.months.map((m) => (m.id === "m10" ? { ...m, days } : m)),
    });
    expect(draftMoves(calendar(), winterDays("28"), EVENTS)).toEqual({
      moved: [{ title: "Founding day", from: "30", to: "28 Early Winter" }],
    });
    const short = draftMoves(calendar(), winterDays("10"), EVENTS);
    expect(short?.today).toEqual({ from: "14", to: "10 Early Winter" });
    expect(short && movesHeading(short)).toBe("Moves 3 events:");
    expect(draftMoves(calendar(), winterDays(""), EVENTS)).toBeNull();
  });
});
