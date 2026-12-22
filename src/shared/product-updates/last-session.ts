// The last session product updates count from (FR-UPD-09). Pure, for the server: a table session is
// session-timeline's (FR-TLINE-01), so both features always mean the same evenings.
import type { TableSession } from "@shared/session-timeline/table-sessions";
import { SESSION_GAP_MS } from "@shared/stats/schemas";
import type { LastSession } from "./schemas";

/** The newest table session of at least an hour whose last line players see is 6 h old. */
export function lastSessionOf(tables: readonly TableSession[], now: number): LastSession | null {
  const hit = tables.findLast((t) => t.hour && now - Date.parse(t.to) >= SESSION_GAP_MS);
  return hit ? { day: hit.day, from: hit.from, to: hit.to } : null;
}
