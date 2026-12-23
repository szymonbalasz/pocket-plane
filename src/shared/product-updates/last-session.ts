// The session What's new counts from (FR-SESS-20). Pure, for the server.
import { SESSION_GAP_MS } from "@shared/stats/schemas";
import type { LastSession } from "./schemas";

/** A session as What's new reads it: `lastSeenAt` = the last line players saw, null = none. */
export interface SeenSession {
  name: string;
  date: string;
  lastSeenAt: string | null;
}

/** The end of `day` where this runs (the server). */
function endOf(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d + 1).toISOString();
}

/**
 * FR-SESS-20: the newest session dated before today whose last line players saw is at least 6 h old,
 * or that has none. `sessions` come oldest first.
 */
export function sinceSession(
  sessions: readonly SeenSession[],
  today: string,
  now: number,
): LastSession | null {
  const hit = sessions.findLast(
    (s) =>
      s.date < today && (s.lastSeenAt === null || now - Date.parse(s.lastSeenAt) >= SESSION_GAP_MS),
  );
  return hit ? { name: hit.name, date: hit.date, to: hit.lastSeenAt ?? endOf(hit.date) } : null;
}
