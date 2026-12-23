// The last session product updates count from (FR-UPD-09). Pure, for the server: a table session is
// session-timeline's (FR-TLINE-01), so both features always mean the same evenings.
import type { TableSession } from "@shared/session-timeline/table-sessions";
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

/** The newest table session of at least an hour whose last line players see is 6 h old. */
export function lastSessionOf(
  tables: readonly TableSession[],
  now: number,
): Pick<TableSession, "day" | "from" | "to"> | null {
  const hit = tables.findLast((t) => t.hour && now - Date.parse(t.to) >= SESSION_GAP_MS);
  return hit ? { day: hit.day, from: hit.from, to: hit.to } : null;
}
