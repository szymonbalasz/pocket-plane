// The Sessions tab's rows (SESS §7), pure: upcoming and played sessions with their recaps, the
// Session notes without one, and the one row that is open (FR-TLINE-08).
import type { NoteRecord } from "@shared/linked-notes/schemas";
import type { SessionView } from "@shared/sessions/schemas";

/** FR-SESS-01: the tab and the pickers show this many, and as many more per Show older. */
export const LIST_STEP = 200;

/** The open row: a session, or a Session note without one. */
export type OpenRow = { session: string } | { note: string };

export interface SessionRow {
  /** React key: the recap's, so its editor stays when a note becomes a session's recap. */
  key: string;
  session: SessionView;
  /** Live; or binned while its open row still shows it, for Restore (FR-TLINE-08). */
  recap: NoteRecord | null;
}
export interface NoteRow {
  key: string;
  note: NoteRecord;
}

export interface TabRows {
  /** The DM's only, the next one first. */
  upcoming: SessionRow[];
  /** Newest first, cut at the limit. */
  played: SessionRow[];
  /** Played ones past the limit. */
  older: number;
  /** Session notes without a session, by title. */
  notes: NoteRow[];
  /** The newest played session without a recap: Write recap shows there, open or not. */
  writeId: string | null;
}

export const isLive = (n: NoteRecord | null | undefined): n is NoteRecord =>
  n != null && n.deletedAt === null;

const byTitle = (a: NoteRecord, b: NoteRecord) =>
  a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1);

export function tabRows(o: {
  /** Newest first (`useSessions`). */
  sessions: readonly SessionView[];
  notes: readonly NoteRecord[];
  open: OpenRow | null;
  /** The note the open row last showed. */
  shown: string | null;
  limit: number;
}): TabRows {
  const byId = new Map(o.notes.map((n) => [n.id, n]));
  const row = (session: SessionView): SessionRow => {
    const note = session.recapNoteId === null ? undefined : byId.get(session.recapNoteId);
    const recap = note && (note.deletedAt === null || note.id === o.shown) ? note : null;
    return { key: recap?.id ?? session.id, session, recap };
  };
  const upcoming = o.sessions.filter((s) => s.upcoming).reverse();
  const played = o.sessions.filter((s) => !s.upcoming);
  // A session a name's click opened shows however old it is.
  const at = played.findIndex((s) => holds(s, o.open));
  const cut = played.slice(0, Math.max(o.limit, at + 1));
  const recaps = new Set(o.sessions.map((s) => s.recapNoteId));
  const openNote = o.open && "note" in o.open ? o.open.note : null;
  const notes = o.notes
    .filter(
      (n) =>
        n.category === "session" &&
        !recaps.has(n.id) &&
        (n.deletedAt === null || (n.id === openNote && n.id === o.shown)),
    )
    .sort(byTitle)
    .map((note) => ({ key: note.id, note }));
  const bare = played.find((s) => !isLive(byId.get(s.recapNoteId ?? "")));
  return {
    upcoming: upcoming.map(row),
    played: cut.map(row),
    older: played.length - cut.length,
    notes,
    writeId: bare?.id ?? null,
  };
}

/** Is `s` the open row? A note's row stays open when the note becomes a session's recap. */
const holds = (s: SessionView, open: OpenRow | null): boolean =>
  open !== null && ("session" in open ? open.session === s.id : open.note === s.recapNoteId);

/** The key of the open row, if it is listed. */
export function openKey(t: TabRows, open: OpenRow | null): string | null {
  const session = [...t.upcoming, ...t.played].find((r) => holds(r.session, open));
  if (session) return session.key;
  if (open === null || !("note" in open)) return null;
  return t.notes.find((r) => r.note.id === open.note)?.key ?? null;
}

/** The newest session with a recap: open the first time the tab is in view (FR-TLINE-08). */
export function newestRecap(t: TabRows): OpenRow | null {
  const row = t.played.find((r) => isLive(r.recap));
  return row ? { session: row.session.id } : null;
}

/** FR-SESS-15: on the newest played session without a recap, and on any open one without. */
export const canWrite = (r: SessionRow, open: boolean, t: Pick<TabRows, "writeId">): boolean =>
  !r.session.upcoming && !isLive(r.recap) && (open || r.session.id === t.writeId);
