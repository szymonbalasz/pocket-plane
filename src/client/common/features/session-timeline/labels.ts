// Session labels (FR-TLINE-19, -21): what Loot's headings and Inventory's and Stores' rows call the
// session a time belongs to. "The burnt ledger · 12 Dec", "12 Dec", or one of three texts that
// aren't links. Pure, plus the hook that feeds them.
import { NOTE_TYPE, type NoteRecord, recapDay } from "@shared/linked-notes/schemas";
import { dayText, recapTitle } from "@shared/session-timeline/days";
import { lootPlace } from "@shared/session-timeline/loot-ranges";
import { useMemo, useState } from "react";
import { type LazyRecords, useLazyRecords } from "../../sync/store";
import { type SessionListState, useSessionList } from "./sessions";

export interface SessionLabel {
  /** The day, or `since` / `before` / `earlier`: what headings group by. */
  key: string;
  text: string;
  /** The day a click opens (`openSession`); null = not a link. */
  day: string | null;
}

export const PLACE_TEXT = {
  since: "Since last session",
  before: "Before the first session",
  earlier: "Earlier",
} as const;

type RecapNote = Pick<NoteRecord, "id" | "title" | "category" | "playedOn" | "deletedAt">;

/** By title, then id: the order of two recap notes on one date (FR-TLINE-06, -19). */
export const byTitle = (a: Pick<RecapNote, "id" | "title">, b: Pick<RecapNote, "id" | "title">) =>
  a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1);

/** Day → its recap notes, by title. */
export function recapsByDay<N extends RecapNote>(notes: readonly N[]): Map<string, N[]> {
  const out = new Map<string, N[]>();
  for (const n of notes) {
    const day = recapDay(n);
    if (day === null) continue;
    const list = out.get(day);
    if (list) list.push(n);
    else out.set(day, [n]);
  }
  for (const list of out.values()) list.sort(byTitle);
  return out;
}

export interface LabelSource {
  list: Pick<SessionListState, "ranges" | "olderTo">;
  recaps: ReadonlyMap<string, readonly Pick<RecapNote, "title">[]>;
  thisYear: number;
}

export function labelOfDay(day: string, src: Omit<LabelSource, "list">): SessionLabel {
  const date = dayText(day, src.thisYear);
  const recap = src.recaps.get(day)?.[0];
  // A default title only says the date again ("Session 21 Dec 2026 · 21 Dec").
  const named = recap && recap.title !== recapTitle(day);
  return { key: day, text: named ? `${recap.title} · ${date}` : date, day };
}

/** The label of the session a time belongs to (FR-TLINE-16). */
export function labelAt(at: string, src: LabelSource): SessionLabel {
  const place = lootPlace(src.list.ranges, at, src.list.olderTo !== null);
  if (place.kind === "session") return labelOfDay(place.session.day, src);
  return { key: place.kind, text: PLACE_TEXT[place.kind], day: null };
}

/** FR-TLINE-21: the sessions of several times, newest first, each once. */
export function labelsOf(times: readonly string[], src: LabelSource): SessionLabel[] {
  const out = new Map<string, SessionLabel>();
  for (const at of [...times].sort((a, b) => Date.parse(b) - Date.parse(a))) {
    const label = labelAt(at, src);
    if (!out.has(label.key)) out.set(label.key, label);
  }
  return [...out.values()];
}

export interface SessionLabels {
  /** False until the session list is here (loading, or it couldn't load): show no labels. */
  ready: boolean;
  at(time: string): SessionLabel;
  of(times: readonly string[]): SessionLabel[];
}

/** The `note` rows (titles, dates; no bodies), loaded from the first time the caller is in view. */
export function useNoteRows(inView: boolean): LazyRecords<NoteRecord> {
  const [seen, setSeen] = useState(inView);
  if (inView && !seen) setSeen(true);
  return useLazyRecords<NoteRecord>(NOTE_TYPE, seen ? undefined : NONE);
}

/**
 * Labels for a consumer in view or not (`useInView`). The session list and the `note` rows (titles
 * only, once per snapshot) load when one is first in view (TLINE §12).
 */
export function useSessionLabels(o: { inView: boolean }): SessionLabels {
  const list = useSessionList(o);
  const { rows } = useNoteRows(o.inView);
  const { sessions, ranges, olderTo } = list;
  return useMemo(() => {
    const src: LabelSource = {
      list: { ranges, olderTo },
      recaps: recapsByDay(rows),
      thisYear: new Date().getFullYear(),
    };
    return {
      ready: sessions !== null,
      at: (time) => labelAt(time, src),
      of: (times) => labelsOf(times, src),
    };
  }, [sessions, ranges, olderTo, rows]);
}

const NONE: readonly string[] = [];
