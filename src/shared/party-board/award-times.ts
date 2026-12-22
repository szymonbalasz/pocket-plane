// FR-TLINE-22: a `party_item` row's `awardedAt`, the times its units were awarded: newest first, each
// once, at most the newest 10 and never more than its quantity. Pure list rules for the server's
// writers, plus `awardTimes`, the one reading of a row from before the column (null / absent).
import { AWARD_TIMES_MAX, type PartyItemRecord } from "./schemas";

/** The newest of `times`, each once, that `qty` units can carry. */
export function keepNewest(times: readonly string[], qty: number): string[] {
  // `toISOString` strings: text order is time order.
  const sorted = [...new Set(times)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  return sorted.slice(0, Math.min(AWARD_TIMES_MAX, qty));
}

/** Units with `times` join a row that has `own`; `qty` = the row's quantity after it. */
export const joinTimes = (
  own: readonly string[],
  times: readonly string[],
  qty: number,
): string[] => keepNewest([...own, ...times], qty);

/**
 * A row's times. From before the column: a party row reads as its creation date; a Stores row as
 * none, since its creation may be when the DM stashed it.
 */
export function awardTimes(
  row: Pick<PartyItemRecord, "awardedAt" | "strongholdId" | "createdAt">,
): readonly string[] {
  return row.awardedAt ?? (row.strongholdId === undefined ? [row.createdAt] : []);
}
