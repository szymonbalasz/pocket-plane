// In-game calendar arithmetic (CAL §8), pure, shared by the server and both clients. A date is one
// day number: 0 = the first day of year 0; every year has the same length (the months' sum), so
// `day = year × length + day of the year`, negative years too. Nothing here loops over days.

export interface CalendarMonth {
  id: string;
  name: string;
  /** 1–100. */
  days: number;
}

/** What turns a day number into a date: the `calendar` record, or the set-up form's draft. */
export interface CalendarShape {
  months: readonly CalendarMonth[];
  weekdays: readonly string[];
  suffix: string;
  /** The weekday (index) of day 0. */
  weekOffset: number;
}

export interface CalendarDate {
  year: number;
  /** Index into `months`. */
  month: number;
  /** 1-based. */
  day: number;
}

/** FR-CAL-07: years −99,999 to 99,999. */
export const YEAR_MAX = 99_999;

/** Non-negative remainder. */
export const mod = (n: number, m: number): number => ((n % m) + m) % m;

type Months = readonly Pick<CalendarMonth, "days">[];

export const yearLength = (months: Months): number => months.reduce((n, m) => n + m.days, 0);

/** The day of the year (0-based) a month starts on. */
const monthStart = (months: Months, month: number): number => yearLength(months.slice(0, month));

export function dayOfDate(months: Months, d: CalendarDate): number {
  return d.year * yearLength(months) + monthStart(months, d.month) + d.day - 1;
}

export function dateOfDay(months: Months, day: number): CalendarDate {
  const length = yearLength(months);
  let rest = mod(day, length);
  let month = 0;
  while (rest >= (months[month] as { days: number }).days) {
    rest -= (months[month] as { days: number }).days;
    month += 1;
  }
  return { year: Math.floor(day / length), month, day: rest + 1 };
}

/** FR-CAL-07, -11: is the day within the years a date or an event may have? */
export function inYears(months: Months, day: number): boolean {
  const year = Math.floor(day / yearLength(months));
  return year >= -YEAR_MAX && year <= YEAR_MAX;
}

export const weekdayOfDay = (
  c: Pick<CalendarShape, "weekdays" | "weekOffset">,
  day: number,
): number => mod(day + c.weekOffset, c.weekdays.length);

/** The `weekOffset` that makes `day` fall on `weekday`. */
export const weekOffsetFor = (weekdays: readonly string[], day: number, weekday: number): number =>
  mod(weekday - day, weekdays.length);

// ---------- events ----------

/** What an event's days depend on: a yearly one falls on its day in every later year too. */
export interface EventDays {
  day: number;
  yearly: boolean;
}

/** The event's next day from `today` on (today included), or null: it is over. */
export function nextDayOf(e: EventDays, today: number, length: number): number | null {
  if (e.day >= today) return e.day;
  return e.yearly ? today + mod(e.day - today, length) : null;
}

export const occursOn = (e: EventDays, day: number, length: number): boolean =>
  e.day === day || (e.yearly && day > e.day && mod(day - e.day, length) === 0);

/** By day, then title (then ID, so an order never flickers). */
export function byDayThenTitle<T extends { day: number; title: string; id: string }>(
  a: T,
  b: T,
): number {
  if (a.day !== b.day) return a.day - b.day;
  const [x, y] = [a.title.toLowerCase(), b.title.toLowerCase()];
  if (x !== y) return x < y ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * FR-CAL-09: the events a move from `from` on to `to` reaches: after the old date, up to and
 * including the new one. A yearly one once, on the latest day reached. By date, then title.
 */
export function eventsReached<T extends EventDays & { id: string; title: string }>(
  events: readonly T[],
  from: number,
  to: number,
  length: number,
): { id: string; title: string; day: number }[] {
  return events
    .flatMap((e) => {
      const day = e.yearly && to > e.day ? to - mod(to - e.day, length) : e.day;
      return day > from && day <= to ? [{ id: e.id, title: e.title, day }] : [];
    })
    .sort(byDayThenTitle);
}

// ---------- texts ----------

/** "1492 DR", "−5": the year with its suffix. */
export function yearText(c: Pick<CalendarShape, "suffix">, year: number): string {
  const n = year < 0 ? `−${-year}` : String(year);
  return c.suffix ? `${n} ${c.suffix}` : n;
}

/** "14 Deepfrost"; a month of one day (a festival) reads without its number (FR-CAL-03). */
export function monthDayText(c: Pick<CalendarShape, "months">, day: number): string {
  const d = dateOfDay(c.months, day);
  const month = c.months[d.month] as CalendarMonth;
  return month.days === 1 ? month.name : `${d.day} ${month.name}`;
}

/** "14 Deepfrost 1492". */
export const dateText = (c: Pick<CalendarShape, "months" | "suffix">, day: number): string =>
  `${monthDayText(c, day)} ${yearText(c, dateOfDay(c.months, day).year)}`;

/** FR-CAL-03: "Tuesday 14 Deepfrost 1492". */
export const longDateText = (c: CalendarShape, day: number): string =>
  `${c.weekdays[weekdayOfDay(c, day)]} ${dateText(c, day)}`;

/** Day counts are grouped the same on every machine: "1,234". */
export const countText = (n: number): string => n.toLocaleString("en-US");

/** FR-CAL-04, -05: "today", "tomorrow", "in 12 days", "yesterday", "12 days ago". */
export function distanceText(day: number, today: number): string {
  const n = day - today;
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${countText(n)} days` : `${countText(-n)} days ago`;
}

// ---------- changing the months (FR-CAL-16) ----------

/**
 * FR-CAL-16's table: where a date of the old months goes in the new ones. The same day of the same
 * month (by ID) whatever its name or place; a shorter month → its new last day; a removed one → the
 * last day of the nearest kept month before it (old order), none before → the year's first day. The
 * year never changes. `moved` = another day of the month, or another month.
 */
export function remap(
  before: readonly CalendarMonth[],
  after: readonly CalendarMonth[],
  day: number,
): { day: number; moved: boolean } {
  const old = dateOfDay(before, day);
  const indexOf = (id: string) => after.findIndex((m) => m.id === id);
  const at = (month: number, d: number) => dayOfDate(after, { year: old.year, month, day: d });
  const same = indexOf((before[old.month] as CalendarMonth).id);
  if (same >= 0) {
    const d = Math.min(old.day, (after[same] as CalendarMonth).days);
    return { day: at(same, d), moved: d !== old.day };
  }
  for (let i = old.month - 1; i >= 0; i--) {
    const kept = indexOf((before[i] as CalendarMonth).id);
    if (kept >= 0) return { day: at(kept, (after[kept] as CalendarMonth).days), moved: true };
  }
  return { day: at(0, 1), moved: true };
}

/** One date that moves, as texts: "30" → "28 Deepfrost", "31 Highsun" → "30 Deepfrost". */
export interface MovedDate {
  from: string;
  to: string;
}

export interface MovedDates {
  today?: MovedDate;
  /** By their old date, then title. */
  moved: (MovedDate & { title: string })[];
}

/** FR-CAL-16: what a change of the months moves: the form's list and the server's answer. */
export function movedDates(
  before: readonly CalendarMonth[],
  after: readonly CalendarMonth[],
  today: number,
  events: readonly { id: string; day: number; title: string }[],
): MovedDates {
  const move = (day: number): MovedDate | null => {
    const r = remap(before, after, day);
    if (!r.moved) return null;
    const to = monthDayText({ months: after }, r.day);
    const [a, b] = [dateOfDay(before, day), dateOfDay(after, r.day)];
    const sameName =
      (before[a.month] as CalendarMonth).name === (after[b.month] as CalendarMonth).name;
    // One name for both ends, unless an end reads without its number.
    const short = sameName && (after[b.month] as CalendarMonth).days > 1;
    return { from: short ? String(a.day) : monthDayText({ months: before }, day), to };
  };
  const t = move(today);
  return {
    ...(t ? { today: t } : {}),
    moved: [...events].sort(byDayThenTitle).flatMap((e) => {
      const m = move(e.day);
      return m ? [{ title: e.title, ...m }] : [];
    }),
  };
}
