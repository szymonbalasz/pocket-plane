// Pure client rules of the Calendar window (CAL §6, §7): the month grid, the dots, the lists, the
// keyboard and the forms' drafts. No React here. Dots and lists use only the records this client
// holds (FR-CAL-05), so a player's can't hint at a hidden event.
import {
  byDayThenTitle,
  type CalendarMonth,
  type CalendarShape,
  dateOfDay,
  dayOfDate,
  inYears,
  longDateText,
  type MovedDates,
  mod,
  monthDayText,
  movedDates,
  nextDayOf,
  occursOn,
  remap,
  weekdayOfDay,
  YEAR_MAX,
  yearLength,
  yearText,
} from "@shared/calendar/dates";
import { applyPreset, type CalendarPreset, PRESETS } from "@shared/calendar/presets";
import {
  type CalendarEventView,
  type CalendarRecord,
  EVENT_TITLE_MAX,
  type EventFields,
  MONTH_DAYS_MAX,
  MONTH_NAME_MAX,
  monthNameKey,
  PASS_DAYS_MAX,
  type SaveCalendarIntent,
  type SaveEventIntent,
  sameEvent,
  WEEKDAY_NAME_MAX,
  YEARS_ONLY,
} from "@shared/calendar/schemas";

export const LOAD_ERROR = "Couldn't load the calendar";
export const NOTHING_COMING = "Nothing coming up";
export const PLAYER_NOT_SET_UP = "The DM hasn't set up the calendar yet";
export const LOST = "Connection lost — check the calendar before trying again";
export const COMING_UP_MAX = 10;

// ---------- the month grid (FR-CAL-04) ----------

export interface MonthRef {
  year: number;
  /** Index into the months. */
  month: number;
}

export interface MonthView extends MonthRef {
  /** "Early Winter 1492". */
  title: string;
  /** Day number of the month's first day. */
  first: number;
  count: number;
  /** Empty cells before the first day. */
  blanks: number;
}

export const monthOf = (c: Pick<CalendarShape, "months">, day: number): MonthRef => {
  const { year, month } = dateOfDay(c.months, day);
  return { year, month };
};

export function monthView(c: CalendarShape, ref: MonthRef): MonthView {
  const month = c.months[ref.month] as CalendarMonth;
  const first = dayOfDate(c.months, { ...ref, day: 1 });
  return {
    ...ref,
    title: `${month.name} ${yearText(c, ref.year)}`,
    first,
    count: month.days,
    blanks: weekdayOfDay(c, first),
  };
}

/** ‹ and ›: the month before or after, or null past the years a date may have. */
export function stepMonth(c: CalendarShape, ref: MonthRef, by: 1 | -1): MonthRef | null {
  const n = ref.year * c.months.length + ref.month + by;
  const year = Math.floor(n / c.months.length);
  return Math.abs(year) > YEAR_MAX ? null : { year, month: mod(n, c.months.length) };
}

/** The day an arrow key goes to (over the month's edge too), or null: not an arrow, or no such day. */
export function arrowDay(c: CalendarShape, key: string, day: number): number | null {
  const by: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -c.weekdays.length,
    ArrowDown: c.weekdays.length,
  };
  const step = by[key];
  if (step === undefined) return null;
  return inYears(c.months, day + step) ? day + step : null;
}

/** Three letters (whole characters) of a weekday. */
export const shortWeekday = (name: string): string => [...name].slice(0, 3).join("");

export interface DayMarks {
  shared: number;
  dmOnly: number;
}

/** The events on each day of a month. No loop over years: a yearly one is found by its remainder. */
export function marksOf(
  events: readonly CalendarEventView[],
  view: Pick<MonthView, "first" | "count">,
  length: number,
): Map<number, DayMarks> {
  const out = new Map<number, DayMarks>();
  for (const e of events) {
    const day = e.yearly ? view.first + mod(e.day - view.first, length) : e.day;
    if (day < view.first || day >= view.first + view.count || !occursOn(e, day, length)) continue;
    const m = out.get(day) ?? { shared: 0, dmOnly: 0 };
    if (e.dmOnly) m.dmOnly += 1;
    else m.shared += 1;
    out.set(day, m);
  }
  return out;
}

/** A day's button, read aloud: "Bellday 16 Early Winter 1492, today, 2 events, 1 DM only". */
export function dayLabel(c: CalendarShape, day: number, today: number, marks?: DayMarks): string {
  const n = (marks?.shared ?? 0) + (marks?.dmOnly ?? 0);
  return [
    longDateText(c, day),
    ...(day === today ? ["today"] : []),
    ...(n > 0 ? [n === 1 ? "1 event" : `${n} events`] : []),
    ...(marks?.dmOnly ? [`${marks.dmOnly} DM only`] : []),
  ].join(", ");
}

// ---------- the lists (FR-CAL-04, -05) ----------

export interface EventOnDay {
  event: CalendarEventView;
  /** The day it is listed on. */
  day: number;
}

const byDate = (a: EventOnDay, b: EventOnDay) =>
  byDayThenTitle({ ...a.event, day: a.day }, { ...b.event, day: b.day });

/** Every event on its next day, an over one on its own; `firstComing` = the first from today on. */
export function allEvents(
  events: readonly CalendarEventView[],
  today: number,
  length: number,
): { rows: EventOnDay[]; firstComing: number } {
  const rows = events
    .map((event) => ({ event, day: nextDayOf(event, today, length) ?? event.day }))
    .sort(byDate);
  const i = rows.findIndex((r) => r.day >= today);
  return { rows, firstComing: i < 0 ? rows.length : i };
}

/** Coming up: the next 10, today's first. */
export function comingUp(
  events: readonly CalendarEventView[],
  today: number,
  length: number,
): EventOnDay[] {
  const { rows, firstComing } = allEvents(events, today, length);
  return rows.slice(firstComing, firstComing + COMING_UP_MAX);
}

export const eventsOn = (
  events: readonly CalendarEventView[],
  day: number,
  length: number,
): EventOnDay[] =>
  events
    .filter((e) => occursOn(e, day, length))
    .map((event) => ({ event, day }))
    .sort(byDate);

/** A row's date: "16 Early Winter", with its year only when it isn't this year's. */
export function rowDateText(c: CalendarShape, day: number, today: number): string {
  const { year } = dateOfDay(c.months, day);
  const text = monthDayText(c, day);
  return year === dateOfDay(c.months, today).year ? text : `${text} ${yearText(c, year)}`;
}

/** Show all: the rows to draw for a scroll position, a few more each side. */
export function rowsInView(
  scrollTop: number,
  height: number,
  rowHeight: number,
  total: number,
): { from: number; to: number } {
  const extra = 8;
  const from = Math.floor(scrollTop / rowHeight) - extra;
  const to = Math.ceil((scrollTop + height) / rowHeight) + extra;
  const clamp = (n: number) => Math.max(0, Math.min(total, n));
  return { from: clamp(from), to: clamp(to) };
}

// ---------- a date being typed ----------

/** A form's month: a stored one by its ID, a new one by its draft key. */
export interface MonthChoice {
  key: string;
  name: string;
  days: number;
}

export interface DateDraft {
  day: string;
  /** `MonthChoice.key`. */
  month: string;
  year: string;
}

export const monthChoices = (months: readonly CalendarMonth[]): MonthChoice[] =>
  months.map(({ id, name, days }) => ({ key: id, name, days }));

export function dateDraftOf(months: readonly CalendarMonth[], day: number): DateDraft {
  const d = dateOfDay(months, day);
  return { day: String(d.day), month: months[d.month]?.id ?? "", year: String(d.year) };
}

/** A typed whole number ("−5" and "-5" alike), or null. */
export function wholeNumber(text: string): number | null {
  const t = text.trim().replace("−", "-");
  return /^-?\d{1,9}$/.test(t) ? Number(t) : null;
}

export function readDate(
  months: readonly MonthChoice[],
  d: DateDraft,
): { day: number } | { error: string } {
  const month = months.findIndex((m) => m.key === d.month);
  const m = months[month];
  if (!m) return { error: "Pick a month" };
  const day = wholeNumber(d.day);
  if (day === null || day < 1 || day > m.days)
    return { error: m.days === 1 ? `${m.name} has 1 day` : `${m.name} has days 1 to ${m.days}` };
  const year = wholeNumber(d.year);
  if (year === null || Math.abs(year) > YEAR_MAX) return { error: YEARS_ONLY };
  return { day: dayOfDate(months, { year, month, day }) };
}

/** FR-CAL-06 "Pass days": 1 to 9,999, or null. */
export function readPassDays(text: string): number | null {
  const n = wholeNumber(text);
  return n !== null && n >= 1 && n <= PASS_DAYS_MAX ? n : null;
}

// ---------- the event form (FR-CAL-11) ----------

export interface EventDraft {
  id?: string;
  /** An edit: the event it was opened on, and the months its day counted in. */
  opened?: { event: EventFields; months: CalendarRecord["months"] };
  title: string;
  text: string;
  date: DateDraft;
  yearly: boolean;
  /** "Shown to players": off for a new event. */
  shown: boolean;
}

export const newEventDraft = (c: Pick<CalendarRecord, "months">, day: number): EventDraft => ({
  title: "",
  text: "",
  date: dateDraftOf(c.months, day),
  yearly: false,
  shown: false,
});

const fieldsOf = (e: CalendarEventView): EventFields => ({
  day: e.day,
  title: e.title,
  text: e.text,
  yearly: e.yearly,
  dmOnly: e.dmOnly === true,
});

export const eventDraftOf = (
  c: Pick<CalendarRecord, "months">,
  e: CalendarEventView,
): EventDraft => ({
  id: e.id,
  opened: { event: fieldsOf(e), months: c.months },
  title: e.title,
  text: e.text,
  date: dateDraftOf(c.months, e.day),
  yearly: e.yearly,
  shown: !e.dmOnly,
});

/** The event an edit was opened on, its day in the months of now (FR-CAL-16 moves days, not events). */
function openedNow(c: Pick<CalendarRecord, "months">, d: EventDraft): EventFields | undefined {
  if (!d.opened) return undefined;
  const { event, months } = d.opened;
  return { ...event, day: remap(months, c.months, event.day).day };
}

/** FR-CAL-11: another tab changed the event since this form opened, and not to what it says. */
export function eventChanged(
  c: Pick<CalendarRecord, "months" | "rev">,
  d: EventDraft,
  row: CalendarEventView | undefined,
): boolean {
  const was = openedNow(c, d);
  if (!was || !row || sameEvent(fieldsOf(row), was)) return false;
  const read = readEvent(c, d);
  return "error" in read || !sameEvent(fieldsOf(row), read.intent);
}

/** The intent, read against the months of now (`rev` with them), or what is still wrong. */
export function readEvent(
  c: Pick<CalendarRecord, "months" | "rev">,
  d: EventDraft,
): { intent: SaveEventIntent } | { error: string } {
  if (d.title.trim() === "") return { error: "Give it a title" };
  if (d.title.trim().length > EVENT_TITLE_MAX)
    return { error: `Title: at most ${EVENT_TITLE_MAX} characters` };
  const date = readDate(monthChoices(c.months), d.date);
  if ("error" in date) return date;
  return {
    intent: {
      ...(d.id === undefined ? {} : { id: d.id, was: openedNow(c, d) }),
      rev: c.rev,
      day: date.day,
      title: d.title,
      text: d.text,
      yearly: d.yearly,
      dmOnly: !d.shown,
    },
  };
}

// ---------- the calendar form (FR-CAL-14 to -16) ----------

export interface MonthDraft {
  /** This form's own, never sent: the stored ID, or `new-‹n›`. */
  key: string;
  id?: string;
  name: string;
  days: string;
}

export interface CalendarDraft {
  months: MonthDraft[];
  weekdays: { key: string; name: string }[];
  suffix: string;
  /** Index: what `weekdayOf`'s day falls on. */
  weekday: number;
  /** The first save only: today's date. */
  today: DateDraft | null;
  /** The next `new-‹n›`. */
  nextKey: number;
}

const presetMonths = (d: Pick<CalendarDraft, "months" | "nextKey">, preset: CalendarPreset) => {
  let nextKey = d.nextKey;
  const months = applyPreset(preset, d.months).map((m, i): MonthDraft => {
    const key = d.months[i]?.key ?? `new-${nextKey++}`;
    return { ...m, key, days: String(m.days) };
  });
  const weekdays = preset.weekdays.map((name) => ({ key: `new-${nextKey++}`, name }));
  return { months, weekdays, nextKey };
};

/** FR-CAL-15: a preset over the draft; the first months keep their keys and IDs. */
export function withPreset(d: CalendarDraft, preset: CalendarPreset): CalendarDraft {
  const next = { ...d, ...presetMonths(d, preset) };
  const kept = next.months.some((m) => m.key === d.today?.month);
  return {
    ...next,
    weekday: Math.min(d.weekday, next.weekdays.length - 1),
    today:
      d.today === null || kept
        ? d.today
        : { ...d.today, month: next.months[0]?.key ?? "", day: "1" },
  };
}

/** The set-up form opens filled with the first preset, on the first day of year 1. */
export function firstDraft(): CalendarDraft {
  const filled = presetMonths({ months: [], nextKey: 1 }, PRESETS[0] as CalendarPreset);
  return {
    ...filled,
    suffix: "",
    weekday: 0,
    today: { day: "1", month: filled.months[0]?.key ?? "", year: "1" },
  };
}

export const calendarDraftOf = (c: CalendarRecord): CalendarDraft => ({
  months: c.months.map((m) => ({ key: m.id, id: m.id, name: m.name, days: String(m.days) })),
  weekdays: c.weekdays.map((name, i) => ({ key: `new-${i + 1}`, name })),
  suffix: c.suffix,
  weekday: weekdayOfDay(c, c.today),
  today: null,
  nextKey: c.weekdays.length + 1,
});

const monthDays = (m: MonthDraft): number | null => {
  const n = wholeNumber(m.days);
  return n !== null && n >= 1 && n <= MONTH_DAYS_MAX ? n : null;
};

/** The draft's months for a date Select; a month without valid days counts as one day long. */
export const draftChoices = (d: CalendarDraft): MonthChoice[] =>
  d.months.map((m) => ({
    key: m.key,
    name: m.name.trim() || "New month",
    days: monthDays(m) ?? 1,
  }));

/**
 * The intent, or what is still wrong. `base` = the calendar the form was opened on (null = the
 * first save): its `rev`, and its date as the day whose weekday is picked (FR-CAL-14).
 */
export function readCalendar(
  d: CalendarDraft,
  base: Pick<CalendarRecord, "rev" | "today"> | null,
): { intent: SaveCalendarIntent } | { error: string } {
  const months: SaveCalendarIntent["months"] = [];
  const names = new Set<string>();
  for (const m of d.months) {
    const name = m.name.trim();
    if (name === "") return { error: "Give every month a name" };
    if (name.length > MONTH_NAME_MAX)
      return { error: `Month names: at most ${MONTH_NAME_MAX} characters` };
    if (names.has(monthNameKey(name))) return { error: `Two months are called ${name}` };
    names.add(monthNameKey(name));
    const days = monthDays(m);
    if (days === null) return { error: `${name}: 1 to ${MONTH_DAYS_MAX} days` };
    months.push({ ...(m.id === undefined ? {} : { id: m.id }), name, days });
  }
  if (d.weekdays.some((w) => w.name.trim() === "")) return { error: "Give every weekday a name" };
  if (d.weekdays.some((w) => w.name.trim().length > WEEKDAY_NAME_MAX))
    return { error: `Weekday names: at most ${WEEKDAY_NAME_MAX} characters` };
  const rest = {
    months,
    weekdays: d.weekdays.map((w) => w.name.trim()),
    suffix: d.suffix.trim(),
  };
  if (base) {
    const weekdayOf = { day: base.today, weekday: d.weekday };
    return { intent: { rev: base.rev, ...rest, weekdayOf } };
  }
  const today = readDate(draftChoices(d), d.today ?? { day: "", month: "", year: "" });
  if ("error" in today) return today;
  const weekdayOf = { day: today.day, weekday: d.weekday };
  return { intent: { rev: null, ...rest, weekdayOf, today: today.day } };
}

/** FR-CAL-16: what saving would move, or null while a month's length isn't valid yet. */
export function draftMoves(
  c: CalendarRecord,
  d: CalendarDraft,
  events: readonly CalendarEventView[],
): MovedDates | null {
  const after: CalendarMonth[] = [];
  for (const m of d.months) {
    const days = monthDays(m);
    if (days === null) return null;
    after.push({ id: m.id ?? m.key, name: m.name.trim() || "New month", days });
  }
  return movedDates(c.months, after, c.today, events);
}

/** "Moves 2 events:"; null when none move. */
export const movesHeading = (m: MovedDates): string | null =>
  m.moved.length === 0
    ? null
    : m.moved.length === 1
      ? "Moves 1 event:"
      : `Moves ${m.moved.length} events:`;

/** `true` once the draft differs from the calendar it was opened on. */
export const calendarChanged = (d: CalendarDraft, base: CalendarRecord): boolean => {
  const strip = ({ months, weekdays, suffix, weekday }: CalendarDraft) =>
    JSON.stringify([months, weekdays.map((w) => w.name), suffix, weekday]);
  return strip(d) !== strip(calendarDraftOf(base));
};

export const lengthOf = (c: Pick<CalendarShape, "months">): number => yearLength(c.months);
