// The Sessions tab's rows (FR-TLINE-06, -07, -08, -11, -12, -14), pure: which days and notes it
// lists, what a row is called, which session its Stats show, and the one row that is open.
import type { NoteRecord } from "@shared/linked-notes/schemas";
import { recapTitle } from "@shared/session-timeline/days";
import { lastedAnHour } from "@shared/session-timeline/table-sessions";
import { byTitle, recapsByDay } from "./labels";
import type { TimelineSession } from "./sessions";

/** Days offered as one click in the Date popover (FR-TLINE-08). */
export const DATE_DAYS_MAX = 8;

/** The open row: a note, or a day (a "No recap yet" row, or a label's click). */
export type OpenRow = { note: string } | { day: string };

export interface TimelineRow {
  /** React key and `data-day`-independent identity: the note's id, or the day. */
  key: string;
  /** Null = the No date list. */
  day: string | null;
  /** Null = "No recap yet". */
  note: NoteRecord | null;
  /** That day's table sessions, oldest first. */
  sessions: TimelineSession[];
}

export interface Timeline {
  /** Newest day first; two recaps on one date by title. */
  dated: TimelineRow[];
  /** Session notes without a date, by title. */
  undated: TimelineRow[];
  /** The newest day of an hour or more without a recap: Write recap shows there, open or not. */
  writeDay: string | null;
  /** The days reading "No recap yet", newest first, at most 8. */
  freeDays: string[];
}

export function timelineRows(o: {
  /** Oldest first; null while they load or can't. */
  sessions: readonly TimelineSession[] | null;
  notes: readonly NoteRecord[];
  open: OpenRow | null;
}): Timeline {
  const byDay = new Map<string, TimelineSession[]>();
  for (const s of o.sessions ?? []) {
    const list = byDay.get(s.day);
    if (list) list.push(s);
    else byDay.set(s.day, [s]);
  }
  const recaps = recapsByDay(o.notes);
  const free = [...byDay]
    .filter(([day, list]) => !recaps.has(day) && list.some(lastedAnHour))
    .map(([day]) => day)
    .sort()
    .reverse();
  // A shorter session has a row only while a label has it open.
  const asked = o.open && "day" in o.open ? o.open.day : null;
  const extra =
    asked !== null && byDay.has(asked) && !recaps.has(asked) && !free.includes(asked)
      ? [asked]
      : [];
  const of = (day: string | null) => (day === null ? [] : (byDay.get(day) ?? []));
  const row = (note: NoteRecord, day: string | null): TimelineRow => ({
    key: note.id,
    day,
    note,
    sessions: of(day),
  });
  const dated: TimelineRow[] = [
    ...[...recaps].flatMap(([day, notes]) => notes.map((n) => row(n, day))),
    ...[...free, ...extra].map((day) => ({ key: day, day, note: null, sessions: of(day) })),
  ];
  const undated = o.notes
    .filter((n) => n.category === "session" && n.deletedAt === null && n.playedOn === null)
    .map((n) => row(n, null));
  // The open recap stays while it is binned: its banner offers Restore (FR-TLINE-08, as in Notes).
  const openId = o.open && "note" in o.open ? o.open.note : null;
  const binned = o.notes.find(
    (n) => n.id === openId && n.deletedAt !== null && n.category === "session",
  );
  if (binned) (binned.playedOn ? dated : undated).push(row(binned, binned.playedOn));
  dated.sort(
    (a, b) =>
      (a.day === b.day ? 0 : (a.day ?? "") < (b.day ?? "") ? 1 : -1) || order(a.note, b.note),
  );
  undated.sort((a, b) => order(a.note, b.note));
  return { dated, undated, writeDay: free[0] ?? null, freeDays: free.slice(0, DATE_DAYS_MAX) };
}

/** By title; a day without a recap after its binned one. */
const order = (a: NoteRecord | null, b: NoteRecord | null): number =>
  a && b ? byTitle(a, b) : a ? -1 : b ? 1 : 0;

/** The key of the open row, if it is listed: a day opens its first row. */
export function openKey(t: Pick<Timeline, "dated" | "undated">, open: OpenRow | null) {
  if (open === null) return null;
  const rows = [...t.dated, ...t.undated];
  const hit =
    "note" in open
      ? rows.find((r) => r.note?.id === open.note)
      : rows.find((r) => r.day === open.day);
  return hit?.key ?? null;
}

/** The newest recap: open the first time the tab is in view (FR-TLINE-08). */
export const newestRecap = (t: Pick<Timeline, "dated">): OpenRow | null => {
  const note = t.dated.find((r) => r.note !== null)?.note;
  return note ? { note: note.id } : null;
};

/** FR-TLINE-07: the title; grey "Recap" when it is only the default for its own date. */
export function rowTitle(r: Pick<TimelineRow, "day" | "note">): { text: string; grey: boolean } {
  if (r.note === null) return { text: "No recap yet", grey: true };
  const plain = r.day !== null && r.note.title === recapTitle(r.day);
  return plain ? { text: "Recap", grey: true } : { text: r.note.title, grey: false };
}

/**
 * FR-TLINE-12: Write recap is on the newest day without one, and on any open row without one: a
 * stray roll or two the day after never takes it from game night.
 */
export const canWrite = (
  r: Pick<TimelineRow, "day" | "note">,
  open: boolean,
  t: Pick<Timeline, "writeDay">,
): boolean => r.note === null && (open || r.day === t.writeDay);

/** FR-TLINE-11: the session a day's Stats show: the longest, the later of two as long. */
export function statsSession(sessions: readonly TimelineSession[]): TimelineSession | null {
  const long = (s: TimelineSession) => Date.parse(s.to) - Date.parse(s.from);
  let best: TimelineSession | null = null;
  for (const s of sessions) if (best === null || long(s) >= long(best)) best = s;
  return best;
}

const clock = (iso: string) => {
  const d = new Date(iso);
  return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
};

/** FR-TLINE-11: "2 sessions this day. Stats are from the longest, 18:02–23:40" (local times). */
export function severalText(sessions: readonly TimelineSession[]): string | null {
  const s = statsSession(sessions);
  if (s === null || sessions.length < 2) return null;
  return `${sessions.length} sessions this day. Stats are from the longest, ${clock(s.from)}–${clock(s.to)}`;
}

/**
 * FR-TLINE-11: a dated recap's day without a table session. Days before a cut list (FR-TLINE-02)
 * aren't known, so nothing is claimed about them.
 */
export function noSessionText(
  day: string,
  list: { sessions: readonly TimelineSession[]; olderTo: string | null },
): string {
  const oldest = list.sessions[0]?.day;
  return list.olderTo !== null && oldest !== undefined && day < oldest
    ? "Stats go back 200 sessions"
    : "No session was played on this date";
}
