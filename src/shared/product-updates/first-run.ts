// When an update counts as first run (product-updates FR-UPD-06, -07). Pure.
import { updateDate } from "./schemas";

/** The last instant of `day` (`YYYY-MM-DD`) in the local time zone of where this runs, in ms. */
export function endOfDay(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

/**
 * The first-run time of an update met for the first time at `now` (ms). `firstStart` = this server
 * never ran the feature before: the updates it finds count from the end of their own day, so one
 * from the day of the last session is still new (OQ-UPD-03), but never from the future.
 */
export function firstRunOf(id: string, now: number, firstStart: boolean): string {
  const at = firstStart ? Math.min(endOfDay(updateDate(id)), now) : now;
  return new Date(at).toISOString();
}
