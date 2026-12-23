// What belongs to a session (FR-SESS-03 – -05, -08), as pure functions without a clock or a time zone:
// the server hands in the day of a time. Used by the server and both clients.

/** A stretch (FR-STATS-13's derived session) reduced to what decides its day. */
export interface StretchTimes {
  /** Its first line. */
  from: string;
  /** Its first public line, by anyone; null = the DM's only. */
  publicFrom: string | null;
  /** Its first public line by a player. */
  playerFrom: string | null;
}

/**
 * FR-SESS-03: the date of the first public line by a player, else of the first public line, else of
 * the first line, so play past midnight stays on the day it began and no date tells of a hidden roll.
 */
export const playDay = (s: StretchTimes, dayOf: (iso: string) => string): string =>
  dayOf(s.playerFrom ?? s.publicFrom ?? s.from);

/**
 * FR-SESS-04: a session's stretches, from `stretches` (with their play day) and the session's days. A
 * stretch without a player's public line is left out when another one of that day has one.
 */
export function stretchesOf<S extends { day: string; byPlayer: boolean }>(
  stretches: readonly S[],
  days: ReadonlySet<string>,
): S[] {
  const played = new Set(stretches.flatMap((s) => (s.byPlayer ? [s.day] : [])));
  return stretches.filter((s) => days.has(s.day) && (s.byPlayer || !played.has(s.day)));
}

/** What `session` records carry of a day. `startsAt` null = it doesn't count for loot (FR-SESS-05). */
export interface SessionDay {
  day: string;
  startsAt: string | null;
}

export interface LootAnchor<S> {
  /** ms: when the day begins on the server. */
  at: number;
  session: S;
}

/** FR-SESS-05: when each session starts to hold loot, oldest first. Upcoming sessions don't count. */
export function lootAnchors<S extends { days: readonly SessionDay[]; upcoming?: boolean }>(
  sessions: readonly S[],
): LootAnchor<S>[] {
  return sessions
    .flatMap((session) =>
      session.upcoming
        ? []
        : session.days.flatMap((d) =>
            d.startsAt === null ? [] : [{ at: Date.parse(d.startsAt), session }],
          ),
    )
    .sort((a, b) => a.at - b.at);
}

/** FR-SESS-05: the session a time belongs to; null = before the first one ("Earlier"). */
export function sessionOfTime<S>(anchors: readonly LootAnchor<S>[], at: string): S | null {
  const ms = Date.parse(at);
  return anchors.findLast((a) => a.at <= ms)?.session ?? null;
}

/** A piece of a session's play in the Game log; `toN` null = it can still grow. */
export interface PlayRange {
  fromN: number;
  toN: number | null;
}

/** The session holding log line `n` (Game log dividers); null = in no session. */
export const sessionOfLine = <S extends { play: readonly PlayRange[] }>(
  sessions: readonly S[],
  n: number,
): S | null =>
  sessions.find((s) => s.play.some((p) => p.fromN <= n && (p.toN === null || n <= p.toN))) ?? null;

/** FR-SESS-08: dated after today, and nothing on it that players know or the DM moved there. */
export const isUpcoming = (s: {
  date: string;
  today: string;
  publicLine: boolean;
  recap: boolean;
  /** A loot entry, a fight or a day moved to it by hand. */
  moved: boolean;
}): boolean => s.date > s.today && !s.publicLine && !s.recap && !s.moved;
