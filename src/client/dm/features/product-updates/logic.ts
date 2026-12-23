// What's new tab logic (FR-UPD-10–13), pure: the range's rows and the ticks. Page memory only: a
// closed Settings window forgets both.
import { rowsInRange, tickedAtFirst, type UpdateRange } from "@shared/product-updates/ranges";
import { SHOW_MAX, type UpdateRow, type UpdatesResponse } from "@shared/product-updates/schemas";
import { dayText } from "@shared/session-timeline/days";

export interface NewsState {
  data: UpdatesResponse;
  /** When `data` arrived: "the last 30 days" counts from it. */
  now: number;
  range: UpdateRange;
  ticked: ReadonlySet<string>;
}

export const rowsOf = (s: Pick<NewsState, "data" | "range" | "now">): UpdateRow[] =>
  rowsInRange(s.data.updates, s.range, s.data.lastSession, s.now);

/** A range picked: everything in it ticked again (FR-UPD-13). */
export function withRange(s: NewsState, range: UpdateRange): NewsState {
  const next = { ...s, range };
  return { ...next, ticked: new Set(tickedAtFirst(rowsOf(next))) };
}

/**
 * The list as the server just answered. The first answer ticks everything; a later one (after a
 * reconnect) keeps the DM's ticks for updates still listed (UPD §11) and ticks the ones it didn't
 * list before, while there is room.
 */
export function withData(s: NewsState | null, data: UpdatesResponse, now: number): NewsState {
  if (!s) return withRange({ data, now, range: "session", ticked: new Set() }, "session");
  const before = new Set(s.data.updates.map((u) => u.id));
  const next = { ...s, data, now };
  const rows = rowsOf(next).filter((r) => r.audience === "all");
  const kept = rows.filter((r) => s.ticked.has(r.id)).map((r) => r.id);
  const fresh = rows.filter((r) => !before.has(r.id)).map((r) => r.id);
  return { ...next, ticked: new Set([...kept, ...fresh].slice(0, SHOW_MAX)) };
}

/** One checkbox. Past 20 nothing more can be ticked. */
export function withTick(s: NewsState, id: string, on: boolean): NewsState {
  const ticked = new Set(s.ticked);
  if (!on) ticked.delete(id);
  else if (ticked.size < SHOW_MAX) ticked.add(id);
  return { ...s, ticked };
}

/** "Since Session 38" (FR-SESS-20), or "No session yet" (FR-UPD-10). */
export const sessionChoice = (s: Pick<NewsState, "data">): string =>
  s.data.lastSession ? `Since ${s.data.lastSession.name}` : "No session yet";

/** The tooltip of that choice: the session's date. */
export const sessionTip = (s: Pick<NewsState, "data" | "range" | "now">): string | undefined =>
  s.range === "session" && s.data.lastSession
    ? `${s.data.lastSession.name} · ${dayText(s.data.lastSession.date, new Date(s.now).getFullYear())}`
    : undefined;

export function emptyText(s: Pick<NewsState, "data" | "range">): string {
  if (s.range === "all") return "No updates yet.";
  return s.range === "session" && s.data.lastSession
    ? "Nothing new since last session."
    : "Nothing new in the last 30 days.";
}
