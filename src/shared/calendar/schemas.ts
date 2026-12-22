// In-game calendar (CAL §6, §8, §9): records `calendar` and `calendar-event` (campaign scope, lazy
// `"all"`), the four `cal.*` intents (DM only) and the visibility rule shared by the registry, the
// leak tests and the clients. "Event" here is a calendar event, never a domain event.
import { cleanLine, cleanMultiline } from "@shared/reminders/text";
import { z } from "zod";

export const CALENDAR_TYPE = "calendar";
export const CALENDAR_EVENT_TYPE = "calendar-event";

export const CAL_INTENTS = {
  save: "cal.save",
  move: "cal.move",
  saveEvent: "cal.saveEvent",
  deleteEvent: "cal.deleteEvent",
} as const;

/** FR-CAL-11 bounds. */
export const EVENT_TITLE_MAX = 60;
export const EVENT_TEXT_MAX = 500;
export const EVENTS_PER_CAMPAIGN = 300;
/** FR-CAL-14 bounds. */
export const MONTHS_MAX = 24;
export const MONTH_NAME_MAX = 30;
export const MONTH_DAYS_MAX = 100;
export const WEEKDAYS_MAX = 10;
export const WEEKDAY_NAME_MAX = 20;
export const SUFFIX_MAX = 12;
/** FR-CAL-06: "Pass days" takes 1 to this many (the command itself only checks the years). */
export const PASS_DAYS_MAX = 9_999;

/** A date sent for the months of an older `rev` (Move to this day, Set date, an event's day). */
export const CALENDAR_CHANGED = "The calendar changed. Try again";
/** FR-CAL-14: the calendar form was opened on an older `rev`. */
export const CALENDAR_FORM_CHANGED = "The calendar changed. Close this form and open it again.";
/** FR-CAL-11: the event isn't the one the form was opened on any more. */
export const EVENT_CHANGED = "This event changed. Close this form and open it again.";
export const NOT_SET_UP = "Set up the calendar first";
export const EVENT_LIMIT = `Event limit reached (${EVENTS_PER_CAMPAIGN})`;
export const EVENT_NOT_FOUND = "This event was removed";
export const YEARS_ONLY = "Years go from −99,999 to 99,999";

const Id = z.string().min(1).max(64);
const DayNumber = z.int();

export const Month = z.strictObject({ id: z.string(), name: z.string(), days: z.int() });

/** Record `calendar` (id = the campaign's), the same for everyone. */
export const CalendarRecord = z.strictObject({
  id: z.string(),
  /** +1 per saved change of the calendar itself (never for a date or an event). */
  rev: z.int(),
  months: z.array(Month),
  weekdays: z.array(z.string()),
  suffix: z.string(),
  /** The weekday (index) of day 0. */
  weekOffset: z.int(),
  /** The in-game date, a day number. */
  today: DayNumber,
});
export type CalendarRecord = z.infer<typeof CalendarRecord>;

const playerEvent = {
  id: z.string(),
  campaignId: z.string(),
  /** Day number; a yearly event's first one. */
  day: DayNumber,
  title: z.string(),
  text: z.string(),
  yearly: z.boolean(),
};

/** Record `calendar-event`, the DM's. No creation time or counter for anyone (FR-CAL-12). */
export const CalendarEventRecord = z.strictObject({ ...playerEvent, dmOnly: z.boolean() });
export type CalendarEventRecord = z.infer<typeof CalendarEventRecord>;

/** Record `calendar-event`, a player's: shared events only, without `dmOnly`. */
export const PlayerCalendarEventRecord = z.strictObject(playerEvent);
export type PlayerCalendarEventRecord = z.infer<typeof PlayerCalendarEventRecord>;

export type CalendarEventView = PlayerCalendarEventRecord & { dmOnly?: boolean };

/** FR-CAL-12: a player never receives a DM-only event, a shared one without `dmOnly`. */
export const eventVisibility = (
  e: Pick<CalendarEventRecord, "dmOnly">,
  v: { role: "dm" | "player" },
): "full" | "redacted" | "hidden" => (v.role === "dm" ? "full" : e.dmOnly ? "hidden" : "redacted");

export function redactEvent(e: CalendarEventRecord): PlayerCalendarEventRecord {
  const { dmOnly: _dm, ...rest } = e;
  return rest;
}

const MonthInput = z.strictObject({
  /** A kept month's ID; none = a new month. */
  id: Id.optional(),
  name: cleanLine(1, MONTH_NAME_MAX, "Month name"),
  days: z.int().min(1, "At least 1 day").max(MONTH_DAYS_MAX, `At most ${MONTH_DAYS_MAX} days`),
});

/** Month names are compared without case ("no two alike"). */
export const monthNameKey = (name: string): string => name.trim().toLowerCase();

/** `cal.save` (FR-CAL-14): the calendar itself. */
export const SaveCalendarIntent = z
  .strictObject({
    /** The `rev` the form was opened on; null = the first save. */
    rev: z.int().nullable(),
    months: z.array(MonthInput).min(1, "At least 1 month").max(MONTHS_MAX),
    weekdays: z
      .array(cleanLine(1, WEEKDAY_NAME_MAX, "Weekday name"))
      .min(1, "At least 1 weekday")
      .max(WEEKDAYS_MAX),
    /** `day` counts in the stored months (first save: these ones). `weekday` = index. */
    weekdayOf: z.strictObject({ day: DayNumber, weekday: z.int().min(0) }),
    suffix: cleanLine(0, SUFFIX_MAX, "Year suffix"),
    /** The first save only: the in-game date. */
    today: DayNumber.optional(),
  })
  .superRefine((v, ctx) => {
    const names = v.months.map((m) => monthNameKey(m.name));
    if (new Set(names).size !== names.length)
      ctx.addIssue({ code: "custom", message: "Two months have the same name", path: ["months"] });
    const ids = v.months.flatMap((m) => (m.id === undefined ? [] : [m.id]));
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", message: "Each month once", path: ["months"] });
    if (v.weekdayOf.weekday >= v.weekdays.length)
      ctx.addIssue({ code: "custom", message: "Unknown weekday", path: ["weekdayOf"] });
    if ((v.rev === null) !== (v.today !== undefined))
      ctx.addIssue({
        code: "custom",
        message: "The first save sets today's date, later ones don't",
        path: ["today"],
      });
  });
export type SaveCalendarIntent = z.input<typeof SaveCalendarIntent>;

const Moved = z.strictObject({ from: z.string(), to: z.string() });
/** FR-CAL-16: what the change moved, to the DM alone (texts: "30" → "28 Deepfrost"). */
export const SaveCalendarResult = z.strictObject({
  moved: z.array(Moved.extend({ title: z.string() })),
  today: Moved.optional(),
});
export type SaveCalendarResult = z.infer<typeof SaveCalendarResult>;

/** `cal.move` (FR-CAL-07): by some days, or to a day of the months with this `rev`. */
export const MoveDateIntent = z.union([
  z.strictObject({ by: z.int() }),
  z.strictObject({ to: DayNumber, rev: z.int() }),
]);
export type MoveDateIntent = z.infer<typeof MoveDateIntent>;

/** An event as an edit found it, its day counted in the months of the intent's `rev`. */
const EventWas = z.strictObject({
  day: DayNumber,
  title: z.string().max(EVENT_TITLE_MAX),
  text: z.string().max(EVENT_TEXT_MAX),
  yearly: z.boolean(),
  dmOnly: z.boolean(),
});
export type EventFields = z.infer<typeof EventWas>;

export const sameEvent = (a: EventFields, b: EventFields): boolean =>
  a.day === b.day &&
  a.title === b.title &&
  a.text === b.text &&
  a.yearly === b.yearly &&
  a.dmOnly === b.dmOnly;

/**
 * `cal.saveEvent` (FR-CAL-11): no `id` = a new event; with one = full replacement of the event
 * `was` describes. Another tab's change meanwhile is refused, so an edit never undoes it (a hidden
 * event stays hidden).
 */
export const SaveEventIntent = z
  .strictObject({
    id: Id.optional(),
    was: EventWas.optional(),
    rev: z.int(),
    day: DayNumber,
    title: cleanLine(1, EVENT_TITLE_MAX, "Title"),
    text: cleanMultiline(0, EVENT_TEXT_MAX, "Text"),
    yearly: z.boolean(),
    dmOnly: z.boolean(),
  })
  .refine((v) => (v.id === undefined) === (v.was === undefined), {
    message: "An edit says what the event was",
    path: ["was"],
  });
export type SaveEventIntent = z.input<typeof SaveEventIntent>;

export const SaveEventResult = z.strictObject({ eventId: z.string() });
export type SaveEventResult = z.infer<typeof SaveEventResult>;

export const DeleteEventIntent = z.strictObject({ id: Id });
export type DeleteEventIntent = z.infer<typeof DeleteEventIntent>;
