// Session commands (SESS §9), DM only. Each is one transaction: validate → write → one event whose
// changes are the campaign's `session` records before and after, so a day taken from another session
// or a session that hides or shows needs no case of its own.
import { titleFold } from "@shared/linked-notes/titles";
import { dayOf, dayText } from "@shared/session-timeline/days";
import { SessionDmNoteSaved, SessionSaved, SessionsRefreshed } from "@shared/sessions/events";
import { suggestedName } from "@shared/sessions/names";
import {
  DM_NOTE_CHANGED,
  dateTaken,
  notPlayedYet,
  SaveDmNoteIntent,
  type SaveDmNoteResult,
  type SaveSessionInput,
  SaveSessionIntent,
  type SaveSessionResult,
  SESSION_DM_NOTE_TYPE,
  SESSION_NAME_CLASH,
  SESSION_NOT_FOUND,
  SESSION_TYPE,
  SESSIONS_INTENTS,
  type SessionRecord,
} from "@shared/sessions/schemas";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { session, sessionDay } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { renameRecapNote } from "../linked-notes/recap";
import { campaignOf } from "../scenes-map/rows";
import {
  buildSessions,
  dayStretches,
  type SessionRow,
  type SessionSources,
  sessionChanges,
  sessionRows,
} from "./build";
import { toDmNote } from "./records";

/** The server's date in a command. */
export const todayOf = (env: CommandEnv): string => dayOf(env.ctx.clock.iso());

/**
 * Runs `write`, then emits `type` with its payload, every `session` record it changed and the other
 * `changes` it names. `touched` sessions' records go along unchanged too: an identical upsert reaches
 * nobody, but an event without a change sends no frame, and open stats re-ask on the frame's cause.
 */
export function changing<P>(
  src: SessionSources,
  env: CommandEnv,
  cid: string,
  type: string,
  write: () => { payload: P; changes?: RecordChange[]; touched?: readonly (string | null)[] },
): P {
  const now = () => buildSessions(src, env.tx, cid, todayOf(env));
  const before = now();
  const { payload, changes = [], touched = [] } = write();
  const after = now();
  const moved = sessionChanges(before, after);
  const same = after.filter((s) => touched.includes(s.id) && !moved.some((c) => c.id === s.id));
  env.emit({
    type,
    campaignId: cid,
    payload,
    // Players hear nothing of what changes nothing for them (a linked day of the DM's rolls).
    ...(touched.length === 0 ? { quietWhenUnchanged: true as const } : {}),
    changes: [
      ...moved,
      ...same.map((s) => ({ type: SESSION_TYPE, id: s.id, before: s, after: s })),
      ...changes,
    ],
  });
  return payload;
}

export function rowOf(rows: readonly SessionRow[], id: string): SessionRow {
  const row = rows.find((r) => r.id === id);
  if (!row) throw notFound(SESSION_NOT_FOUND);
  return row;
}

/**
 * `sessions.save` (FR-SESS-01, -02, -09, -10): a new session (suggested name, today), or another name
 * and date. The date is taken from whoever it was linked to or set aside by. Play that players can
 * see on the old date stays: that day becomes a linked day. The same values → ack, no write.
 */
export function save(
  src: SessionSources,
  env: CommandEnv,
  input: SaveSessionInput,
): SaveSessionResult {
  const cid = campaignOf(env.actor);
  const rows = sessionRows(env.tx, cid);
  const was = input.id === undefined ? null : rowOf(rows, input.id);
  const today = todayOf(env);
  const date = input.date ?? was?.date ?? today;
  const held = rows.find((r) => r.date === date && r.id !== was?.id);
  if (held) throw conflict(dateTaken(held.name, dayText(date, Number(today.slice(0, 4)))));
  const name = input.name ?? was?.name ?? suggestedName(rows, date);
  const nameFold = titleFold(name);
  if (rows.some((r) => r.nameFold === nameFold && r.id !== was?.id))
    throw conflict(SESSION_NAME_CLASH);
  // FR-SESS-16: the recap's title is the session's name; one stuck at "… (2)" gets it once it is free.
  const retitle = () => {
    if (was?.recapNoteId) renameRecapNote(env, cid, was.recapNoteId, name);
  };
  if (was && was.name === name && was.date === date) {
    retitle();
    return { sessionId: was.id };
  }

  const updatedAt = env.ctx.clock.iso();
  const { sessionId } = changing(src, env, cid, SessionSaved.type, () => {
    env.tx
      .delete(sessionDay)
      .where(and(eq(sessionDay.campaignId, cid), eq(sessionDay.day, date)))
      .run();
    if (!was) {
      const id = env.ctx.ids.next();
      env.tx
        .insert(session)
        .values({ id, campaignId: cid, name, nameFold, date, createdAt: updatedAt, updatedAt })
        .run();
      return { payload: { sessionId: id, created: true } };
    }
    const stays =
      was.date !== date &&
      dayStretches(src, env.tx, cid).some((s) => s.day === was.date && s.public);
    if (stays)
      env.tx.insert(sessionDay).values({ campaignId: cid, day: was.date, sessionId: was.id }).run();
    env.tx
      .update(session)
      .set({ name, nameFold, date, updatedAt })
      .where(eq(session.id, was.id))
      .run();
    return { payload: { sessionId: was.id, created: false } };
  });
  retitle();
  return { sessionId };
}

export const saveSession = (src: SessionSources) =>
  defineCommand({
    name: SESSIONS_INTENTS.save,
    input: SaveSessionIntent,
    execute: (input, env): SaveSessionResult => save(src, env, input),
  });

/** `sessions.saveDmNote` (FR-SESS-18). The same text → ack, no write; an older version → `conflict`. */
export const saveDmNote = defineCommand({
  name: SESSIONS_INTENTS.saveDmNote,
  input: SaveDmNoteIntent,
  execute({ id, version, text }, env): SaveDmNoteResult {
    const cid = campaignOf(env.actor);
    const row = rowOf(sessionRows(env.tx, cid), id);
    if (row.dmNoteVersion !== version) throw conflict(DM_NOTE_CHANGED);
    if (row.dmNote === text) return { version };
    const after = { ...row, dmNote: text, dmNoteVersion: version + 1 };
    env.tx
      .update(session)
      .set({ dmNote: text, dmNoteVersion: version + 1, updatedAt: env.ctx.clock.iso() })
      .where(eq(session.id, id))
      .run();
    env.emit({
      type: SessionDmNoteSaved.type,
      campaignId: cid,
      payload: { sessionId: id, version: version + 1 },
      changes: [{ type: SESSION_DM_NOTE_TYPE, id, before: toDmNote(row), after: toDmNote(after) }],
    });
    return { version: version + 1 };
  },
});

/**
 * What `notes.writeRecap {sessionId}` needs of a session (FR-SESS-15): an upcoming one is `not_found`
 * for a player, exactly as an unknown one, and `invalid` for the DM.
 */
export function recapSession(src: SessionSources, env: CommandEnv, id: string): SessionRow {
  const cid = campaignOf(env.actor);
  const row = rowOf(sessionRows(env.tx, cid), id);
  if (env.actor.role === "player" && isUpcomingNow(src, env, cid, id))
    throw notFound(SESSION_NOT_FOUND);
  requirePlayed(src, env, cid, row);
  return row;
}

const isUpcomingNow = (src: SessionSources, env: CommandEnv, cid: string, id: string): boolean =>
  buildSessions(src, env.tx, cid, todayOf(env)).some((s) => s.id === id && s.upcoming);

/** SESS §9: the DM's refusal for an upcoming session. */
export function requirePlayed(
  src: SessionSources,
  env: CommandEnv,
  cid: string,
  row: SessionRow,
): void {
  if (isUpcomingNow(src, env, cid, row.id)) throw invalid(notPlayedYet(row.name));
}

/** The session whose recap `noteId` is, live or binned. */
export function sessionOfNote(env: CommandEnv, noteId: string): SessionRow | null {
  const cid = campaignOf(env.actor);
  return sessionRows(env.tx, cid).find((s) => s.recapNoteId === noteId) ?? null;
}

/** The session's recap note is `noteId` from now on; null = none. */
export function linkRecap(
  src: SessionSources,
  env: CommandEnv,
  id: string,
  noteId: string | null,
): void {
  changing(src, env, campaignOf(env.actor), SessionSaved.type, () => {
    env.tx
      .update(session)
      .set({ recapNoteId: noteId, updatedAt: env.ctx.clock.iso() })
      .where(eq(session.id, id))
      .run();
    return { payload: { sessionId: id, created: false } };
  });
}

export const REFRESH_SESSIONS = "sessions.refresh";

/**
 * Server only (no role may call it): sends the records whose derived part moved on. `known` = what
 * clients were last sent, `now` = what they should have.
 */
export const refreshSessions = (
  state: (campaignId: string) => { known: SessionRecord[]; now: SessionRecord[] },
) =>
  defineCommand({
    name: REFRESH_SESSIONS,
    input: z.strictObject({ campaignId: z.string() }),
    roles: [],
    execute({ campaignId }, env): void {
      const { known, now } = state(campaignId);
      const changes = sessionChanges(known, now);
      if (changes.length === 0) return;
      env.emit({
        type: SessionsRefreshed.type,
        campaignId,
        payload: { sessionIds: changes.map((c) => c.id) },
        changes,
        // Else an empty frame would tell players of a hidden roll.
        quietWhenUnchanged: true,
      });
    },
  });
