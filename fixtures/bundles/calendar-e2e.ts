import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** `calendar` under its own name for `e2e/calendar.e2e.ts` (it moves the date and hides an event). */
export default defineBundle({ name: "calendar-e2e", includes: ["calendar"], fixtures: [] });
