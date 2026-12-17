// Row ↔ record mapping and lookups for map notes. Kept free of command imports: the scene hook
// line and the overview commands load `lifecycle.ts`, which reads through here.
import {
  capMessage,
  MAP_NOTE_TYPE,
  type MapNoteRecord,
  NOTES_PER_CAMPAIGN_MAX,
  NOTES_PER_SCENE_MAX,
} from "@shared/map-notes/schemas";
import { and, asc, count, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import { conflict } from "../../commands/errors";
import type { Db, Tx } from "../../db/client";
import { mapNote } from "../../db/schema";
import type { RecordChange } from "../../events/types";

type NoteRow = typeof mapNote.$inferSelect;
type Read = Pick<Tx, "select">;

export const toNoteRecord = (r: NoteRow): MapNoteRecord => ({
  ...r,
  imageAssetIds: [...r.imageAssetIds],
});

export const noteChange = (
  before: MapNoteRecord | null,
  after: MapNoteRecord | null,
): RecordChange => ({
  type: MAP_NOTE_TYPE,
  id: (after ?? before)?.id as string,
  before,
  after,
});

/** A note by ID, any campaign (callers compare `campaignId`), or null. */
export function findNote(tx: Read, id: string): MapNoteRecord | null {
  const r = tx.select().from(mapNote).where(eq(mapNote.id, id)).get();
  return r ? toNoteRecord(r) : null;
}

export const readNote = (tx: Read, id: string): MapNoteRecord => findNote(tx, id) as MapNoteRecord;

/** A scene's or overview's notes in `seq` order. */
export function notesOf(tx: Read, sceneId: string): MapNoteRecord[] {
  return tx
    .select()
    .from(mapNote)
    .where(eq(mapNote.sceneId, sceneId))
    .orderBy(asc(mapNote.seq))
    .all()
    .map(toNoteRecord);
}

/** FR-MAPN-08: DM notes (author null) and player notes are counted apart. */
export type NoteAuthorKind = "dm" | "player";

export function countNotes(
  tx: Read,
  where: { sceneId: string } | { campaignId: string },
  kind: NoteAuthorKind,
): number {
  const author: SQL =
    kind === "dm" ? isNull(mapNote.authorPlayerId) : isNotNull(mapNote.authorPlayerId);
  const place =
    "sceneId" in where
      ? eq(mapNote.sceneId, where.sceneId)
      : eq(mapNote.campaignId, where.campaignId);
  return tx.select({ n: count() }).from(mapNote).where(and(place, author)).get()?.n ?? 0;
}

/** FR-MAPN-08: ≤ 100 per scene, ≤ 2,000 per campaign, DM and player notes counted apart. */
export function assertNoteCaps(
  tx: Read,
  cid: string,
  sceneId: string | null,
  kind: NoteAuthorKind,
  adding: number,
): void {
  if (sceneId !== null && countNotes(tx, { sceneId }, kind) + adding > NOTES_PER_SCENE_MAX) {
    throw conflict(capMessage(NOTES_PER_SCENE_MAX));
  }
  if (countNotes(tx, { campaignId: cid }, kind) + adding > NOTES_PER_CAMPAIGN_MAX) {
    throw conflict(capMessage(NOTES_PER_CAMPAIGN_MAX));
  }
}

/** Provider: the campaign's notes (or one scene's); the scene gate and the DM window cut them. */
export const campaignNotes = (db: Db, cid: string, scope?: { sceneId: string }): MapNoteRecord[] =>
  db
    .select()
    .from(mapNote)
    .where(
      scope
        ? and(eq(mapNote.campaignId, cid), eq(mapNote.sceneId, scope.sceneId))
        : eq(mapNote.campaignId, cid),
    )
    .orderBy(asc(mapNote.seq))
    .all()
    .map(toNoteRecord);
