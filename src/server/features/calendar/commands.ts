// Calendar commands (CAL §9), DM only, each refused while the feature is off (FR-CAL-01). Each is
// one transaction: validate → write → event log → one domain event. A date or an event counts in the
// months it was sent for (`rev`), so a change of the months in between refuses it.
import {
  type CalendarMonth,
  inYears,
  movedDates,
  remap,
  weekOffsetFor,
} from "@shared/calendar/dates";
import { LOG_KIND_CAL_MOVE, moveLine } from "@shared/calendar/log-kind";
import {
  CAL_INTENTS,
  CALENDAR_CHANGED,
  CALENDAR_EVENT_TYPE,
  CALENDAR_FORM_CHANGED,
  CALENDAR_TYPE,
  type CalendarRecord,
  DeleteEventIntent,
  EVENT_CHANGED,
  EVENT_LIMIT,
  EVENT_NOT_FOUND,
  EVENTS_PER_CAMPAIGN,
  MoveDateIntent,
  NOT_SET_UP,
  SaveCalendarIntent,
  type SaveCalendarResult,
  SaveEventIntent,
  type SaveEventResult,
  sameEvent,
  YEARS_ONLY,
} from "@shared/calendar/schemas";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import {
  CalendarEventDeleted,
  CalendarEventSaved,
  CalendarMoved,
  CalendarSaved,
} from "@shared/events/calendar";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { calendar, calendarEvent } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { assertFeatureOn } from "../campaign-management/features";
import { gameLog } from "../dice-roll-log";
import { campaignOf } from "../scenes-map/rows";
import { eventCount, getCalendar, getEvent, listEvents } from "./rows";

/** The actor's campaign, its feature checked first (CAL §10: role, then feature). */
function enter(env: CommandEnv): string {
  assertFeatureOn(env, CALENDAR_FEATURE);
  return campaignOf(env.actor);
}

function setUp(env: CommandEnv, cid: string): CalendarRecord {
  const c = getCalendar(env.tx, cid);
  if (!c) throw conflict(NOT_SET_UP);
  return c;
}

/** FR-CAL-14: kept months by their ID, new ones with a new ID. */
function monthsOf(
  env: CommandEnv,
  input: z.output<typeof SaveCalendarIntent>["months"],
  before: CalendarRecord | null,
): CalendarMonth[] {
  const known = new Set(before?.months.map((m) => m.id));
  return input.map((m) => {
    if (m.id !== undefined && !known.has(m.id)) throw invalid("Unknown month");
    return { id: m.id ?? env.ctx.ids.next(), name: m.name, days: m.days };
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * FR-CAL-14, -16: the first save makes the calendar; a later one keeps every date by `remap`'s table
 * and answers what moved, to the DM alone. No log line (OQ-CAL-06). Nothing changed → ack.
 */
export const saveCalendar = defineCommand({
  name: CAL_INTENTS.save,
  input: SaveCalendarIntent,
  execute(input, env): SaveCalendarResult {
    const cid = enter(env);
    const before = getCalendar(env.tx, cid);
    if ((before?.rev ?? null) !== input.rev) throw conflict(CALENDAR_FORM_CHANGED);
    const months = monthsOf(env, input.months, before);
    const { weekdays, suffix } = input;
    const { day, weekday } = input.weekdayOf;
    if (!inYears(before?.months ?? months, day)) throw invalid(YEARS_ONLY);

    if (!before) {
      const today = input.today as number;
      if (!inYears(months, today)) throw invalid(YEARS_ONLY);
      const weekOffset = weekOffsetFor(weekdays, day, weekday);
      const after = { id: cid, rev: 1, months, weekdays, suffix, weekOffset, today };
      env.tx.insert(calendar).values(after).run();
      emitSaved(env, cid, null, after, []);
      return { moved: [] };
    }

    // The weekday is that of `day` in the stored months, wherever it lands in the new ones.
    const pinned = remap(before.months, months, day).day;
    const fields = {
      months,
      weekdays,
      suffix,
      weekOffset: weekOffsetFor(weekdays, pinned, weekday),
    };
    const { months: m, weekdays: w, suffix: s, weekOffset } = before;
    if (same(fields, { months: m, weekdays: w, suffix: s, weekOffset })) return { moved: [] };

    const events = listEvents(env.tx, cid);
    const after = {
      ...before,
      ...fields,
      rev: before.rev + 1,
      today: remap(before.months, months, before.today).day,
    };
    env.tx.update(calendar).set(after).where(eq(calendar.id, cid)).run();
    const changes = events.flatMap((e): RecordChange[] => {
      const next = remap(before.months, months, e.day).day;
      if (next === e.day) return [];
      env.tx.update(calendarEvent).set({ day: next }).where(eq(calendarEvent.id, e.id)).run();
      return [{ type: CALENDAR_EVENT_TYPE, id: e.id, before: e, after: { ...e, day: next } }];
    });
    emitSaved(env, cid, before, after, changes);
    return movedDates(before.months, months, before.today, events);
  },
});

function emitSaved(
  env: CommandEnv,
  cid: string,
  before: CalendarRecord | null,
  after: CalendarRecord,
  events: RecordChange[],
) {
  env.emit({
    type: CalendarSaved.type,
    campaignId: cid,
    payload: { rev: after.rev, eventIds: events.map((c) => c.id) },
    changes: [{ type: CALENDAR_TYPE, id: cid, before, after }, ...events],
  });
}

/** FR-CAL-07: the date and its public log line in one transaction. The same day → ack, no write. */
export const moveDate = defineCommand({
  name: CAL_INTENTS.move,
  input: MoveDateIntent,
  execute(input, env): Record<string, never> {
    const cid = enter(env);
    const before = setUp(env, cid);
    if ("rev" in input && input.rev !== before.rev) throw conflict(CALENDAR_CHANGED);
    const today = "by" in input ? before.today + input.by : input.to;
    if (!inYears(before.months, today)) throw invalid(YEARS_ONLY);
    if (today === before.today) return {};
    env.tx.update(calendar).set({ today }).where(eq(calendar.id, cid)).run();
    const { payload, dmPayload } = moveLine(before, listEvents(env.tx, cid), before.today, today);
    const line = gameLog.append(env, {
      kind: LOG_KIND_CAL_MOVE,
      category: "other",
      actorName: "DM",
      payload,
      dmPayload,
      rollIds: [],
      public: true, // FR-CAL-08: whatever "Rolls players see" says
    });
    env.emit({
      type: CalendarMoved.type,
      campaignId: cid,
      payload: { from: before.today, to: today, entryId: line.id },
      changes: [{ type: CALENDAR_TYPE, id: cid, before, after: { ...before, today } }, line],
    });
    return {};
  },
});

/**
 * FR-CAL-11: a new event, or the full replacement of the one the form was opened on (`was`). The
 * same values → ack, no write.
 */
export const saveEvent = defineCommand({
  name: CAL_INTENTS.saveEvent,
  input: SaveEventIntent,
  execute({ id, was, rev, ...fields }, env): SaveEventResult {
    const cid = enter(env);
    const cal = setUp(env, cid);
    const before = id === undefined ? null : getEvent(env.tx, cid, id);
    if (id !== undefined && !before) throw notFound(EVENT_NOT_FOUND);
    if (rev !== cal.rev) throw conflict(CALENDAR_CHANGED);
    if (!inYears(cal.months, fields.day)) throw invalid(YEARS_ONLY);
    if (!before && eventCount(env.tx, cid) >= EVENTS_PER_CAMPAIGN) throw conflict(EVENT_LIMIT);
    const after = { id: before?.id ?? env.ctx.ids.next(), campaignId: cid, ...fields };
    if (before && sameEvent(before, after)) return { eventId: before.id };
    if (before && was && !sameEvent(before, was)) throw conflict(EVENT_CHANGED);
    if (before)
      env.tx.update(calendarEvent).set(fields).where(eq(calendarEvent.id, before.id)).run();
    else env.tx.insert(calendarEvent).values(after).run();
    env.emit({
      type: CalendarEventSaved.type,
      campaignId: cid,
      payload: { eventId: after.id, created: before === null },
      changes: [{ type: CALENDAR_EVENT_TYPE, id: after.id, before, after }],
      quietWhenUnchanged: true,
    });
    return { eventId: after.id };
  },
});

export const deleteEvent = defineCommand({
  name: CAL_INTENTS.deleteEvent,
  input: DeleteEventIntent,
  execute({ id }, env): Record<string, never> {
    const cid = enter(env);
    const before = getEvent(env.tx, cid, id);
    if (!before) throw notFound(EVENT_NOT_FOUND);
    env.tx.delete(calendarEvent).where(eq(calendarEvent.id, id)).run();
    env.emit({
      type: CalendarEventDeleted.type,
      campaignId: cid,
      payload: { eventId: id },
      changes: [{ type: CALENDAR_EVENT_TYPE, id, before, after: null }],
      quietWhenUnchanged: true,
    });
    return {};
  },
});
