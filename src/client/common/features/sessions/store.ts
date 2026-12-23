// The page's sessions (SESS §8), one hook for the Sessions tab, Loot, Stats, Recap and the Game log.
// Records load once per snapshot and then arrive live; names and places are worked out here, so a
// rename is one small record. For players an upcoming session is simply absent.
import type { LootEntryRecord } from "@shared/party-loot/schemas";
import type { LazyStatus } from "@shared/protocol/lazy";
import { lootAnchors, sessionOfLine, sessionOfTime } from "@shared/sessions/rules";
import { SESSION_TYPE, type SessionView } from "@shared/sessions/schemas";
import { useMemo } from "react";
import { useLazyRecords } from "../../sync/store";

export interface SessionList {
  /** Newest first, upcoming ones (the DM's only) included. */
  sessions: SessionView[];
  byId: ReadonlyMap<string, SessionView>;
  /** The session a loot entry belongs to (moved there, else by date); null = "Earlier". */
  ofLoot(entry: Pick<LootEntryRecord, "createdAt" | "sessionId">): SessionView | null;
  /** The session of an item's award time; null = "Earlier". */
  ofAward(at: string): SessionView | null;
  /** The session a Game log line was played in; null = in no session. */
  ofLine(n: number): SessionView | null;
}

/** Pure part of `useSessions`. */
export function sessionList(rows: readonly SessionView[]): SessionList {
  const sessions = [...rows].sort((a, b) => (a.date < b.date ? 1 : -1));
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const anchors = lootAnchors(sessions);
  // An item's award time is its loot entry's, so a moved entry takes the item's label along.
  const moved = new Map(sessions.flatMap((s) => s.movedLoot.map((at) => [at, s] as const)));
  const byDate = (at: string) => sessionOfTime(anchors, at);
  return {
    sessions,
    byId,
    ofLoot: (e) => (e.sessionId ? byId.get(e.sessionId) : undefined) ?? byDate(e.createdAt),
    ofAward: (at) => moved.get(at) ?? byDate(at),
    ofLine: (n) => sessionOfLine(sessions, n),
  };
}

export interface Sessions extends SessionList {
  /** Not `ready` → show no session names yet. */
  status: LazyStatus;
  retry(): void;
}

export function useSessions(): Sessions {
  const { rows, state, retry } = useLazyRecords<SessionView>(SESSION_TYPE);
  const list = useMemo(() => sessionList(rows), [rows]);
  return { ...list, status: state, retry };
}
