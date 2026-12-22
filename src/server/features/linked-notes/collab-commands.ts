// linked-notes co-writing intents (ADR-0078, slice N2): `notes.open` / `push` / `close` for the DM
// and every player, over a live connection only (an editor ID is bound to one connection, which
// may hold several, FR-NOTES-14, FR-TLINE-23). Each first prunes gone connections. A push is stored as one `note_change` row in
// its own transaction (FR-NOTES-19); the cached text moves after the commit (CON-23).
import {
  CloseNoteIntent,
  NOTE_EDITOR_IN_USE,
  NOTE_EDITOR_MISMATCH,
  NOTE_NOT_OPEN,
  NOTE_OPEN_LIMIT,
  NOTES_FOLD_EVERY,
  NOTES_OPEN_MAX,
  NOTES_TOUCH_MS,
  type NoteUpdate,
  OpenNoteIntent,
  type OpenNoteResult,
  PushNoteIntent,
  type PushNoteResult,
} from "@shared/linked-notes/collab";
import { NoteEdited, NotesHereChanged } from "@shared/linked-notes/events";
import {
  NOTE_BODY_MAX_BYTES,
  NOTE_BODY_TOO_BIG,
  NOTE_NOT_FOUND,
  NOTE_TYPE,
} from "@shared/linked-notes/schemas";
import { fold } from "@shared/search/match";
import { eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { note, noteChange } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { changesFor, editorsOf, type NotesRuntime, pruneChanges, updatesSince } from "./collab";
import { backlinksKey, backlinksOf, syncLinks } from "./links";
import { getNoteRow, type NoteRow, toNoteRecord } from "./rows";

export const NOTES_COLLAB_INTENTS = {
  open: "notes.open",
  push: "notes.push",
  close: "notes.close",
} as const;

const TABLE = ["dm", "player"] as const;

function campaignOf(env: CommandEnv): string {
  if (!env.actor.campaignId) throw conflict("No active campaign");
  return env.actor.campaignId;
}

/** Notes are co-written over a live WS connection only. */
function connOf(env: CommandEnv): string {
  if (!env.originConnId) throw invalid("Notes are edited over a live connection");
  return env.originConnId;
}

/** A live note of the actor's campaign, else `not_found` (missing, other campaign or binned). */
function liveNote(env: CommandEnv, cid: string, id: string): NoteRow {
  const row = getNoteRow(env.tx, cid, id);
  if (!row || row.deletedAt !== null) throw notFound(NOTE_NOT_FOUND);
  return row;
}

const role = (env: CommandEnv): "dm" | "player" => (env.actor.role === "player" ? "player" : "dm");
const playerOf = (env: CommandEnv) => (role(env) === "player" ? env.actor.playerId : null);

/** Prunes the campaign's gone connections; the notes whose editors changed join `here`. */
function prune(rt: NotesRuntime, cid: string, here: Set<string>): void {
  for (const id of rt.prune(cid)) here.add(id);
}

function emitHere(env: CommandEnv, cid: string, here: Set<string>): void {
  if (here.size === 0) return;
  env.emit({
    type: NotesHereChanged.type,
    campaignId: cid,
    payload: { noteIds: [...here].sort() },
    changes: [],
  });
}

/**
 * FR-NOTES-13, -16, -18, FR-TLINE-23: adds editor `clientId` on this connection to a live note;
 * the connection's other editors of it stay. An editor ID on another connection: the same
 * person's (a stale tab after a reconnect) moves here; anyone else's → `invalid`. ≤ 8 editors per
 * connection (`conflict`), a re-opened one counted once. Result: the updates since `version` when still kept, else the text.
 */
export function openNote(rt: NotesRuntime) {
  return defineCommand({
    name: NOTES_COLLAB_INTENTS.open,
    input: OpenNoteIntent,
    roles: TABLE,
    execute({ noteId, clientId, version }, env): OpenNoteResult {
      const cid = campaignOf(env);
      const connId = connOf(env);
      const here = new Set<string>();
      prune(rt, cid, here);
      const row = liveNote(env, cid, noteId);
      const session = rt.session(env.tx, row);
      const me = { role: role(env), playerId: playerOf(env) };
      const had = session.subs.get(clientId);
      if (had && had.connId !== connId && (had.role !== me.role || had.playerId !== me.playerId))
        throw invalid(NOTE_EDITOR_IN_USE);
      if (had?.connId !== connId && rt.openCount(connId) >= NOTES_OPEN_MAX)
        throw conflict(NOTE_OPEN_LIMIT);
      const since =
        version === undefined ? null : updatesSince(env.tx, noteId, version, session.version);
      const backlinks = backlinksOf(env.tx, cid, noteId);
      session.subs.set(clientId, { connId, ...me, clientId, backlinks: backlinksKey(backlinks) });
      here.add(noteId);
      emitHere(env, cid, here);
      const who = rt.here(noteId);
      return since === null
        ? {
            mode: "doc",
            version: session.version,
            doc: session.text.toString(),
            here: who,
            backlinks,
          }
        : { mode: "updates", version: session.version, updates: since, here: who, backlinks };
    },
  });
}

/**
 * FR-NOTES-14, -19, -21, FR-TLINE-24: updates from one of this connection's editors (the one
 * their `clientId` names), at the note's current version.
 * Stale → the updates since (`accepted: false`), or `reload` when gone or ahead. Over 32 KiB →
 * `invalid` "Note is full", nothing stored. Accepted → one `note_change` row and `note.version`
 * in this transaction; `updatedAt` at most once a minute; every 100 changes the body folds and
 * the rows are pruned.
 */
export function pushNote(rt: NotesRuntime) {
  return defineCommand({
    name: NOTES_COLLAB_INTENTS.push,
    input: PushNoteIntent,
    roles: TABLE,
    execute({ noteId, version, updates }, env): PushNoteResult {
      const cid = campaignOf(env);
      const connId = connOf(env);
      const here = new Set<string>();
      prune(rt, cid, here);
      emitHere(env, cid, here);
      const row = liveNote(env, cid, noteId);
      const opened = rt.sessions.get(noteId);
      const mine = opened ? editorsOf(opened, connId) : [];
      if (mine.length === 0) throw invalid(NOTE_NOT_OPEN);
      const sub = mine.find((e) => updates.every((u) => u.clientId === e.clientId));
      if (!sub) throw invalid(NOTE_EDITOR_MISMATCH);
      const session = rt.session(env.tx, row);
      if (version !== session.version) {
        const since = updatesSince(env.tx, noteId, version, session.version);
        return since === null
          ? { accepted: false, reload: true }
          : { accepted: false, updates: since };
      }
      let text = session.text;
      for (const u of updates) text = changesFor(text, u.changes).apply(text);
      const body = text.toString();
      if (Buffer.byteLength(body, "utf8") > NOTE_BODY_MAX_BYTES) throw invalid(NOTE_BODY_TOO_BIG);

      const now = env.ctx.clock.iso();
      const next = version + updates.length;
      const stored: NoteUpdate[] = updates.map((u) => ({
        clientId: u.clientId,
        changes: u.changes,
      }));
      env.tx
        .insert(noteChange)
        .values({ noteId, version, clientId: sub.clientId, changes: stored, at: now })
        .run();
      const touch =
        // biome-ignore lint/style/noRestrictedGlobals: parses a stored stamp; "now" comes from ctx.clock.
        env.ctx.clock.now() - Date.parse(row.updatedAt) >= NOTES_TOUCH_MS;
      const folds = next - row.bodyVersion >= NOTES_FOLD_EVERY;
      env.tx
        .update(note)
        .set({
          version: next,
          ...(touch
            ? { updatedAt: now, updatedByRole: sub.role, updatedByPlayerId: sub.playerId }
            : {}),
          ...(folds ? { body, bodyFold: fold(body), bodyVersion: next } : {}),
        })
        .where(eq(note.id, noteId))
        .run();
      if (folds) pruneChanges(env.tx, noteId, next);
      // N5 (FR-NOTES-07, -12): the link rows follow the text in the same transaction.
      const linksChanged = syncLinks(env.tx, noteId, body);
      const changes: RecordChange[] = [];
      if (touch) {
        const after = getNoteRow(env.tx, cid, noteId) as NoteRow;
        changes.push({
          type: NOTE_TYPE,
          id: noteId,
          before: toNoteRecord(row),
          after: toNoteRecord(after),
        });
      }
      rt.pending.set(noteId, { version: next, text });
      env.emit({
        type: NoteEdited.type,
        campaignId: cid,
        payload: {
          noteId,
          from: version,
          clientId: sub.clientId,
          updates: stored,
          ...(linksChanged ? { linksChanged: true as const } : {}),
        },
        changes,
      });
      return { accepted: true };
    },
  });
}

/**
 * FR-NOTES-16, FR-TLINE-24: closes this connection's editor `clientId`, or all it has on the note
 * when absent; not open here → ack, nothing changes.
 */
export function closeNote(rt: NotesRuntime) {
  return defineCommand({
    name: NOTES_COLLAB_INTENTS.close,
    input: CloseNoteIntent,
    roles: TABLE,
    execute({ noteId, clientId }, env): void {
      const cid = campaignOf(env);
      const connId = connOf(env);
      const here = new Set<string>();
      prune(rt, cid, here);
      if (!getNoteRow(env.tx, cid, noteId)) throw notFound(NOTE_NOT_FOUND);
      const session = rt.sessions.get(noteId);
      if (session) {
        const closing = editorsOf(session, connId).filter(
          (e) => clientId === undefined || e.clientId === clientId,
        );
        for (const e of closing) session.subs.delete(e.clientId);
        if (session.subs.size === 0) rt.sessions.delete(noteId);
        else if (closing.length > 0) here.add(noteId);
      }
      emitHere(env, cid, here);
    },
  });
}
