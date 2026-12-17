// Map notes follow their battle scene or overview (FR-MAPN-23, -24): a line in scenes-map's
// `sceneHooks` for battle scenes, and two helpers the overview commands call. `scene_id` names
// either kind, so there is no FK cascade: the rows are deleted here, in the command's transaction.
// Kept free of command imports. Writes through `tx` only; never emits.
import type { SceneRecord } from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { mapNote, mapNoteSeqNext } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import type { SceneHook, SceneHookEnv } from "../scenes-map/scene-hooks";
import { assertNoteCaps, noteChange, notesOf, readNote } from "./rows";

type Env = Pick<CommandEnv, "tx" | "ctx">;

/** FR-MAPN-23: deletes a scene's or overview's notes; returns their delete changes. */
export function deleteNotesOf(tx: Env["tx"], sceneId: string): RecordChange[] {
  const notes = notesOf(tx, sceneId);
  if (notes.length === 0) return [];
  tx.delete(mapNote).where(eq(mapNote.sceneId, sceneId)).run();
  return notes.map((n) => noteChange(n, null));
}

/**
 * FR-MAPN-24: copies the DM's notes (new IDs, hidden state, text, pictures and author name kept)
 * onto the copy; players' notes stay behind. Over the campaign's DM-note cap → `conflict`.
 */
export function copyDmNotes(
  env: Env,
  campaignId: string,
  sourceId: string,
  copyId: string,
): RecordChange[] {
  const { tx, ctx } = env;
  const notes = notesOf(tx, sourceId).filter((n) => n.authorPlayerId === null);
  if (notes.length === 0) return [];
  assertNoteCaps(tx, campaignId, null, "dm", notes.length);
  const now = ctx.clock.iso();
  return notes.map(({ seq: _seq, id: _id, ...n }) => {
    const id = ctx.ids.next();
    tx.insert(mapNote)
      .values({ ...n, id, sceneId: copyId, seq: mapNoteSeqNext, createdAt: now, updatedAt: now })
      .run();
    return noteChange(null, readNote(tx, id));
  });
}

export const mapNotesSceneHook: SceneHook = {
  name: "map-notes.scene-notes",
  duplicated: (env: SceneHookEnv, source: SceneRecord, copy: SceneRecord) =>
    copyDmNotes(env, copy.campaignId, source.id, copy.id),
  deleting: (env: SceneHookEnv, scene: SceneRecord) => deleteNotesOf(env.tx, scene.id),
};
