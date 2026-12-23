// A reconnect purges every lazy row and loads it again (FR-SYNC-37). For the DM the last rows stand
// in until then, so an open editor isn't unmounted with its typed text. Never for a player: what
// was hidden from them while they were away must not be shown from old rows.
import { useState } from "react";

/** `rows`, and those of `kept` they lack while a load is under way. */
export function mergeKept<T extends { id: string }>(
  rows: readonly T[],
  kept: readonly T[],
  loading: boolean,
): readonly T[] {
  if (!loading || kept.length === 0) return rows;
  const have = new Set(rows.map((r) => r.id));
  return [...rows, ...kept.filter((r) => !have.has(r.id))];
}

export function useKeptRows<T extends { id: string }>(
  o: { rows: readonly T[]; state: "loading" | "ready" | "error" },
  dm: boolean,
): readonly T[] {
  const [kept, setKept] = useState<readonly T[]>([]);
  // `rows` keeps its identity until a record changes, so this settles in one extra render.
  if (dm && o.state === "ready" && kept !== o.rows) setKept(o.rows);
  return mergeKept(o.rows, kept, dm && o.state === "loading");
}
