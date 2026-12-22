// Domain events of the in-game calendar (CAL §9). All logged, none undoable (the DM moves the date
// back). Clients get only the filtered record changes, never these payloads.
import { z } from "zod";
import { defineEvent } from "./types";

const Id = z.string().min(1).max(64);

/** `cal.save` (FR-CAL-14, -16): changes = `calendar` + each `calendar-event` whose day changed. */
export const CalendarSaved = defineEvent({
  type: "CalendarSaved",
  payload: z.strictObject({ rev: z.int(), eventIds: z.array(Id) }),
  logged: true,
  undoable: false,
});

/** `cal.move` (FR-CAL-07): changes = `calendar` + its `game-log-entry`. */
export const CalendarMoved = defineEvent({
  type: "CalendarMoved",
  payload: z.strictObject({ from: z.int(), to: z.int(), entryId: Id }),
  logged: true,
  undoable: false,
});

/** `cal.saveEvent` (FR-CAL-11): changes = the `calendar-event`. */
export const CalendarEventSaved = defineEvent({
  type: "CalendarEventSaved",
  payload: z.strictObject({ eventId: Id, created: z.boolean() }),
  logged: true,
  undoable: false,
});

/** `cal.deleteEvent`: changes = `calendar-event` → null. */
export const CalendarEventDeleted = defineEvent({
  type: "CalendarEventDeleted",
  payload: z.strictObject({ eventId: Id }),
  logged: true,
  undoable: false,
});
