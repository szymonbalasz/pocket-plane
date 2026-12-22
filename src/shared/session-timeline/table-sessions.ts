// FR-TLINE-01: the table sessions, the one rule for "a session as the players list it". The
// server's session list, loot ranges and Write recap read it, and so does product updates for its
// "last session" (FR-UPD-09): nobody keeps a copy. Pure.
import { type SessionBounds, visibleSpan } from "@shared/stats/rules";
import { dayOf } from "./days";

/** FR-TLINE-06, -12: a session this long gets a row and Write recap. */
export const TABLE_HOUR_MS = 60 * 60 * 1000;

export interface TableSession {
  /** The derived session's key, the same for every viewer (FR-STATS-13). */
  fromN: number;
  /** The server's local date of `from`. */
  day: string;
  /** Its first and last line players see. */
  from: string;
  to: string;
  /** It lasted at least an hour. */
  hour: boolean;
}

export const lastedAnHour = (s: { from: string; to: string }): boolean =>
  Date.parse(s.to) - Date.parse(s.from) >= TABLE_HOUR_MS;

/**
 * The derived sessions (ascending) that hold a line players see with these features on, in the same
 * order, with the times players see. A session of DM-only lines is left out.
 */
export function tableSessions(
  sessions: readonly SessionBounds[],
  features: readonly string[],
): TableSession[] {
  return sessions.flatMap((s) => {
    const span = visibleSpan(s, "player", features);
    if (!span) return [];
    const { from, to } = span;
    return [{ fromN: s.fromN, day: dayOf(from), from, to, hour: lastedAnHour(span) }];
  });
}
