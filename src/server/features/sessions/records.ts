// Record types `session` and `session-dm-note` (SESS §8). `session`: campaign scope, lazy `"all"`; a
// player never gets an upcoming one, by the record's own flag, never the clock. `session-dm-note`: the
// DM's, loaded by ID.
import {
  SESSION_DM_NOTE_TYPE,
  SESSION_TYPE,
  SessionDmNoteRecord,
  SessionRecord,
} from "@shared/sessions/schemas";
import { and, eq, inArray } from "drizzle-orm";
import { session } from "../../db/schema";
import { defineRecordType } from "../../ws/records";
import { type Read, type SessionRow, sessionRows } from "./build";

export const sessionType = (records: (db: Read, campaignId: string) => SessionRecord[]) =>
  defineRecordType<SessionRecord>({
    type: SESSION_TYPE,
    scope: "campaign",
    lazy: "all",
    schema: SessionRecord,
    idOf: (r) => r.id,
    campaignOf: (r) => r.campaignId,
    visibility: (r) => (r.upcoming ? "hidden" : "redacted"),
    redact: (r) => r.player,
    dmRedact: (r) => r.dm,
    snapshot: ({ db }, v) => records(db, v.campaignId),
  });

export const toDmNote = (r: SessionRow): SessionDmNoteRecord => ({
  id: r.id,
  campaignId: r.campaignId,
  text: r.dmNote,
  version: r.dmNoteVersion,
});

export const sessionDmNoteType = defineRecordType<SessionDmNoteRecord>({
  type: SESSION_DM_NOTE_TYPE,
  scope: "campaign",
  audience: "dm",
  lazy: "ids",
  schema: SessionDmNoteRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  visibility: () => "hidden",
  dmRedact: ({ campaignId: _, ...wire }) => wire,
  snapshot: ({ db }, v) => sessionRows(db, v.campaignId).map(toDmNote),
  byIds: ({ db }, v, ids) =>
    db
      .select()
      .from(session)
      .where(and(eq(session.campaignId, v.campaignId), inArray(session.id, [...ids])))
      .all()
      .map(toDmNote),
});
