import { saveEvent } from "@server/features/calendar/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { CAL_FAIR, CAL_FOUNDING, CAL_SECRET, CAL_SECRET_TEXT, earlyWinter } from "./cal";

/** CAL §13: a shared event on the 16th, a DM-only one on the 15th, a yearly shared one on the 30th. */
export default defineFixture({
  key: "cal-events",
  kind: "setup",
  requires: ["cal-set-up"],
  ownerSpec: "calendar",
  steps: [
    step(saveEvent, {
      rev: 1,
      day: earlyWinter(16),
      title: CAL_FAIR,
      text: "On the green, from noon.",
      yearly: false,
      dmOnly: false,
    }),
    step(saveEvent, {
      rev: 1,
      day: earlyWinter(15),
      title: CAL_SECRET,
      text: CAL_SECRET_TEXT,
      yearly: false,
      dmOnly: true,
    }),
    step(saveEvent, {
      rev: 1,
      day: earlyWinter(30, 1480),
      title: CAL_FOUNDING,
      text: "",
      yearly: true,
      dmOnly: false,
    }),
  ],
});
