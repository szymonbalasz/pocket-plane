// Calendar rows → records (CAL §8).
import type { CalendarEventRecord, CalendarRecord } from "@shared/calendar/schemas";
import { and, asc, count, eq } from "drizzle-orm";
import type { Db, Tx } from "../../db/client";
import { calendar, calendarEvent } from "../../db/schema";

type Reader = Pick<Db | Tx, "select">;

/** The campaign's calendar, or null: not set up yet. */
export function getCalendar(db: Reader, campaignId: string): CalendarRecord | null {
  return db.select().from(calendar).where(eq(calendar.id, campaignId)).get() ?? null;
}

/** The campaign's events by day, then title (the lazy provider). */
export function listEvents(db: Reader, campaignId: string): CalendarEventRecord[] {
  return db
    .select()
    .from(calendarEvent)
    .where(eq(calendarEvent.campaignId, campaignId))
    .orderBy(asc(calendarEvent.day), asc(calendarEvent.title), asc(calendarEvent.id))
    .all();
}

export function getEvent(db: Reader, campaignId: string, id: string): CalendarEventRecord | null {
  return (
    db
      .select()
      .from(calendarEvent)
      .where(and(eq(calendarEvent.id, id), eq(calendarEvent.campaignId, campaignId)))
      .get() ?? null
  );
}

export function eventCount(db: Reader, campaignId: string): number {
  return (
    db
      .select({ n: count() })
      .from(calendarEvent)
      .where(eq(calendarEvent.campaignId, campaignId))
      .get()?.n ?? 0
  );
}
