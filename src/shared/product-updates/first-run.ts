// When an update counts as first run (product-updates FR-UPD-06, -07). Pure.
import { dayOf } from "../session-timeline/days";
import { updateDate } from "./schemas";

/** 06:00 the morning after `day` (`YYYY-MM-DD`), local time of where this runs, in ms. */
export function morningAfter(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d + 1, 6).getTime();
}

/**
 * The first-run time of an update met for the first time at `now` (ms). `firstStart` = this server
 * never ran the feature before: the updates it finds count from the morning after their own day,
 * so one from the day of the last session is still new, also after a game past midnight
 * (OQ-UPD-03), but never from the future.
 */
export function firstRunOf(id: string, now: number, firstStart: boolean): string {
  const at = firstStart ? Math.min(morningAfter(updateDate(id)), now) : now;
  return new Date(at).toISOString();
}

/**
 * The day a row shows for its first run: the update's own date up to 06:00 the next morning, so a
 * backdated one doesn't read a day late; else the local day it first ran.
 */
export function firstRunDayOf(id: string, firstRunAt: string): string {
  const own = updateDate(id);
  const day = dayOf(firstRunAt);
  return day > own && Date.parse(firstRunAt) <= morningAfter(own) ? own : day;
}
