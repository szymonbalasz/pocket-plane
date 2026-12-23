// `session` records (SESS §8), worked out from the rows, the campaign's stretches and what the DM
// moved by hand. The only clock is `today`, handed in, so `upcoming` is fixed when a record is built
// (SESS §9 Visibility). Both views come from one pass, so they can't disagree.

import { getLogKind } from "@shared/dice-roll-log/kinds";
import { lootEntryVisibility } from "@shared/party-loot/visibility";
import { dayOf } from "@shared/session-timeline/days";
import { isUpcoming, playDay, type SessionDay, stretchesOf } from "@shared/sessions/rules";
import { type LooseDay, SESSION_TYPE, type SessionRecord } from "@shared/sessions/schemas";
import { type SessionBounds, visibleSpan } from "@shared/stats/rules";
import { and, asc, eq, gte, isNotNull } from "drizzle-orm";
import type { Tx } from "../../db/client";
import { encounter, gameLogEntry, lootEntry, session, sessionDay } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { entryVisible } from "../dice-roll-log/stats-read";
import { toEntryRecord } from "../party-loot/rows";
import type { StretchPlayers } from "../stats/cache";

export type Read = Pick<Tx, "select" | "all">;
export type SessionRow = typeof session.$inferSelect;

/** What sessions read from other features (stats' boundary cache, the campaign's switches). */
export interface SessionSources {
  stretches(db: Read, campaignId: string): readonly SessionBounds[];
  players(db: Read, campaignId: string): ReadonlyMap<number, StretchPlayers>;
  features(campaignId: string): readonly string[];
}

/** A stretch with its play day (FR-SESS-03). */
export interface DayStretch {
  bounds: SessionBounds;
  day: string;
  /** It has a public line by a player. */
  byPlayer: boolean;
  /** It has a public line at all. */
  public: boolean;
}

/** When `day` begins where the server runs. */
export function startOfDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  // biome-ignore lint/style/noRestrictedGlobals: a stored date's own midnight, not a clock read.
  return new Date(y, m - 1, d).toISOString();
}

/** A stretch's play day; `players` = who has a public line in it, none = undefined. */
export function dayStretch(bounds: SessionBounds, players: StretchPlayers | undefined): DayStretch {
  const playerFrom = players?.firstAt ?? null;
  let first: { fromN: number; from: string } | null = null;
  for (const [key, span] of bounds.spans)
    if (key.startsWith("1|") && (first === null || span.fromN < first.fromN)) first = span;
  const publicFrom = first?.from ?? null;
  return {
    bounds,
    day: playDay({ from: bounds.from, publicFrom, playerFrom }, dayOf),
    byPlayer: playerFrom !== null,
    public: publicFrom !== null,
  };
}

/** The campaign's stretches with their play days, oldest first. */
export function dayStretches(src: SessionSources, db: Read, campaignId: string): DayStretch[] {
  const players = src.players(db, campaignId);
  return src.stretches(db, campaignId).map((b) => dayStretch(b, players.get(b.fromN)));
}

export const sessionRows = (db: Read, campaignId: string): SessionRow[] =>
  db
    .select()
    .from(session)
    .where(eq(session.campaignId, campaignId))
    .orderBy(asc(session.date))
    .all();

/** Session → its linked days, oldest first. `known`: players saw a session on it (FR-SESS-05). */
function linkedDays(db: Read, campaignId: string): Map<string, { day: string; known: boolean }[]> {
  const out = new Map<string, { day: string; known: boolean }[]>();
  const rows = db
    .select()
    .from(sessionDay)
    .where(and(eq(sessionDay.campaignId, campaignId), isNotNull(sessionDay.sessionId)))
    .orderBy(asc(sessionDay.day))
    .all();
  for (const r of rows) {
    if (r.sessionId === null) continue;
    out.set(r.sessionId, [...(out.get(r.sessionId) ?? []), { day: r.day, known: r.known }]);
  }
  return out;
}

/** Session → the loot moved to it: how many entries, and the times of those players can see. */
function movedLoot(db: Read, campaignId: string): Map<string, { count: number; times: string[] }> {
  const out = new Map<string, { count: number; times: string[] }>();
  const rows = db
    .select()
    .from(lootEntry)
    .where(and(eq(lootEntry.campaignId, campaignId), isNotNull(lootEntry.sessionId)))
    .orderBy(asc(lootEntry.createdAt))
    .all();
  for (const r of rows) {
    if (r.sessionId === null) continue;
    const had = out.get(r.sessionId) ?? { count: 0, times: [] };
    had.count += 1;
    if (lootEntryVisibility(toEntryRecord(r), { role: "player" }) !== "hidden")
      had.times.push(r.createdAt);
    out.set(r.sessionId, had);
  }
  return out;
}

/** Fight → the session the DM moved it to (FR-SESS-13). */
export function movedFights(db: Read, campaignId: string): Map<string, string> {
  const rows = db
    .select({ id: encounter.id, sessionId: encounter.sessionId })
    .from(encounter)
    .where(and(eq(encounter.campaignId, campaignId), isNotNull(encounter.sessionId)))
    .all();
  return new Map(rows.flatMap((r) => (r.sessionId === null ? [] : [[r.id, r.sessionId]])));
}

/** Every session of a campaign as of `today`, by date. */
export function buildSessions(
  src: SessionSources,
  db: Read,
  campaignId: string,
  today: string,
): SessionRecord[] {
  const rows = sessionRows(db, campaignId);
  if (rows.length === 0) return [];
  const stretches = dayStretches(src, db, campaignId);
  const publicDays = new Set(stretches.flatMap((s) => (s.public ? [s.day] : [])));
  const features = src.features(campaignId);
  // The newest stretch *this role* sees is open until it sees another: a hidden roll that begins one
  // must not change a player's record.
  const newestOf = (role: "dm" | "player") =>
    stretches.findLast((s) => visibleSpan(s.bounds, role, features) !== null);
  const newest = { dm: newestOf("dm"), player: newestOf("player") };
  const linked = linkedDays(db, campaignId);
  const loot = movedLoot(db, campaignId);
  const fights = new Set(movedFights(db, campaignId).values());

  return rows.map((r): SessionRecord => {
    const links = linked.get(r.id) ?? [];
    const days: SessionDay[] = [
      { day: r.date, startsAt: startOfDay(r.date) },
      // FR-SESS-05: a linked day of DM-only lines counts for no loot, for the DM either.
      ...links.map(({ day, known }) => ({
        day,
        startsAt: known || publicDays.has(day) ? startOfDay(day) : null,
      })),
    ];
    const mine = stretchesOf(stretches, new Set(days.map((d) => d.day)));
    const play = (role: "dm" | "player") =>
      mine.flatMap((s) => {
        const span = visibleSpan(s.bounds, role, features);
        return span ? [{ fromN: span.fromN, toN: s === newest[role] ? null : span.toN }] : [];
      });
    const moved = loot.get(r.id);
    const upcoming = isUpcoming({
      date: r.date,
      today,
      publicLine: publicDays.has(r.date),
      recap: r.recapNoteId !== null,
      moved: links.length > 0 || moved !== undefined || fights.has(r.id),
    });
    const shared = {
      id: r.id,
      name: r.name,
      date: r.date,
      recapNoteId: r.recapNoteId,
      movedLoot: moved?.times ?? [],
    };
    return {
      id: r.id,
      campaignId,
      upcoming,
      dm: { ...shared, days, play: play("dm"), ...(upcoming ? { upcoming: true as const } : {}) },
      player: {
        ...shared,
        days: days.filter((d) => d.startsAt !== null),
        play: play("player"),
      },
    };
  });
}

/** The `session` changes between two builds; unchanged ones are left out. */
export function sessionChanges(
  before: readonly SessionRecord[],
  after: readonly SessionRecord[],
): RecordChange[] {
  const was = new Map(before.map((r) => [r.id, r]));
  const is = new Map(after.map((r) => [r.id, r]));
  return [...new Set([...was.keys(), ...is.keys()])].flatMap((id): RecordChange[] => {
    const [b, a] = [was.get(id) ?? null, is.get(id) ?? null];
    return Bun.deepEquals(b, a, true) ? [] : [{ type: SESSION_TYPE, id, before: b, after: a }];
  });
}

/** The days with play the DM sees that are in no session, newest first (SESS §6.1, FR-SESS-04). */
export function looseDays(src: SessionSources, db: Read, campaignId: string): LooseDay[] {
  const held = new Set(sessionRows(db, campaignId).map((r) => r.date));
  for (const days of linkedDays(db, campaignId).values()) for (const d of days) held.add(d.day);
  const features = src.features(campaignId);
  const loose = dayStretches(src, db, campaignId).filter(
    (s) => !held.has(s.day) && visibleSpan(s.bounds, "dm", features) !== null,
  );
  const first = loose[0];
  if (!first) return [];
  const byDay = new Map<string, { lines: number; players: Set<string> }>();
  const lines = db
    .select({
      n: gameLogEntry.n,
      kind: gameLogEntry.kind,
      public: gameLogEntry.public,
      role: gameLogEntry.rollerRole,
      playerId: gameLogEntry.rollerPlayerId,
    })
    .from(gameLogEntry)
    .where(and(eq(gameLogEntry.campaignId, campaignId), gte(gameLogEntry.n, first.bounds.fromN)))
    .orderBy(asc(gameLogEntry.n))
    .all();
  let i = 0;
  for (const l of lines) {
    while (i < loose.length && l.n > (loose[i] as DayStretch).bounds.toN) i++;
    const s = loose[i];
    if (!s) break;
    if (l.n < s.bounds.fromN || getLogKind(l.kind)?.offSession) continue;
    if (!entryVisible({ role: "dm", features }, l)) continue;
    const had = byDay.get(s.day) ?? { lines: 0, players: new Set<string>() };
    had.lines++;
    if (l.public && l.role === "player" && l.playerId !== null) had.players.add(l.playerId);
    byDay.set(s.day, had);
  }
  return [...byDay]
    .map(([day, d]) => ({ day, lines: d.lines, players: d.players.size }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}
