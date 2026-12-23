// The read seam for stats and recap (SESS §6.1): a session's play by its ID. Its stretches, plus the
// fights moved in and out by hand. A stats module imports this file, so it imports none of theirs
// but types.

import { stretchesOf } from "@shared/sessions/rules";
import { SESSION_NOT_FOUND } from "@shared/sessions/schemas";
import { type SessionBounds, type StatsRole, visibleSpan } from "@shared/stats/rules";
import { notFound } from "../../commands/errors";
import { buildSessions, dayStretches, movedFights, type Read, type SessionSources } from "./build";

export interface SessionPlay {
  id: string;
  name: string;
  date: string;
  /** Unclipped (`visibleSpan` clips them for a viewer), those the viewer has a line in, oldest first. */
  stretches: SessionBounds[];
  /** Fights the DM moved here: all their facts and rolls count, wherever their lines are. */
  fightsIn: ReadonlySet<string>;
  /** Fights the DM moved to another session: none of theirs count here, though the lines are here. */
  fightsOut: ReadonlySet<string>;
}

export interface PlayReader {
  db: Read;
  campaignId: string;
  role: StatsRole;
  /** The server's date now. */
  today: string;
}

/** Every session's play as the viewer may read it, oldest first, in one pass (stats' labels, Campaign). */
export function plays(src: SessionSources, r: PlayReader): SessionPlay[] {
  const features = src.features(r.campaignId);
  const all = dayStretches(src, r.db, r.campaignId);
  const moved = [...movedFights(r.db, r.campaignId)];
  return buildSessions(src, r.db, r.campaignId, r.today)
    .filter((s) => r.role === "dm" || !s.upcoming)
    .map((s) => ({
      id: s.id,
      name: s.dm.name,
      date: s.dm.date,
      stretches: stretchesOf(all, new Set(s.dm.days.map((d) => d.day)))
        .map((x) => x.bounds)
        .filter((b) => visibleSpan(b, r.role, features) !== null),
      fightsIn: new Set(moved.flatMap(([fight, to]) => (to === s.id ? [fight] : []))),
      fightsOut: new Set(moved.flatMap(([fight, to]) => (to === s.id ? [] : [fight]))),
    }));
}

/**
 * One session's play as the viewer may read it; no `sessionId` = the newest one with play they see,
 * or null. Unknown, or upcoming for a player: the same `not_found`.
 */
export function sessionPlay(
  src: SessionSources,
  r: PlayReader,
  sessionId?: string,
): SessionPlay | null {
  const all = plays(src, r);
  if (sessionId === undefined)
    return all.findLast((s) => s.stretches.length > 0 || s.fightsIn.size > 0) ?? null;
  const hit = all.find((s) => s.id === sessionId);
  if (!hit) throw notFound(SESSION_NOT_FOUND);
  return hit;
}

/** The session whose play holds log line `n`, for old notifications that name a `fromN`; else null. */
export const sessionPlayAt = (src: SessionSources, r: PlayReader, n: number): SessionPlay | null =>
  plays(src, r).find((s) => s.stretches.some((b) => b.fromN <= n && n <= b.toN)) ?? null;
