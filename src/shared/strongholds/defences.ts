// What defends a stronghold (HREP §6.7): the DM's own list (name, how many, stats as text), each
// optionally better while a room is built. No catalogue: the app knows no weapon (FR-HOLD-40).
import { z } from "zod";
import { cleanLine } from "../reminders/text";
import type { FacilityState } from "./schemas";

/** FR-HREP-48 bounds. */
export const DEFENCES_MAX = 8;
export const DEFENCE_NAME_MAX = 60;
export const DEFENCE_STATS_MAX = 160;
export const DEFENCE_NOTES_MAX = 160;
export const DEFENCE_COUNT_MAX = 999;

const COUNT = `A whole number, 1 to ${DEFENCE_COUNT_MAX}`;
const Id = z.string().min(1).max(64);

export const DefenceInput = z.strictObject({
  id: Id.optional(),
  name: cleanLine(1, DEFENCE_NAME_MAX, "Name"),
  count: z.int(COUNT).min(1, COUNT).max(DEFENCE_COUNT_MAX, COUNT).default(1),
  stats: cleanLine(0, DEFENCE_STATS_MAX, "Stats").default(""),
  notes: cleanLine(0, DEFENCE_NOTES_MAX, "Notes").default(""),
  /** The stats while this room is built. */
  better: z
    .strictObject({ facilityId: Id, stats: cleanLine(1, DEFENCE_STATS_MAX, "Better stats") })
    .nullable()
    .default(null),
  dmOnly: z.boolean().default(false),
});
export type DefenceInput = z.output<typeof DefenceInput>;

const fields = {
  id: z.string(),
  name: z.string(),
  count: z.int(),
  stats: z.string(),
  notes: z.string(),
  better: z.strictObject({ facilityId: z.string(), stats: z.string() }).nullable(),
};
/** `betterHidden` = the improving room is DM only: a copy the server rewrites with every flip. */
export const Defence = z.strictObject({
  ...fields,
  dmOnly: z.boolean(),
  betterHidden: z.boolean(),
});
export type Defence = z.infer<typeof Defence>;
export const PlayerDefence = z.strictObject(fields);
export type PlayerDefence = z.infer<typeof PlayerDefence>;
export type DefenceView = Defence | PlayerDefence;

/** A player's list: no DM-only row, no improvement by a room they can't see, no flags. */
export const redactDefences = (rows: readonly Defence[]): PlayerDefence[] =>
  rows
    .filter((d) => !d.dmOnly)
    .map(({ dmOnly: _d, betterHidden, ...d }) => (betterHidden ? { ...d, better: null } : d));

/** What counts now, and the room behind it: `by` built = in force, else what it would bring. */
export function defenceStats(
  d: DefenceView,
  rooms: readonly { id: string; name: string; state: FacilityState }[],
): { stats: string; improvedBy: string | null; would: { room: string; stats: string } | null } {
  const room = d.better && rooms.find((r) => r.id === d.better?.facilityId);
  if (!d.better || !room || room.state === "replaced")
    return { stats: d.stats, improvedBy: null, would: null };
  return room.state === "built"
    ? { stats: d.better.stats, improvedBy: room.name, would: null }
    : { stats: d.stats, improvedBy: null, would: { room: room.name, stats: d.better.stats } };
}
