// Recap notes: `notes.writeRecap` by session (FR-SESS-15) or by day (FR-TLINE-12, -15), and the title
// that follows a session's name (FR-SESS-16). What a session is stays with the sessions feature: it
// hands in `RecapSessions`.
import {
  NOTE_BODY_MAX_BYTES,
  NOTE_NOT_FOUND,
  WriteRecapIntent,
  type WriteRecapResult,
} from "@shared/linked-notes/schemas";
import { titleFold } from "@shared/linked-notes/titles";
import { recapTitle } from "@shared/session-timeline/days";
import { isOnlyDate } from "@shared/sessions/names";
import { RECAP_TOO_BIG, RECAPS_TOO_BIG } from "@shared/sessions/schemas";
import { addition, headingAbove } from "@shared/sessions/texts";
import { eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, notFound } from "../../commands/errors";
import { note } from "../../db/schema";
import { loadText } from "./collab";
import {
  binNote,
  byOf,
  campaignOf,
  datePlayed,
  emitChanged,
  freeTitle,
  insertNote,
  NOTES_INTENTS,
} from "./commands";
import { rewriteLinks } from "./rename";
import { getNoteRow, liveNoteByFold, type NoteRow, recapNoteOf } from "./rows";
import { editByServer } from "./server-edit";

export interface RecapSessions {
  /** The session, checked for this actor (unknown, or upcoming → refused). */
  session(env: CommandEnv, id: string): { name: string; date: string; recapNoteId: string | null };
  /** Makes `noteId` its recap. */
  link(env: CommandEnv, id: string, noteId: string): void;
  /** The session whose recap `noteId` is, live or binned. */
  ofNote(env: CommandEnv, noteId: string): { id: string; name: string } | null;
  /** `sessions.save` with another name (FR-SESS-16). */
  rename(env: CommandEnv, id: string, name: string): void;
}

/**
 * FR-SESS-15: the session's live recap, so two people pressing at once land in the same note; none, or
 * a binned one → a new Session note with the session's name.
 */
function ofSession(env: CommandEnv, sessions: RecapSessions, sessionId: string): WriteRecapResult {
  const cid = campaignOf(env);
  const s = sessions.session(env, sessionId);
  const had = s.recapNoteId === null ? undefined : getNoteRow(env.tx, cid, s.recapNoteId);
  if (had && had.deletedAt === null) return { noteId: had.id, created: false };
  const title = freeTitle(env, cid, s.name);
  // `playedOn`: what lists recaps by date reads it until it has moved to sessions.
  const noteId = insertNote(env, cid, { title, category: "session", playedOn: s.date });
  sessions.link(env, sessionId, noteId);
  return { noteId, created: true };
}

/**
 * FR-TLINE-12, -15: the recap note of a day. The one it already has (the oldest of several), else a
 * new Session note "Session 12 Dec 2026". An undated Session note holding that title gets the date
 * instead; any other live note holding it makes the title "… (2)", then "(3)".
 */
function ofDay(env: CommandEnv, playedOn: string): WriteRecapResult {
  const cid = campaignOf(env);
  const had = recapNoteOf(env.tx, cid, playedOn);
  if (had) return { noteId: had.id, created: false };
  const base = recapTitle(playedOn);
  // Ends: every try past the first is a live note's title.
  for (let n = 1; ; n++) {
    const title = n === 1 ? base : `${base} (${n})`;
    const clash = liveNoteByFold(env.tx, cid, titleFold(title));
    if (!clash) {
      const noteId = insertNote(env, cid, { title, category: "session", playedOn });
      return { noteId, created: true };
    }
    if (clash.category === "session" && clash.playedOn === null) {
      datePlayed(env, cid, clash, playedOn);
      return { noteId: clash.id, created: false };
    }
  }
}

export const writeRecap = (sessions: RecapSessions) =>
  defineCommand({
    name: NOTES_INTENTS.writeRecap,
    input: WriteRecapIntent,
    roles: ["dm", "player"],
    execute: (input, env): WriteRecapResult =>
      "sessionId" in input ? ofSession(env, sessions, input.sessionId) : ofDay(env, input.playedOn),
  });

/**
 * FR-SESS-16: the recap's title follows its session's name, in the bin too, and links to it follow.
 * Another live note with that title → "Session 38 (2)". A binned recap whose old title a live note
 * holds leaves the links alone: they lead to that one.
 */
export function renameRecapNote(env: CommandEnv, cid: string, noteId: string, name: string): void {
  const before = getNoteRow(env.tx, cid, noteId);
  if (!before) throw notFound(NOTE_NOT_FOUND);
  const title = freeTitle(env, cid, name, noteId);
  if (title === before.title) return;
  const linksAreIts = liveNoteByFold(env.tx, cid, before.titleFold, noteId) === undefined;
  const by = byOf(env);
  env.tx
    .update(note)
    .set({
      title,
      titleFold: titleFold(title),
      updatedAt: env.ctx.clock.iso(),
      updatedByRole: by.role,
      updatedByPlayerId: by.playerId,
    })
    .where(eq(note.id, noteId))
    .run();
  emitChanged(env, cid, "renamed", before, noteId);
  if (linksAreIts && titleFold(title) !== before.titleFold)
    rewriteLinks(env, cid, before.titleFold, title);
}

/** Puts `insert` into the note's text at `at`; more than a note holds → `conflict` with `tooBig`. */
function insertText(
  env: CommandEnv,
  row: NoteRow,
  text: string,
  at: number,
  insert: string,
  tooBig: string,
): void {
  if (insert === "") return;
  if (Buffer.byteLength(text, "utf8") + Buffer.byteLength(insert, "utf8") > NOTE_BODY_MAX_BYTES)
    throw conflict(tooBig);
  editByServer(env, row, { from: at, insert });
}

/**
 * FR-SESS-17: a Session note takes its new session's name, links follow, and its old title stays as a
 * heading at the top, unless it says only a date or the name itself.
 */
export function adoptRecapNote(env: CommandEnv, cid: string, row: NoteRow, name: string): void {
  if (!isOnlyDate(row.title) && titleFold(name) !== row.titleFold) {
    const text = loadText(env.tx, row).toString();
    insertText(env, row, text, 0, headingAbove(row.title, text), RECAP_TOO_BIG);
  }
  renameRecapNote(env, cid, row.id, name);
}

interface RecapHolder {
  name: string;
  recapNoteId: string | null;
}

/**
 * FR-SESS-11: the recaps of two sessions that become one; returns the target's. Only `from` has a live
 * one → it becomes the target's and takes its name. Both → its text goes below the target's as one
 * change, links to it lead to the target's, and it goes to the Recycle bin.
 */
export function mergeRecaps(
  env: CommandEnv,
  cid: string,
  from: RecapHolder,
  into: RecapHolder,
): string | null {
  const row = (id: string | null) => (id === null ? undefined : getNoteRow(env.tx, cid, id));
  const live = (id: string | null) => {
    const r = row(id);
    return r?.deletedAt === null ? r : undefined;
  };
  const target = live(into.recapNoteId);
  const joining = live(from.recapNoteId);
  if (!target) {
    // A binned one comes along only to a session that never had any: restored, it is the recap again.
    const taken = joining ?? (into.recapNoteId === null ? row(from.recapNoteId) : undefined);
    if (!taken) return into.recapNoteId;
    renameRecapNote(env, cid, taken.id, into.name);
    return taken.id;
  }
  if (joining) {
    rewriteLinks(env, cid, joining.titleFold, target.title);
    // Read again: either may have held such a link.
    const [a, b] = [row(target.id) as NoteRow, row(joining.id) as NoteRow];
    const text = loadText(env.tx, a).toString();
    const added = addition(text, from.name, loadText(env.tx, b).toString());
    insertText(env, a, text, text.length, added, RECAPS_TOO_BIG);
    binNote(env, cid, b);
  }
  return target.id;
}
