// FR-TLINE-03: the page's one session list (`stats.query {scope: "sessions"}`), shared by the
// Sessions tab, Loot, Inventory and Stores. It asks when one of them is first in view, after each
// snapshot, and when a public log line or a loot entry falls outside every loot range it knows;
// while the Sessions tab is in view any public log line asks too, at most once a minute. Rate,
// retry and one-request-at-a-time are `createStatsQuery`'s (FR-STATS-69).
import { getLogKind } from "@shared/dice-roll-log/kinds";
import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import type { EventFrame } from "@shared/protocol/frames";
import { type LootRange, lootPlace, lootRanges } from "@shared/session-timeline/loot-ranges";
import { SessionsResult, STATS_QUERY_INTENT, type StatsQueryInput } from "@shared/stats/schemas";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { createStore } from "zustand";
import type { SyncConnection } from "../../sync/connection";
import { useSync } from "../../sync/store";
import { tabKeyOf } from "../party-board/open-tab";
import { createStatsQuery, type QueryState, type QueryStatus, type Timers } from "../stats/refresh";

/** While the Sessions tab is in view: a public log line asks at most this often. */
export const TAB_REFRESH_MS = 60_000;

/** A table session as this page knows it (FR-TLINE-01). */
export interface TimelineSession {
  /** `recap.query`'s and `stats.query`'s key. */
  fromN: number;
  /** The server's date of its first line, `YYYY-MM-DD`. */
  day: string;
  from: string;
  to: string;
  /** The viewer's fight count (the closed Stats line). */
  fights: number;
}

export interface SessionListState {
  status: QueryStatus;
  /** Oldest first, no DM-only session; null until the first answer (kept while asking again). */
  sessions: TimelineSession[] | null;
  /** Older table sessions were cut: when the newest of those ended. */
  olderTo: string | null;
  ranges: LootRange<TimelineSession>[];
}

const EMPTY: SessionListState = { status: "loading", sessions: null, olderTo: null, ranges: [] };

/** An answer as the page keeps it. */
export function timelineOf(result: SessionsResult): Omit<SessionListState, "status"> {
  const sessions = result.sessions
    .flatMap((s) => (s.table ? [{ fromN: s.fromN, ...s.table, fights: s.fights }] : []))
    .reverse();
  const olderTo = result.olderTo ?? null;
  return { sessions, olderTo, ranges: lootRanges(sessions, olderTo) };
}

/**
 * A public log line's or a loot entry's time in a live frame; other changes: nothing, nor a line that
 * isn't play (FR-CAL-10: an in-game date moved between sessions makes no session).
 */
function timesIn(frame: Pick<EventFrame, "changes">): { log: string[]; loot: string[] } {
  const log: string[] = [];
  const loot: string[] = [];
  for (const c of frame.changes) {
    if (c.op !== "upsert" || !c.data) continue;
    const d = c.data as { public?: boolean; at?: string; kind?: string; createdAt?: string };
    const play = !getLogKind(d.kind ?? "")?.offSession;
    if (c.type === GAME_LOG_ENTRY_TYPE && d.public && d.at && play) log.push(d.at);
    if (c.type === LOOT_ENTRY_TYPE && d.createdAt) loot.push(d.createdAt);
  }
  return { log, loot };
}

export interface Watcher {
  inView: boolean;
  /** The Sessions tab itself (the once-a-minute rule). */
  tab: boolean;
}

/** The list, pure (sender, clock and timers injected). */
export function createSessionList(opts: {
  send(input: StatsQueryInput): Promise<SessionsResult>;
  now?: () => number;
  timers?: Timers;
}) {
  const now = opts.now ?? Date.now;
  const timers: Timers = opts.timers ?? {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as number),
  };
  const state = createStore<SessionListState>(() => EMPTY);
  const watchers = new Map<unknown, Watcher>();
  let askedAt = Number.NEGATIVE_INFINITY;
  let minute: unknown = null;
  /** A public line came while the tab wasn't in view. */
  let behind = false;
  let last: SessionsResult | null = null;

  const cancelMinute = () => {
    if (minute !== null) timers.clearTimeout(minute);
    minute = null;
  };
  const query = createStatsQuery<StatsQueryInput, SessionsResult>({
    send(input) {
      askedAt = now();
      behind = false;
      cancelMinute();
      return opts.send(input);
    },
    onChange(q: QueryState<StatsQueryInput, SessionsResult>) {
      const known = state.getState();
      if (q.result && q.result !== last) {
        last = q.result;
        state.setState({ status: q.status, ...timelineOf(q.result) });
      } else if (known.status !== q.status) state.setState({ status: q.status });
    },
    timers,
  });
  // Nothing is asked before something is in view.
  query.setShown(false);
  query.set({ scope: "sessions" });

  const some = (pick: (w: Watcher) => boolean) => [...watchers.values()].some(pick);
  const tabInView = () => some((w) => w.inView && w.tab);

  function minutePoke() {
    if (!tabInView()) {
      behind = true;
      cancelMinute();
      return;
    }
    if (minute !== null) return;
    const wait = askedAt + TAB_REFRESH_MS - now();
    if (wait <= 0) query.poke();
    else
      minute = timers.setTimeout(() => {
        minute = null;
        if (tabInView()) query.poke();
        else behind = true;
      }, wait);
  }

  function viewed() {
    query.setShown(some((w) => w.inView));
    if (behind && tabInView()) minutePoke();
  }

  return {
    state,
    watch(id: unknown, w: Watcher) {
      watchers.set(id, w);
      viewed();
    },
    leave(id: unknown) {
      watchers.delete(id);
      viewed();
    },
    /** Every live frame, in view or not: what was missed is asked for at the next look. */
    frame(frame: Pick<EventFrame, "changes">) {
      const { log, loot } = timesIn(frame);
      if (log.length === 0 && loot.length === 0) return;
      const { sessions, ranges, olderTo } = state.getState();
      if (sessions === null) return;
      const outside = (at: string) => {
        const kind = lootPlace(ranges, at, olderTo !== null).kind;
        // "Earlier" is known to be a session this list left out: asking again won't bring it.
        return kind !== "session" && kind !== "earlier";
      };
      if ([...log, ...loot].some(outside)) query.poke();
      else if (log.length > 0) minutePoke();
    },
    /** A snapshot (reconnect, resync). */
    snapshot: () => query.snapshot(),
    retry: () => query.retry(),
    dispose() {
      cancelMinute();
      query.dispose();
    },
  };
}

export type SessionList = ReturnType<typeof createSessionList>;

interface PageList {
  /** Campaign + viewer: another one never sees this list. */
  key: string | null;
  generation: number;
  list: SessionList;
  off: (() => void) | null;
}

const pages = new WeakMap<SyncConnection, PageList>();

function pageList(connection: SyncConnection, key: string | null, generation: number): PageList {
  const had = pages.get(connection);
  if (had && had.key === key) return had;
  had?.off?.();
  had?.list.dispose();
  const list = createSessionList({
    send: (input) =>
      connection.sendIntent(STATS_QUERY_INTENT, input).then((ack) => SessionsResult.parse(ack)),
  });
  const page: PageList = { key, generation, list, off: null };
  pages.set(connection, page);
  return page;
}

export interface SessionListView extends SessionListState {
  retry(): void;
}

/**
 * The page's session list. `inView`: is this consumer in view (`useInView`)? `tab`: it is the
 * Sessions tab. The first look asks; every consumer reads the same answer.
 */
export function useSessionList(o: { inView: boolean; tab?: boolean }): SessionListView {
  const connection = useSync((s) => s.connection);
  const generation = useSync((s) => s.lazy.generation);
  const key = useSync((s) => tabKeyOf(s.store.you));
  const page = pageList(connection, key, generation);
  const { list } = page;
  const id = useRef({}).current;
  const { inView, tab = false } = o;
  useEffect(() => {
    // One subscription per page, kept while the page lives.
    page.off ??= connection.onEvent((frame) => list.frame(frame));
    if (page.generation !== generation) {
      page.generation = generation;
      list.snapshot();
    }
  }, [connection, page, list, generation]);
  useEffect(() => {
    list.watch(id, { inView, tab });
  }, [list, id, inView, tab]);
  useEffect(() => () => list.leave(id), [list, id]);
  const read = () => list.state.getState();
  const state = useSyncExternalStore(list.state.subscribe, read, read);
  const retry = useCallback(() => list.retry(), [list]);
  return { ...state, retry };
}
