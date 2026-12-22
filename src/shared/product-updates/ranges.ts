// What's new's three choices and its copied text (product-updates FR-UPD-10–14). Pure; the DM's
// client reads them.
import { type LastSession, SHOW_MAX, type UpdateRow } from "./schemas";

/** FR-UPD-11: Since last session (default), Last 30 days, All. All go by first run. */
export const UPDATE_RANGES = ["session", "month", "all"] as const;
export type UpdateRange = (typeof UPDATE_RANGES)[number];

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** The rows of a range, order kept. No finished session yet → the last 30 days (FR-UPD-10). */
export function rowsInRange<R extends Pick<UpdateRow, "firstRunAt">>(
  rows: readonly R[],
  range: UpdateRange,
  lastSession: Pick<LastSession, "to"> | null,
  now: number,
): R[] {
  if (range === "all") return [...rows];
  const after = range === "session" && lastSession ? Date.parse(lastSession.to) : now - MONTH_MS;
  return rows.filter((r) => Date.parse(r.firstRunAt) > after);
}

/** FR-UPD-13: the rows ticked at first: everyone's, the newest 20 (rows come newest first). */
export const tickedAtFirst = (rows: readonly Pick<UpdateRow, "id" | "audience">[]): string[] =>
  rows
    .filter((r) => r.audience === "all")
    .slice(0, SHOW_MAX)
    .map((r) => r.id);

/** FR-UPD-14: the text for the group chat. A DM-only update is never in it. */
export const copiedText = (rows: readonly Pick<UpdateRow, "title" | "text" | "audience">[]) =>
  [
    "What's new",
    ...rows.filter((r) => r.audience === "all").map((r) => `• ${r.title}: ${r.text}`),
  ].join("\n");
