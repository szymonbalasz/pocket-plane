// In-game calendar (CAL, protocol §222): record types `calendar` and `calendar-event`, four DM
// intents, log kind `cal.move`. The whole feature sits behind the campaign switch `calendar`.
import type { Feature } from "../../services";
import { deleteEvent, moveDate, saveCalendar, saveEvent } from "./commands";
import { calendarEventType, calendarType } from "./records";

export const calendar: Feature = {
  name: "calendar",
  register(r) {
    r.recordType(calendarType);
    r.recordType(calendarEventType);
    r.command(saveCalendar, { intent: true });
    r.command(moveDate, { intent: true });
    r.command(saveEvent, { intent: true });
    r.command(deleteEvent, { intent: true });
  },
};
