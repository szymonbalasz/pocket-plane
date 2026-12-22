import { saveCalendar } from "@server/features/calendar/commands";
import { setFeature } from "@server/features/campaign-management/features";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { CAL_PRESET, CAL_TODAY, CAL_WEEKDAY } from "./cal";

/** CAL §13: the calendar switched on and set up (preset Simple, 14 Early Winter 1492). */
export default defineFixture({
  key: "cal-set-up",
  kind: "setup",
  requires: ["campaign"],
  ownerSpec: "calendar",
  steps: [
    step(setFeature, { feature: CALENDAR_FEATURE, on: true }),
    step(saveCalendar, {
      rev: null,
      months: [...CAL_PRESET.months],
      weekdays: [...CAL_PRESET.weekdays],
      weekdayOf: { day: CAL_TODAY, weekday: CAL_WEEKDAY },
      suffix: "",
      today: CAL_TODAY,
    }),
  ],
});
