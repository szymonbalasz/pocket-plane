// Recap notes: `notes.writeRecap` by session (FR-SESS-15) or by day (FR-TLINE-12, -15), and the title
// that follows a session's name (FR-SESS-16). What a session is stays with the sessions feature: it
// hands in `RecapSessions`.
import {
  NOTE_NOT_FOUND,
  WriteRecapIntent,
  type WriteRecapResult,
} from "@shared/linked-notes/schemas";
import { titleFold } from "@shared/linked-notes/titles";
import { recapTitle } from "@shared/session-timeline/days";
import { freeName } from "@shared/sessions/names";
import { eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { notFound } from "../../commands/errors";
import { note } from "../../db/schema";
import { byOf, campaignOf, datePlayed, emitChanged, insertNote, NOTES_INTENTS } from "./commands";
import { rewriteLinks } from "./rename";
import { getNoteRow, liveNoteByFold, recapNoteOf } from "./rows";

export interface RecapSessions {
  /** The session, checked for this actor (unknown, or upcoming → refused). */
  session(env: CommandEnv, id: string): { name: string; date: string; recapNoteId: string | null };
  /** Makes `noteId` its recap. */
  link(env: CommandEnv, id: string, noteId: string): void;
}

/** `name`, or "name (2)"… while another live note than `exceptId` holds it. */
const freeTitle = (env: CommandEnv, cid: string, name: string, exceptId?: string): string =>
  freeName(name, (fold) => liveNoteByFold(env.tx, cid, fold, exceptId) !== undefined);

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
