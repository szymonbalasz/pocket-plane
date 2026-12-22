// Test support for the calendar: party-loot's seed (two players, a second campaign) with the
// feature on and helpers for the four commands.
import {
  CAL_INTENTS,
  CALENDAR_EVENT_TYPE,
  CALENDAR_TYPE,
  type CalendarEventRecord,
  type CalendarRecord,
  type SaveCalendarResult,
  type SaveEventIntent,
} from "@shared/calendar/schemas";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { asc, eq } from "drizzle-orm";
import { gameLogEntry } from "../../db/schema";
import type { Actor } from "../../events/types";
import type { Viewer } from "../../ws/records";
import { setFeature } from "../campaign-management/features";
import { seedLoot } from "../party-loot/testing";
import { getCalendar, listEvents } from "./rows";

/** Dawn 10 days, Feast 1, Dusk 20: a year of 31 days; three weekdays. */
export const SMALL_MONTHS = [
  { name: "Dawn", days: 10 },
  { name: "Feast", days: 1 },
  { name: "Dusk", days: 20 },
];
export const SMALL_WEEK = ["One", "Two", "Three"];
/** 5 Dawn of year 10. */
export const SMALL_TODAY = 314;

export function calendarSetup(o: { on?: boolean; setUp?: boolean } = {}) {
  const t = seedLoot();
  const run = <R>(name: string, input: unknown, actor: Actor = t.dm) =>
    t.s.commands.run(name, input, { actor }) as R;
  const sw = (on: boolean, actor: Actor = t.dm) =>
    run(setFeature.name, { feature: CALENDAR_FEATURE, on }, actor);
  const cal = (cid = t.campaignId) => getCalendar(t.s.db, cid) as CalendarRecord;
  const events = (cid = t.campaignId) => listEvents(t.s.db, cid);
  const save = (input: Record<string, unknown>, actor?: Actor) =>
    run<SaveCalendarResult>(CAL_INTENTS.save, input, actor);
  const first = (over: Record<string, unknown> = {}, actor?: Actor) =>
    save(
      {
        rev: null,
        months: SMALL_MONTHS,
        weekdays: SMALL_WEEK,
        weekdayOf: { day: SMALL_TODAY, weekday: 0 },
        suffix: "",
        today: SMALL_TODAY,
        ...over,
      },
      actor,
    );
  /** The stored calendar as `cal.save` takes it, changed. */
  const edit = (over: Record<string, unknown>) => {
    const { rev, months, weekdays, suffix, weekOffset, today } = cal();
    const weekday = (((today + weekOffset) % weekdays.length) + weekdays.length) % weekdays.length;
    return save({ rev, months, weekdays, suffix, weekdayOf: { day: today, weekday }, ...over });
  };
  const move = (input: Record<string, unknown>, actor?: Actor) =>
    run(CAL_INTENTS.move, input, actor);
  /** An event as an edit finds it now (`cal.saveEvent`'s `was`). */
  const was = (id: string) => {
    const e = events().find((x) => x.id === id);
    if (!e) return { day: 0, title: "?", text: "", yearly: false, dmOnly: true };
    const { id: _id, campaignId: _c, ...fields } = e;
    return fields;
  };
  const event = (over: Partial<SaveEventIntent> = {}, actor?: Actor) =>
    run<{ eventId: string }>(
      CAL_INTENTS.saveEvent,
      {
        rev: 1,
        day: SMALL_TODAY + 1,
        title: "Fair",
        text: "",
        yearly: false,
        dmOnly: true,
        ...(over.id === undefined ? {} : { was: was(over.id) }),
        ...over,
      },
      actor,
    ).eventId;
  const remove = (id: string, actor?: Actor) => run(CAL_INTENTS.deleteEvent, { id }, actor);
  const lines = () =>
    t.s.db
      .select()
      .from(gameLogEntry)
      .where(eq(gameLogEntry.kind, "cal.move"))
      .orderBy(asc(gameLogEntry.n))
      .all();
  /** What a viewer's window loads. */
  const src = { db: t.s.db, presence: { list: () => [] } };
  const load = (v: Viewer) => ({
    calendar: (t.s.records.load(src, v, CALENDAR_TYPE)[CALENDAR_TYPE] ?? []) as CalendarRecord[],
    events: (t.s.records.load(src, v, CALENDAR_EVENT_TYPE)[CALENDAR_EVENT_TYPE] ??
      []) as CalendarEventRecord[],
  });
  if (o.on !== false) sw(true);
  if (o.on !== false && o.setUp !== false) first();
  t.events.length = 0;
  return {
    ...t,
    sw,
    cal,
    calEvents: events,
    was,
    save,
    first,
    edit,
    move,
    event,
    remove,
    lines,
    load,
  };
}

export type CalendarSetup = ReturnType<typeof calendarSetup>;
