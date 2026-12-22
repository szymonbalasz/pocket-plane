// Record types `calendar` and `calendar-event` (CAL §8, §9): campaign scope, lazy `"all"`
// (ADR-0045), tagged with the `calendar` feature (ADR-0058: off → nobody, the DM included). The
// calendar is the same for everyone; a player gets shared events only, without `dmOnly`.
import {
  CALENDAR_EVENT_TYPE,
  CALENDAR_TYPE,
  CalendarEventRecord,
  CalendarRecord,
  eventVisibility,
  redactEvent,
} from "@shared/calendar/schemas";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { defineRecordType } from "../../ws/records";
import { getCalendar, listEvents } from "./rows";

export const calendarType = defineRecordType<CalendarRecord>({
  type: CALENDAR_TYPE,
  scope: "campaign",
  lazy: "all",
  feature: CALENDAR_FEATURE,
  schema: CalendarRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.id,
  visibility: () => "full",
  snapshot: ({ db }, v) => {
    const c = getCalendar(db, v.campaignId);
    return c ? [c] : [];
  },
});

export const calendarEventType = defineRecordType<CalendarEventRecord>({
  type: CALENDAR_EVENT_TYPE,
  scope: "campaign",
  lazy: "all",
  feature: CALENDAR_FEATURE,
  schema: CalendarEventRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  visibility: eventVisibility,
  redact: redactEvent,
  snapshot: ({ db }, v) => listEvents(db, v.campaignId),
});
