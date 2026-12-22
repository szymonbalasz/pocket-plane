// CAL §13 names and dates, shared by the units, the tests and the e2e spec: preset Simple, today
// 14 Early Winter 1492 (a Millday).
import { dayOfDate } from "@shared/calendar/dates";
import { type CalendarPreset, PRESETS } from "@shared/calendar/presets";

export const CAL_PRESET = PRESETS.find((p) => p.key === "simple") as CalendarPreset;

/** A day of Early Winter as a day number. */
export const earlyWinter = (day: number, year = 1492): number =>
  dayOfDate(CAL_PRESET.months, { year, month: 9, day });

export const CAL_TODAY = earlyWinter(14);
export const CAL_WEEKDAY = 1;

export const CAL_FAIR = "Harvest fair";
/** DM only: no player may ever receive this text. */
export const CAL_SECRET = "CAL-SECRET cult strikes";
export const CAL_SECRET_TEXT = "CAL-SECRET at the old mill";
export const CAL_FOUNDING = "Founding day";
