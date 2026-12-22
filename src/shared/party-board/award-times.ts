// FR-TLINE-22: a `party_item` row's `awardedAt`, the times its units were awarded: newest first, each
// once, at most the newest 10 and never more than its quantity. Pure list rules for the server's
// writers, plus `knownTimes` / `awardTimes`, the one reading of a row without the list (null / absent):
// what players can't see isn't awarded yet; a row they see is from before the column.
import { AWARD_TIMES_MAX, type PartyItemRecord } from "./schemas";

/** The newest of `times`, each once, that `qty` units can carry. */
export function keepNewest(times: readonly string[], qty: number): string[] {
  // `toISOString` strings: text order is time order.
  const sorted = [...new Set(times)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  return sorted.slice(0, Math.min(AWARD_TIMES_MAX, qty));
}

/**
 * Units with `times` join a row that has `own`; `qty` = the row's quantity after it. Null = not
 * awarded yet: it adds nothing to a side that has a list, and two of them stay null.
 */
export function joinTimes(
  own: readonly string[] | null,
  times: readonly string[] | null,
  qty: number,
): string[] | null {
  return own === null && times === null
    ? null
    : keepNewest([...(own ?? []), ...(times ?? [])], qty);
}

type Row = Pick<
  PartyItemRecord,
  "awardedAt" | "strongholdId" | "storesHidden" | "dmOnly" | "createdAt"
>;

/**
 * A row's times, null = not awarded yet: in a DM-only Stores, or a DM-only item, that no player
 * ever had. A row players see without a list is from before the column: the party's reads as its
 * creation date, a Stores row as none (its creation may be when the DM stashed it).
 */
export function knownTimes(row: Row): readonly string[] | null {
  if (row.awardedAt) return row.awardedAt;
  if (row.strongholdId === undefined) return [row.createdAt];
  return row.storesHidden || row.dmOnly ? null : [];
}

/** The times a row's label reads; not awarded yet → none. */
export const awardTimes = (row: Row): readonly string[] => knownTimes(row) ?? [];
