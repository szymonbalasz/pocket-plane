// Stats server memory (ADR-0059 §4): the session boundary cache (FR-STATS-14: append-only, extended
// from the last `n`, warmed at server start; a line that turns public or hidden drops it) and the query gate (FR-STATS-16: ≤ 4 computed answers
// per connection per second; the excess is refused). Never persisted.

import { getLogKind } from "@shared/dice-roll-log/kinds";
import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import { extendSessions, type SessionBounds, sessionOf } from "@shared/stats/rules";
import { QUERIES_PER_SECOND } from "@shared/stats/schemas";
import { and, asc, eq, gt, isNotNull } from "drizzle-orm";
import { conflict } from "../../commands/errors";
import type { Tx } from "../../db/client";
import { gameLogEntry } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { logTimeline } from "../dice-roll-log/stats-read";

type Read = Pick<Tx, "select" | "all">;

/** SESS §12: who played in a derived session, kept with its bounds so no roll scans the log. */
export interface StretchPlayers {
  /** Its first public line by a player (FR-SESS-03); null = none. */
  firstAt: string | null;
  /** The first two players with a public line (FR-SESS-07 needs no more). */
  ids: string[];
}

interface Cached {
  lastN: number;
  sessions: SessionBounds[];
  /** By the session's `fromN`; absent = no public line by a player. */
  players: Map<number, StretchPlayers>;
}

/** The public lines by players after `afterN`, into the sessions that hold them. */
function addPlayers(db: Read, campaignId: string, afterN: number, c: Cached): void {
  const lines = db
    .select({
      n: gameLogEntry.n,
      at: gameLogEntry.at,
      kind: gameLogEntry.kind,
      playerId: gameLogEntry.rollerPlayerId,
    })
    .from(gameLogEntry)
    .where(
      and(
        eq(gameLogEntry.campaignId, campaignId),
        gt(gameLogEntry.n, afterN),
        eq(gameLogEntry.public, true),
        eq(gameLogEntry.rollerRole, "player"),
        isNotNull(gameLogEntry.rollerPlayerId),
      ),
    )
    .orderBy(asc(gameLogEntry.n))
    .all();
  for (const l of lines) {
    // FR-CAL-10: a line that isn't play sits between a session's lines but isn't one of them.
    if (l.playerId === null || getLogKind(l.kind)?.offSession) continue;
    const s = sessionOf(c.sessions, l.n);
    if (!s) continue;
    const had = c.players.get(s.fromN);
    if (!had) c.players.set(s.fromN, { firstAt: l.at, ids: [l.playerId] });
    else if (had.ids.length < 2 && !had.ids.includes(l.playerId)) had.ids.push(l.playerId);
  }
}

/**
 * A stored line became public or stopped being it: hidden or shown (FR-DICE-102), or a damage roll
 * revealed by applying a request (FR-TRAP-09). What was kept from the log is out of date then.
 */
export const publicMoved = (changes: readonly RecordChange[]): boolean =>
  changes.some((c) => {
    if (c.type !== GAME_LOG_ENTRY_TYPE || c.before === null || c.after === null) return false;
    const shown = (x: unknown) => (x as { public: boolean }).public;
    return shown(c.before) !== shown(c.after);
  });

/** FR-STATS-14: per campaign, the derived sessions and the last `n` they cover. */
export class SessionCache {
  private byCampaign = new Map<string, Cached>();

  /** The campaign's sessions, ascending, after reading only the entries past the cached `n`. */
  sessions(db: Read, campaignId: string): SessionBounds[] {
    return this.read(db, campaignId).sessions;
  }

  /** Who played, by the session's `fromN`; a session without a player's public line is absent. */
  players(db: Read, campaignId: string): ReadonlyMap<number, StretchPlayers> {
    return this.read(db, campaignId).players;
  }

  private read(db: Read, campaignId: string): Cached {
    let c = this.byCampaign.get(campaignId);
    if (!c) {
      c = { lastN: 0, sessions: [], players: new Map() };
      this.byCampaign.set(campaignId, c);
    }
    const tail = logTimeline(db, campaignId, c.lastN);
    if (tail.length > 0) {
      extendSessions(c.sessions, tail);
      addPlayers(db, campaignId, c.lastN, c);
      c.lastN = (tail.at(-1) as (typeof tail)[number]).n;
    }
    return c;
  }

  /** FR-DICE-102: a line's `public` changed under the cached spans; the next read starts over. */
  drop(campaignId: string): void {
    this.byCampaign.delete(campaignId);
  }

  /** The cached last `n` (tests: warmed / extended), or null = never read. */
  lastN(campaignId: string): number | null {
    return this.byCampaign.get(campaignId)?.lastN ?? null;
  }
}

/** One window of the rate (ms). */
const WINDOW_MS = 1000;
/** Memoised answers kept (all campaigns, viewer classes and inputs). */
const MEMO_MAX = 256;

/**
 * FR-STATS-16. Answers are memoised per (campaign, viewer class, input) and stamped with the
 * campaign's fact version (bumped by a listener on every commit touching a fact or a name): a
 * fresh memo is free; otherwise an actor computes at most 4 answers a second. An excess query is
 * refused (`conflict`), an out-of-date answer never passed off as the current one: clients keep what
 * they show and ask again once after 1 s.
 * Keyed by actor (role + player): commands see no connection, and one actor's tabs share it.
 */
export class QueryGate {
  private versions = new Map<string, number>();
  private times = new Map<string, number[]>();
  private memo = new Map<string, { version: number; result: unknown }>();
  /** Computations so far (tests). */
  computed = 0;

  bump(campaignId: string): void {
    this.versions.set(campaignId, (this.versions.get(campaignId) ?? 0) + 1);
  }

  answer<T>(o: {
    campaignId: string;
    actorKey: string;
    memoKey: string;
    now: number;
    compute(): T;
    /** False = answer only, never memoise (FR-STATS-46's `pending`). Default true. */
    keep?(result: T): boolean;
  }): T {
    const version = this.versions.get(o.campaignId) ?? 0;
    const key = `${o.campaignId}|${o.memoKey}`;
    const m = this.memo.get(key);
    if (m && m.version === version) return m.result as T;
    const recent = (this.times.get(o.actorKey) ?? []).filter((t) => o.now - t < WINDOW_MS);
    this.times.set(o.actorKey, recent);
    if (recent.length >= QUERIES_PER_SECOND)
      throw conflict("Too many stats queries, try again in a moment");
    recent.push(o.now);
    const result = o.compute();
    this.computed += 1;
    if (o.keep && !o.keep(result)) return result;
    this.memo.delete(key);
    this.memo.set(key, { version, result });
    if (this.memo.size > MEMO_MAX) {
      const oldest = this.memo.keys().next().value;
      if (oldest !== undefined) this.memo.delete(oldest);
    }
    return result;
  }
}
