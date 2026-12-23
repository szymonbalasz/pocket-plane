// FR-SESS-20 in the Game log, pure: which lines get a divider above them. A session's play heads with
// its name and date; lines in no session head with the date of the first of them on the page, again
// after each gap that starts a new stretch.
import { dayOf, dayText } from "@shared/session-timeline/days";
import type { SessionView } from "@shared/sessions/schemas";
import { SESSION_GAP_MS } from "@shared/stats/schemas";
import { labelOf, type SessionLabel } from "../sessions/labels";

/** `sessionId` null = a stretch in no session: its text is the date alone. */
export type LogDivider = SessionLabel;

/** Line ID → the divider above it. `entries` oldest first. */
export function logDividers(
  entries: readonly { id: string; n: number; at: string }[],
  ofLine: (n: number) => SessionView | null,
  thisYear: number,
): Map<string, LogDivider> {
  const out = new Map<string, LogDivider>();
  let above: { session: string | null; at: number } | null = null;
  for (const e of entries) {
    const s = ofLine(e.n);
    const at = Date.parse(e.at);
    const id = s?.id ?? null;
    if (
      above === null ||
      above.session !== id ||
      (id === null && at - above.at >= SESSION_GAP_MS)
    ) {
      const day = dayOf(e.at);
      const text = dayText(day, thisYear);
      out.set(
        e.id,
        s ? labelOf(s, thisYear) : { key: `none-${e.id}`, text, date: null, day, sessionId: null },
      );
    }
    above = { session: id, at };
  }
  return out;
}
