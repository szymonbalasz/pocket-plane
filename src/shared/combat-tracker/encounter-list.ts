// The Encounters list's organisation (FR-CBT-183–190): folders, arranging, the scene link and
// duplicate. Wire records and REST bodies; the tree and order rules are the Scenes list's
// (`@shared/scenes-map/list-tree`), with planned before ended, newest first, in a level never
// arranged.
import { FolderName } from "@shared/scenes-map/schemas";
import { z } from "zod";
import { EncounterBody, type EncounterRecord } from "./schemas";

export const ENCOUNTER_FOLDER_TYPE = "encounter-folder";

const Id = z.string().min(1).max(64);

/** FR-CBT-183: DM only; nests like a scene folder (5 levels). */
export const EncounterFolderRecord = z.object({
  id: z.string(),
  campaignId: z.string(),
  parentId: z.string().nullable(),
  position: z.int(),
  seq: z.int(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type EncounterFolderRecord = z.infer<typeof EncounterFolderRecord>;

/** POST /api/encounter-folders: `parentId` null or absent = root. */
export const CreateEncounterFolderBody = z.strictObject({
  name: FolderName,
  parentId: Id.nullable().optional(),
});
export type CreateEncounterFolderBody = z.input<typeof CreateEncounterFolderBody>;

/** PATCH /api/encounter-folders/:id. */
export const RenameEncounterFolderBody = z.strictObject({ name: FolderName });
export type RenameEncounterFolderBody = z.input<typeof RenameEncounterFolderBody>;

export const EncounterListKind = z.enum(["encounter", "folder"]);
export type EncounterListKind = z.infer<typeof EncounterListKind>;

/** POST /api/encounter-list/move: into `parentId` (null = root), before `beforeId` (null = last). */
export const MoveEncounterListBody = z.strictObject({
  kind: EncounterListKind,
  id: Id,
  parentId: Id.nullable(),
  beforeId: Id.nullable(),
});
export type MoveEncounterListBody = z.input<typeof MoveEncounterListBody>;

/**
 * POST /api/encounters: the builder body plus where the new encounter goes (FR-CBT-183) and the
 * scene it is for (FR-CBT-187). Both optional; PUT keeps them (whole replace of the builder only).
 */
export const CreateEncounterBody = EncounterBody.extend({
  folderId: Id.nullable().optional(),
  sceneId: Id.nullable().optional(),
});
export type CreateEncounterBody = z.input<typeof CreateEncounterBody>;

/** PUT /api/encounters/:id/scene (FR-CBT-187): planned only; null clears it. */
export const EncounterSceneBody = z.strictObject({ sceneId: Id.nullable() });
export type EncounterSceneBody = z.input<typeof EncounterSceneBody>;

/** FR-CBT-186: the copy's name, "‹name› (copy)", cut to fit the name limit. */
export function copyName(name: string, max: number): string {
  const tail = " (copy)";
  const chars = [...name];
  const room = max - tail.length;
  return `${chars.length > room ? chars.slice(0, room).join("").trimEnd() : name}${tail}`;
}

/**
 * FR-CBT-184: an encounter's order among unarranged ones in its group: newest first. Feeds
 * `TreeItem.rank`; the same on the server and the client.
 */
export const encounterRank = (e: Pick<EncounterRecord, "seq">): number => -e.seq;

/**
 * FR-CBT-184: ended encounters trail their level, newest first, and are never numbered, so
 * arranging touches only planned (and started) encounters and folders, never the archive,
 * however long it grows. Feeds `TreeItem.tail`.
 */
export const encounterTail = (e: Pick<EncounterRecord, "status">): number =>
  e.status === "ended" ? 1 : 0;
