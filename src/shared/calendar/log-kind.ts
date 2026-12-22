// Log-entry kind `cal.move` (FR-CAL-08, -09): one public line per date change. The payload holds the
// finished texts, so later changes to the months never rewrite an old line. The DM's line adds the
// DM-only events reached, from `dmPayload`; a copy of the line leaves them out. Not play
// (FR-CAL-10): no session starts, grows or is bridged by it.
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { defineLogKind, type LineSegment } from "@shared/dice-roll-log/kind-types";
import { z } from "zod";
import {
  type CalendarShape,
  countText,
  dateOfDay,
  dateText,
  eventsReached,
  monthDayText,
  yearLength,
} from "./dates";

export const LOG_KIND_CAL_MOVE = "cal.move";

/** FR-CAL-09: names at most this many events, then "+2 more"; the DM-only ones count apart. */
export const NAMED_MAX = 5;

const Names = {
  /** "Harvest fair", "Lantern feast (12 Deepfrost)". */
  events: z.array(z.string().max(160)).max(NAMED_MAX),
  more: z.int().min(0),
};

export const CalMovePayload = z.strictObject({ text: z.string().max(200), ...Names });
export type CalMovePayload = z.infer<typeof CalMovePayload>;

/** DM only: the DM-only events the move reached. */
export const CalMoveDmPayload = z.strictObject(Names);
export type CalMoveDmPayload = z.infer<typeof CalMoveDmPayload>;

/** FR-CAL-08: "3 days pass. It is 14 Deepfrost 1492." */
export function moveText(c: CalendarShape, from: number, to: number): string {
  const n = Math.abs(to - from);
  const days = n === 1 ? "a day" : `${countText(n)} days`;
  const what =
    to < from ? `The date goes back ${days}.` : n === 1 ? "A day passes." : `${days} pass.`;
  return `${what} It is ${dateText(c, to)}.`;
}

/**
 * The names of one audience's events: the new day's own first (a long jump never hides them in
 * "+2 more"), then the others by date, each with it, another year's in full.
 */
function namesReached(
  c: CalendarShape,
  events: readonly { id: string; title: string; day: number; yearly: boolean }[],
  from: number,
  to: number,
): CalMoveDmPayload {
  const byDate = eventsReached(events, from, to, yearLength(c.months));
  const reached = [...byDate.filter((e) => e.day === to), ...byDate.filter((e) => e.day !== to)];
  const year = (day: number) => dateOfDay(c.months, day).year;
  const when = (day: number) => (year(day) === year(to) ? monthDayText(c, day) : dateText(c, day));
  return {
    events: reached
      .slice(0, NAMED_MAX)
      .map((e) => (e.day === to ? e.title : `${e.title} (${when(e.day)})`)),
    more: Math.max(0, reached.length - NAMED_MAX),
  };
}

/**
 * The line of a move, its public part from the shared events alone: a move that reaches only a
 * DM-only event reads to players like one that reaches nothing (no count, no flag).
 */
export function moveLine(
  c: CalendarShape,
  events: readonly { id: string; title: string; day: number; yearly: boolean; dmOnly: boolean }[],
  from: number,
  to: number,
): { payload: CalMovePayload; dmPayload: CalMoveDmPayload | null } {
  const of = (dmOnly: boolean) =>
    namesReached(
      c,
      events.filter((e) => e.dmOnly === dmOnly),
      from,
      to,
    );
  const hidden = of(true);
  return {
    payload: { text: moveText(c, from, to), ...of(false) },
    dmPayload: hidden.events.length > 0 ? hidden : null,
  };
}

const list = (n: CalMoveDmPayload): string =>
  `${n.events.join(", ")}${n.more > 0 ? `, +${n.more} more` : ""}.`;

export const calMoveKind = defineLogKind<CalMovePayload, CalMoveDmPayload>({
  kind: LOG_KIND_CAL_MOVE,
  feature: CALENDAR_FEATURE,
  offSession: true,
  copyPublic: true,
  wraps: true,
  payload: CalMovePayload,
  dmPayload: CalMoveDmPayload,
  formatLine({ payload: p, dmPayload }) {
    const out: LineSegment[] = [{ text: p.text }];
    if (p.events.length > 0) out.push({ text: ` ${list(p)}` });
    if (dmPayload && dmPayload.events.length > 0)
      out.push({ text: ` DM only: ${list(dmPayload)}`, style: "muted" });
    return out;
  },
});
