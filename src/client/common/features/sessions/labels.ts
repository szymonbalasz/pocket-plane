// What Loot's headings, Inventory's and Stores' rows and the Game log call a session (FR-SESS-20): its
// name, with its date in the tooltip or beside it. Pure, plus the hook that feeds them.
import { dayText } from "@shared/session-timeline/days";
import type { SessionView } from "@shared/sessions/schemas";
import { useMemo } from "react";
import { type SessionList, useSessions } from "./store";

export interface SessionLabel {
  /** The session's ID, or `earlier`: what headings group by. */
  key: string;
  text: string;
  /** "6 Dec", with the year when it isn't this one; null = before the first session. */
  date: string | null;
  /** The session a click opens (`openSession`); null = not a link. */
  sessionId: string | null;
}

/** FR-SESS-05: loot from before the first session. */
export const EARLIER: SessionLabel = {
  key: "earlier",
  text: "Earlier",
  date: null,
  sessionId: null,
};

export const labelOf = (s: SessionView | null, thisYear: number): SessionLabel =>
  s === null
    ? EARLIER
    : { key: s.id, text: s.name, date: dayText(s.date, thisYear), sessionId: s.id };

/** "Session 38 · 6 Dec". */
export const withDate = (l: Pick<SessionLabel, "text" | "date">): string =>
  l.date === null ? l.text : `${l.text} · ${l.date}`;

/** FR-TLINE-21: the sessions of several award times, newest first, each once. */
export function labelsOf(
  times: readonly string[],
  list: Pick<SessionList, "ofAward">,
  thisYear: number,
): SessionLabel[] {
  const found = new Set(times.map((at) => list.ofAward(at)));
  return [...found]
    .sort((a, b) => ((a?.date ?? "") < (b?.date ?? "") ? 1 : -1))
    .map((s) => labelOf(s, thisYear));
}

export interface SessionLabels {
  /** False until the sessions are here: show no labels. */
  ready: boolean;
  /** Of a loot entry: where the DM moved it, else by its date. */
  ofLoot(entry: Parameters<SessionList["ofLoot"]>[0]): SessionLabel;
  /** Of an item's award times. */
  ofAwards(times: readonly string[]): SessionLabel[];
}

export function useSessionLabels(): SessionLabels {
  const { status, ofLoot, ofAward } = useSessions();
  return useMemo(() => {
    const thisYear = new Date().getFullYear();
    return {
      ready: status === "ready",
      ofLoot: (entry) => labelOf(ofLoot(entry), thisYear),
      ofAwards: (times) => labelsOf(times, { ofAward }, thisYear),
    };
  }, [status, ofLoot, ofAward]);
}
