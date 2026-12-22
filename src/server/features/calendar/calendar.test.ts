// CAL §13 integration, in-process: the switch, the date and its line, not play, events, months.
import { afterEach, describe, expect, test } from "bun:test";
import { weekdayOfDay } from "@shared/calendar/dates";
import { applyPreset, PRESETS } from "@shared/calendar/presets";
import {
  CALENDAR_CHANGED,
  CALENDAR_EVENT_TYPE,
  CALENDAR_FORM_CHANGED,
  CALENDAR_TYPE,
  CalendarEventRecord,
  EVENT_CHANGED,
  EVENT_LIMIT,
  EVENTS_PER_CAMPAIGN,
  NOT_SET_UP,
  PlayerCalendarEventRecord,
} from "@shared/calendar/schemas";
import { lineText } from "@shared/dice-roll-log/kind-types";
import { formatEntry } from "@shared/dice-roll-log/line";
import { jsonBytes } from "@shared/notifications/schemas";
import { lastSessionOf } from "@shared/product-updates/last-session";
import { lootRanges } from "@shared/session-timeline/loot-ranges";
import { tableSessions } from "@shared/session-timeline/table-sessions";
import { armCrashHook } from "../../commands/crash";
import { stateDigest } from "../../db/digest";
import { calendarEvent, notification } from "../../db/schema";
import { readEventLog } from "../../events/log";
import { SEND_BUFFER_LIMIT, SNAPSHOT_CEILING } from "../../ws/hub";
import { setFeature } from "../campaign-management/features";
import { SET_CATEGORY_PUBLIC } from "../dice-roll-log/settings";
import { statsSetup } from "../stats/testing";
import { codeOf, errorOf } from "../strongholds/testing";
import { moveDate, saveCalendar } from "./commands";
import { calendarSetup, SMALL_MONTHS, SMALL_TODAY, SMALL_WEEK } from "./testing";

afterEach(() => armCrashHook(null));

const HOUR = 3_600_000;
const YEAR = 31;

describe("FR-CAL-01 the switch", () => {
  test("FR-CAL-01 off: no record, line or load for anyone, the DM included; every command refused; on again → everything back", () => {
    const t = calendarSetup();
    const id = t.event({ dmOnly: false });
    t.move({ by: 1 });
    const dm = t.viewer("dm");
    const p1 = t.viewer("player", t.p1.id);
    const before = [t.load(dm), t.load(p1)];
    const calLines = (v: typeof dm) =>
      ((t.snapshot(v)["game-log-entry"] ?? []) as { kind: string }[]).filter(
        (e) => e.kind === "cal.move",
      ).length;
    expect([calLines(dm), calLines(p1)]).toEqual([1, 1]);

    t.sw(false);
    expect([calLines(dm), calLines(p1)]).toEqual([0, 0]);
    for (const v of [dm, p1])
      for (const type of [CALENDAR_TYPE, CALENDAR_EVENT_TYPE]) {
        let rows: unknown[] = [];
        try {
          const src = { db: t.s.db, presence: { list: () => [] } };
          rows = t.s.records.load(src, v, type)[type] ?? [];
        } catch {
          // An off type may answer as unknown.
        }
        expect(rows).toEqual([]);
        expect(t.snapshot(v)[type]).toBeUndefined();
      }
    const digest = stateDigest(t.s.db.$client).sha256;
    const off = "In-game calendar is off in this campaign";
    for (const f of [
      () => t.edit({ suffix: "DR" }),
      () => t.move({ by: 1 }),
      () => t.event(),
      () => t.remove(id),
    ])
      expect(errorOf(f)).toEqual({ code: "forbidden", message: off });
    expect(stateDigest(t.s.db.$client).sha256).toBe(digest);

    t.sw(true);
    expect([t.load(dm), t.load(p1)]).toEqual(before);
    expect([calLines(dm), calLines(p1)]).toEqual([1, 1]);
  });

  test("FR-CAL-01 the DM only: a player's commands are forbidden; not set up → conflict; each campaign has its own", () => {
    const t = calendarSetup({ setUp: false });
    expect(errorOf(() => t.move({ by: 1 }))).toEqual({ code: "conflict", message: NOT_SET_UP });
    expect(codeOf(() => t.event())).toBe("conflict");
    t.first();
    const id = t.event();
    for (const f of [
      () => t.first({}, t.p1Actor),
      () => t.move({ by: 1 }, t.p1Actor),
      () => t.event({}, t.p1Actor),
      () => t.remove(id, t.p1Actor),
    ])
      expect(codeOf(f)).toBe("forbidden");
    // The second campaign: its own switch, months and events.
    expect(codeOf(() => t.move({ by: 1 }, t.dmSecond))).toBe("forbidden");
    t.sw(true, t.dmSecond);
    expect(codeOf(() => t.move({ by: 1 }, t.dmSecond))).toBe("conflict");
    t.first({}, t.dmSecond);
    expect(codeOf(() => t.remove(id, t.dmSecond))).toBe("not_found");
    expect(codeOf(() => t.event({ id }, t.dmSecond))).toBe("not_found");
    expect(t.calEvents(t.secondCampaignId)).toEqual([]);
  });
});

describe("FR-CAL-07 the date", () => {
  test("FR-CAL-07 move: by and to, each one line and one domain event; the same day writes nothing; a stale rev or a year too far is refused", () => {
    const t = calendarSetup();
    t.move({ by: 3 });
    expect(t.cal()).toMatchObject({ today: SMALL_TODAY + 3, rev: 1 });
    expect(t.events.map((e) => [e.event.type, e.event.changes.map((c) => c.type)])).toEqual([
      ["CalendarMoved", ["calendar", "game-log-entry"]],
    ]);
    t.move({ to: SMALL_TODAY, rev: 1 });
    expect(t.lines().map((l) => (l.payload as { text: string }).text)).toEqual([
      "3 days pass. It is 8 Dawn 10.",
      "The date goes back 3 days. It is 5 Dawn 10.",
    ]);
    const digest = stateDigest(t.s.db.$client).sha256;
    t.move({ by: 0 });
    t.move({ to: SMALL_TODAY, rev: 1 });
    expect(errorOf(() => t.move({ to: SMALL_TODAY + 1, rev: 2 }))).toEqual({
      code: "conflict",
      message: CALENDAR_CHANGED,
    });
    expect(codeOf(() => t.move({ by: 100_000 * YEAR }))).toBe("invalid");
    expect(codeOf(() => t.move({ by: -100_011 * YEAR }))).toBe("invalid");
    expect(codeOf(() => t.move({ by: 1.5 }))).toBe("invalid");
    expect(codeOf(() => t.move({ by: 1, rev: 1 }))).toBe("invalid");
    expect(stateDigest(t.s.db.$client).sha256).toBe(digest);
    // Two tabs: both steps count. A very long jump is one step.
    t.move({ by: 1 });
    t.move({ by: 1 });
    expect(t.cal().today).toBe(SMALL_TODAY + 2);
    t.move({ by: 99_000 * YEAR });
    expect(t.cal().today).toBe(SMALL_TODAY + 2 + 99_000 * YEAR);
  });

  test("FR-CAL-07 crash: before commit → neither date nor line; after commit → both", () => {
    const t = calendarSetup();
    class Killed extends Error {}
    const kill = () => {
      throw new Killed();
    };
    const before = stateDigest(t.s.db.$client).sha256;
    armCrashHook({ point: "before-commit", target: moveDate.name }, kill);
    expect(() => t.move({ by: 1 })).toThrow();
    armCrashHook(null);
    expect(stateDigest(t.s.db.$client).sha256).toBe(before);
    armCrashHook({ point: "after-commit", target: moveDate.name }, kill);
    expect(() => t.move({ by: 1 })).toThrow(Killed);
    armCrashHook(null);
    expect([t.cal().today, t.lines().length]).toEqual([SMALL_TODAY + 1, 1]);
    expect(readEventLog(t.s.db).filter((r) => r.type === "CalendarMoved")).toHaveLength(1);
  });

  test('FR-CAL-08 public whatever "Rolls players see" says; an old line keeps its text through a change of the months', () => {
    const t = calendarSetup();
    const setOther = (on: boolean) =>
      t.s.commands.run(SET_CATEGORY_PUBLIC, { category: "other", public: on }, { actor: t.dm });
    setOther(true);
    setOther(false);
    t.move({ by: 1 });
    expect(t.lines()).toMatchObject([{ public: true, category: "other", dmPayload: null }]);
    const text = () => t.lines().map((l) => lineText(formatEntry(l).segments));
    const old = text();
    t.edit({ months: t.cal().months.map((m) => ({ ...m, name: `New ${m.name}` })) });
    expect(text()).toEqual(old);
    // FR-CAL-14, OQ-CAL-06: a change of the months writes no line.
    expect(t.lines()).toHaveLength(1);
  });

  test("FR-CAL-09 the line names shared events for all and DM-only ones in dmPayload alone; back names nothing", () => {
    const t = calendarSetup();
    t.event({ title: "Fair", day: SMALL_TODAY + 2, dmOnly: false });
    t.event({ title: "Cult", day: SMALL_TODAY + 1, dmOnly: true });
    t.move({ by: 1 });
    t.move({ by: 2 });
    t.move({ by: -3 });
    expect(t.lines().map((l) => [l.payload, l.dmPayload])).toEqual([
      [
        { text: "A day passes. It is 6 Dawn 10.", events: [], more: 0 },
        { events: ["Cult"], more: 0 },
      ],
      [{ text: "2 days pass. It is 8 Dawn 10.", events: ["Fair (7 Dawn)"], more: 0 }, null],
      [{ text: "The date goes back 3 days. It is 5 Dawn 10.", events: [], more: 0 }, null],
    ]);
  });
});

describe("FR-CAL-10 a date change isn't play", () => {
  function table() {
    const t = statsSetup();
    const dm = t.h.dm;
    t.run(setFeature.name, { feature: "calendar", on: true }, dm);
    t.run(saveCalendar.name, {
      rev: null,
      months: SMALL_MONTHS,
      weekdays: SMALL_WEEK,
      weekdayOf: { day: SMALL_TODAY, weekday: 0 },
      suffix: "",
      today: SMALL_TODAY,
    });
    const pass = () => t.run(moveDate.name, { by: 1 });
    return { ...t, pass };
  }

  test("FR-CAL-10 not play: a midweek move adds no session, starts or lengthens none, and bridges none, for the DM and players, cached or cold", () => {
    const t = table();
    t.roll("Mira", 12, { public: true });
    t.clock.advance(HOUR);
    t.roll("Mira", 13, { public: true });
    const evening = t.sessions();
    expect(evening.sessions).toHaveLength(1);
    // Right after the evening, then every two hours through the night: no longer, no bridge.
    for (let i = 0; i < 12; i++) {
      t.clock.advance(2 * HOUR);
      t.pass();
    }
    expect(t.sessions()).toEqual(evening);
    const player = t.sessions(t.p1);
    t.clock.advance(72 * HOUR);
    t.pass();
    expect(t.sessions()).toEqual(evening);
    expect(t.sessions(t.p1)).toEqual(player);
    // The next evening is a second session that starts with its first roll.
    t.clock.advance(HOUR);
    t.roll("Mira", 14, { public: true });
    const next = t.sessions();
    expect(next.sessions).toHaveLength(2);
    expect(next.sessions[0]?.from).toBe(next.sessions[0]?.to as string);
    expect({ ...next.sessions[1] }).toEqual({ ...evening.sessions[0] } as never);
    t.memory().cache.drop(t.h.campaignId);
    expect(t.sessions()).toEqual(next);
  });

  test("FR-CAL-10 not play: the table sessions, their loot ranges and product updates' last session stay as they were", () => {
    const t = table();
    t.roll("Mira", 12, { public: true });
    t.clock.advance(HOUR);
    t.roll("Mira", 13, { public: true });
    // As the server reads them for the Sessions tab, loot, a recap and What's new.
    const read = () => {
      const sessions = t.memory().cache.sessions(t.s.db, t.h.campaignId);
      const tables = tableSessions(sessions, ["calendar"]);
      return { tables, ranges: lootRanges(tables), last: lastSessionOf(tables, t.clock.now()) };
    };
    const { tables, ranges } = read();
    expect(tables).toMatchObject([{ hour: true }]);
    // 5 h later (it would lengthen the evening), then on days nobody plays.
    for (const hours of [5, 5, 40, 72]) {
      t.clock.advance(hours * HOUR);
      t.pass();
      expect(read()).toMatchObject({ tables, ranges });
    }
    const { last } = read();
    expect(last).not.toBeNull();
    t.memory().cache.drop(t.h.campaignId);
    expect(read()).toEqual({ tables, ranges, last });
    // A roll does make a session: the reads above would have shown one.
    t.roll("Mira", 14, { public: true });
    expect(read().tables).toHaveLength(2);
  });

  test("FR-CAL-10 not play: a fight left running keeps its length", () => {
    const t = table();
    t.clock.advance(HOUR);
    t.hp("Goblin", "damage", 3, { from: "Mira" });
    const length = () => JSON.stringify(t.fight());
    const before = length();
    t.clock.advance(50 * HOUR);
    t.pass();
    expect(length()).toBe(before);
    t.memory().cache.drop(t.h.campaignId);
    expect(length()).toBe(before);
  });
});

describe("FR-CAL-11 events", () => {
  test("FR-CAL-11 events: add, edit, the same values, delete; bounds, years and the cap", () => {
    const t = calendarSetup();
    const id = t.event({ title: "  Fair ", text: "On the green\r\nfrom noon", yearly: true });
    expect(t.calEvents()).toEqual([
      {
        id,
        campaignId: t.campaignId,
        day: SMALL_TODAY + 1,
        title: "Fair",
        text: "On the green\nfrom noon",
        yearly: true,
        dmOnly: true,
      },
    ]);
    const n = t.events.length;
    t.event({ id, title: "Fair", text: "On the green\nfrom noon", yearly: true });
    expect(t.events).toHaveLength(n);
    t.event({ id, title: "Market", day: SMALL_TODAY - 5, dmOnly: false });
    expect(t.calEvents()).toMatchObject([
      { id, title: "Market", text: "", day: SMALL_TODAY - 5, yearly: false, dmOnly: false },
    ]);
    // Never a new `rev`: it would be a counter players see.
    expect(t.cal().rev).toBe(1);
    expect(t.events.map((e) => e.event.type)).toEqual(["CalendarEventSaved", "CalendarEventSaved"]);
    expect(t.events.flatMap((e) => e.event.changes.map((c) => c.type))).toEqual([
      CALENDAR_EVENT_TYPE,
      CALENDAR_EVENT_TYPE,
    ]);
    for (const bad of [
      { title: "" },
      { title: "x".repeat(61) },
      { text: "x".repeat(501) },
      { day: 100_000 * YEAR },
      { day: -100_000 * YEAR },
    ])
      expect(codeOf(() => t.event(bad))).toBe("invalid");
    expect(errorOf(() => t.event({ rev: 2 }))).toEqual({
      code: "conflict",
      message: CALENDAR_CHANGED,
    });
    expect(codeOf(() => t.event({ id: "nope" }))).toBe("not_found");
    expect(codeOf(() => t.remove("nope"))).toBe("not_found");
    for (let i = 1; i < EVENTS_PER_CAMPAIGN; i++) t.event({ title: `E${i}` });
    expect(errorOf(() => t.event())).toEqual({ code: "conflict", message: EVENT_LIMIT });
    expect(EVENT_LIMIT).toBe("Event limit reached (300)");
    t.event({ id, title: "Still editable" });
    t.remove(id);
    expect(t.calEvents()).toHaveLength(EVENTS_PER_CAMPAIGN - 1);
    t.event();
  });

  test("FR-CAL-11 an edit never undoes another tab's: refused when the event isn't the one the form was opened on, whichever field changed", () => {
    const t = calendarSetup();
    const id = t.event({ dmOnly: false });
    const opened = t.was(id);
    for (const other of [
      { title: "Market" },
      { text: "Noon" },
      { day: SMALL_TODAY + 2 },
      { yearly: true },
      { dmOnly: true },
    ]) {
      const changed = { ...opened, ...other };
      t.event({ id, ...changed });
      const n = t.events.length;
      expect(errorOf(() => t.event({ id, ...opened, was: opened, text: "Mine" }))).toEqual({
        code: "conflict",
        message: EVENT_CHANGED,
      });
      expect(t.was(id)).toEqual(changed);
      // Both tabs typed the same: nothing to do, nothing to refuse.
      t.event({ id, ...changed, was: opened });
      expect(t.events).toHaveLength(n);
      t.event({ id, ...opened });
    }
    // An edit always says what it was opened on, a new event never does.
    expect(codeOf(() => t.event({ id, was: undefined }))).toBe("invalid");
    expect(codeOf(() => t.event({ was: opened }))).toBe("invalid");
  });

  test("FR-CAL-12 show and hide: what each viewer loads; no creation time or counter for anyone", () => {
    const t = calendarSetup();
    const id = t.event({ dmOnly: true });
    const dm = t.viewer("dm");
    const p1 = t.viewer("player", t.p1.id);
    expect(t.load(p1).events).toEqual([]);
    expect(t.load(dm).events.map((e) => CalendarEventRecord.parse(e).dmOnly)).toEqual([true]);
    t.event({ id, dmOnly: false });
    const seen = t.load(p1).events;
    expect(seen).toHaveLength(1);
    expect(PlayerCalendarEventRecord.safeParse(seen[0]).success).toBe(true);
    expect(Object.keys(t.load(dm).events[0] as object).sort()).toEqual(
      ["campaignId", "day", "dmOnly", "id", "text", "title", "yearly"].sort(),
    );
    t.event({ id, dmOnly: true });
    expect(t.load(p1).events).toEqual([]);
  });

  test("FR-CAL-13 quiet: events and date changes make no notification", () => {
    const t = calendarSetup();
    t.event({ dmOnly: false });
    t.move({ by: 5 });
    t.edit({ suffix: "DR" });
    expect(t.s.db.select().from(notification).all()).toEqual([]);
  });
});

describe("FR-CAL-14 the calendar itself", () => {
  test("FR-CAL-14 save: the first makes it, a stale rev is refused, months keep their IDs, new ones get one, nothing changed writes nothing", () => {
    const t = calendarSetup({ setUp: false });
    expect(codeOf(() => t.first({ rev: 1, today: undefined }))).toBe("conflict");
    expect(t.first()).toEqual({ moved: [] });
    const c = t.cal();
    expect(c).toMatchObject({ id: t.campaignId, rev: 1, today: SMALL_TODAY, suffix: "" });
    expect(new Set(c.months.map((m) => m.id)).size).toBe(3);
    expect(weekdayOfDay(c, SMALL_TODAY)).toBe(0);
    expect(errorOf(() => t.first())).toEqual({ code: "conflict", message: CALENDAR_FORM_CHANGED });
    const n = t.events.length;
    expect(t.edit({})).toEqual({ moved: [] });
    expect(t.events).toHaveLength(n);
    expect(t.cal().rev).toBe(1);
    const [dawn, feast, dusk] = c.months;
    t.edit({
      months: [dusk, { ...dawn, name: "Morning" }, { name: "New", days: 3 }, feast],
      suffix: "DR",
    });
    const after = t.cal();
    expect(after.rev).toBe(2);
    expect(after.months.map((m) => m.name)).toEqual(["Dusk", "Morning", "New", "Feast"]);
    expect([after.months[0]?.id, after.months[1]?.id, after.months[3]?.id]).toEqual([
      dusk?.id,
      dawn?.id,
      feast?.id,
    ]);
    expect(codeOf(() => t.edit({ rev: 1 }))).toBe("conflict");
  });

  test("FR-CAL-14 save: every bound is checked", () => {
    const t = calendarSetup();
    const m = t.cal().months;
    const month = (i: number) => ({ name: `M${i}`, days: 1 });
    const many = (n: number) => Array.from({ length: n }, (_, i) => month(i));
    for (const bad of [
      { months: [] },
      { months: many(25) },
      { months: [{ name: "A", days: 0 }] },
      { months: [{ name: "A", days: 101 }] },
      { months: [{ name: "x".repeat(31), days: 3 }] },
      {
        months: [
          { name: "Same", days: 3 },
          { name: " same", days: 4 },
        ],
      },
      { months: [m[0], { ...m[0], name: "Twice" }] },
      { months: [{ id: "nope", name: "A", days: 3 }] },
      { weekdays: [] },
      { weekdays: Array(11).fill("x") },
      { weekdays: ["x".repeat(21)], weekdayOf: { day: 0, weekday: 0 } },
      { weekdayOf: { day: 0, weekday: 3 } },
      { weekdayOf: { day: 100_000 * YEAR, weekday: 0 } },
      { suffix: "x".repeat(13) },
      { today: 3 },
      { surprise: 1 },
    ])
      expect([bad, codeOf(() => t.edit(bad))]).toEqual([bad, "invalid"]);
    expect(t.cal().rev).toBe(1);
    t.edit({ months: many(24), weekdays: Array(10).fill("x"), weekdayOf: { day: 0, weekday: 9 } });
    expect(t.cal().rev).toBe(2);
  });

  test("FR-CAL-14 the weekday is that of the day the form was opened on: a move in another tab shifts nothing", () => {
    const t = calendarSetup();
    const opened = t.cal().today;
    t.move({ by: 4 });
    const [dawn, feast, dusk] = t.cal().months;
    // The form says: the day it was opened on is a "Two"; Dusk goes first.
    t.edit({ weekdayOf: { day: opened, weekday: 1 }, months: [dusk, dawn, feast] });
    const c = t.cal();
    const now = opened + 20;
    expect([weekdayOfDay(c, now), c.today, weekdayOfDay(c, c.today)]).toEqual([1, now + 4, 2]);
  });

  test("FR-CAL-16 reply names today and each moved event, for the DM; dates follow, DM-only ones too", () => {
    const t = calendarSetup();
    t.move({ to: 319, rev: 1 }); // 10 Dawn
    t.event({ title: "Fair", day: 318, dmOnly: false });
    t.event({ title: "Cult", day: 320, dmOnly: true });
    t.event({ title: "Stays", day: 311, dmOnly: false });
    const [dawn, , dusk] = t.cal().months;
    const reply = t.edit({ months: [{ ...dawn, days: 8 }, dusk] });
    expect(reply).toEqual({
      today: { from: "10", to: "8 Dawn" },
      moved: [
        { title: "Fair", from: "9", to: "8 Dawn" },
        { title: "Cult", from: "Feast", to: "8 Dawn" },
      ],
    });
    // A year is 28 days now: 8 Dawn of year 10 is day 287.
    expect(t.cal().today).toBe(287);
    expect(t.calEvents().map((e) => [e.title, e.day])).toEqual([
      ["Stays", 281],
      ["Cult", 287],
      ["Fair", 287],
    ]);
    const saved = t.events.at(-1)?.event;
    expect(saved?.type).toBe("CalendarSaved");
    expect(saved?.changes.map((c) => c.type)).toEqual([
      CALENDAR_TYPE,
      ...Array(3).fill(CALENDAR_EVENT_TYPE),
    ]);
  });

  test("FR-CAL-15 a preset over a set-up calendar keeps events by position", () => {
    const t = calendarSetup();
    t.event({ title: "Fair", day: 311 + 20 }); // 11 Dusk, the third month
    const ours = PRESETS[1] as (typeof PRESETS)[0];
    t.edit({ months: applyPreset(ours, t.cal().months), weekdays: ours.weekdays });
    const c = t.cal();
    const start = 10 * 365 + 31 + 28;
    expect(c.months[2]?.name).toBe("March");
    expect(t.calEvents()[0]?.day).toBe(start + 10);
  });
});

test("CAL §12 sizes: nothing in a snapshot; the calendar ≤ 2 KB; 300 full events load and move in one frame far under the buffer", () => {
  const t = calendarSetup();
  const wide = "ż"; // 2 bytes
  t.s.db
    .insert(calendarEvent)
    .values(
      Array.from({ length: EVENTS_PER_CAMPAIGN }, (_, i) => ({
        id: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
        campaignId: t.campaignId,
        day: 310 + (i % 31),
        title: "x".repeat(60),
        text: (i % 2 ? wide : "x").repeat(500),
        yearly: true,
        dmOnly: false,
      })),
    )
    .run();
  const dm = t.viewer("dm");
  const snapshot = t.snapshot(dm);
  expect(snapshot[CALENDAR_TYPE]).toBeUndefined();
  expect(snapshot[CALENDAR_EVENT_TYPE]).toBeUndefined();
  const loaded = t.load(dm);
  expect(jsonBytes(loaded.calendar)).toBeLessThan(2_048);
  expect(jsonBytes(loaded.events)).toBeLessThan(330_000);
  // Every number changes with the year's length: the largest frame and the largest answer.
  const [dawn, feast, dusk] = t.cal().months;
  const reply = t.edit({ months: [{ ...dawn, days: 1 }, feast, dusk, { name: "New", days: 9 }] });
  const change = t.events.at(-1)?.event.changes ?? [];
  expect(change.length).toBeGreaterThan(290);
  expect(jsonBytes(change.map((c) => c.after))).toBeLessThan(SNAPSHOT_CEILING.player);
  expect(jsonBytes(reply)).toBeLessThan(64 * 1024);
  expect(SEND_BUFFER_LIMIT).toBeGreaterThan(SNAPSHOT_CEILING.player);
  // The largest line: five titles of 60 with a date each, for both audiences.
  t.s.db.update(calendarEvent).set({ yearly: false, day: 5_000 }).run();
  t.edit({ suffix: "x".repeat(12) });
  t.s.db.run(
    "UPDATE calendar_event SET dm_only = 1 WHERE id > '00000000-0000-0000-0000-000000000150'",
  );
  t.move({ to: 90_000, rev: t.cal().rev });
  const line = (v: typeof dm) =>
    (t.snapshot(v)["game-log-entry"] as { kind: string }[]).find((e) => e.kind === "cal.move");
  const bytes = [jsonBytes(line(dm)), jsonBytes(line(t.viewer("player", t.p1.id)))];
  t.move({ by: 1 });
  const plain = jsonBytes((t.snapshot(dm)["game-log-entry"] as unknown[]).at(-1));
  console.info(
    `CAL §12: calendar ${jsonBytes(loaded.calendar)} B, 300 events ${jsonBytes(loaded.events)} B, months change ${jsonBytes(change.map((c) => c.after))} B + answer ${jsonBytes(reply)} B, line DM ${bytes[0]} B, player ${bytes[1]} B, plain ${plain} B`,
  );
  expect(bytes[0]).toBeLessThan(1_500);
  expect(bytes[1]).toBeLessThan(1_000);
});
