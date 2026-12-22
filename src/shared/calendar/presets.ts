// FR-CAL-15: the two presets that fill the set-up form. Neutral on purpose: no published setting's
// calendar ships in the repo (CAL §4).
import type { CalendarMonth } from "./dates";

export interface CalendarPreset {
  key: string;
  label: string;
  months: readonly { name: string; days: number }[];
  weekdays: readonly string[];
}

const SEASONS = ["Spring", "Summer", "Autumn", "Winter"];
const PARTS = ["Early", "Mid", "Late"];

export const PRESETS: readonly CalendarPreset[] = [
  {
    key: "simple",
    label: "Simple",
    months: SEASONS.flatMap((s) => PARTS.map((p) => ({ name: `${p} ${s}`, days: 30 }))),
    weekdays: ["Ploughday", "Millday", "Forgeday", "Roadday", "Bellday", "Lampday", "Hearthday"],
  },
  {
    key: "ours",
    label: "Like ours",
    months: [
      { name: "January", days: 31 },
      { name: "February", days: 28 },
      { name: "March", days: 31 },
      { name: "April", days: 30 },
      { name: "May", days: 31 },
      { name: "June", days: 30 },
      { name: "July", days: 31 },
      { name: "August", days: 31 },
      { name: "September", days: 30 },
      { name: "October", days: 31 },
      { name: "November", days: 30 },
      { name: "December", days: 31 },
    ],
    weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  },
];

/** A preset over the form's months: the first ones are renamed in place and keep their IDs. */
export function applyPreset<M extends Partial<Pick<CalendarMonth, "id">>>(
  preset: CalendarPreset,
  months: readonly M[],
): { id?: string; name: string; days: number }[] {
  return preset.months.map((m, i) => {
    const id = months[i]?.id;
    return { ...(id === undefined ? {} : { id }), ...m };
  });
}
