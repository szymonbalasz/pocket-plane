// FR-TLINE-16, -17: which table session a piece of loot belongs to. One pure rule, without a clock,
// for the server's recap and both clients' Loot, Inventory and Stores labels. Nothing is stored.
import { SESSION_GAP_MS } from "@shared/stats/schemas";

/** Loot up to this long before a session's first line, or after its last, can belong to it. */
export const LOOT_MARGIN_MS = SESSION_GAP_MS;

export interface LootRange<S> {
  session: S;
  /** Included. */
  fromAt: string;
  /** Not included. */
  toAt: string;
}

const iso = (ms: number): string => new Date(ms).toISOString();

/**
 * `tables`: table sessions, oldest first. N after P starts at the later of `P.to + 6 h` and
 * `N.from − 6 h` and ends where the next one starts; the newest ends at `to + 6 h`; the first
 * starts at `from − 6 h`. `olderTo` = where the list was cut, the `to` of the newest session left
 * out: it stands in for the first one's `P.to`, so a cut list gives the same ranges.
 */
export function lootRanges<S extends { from: string; to: string }>(
  tables: readonly S[],
  olderTo?: string | null,
): LootRange<S>[] {
  const starts = tables.map((s, i) => {
    const before = i === 0 ? (olderTo ?? null) : (tables[i - 1] as S).to;
    const early = Date.parse(s.from) - LOOT_MARGIN_MS;
    return before === null ? early : Math.max(Date.parse(before) + LOOT_MARGIN_MS, early);
  });
  return tables.map((session, i) => ({
    session,
    fromAt: iso(starts[i] as number),
    toAt: iso(starts[i + 1] ?? Date.parse(session.to) + LOOT_MARGIN_MS),
  }));
}

/** Where loot belongs: a session, or one of the three texts that aren't links. */
export type LootPlace<S> =
  | { kind: "session"; session: S }
  /** 6 h or more after the newest session, nothing played since. */
  | { kind: "since" }
  /** Before the first session, or no session yet. */
  | { kind: "before" }
  /** Before the oldest session of a list that was cut. */
  | { kind: "earlier" };

/** The place of loot given `at`; `ranges` from `lootRanges`, `cut` = the list had an `olderTo`. */
export function lootPlace<S>(
  ranges: readonly LootRange<S>[],
  at: string,
  cut: boolean,
): LootPlace<S> {
  const ms = Date.parse(at);
  const first = ranges[0];
  if (!first) return { kind: "before" };
  if (ms < Date.parse(first.fromAt)) return { kind: cut ? "earlier" : "before" };
  // Ranges touch or leave no gap inside the list, so the last one starting by `at` holds it.
  for (let i = ranges.length - 1; i >= 0; i--) {
    const r = ranges[i] as LootRange<S>;
    if (ms < Date.parse(r.fromAt)) continue;
    return ms < Date.parse(r.toAt) ? { kind: "session", session: r.session } : { kind: "since" };
  }
  return { kind: "before" };
}
