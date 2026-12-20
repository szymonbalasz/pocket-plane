// The Encounters list's organisation (FR-CBT-183–187), REST only, DM only: folders (nest 5 levels,
// a delete moves the contents up a level), one order per level across encounters and folders
// (the Scenes list's rules, FR-MAP-116), duplicate, and a planned encounter's scene link.
import {
  CreateEncounterFolderBody,
  copyName,
  ENCOUNTER_FOLDER_TYPE,
  type EncounterFolderRecord,
  type EncounterListKind,
  EncounterSceneBody,
  encounterRank,
  encounterTail,
  MoveEncounterListBody,
  RenameEncounterFolderBody,
} from "@shared/combat-tracker/encounter-list";
import {
  ENCOUNTER_NAME_MAX,
  type EncounterRecord,
  OPEN_ENCOUNTERS_MAX,
} from "@shared/combat-tracker/schemas";
import {
  EncounterDuplicated,
  EncounterFolderCreated,
  EncounterFolderDeleted,
  EncounterFolderRenamed,
  EncounterListMoved,
  EncounterSceneSet,
} from "@shared/events/combat-tracker";
import {
  canMoveFolder,
  canNestIn,
  FOLDER_DEPTH_MAX,
  folderSubtree,
  listOrder,
} from "@shared/scenes-map/list-tree";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { type CommandEnv, defineCommand, IdSchema } from "../../commands/commands";
import { conflict, notFound } from "../../commands/errors";
import type { Tx } from "../../db/client";
import {
  encounter,
  encounterEntry,
  encounterEntrySeqNext,
  encounterFolder,
  encounterFolderSeqNext,
  encounterSeqNext,
} from "../../db/schema";
import type { Actor, RecordChange } from "../../events/types";
import { getScene } from "../scenes-map/rows";
import {
  campaignOf,
  encounterChange,
  entriesOf,
  entryChange,
  getEncounter,
  readEncounter,
  toEntryRecord,
} from "./rows";

export const ENCOUNTER_LIST_REST = {
  createFolder: "cbt.createEncounterFolder",
  renameFolder: "cbt.renameEncounterFolder",
  deleteFolder: "cbt.deleteEncounterFolder",
  move: "cbt.moveEncounterListEntry",
  duplicate: "cbt.duplicateEncounter",
  setScene: "cbt.setEncounterScene",
} as const;

const TOO_DEEP = `Folders nest at most ${FOLDER_DEPTH_MAX} levels`;

type Read = Pick<Tx, "select">;
type FolderRow = typeof encounterFolder.$inferSelect;

export const toEncounterFolderRecord = (r: FolderRow): EncounterFolderRecord => ({
  ...r,
  parentId: r.parentId ?? null,
});

export const encounterFolderChange = (
  before: EncounterFolderRecord | null,
  after: EncounterFolderRecord | null,
): RecordChange => ({
  type: ENCOUNTER_FOLDER_TYPE,
  id: (after ?? before)?.id as string,
  before,
  after,
});

export function encounterFolderRecords(tx: Read, cid: string): EncounterFolderRecord[] {
  return tx
    .select()
    .from(encounterFolder)
    .where(eq(encounterFolder.campaignId, cid))
    .all()
    .map(toEncounterFolderRecord);
}

function readFolder(tx: Read, id: string): EncounterFolderRecord {
  return toEncounterFolderRecord(
    tx.select().from(encounterFolder).where(eq(encounterFolder.id, id)).get() as FolderRow,
  );
}

/** A folder of the campaign, or `not_found`. */
export function getEncounterFolder(tx: Read, cid: string, id: string): EncounterFolderRecord {
  const r = tx
    .select()
    .from(encounterFolder)
    .where(and(eq(encounterFolder.id, id), eq(encounterFolder.campaignId, cid)))
    .get();
  if (!r) throw notFound("Folder not found");
  return toEncounterFolderRecord(r);
}

// ---------- one level of the list ----------

interface ListEntry {
  kind: EncounterListKind;
  id: string;
  parentId: string | null;
  position: number;
  isFolder: boolean;
  name: string;
  seq: number;
  rank?: number;
  /** 1 = an ended encounter: trails the level, never numbered (FR-CBT-184). */
  tail?: number;
}

/** The entries a level numbers: everything but ended encounters (FR-CBT-184). */
const arrangeable = (entries: readonly ListEntry[]) => entries.filter((e) => !e.tail);

/** The entries directly in `parentId` (null = root), in list order (FR-CBT-184). */
export function encounterEntriesIn(tx: Read, cid: string, parentId: string | null): ListEntry[] {
  const folders = tx
    .select()
    .from(encounterFolder)
    .where(
      and(
        eq(encounterFolder.campaignId, cid),
        parentId === null
          ? isNull(encounterFolder.parentId)
          : eq(encounterFolder.parentId, parentId),
      ),
    )
    .all();
  const encounters = tx
    .select()
    .from(encounter)
    .where(
      and(
        eq(encounter.campaignId, cid),
        parentId === null ? isNull(encounter.folderId) : eq(encounter.folderId, parentId),
      ),
    )
    .all();
  return [
    ...folders.map(
      (f): ListEntry => ({
        kind: "folder",
        id: f.id,
        parentId: f.parentId ?? null,
        position: f.position,
        isFolder: true,
        name: f.name,
        seq: f.seq,
      }),
    ),
    ...encounters.map(
      (e): ListEntry => ({
        kind: "encounter",
        id: e.id,
        parentId: e.folderId ?? null,
        // An ended one's stored place no longer counts: it trails, newest first.
        position: encounterTail(e) ? 0 : e.position,
        isFolder: false,
        name: e.name,
        seq: e.seq,
        rank: encounterRank(e),
        tail: encounterTail(e),
      }),
    ),
  ].sort(listOrder);
}

/** Last in an arranged level; 0 in a level never arranged (it keeps the default order). */
export function nextEncounterPosition(tx: Read, cid: string, parentId: string | null): number {
  const top = Math.max(
    0,
    ...arrangeable(encounterEntriesIn(tx, cid, parentId)).map((e) => e.position),
  );
  return top === 0 ? 0 : top + 1;
}

/** Writes `entries` as the level `parentId`; only rows that change are written and returned. */
function placeEntries(
  { tx, ctx }: Pick<CommandEnv, "tx" | "ctx">,
  entries: readonly ListEntry[],
  parentId: string | null,
  numbered: boolean,
): RecordChange[] {
  const updatedAt = ctx.clock.iso();
  return entries.flatMap((e, i) => {
    const position = numbered ? i + 1 : e.position;
    if (position === e.position && parentId === e.parentId) return [];
    if (e.kind === "encounter") {
      const before = readEncounter(tx, e.id);
      // `updatedAt` stays: the list place isn't an edit of the encounter.
      tx.update(encounter)
        .set({ folderId: parentId, position })
        .where(eq(encounter.id, e.id))
        .run();
      return [encounterChange(before, readEncounter(tx, e.id))];
    }
    const before = readFolder(tx, e.id);
    tx.update(encounterFolder)
      .set({ parentId, position, updatedAt })
      .where(eq(encounterFolder.id, e.id))
      .run();
    return [encounterFolderChange(before, readFolder(tx, e.id))];
  });
}

/** Ended encounters joining `parentId`: the folder changes, nothing is numbered. */
function rehomeEnded(
  tx: Tx,
  entries: readonly ListEntry[],
  parentId: string | null,
): RecordChange[] {
  return entries.flatMap((e) => {
    if (e.kind !== "encounter" || e.parentId === parentId) return [];
    const before = readEncounter(tx, e.id);
    tx.update(encounter).set({ folderId: parentId }).where(eq(encounter.id, e.id)).run();
    return [encounterChange(before, readEncounter(tx, e.id))];
  });
}

/** The folder a new or moved encounter joins: checked, or null for the root. */
export function folderFor(tx: Read, cid: string, folderId: string | null | undefined) {
  return folderId ? getEncounterFolder(tx, cid, folderId).id : null;
}

// ---------- folders ----------

export const createEncounterFolder = defineCommand({
  name: ENCOUNTER_LIST_REST.createFolder,
  input: CreateEncounterFolderBody,
  execute({ name, parentId }, { tx, ctx, actor, emit }): EncounterFolderRecord {
    const cid = campaignOf(actor);
    const parent = folderFor(tx, cid, parentId);
    if (!canNestIn(encounterFolderRecords(tx, cid), parent)) throw conflict(TOO_DEEP);
    const id = ctx.ids.next();
    const now = ctx.clock.iso();
    tx.insert(encounterFolder)
      .values({
        id,
        campaignId: cid,
        parentId: parent,
        position: nextEncounterPosition(tx, cid, parent),
        seq: encounterFolderSeqNext,
        name,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const after = readFolder(tx, id);
    emit({
      type: EncounterFolderCreated.type,
      campaignId: cid,
      payload: { folderId: id },
      changes: [encounterFolderChange(null, after)],
    });
    return after;
  },
});

export const renameEncounterFolder = defineCommand({
  name: ENCOUNTER_LIST_REST.renameFolder,
  input: RenameEncounterFolderBody.extend({ id: IdSchema }),
  execute({ id, name }, { tx, ctx, actor, emit }): EncounterFolderRecord {
    const cid = campaignOf(actor);
    const before = getEncounterFolder(tx, cid, id);
    if (before.name === name) return before;
    tx.update(encounterFolder)
      .set({ name, updatedAt: ctx.clock.iso() })
      .where(eq(encounterFolder.id, id))
      .run();
    const after = readFolder(tx, id);
    emit({
      type: EncounterFolderRenamed.type,
      campaignId: cid,
      payload: { folderId: id },
      changes: [encounterFolderChange(before, after)],
    });
    return after;
  },
});

/** FR-CBT-183: the folder's encounters and subfolders move up to its parent, in its place. */
export const deleteEncounterFolder = defineCommand({
  name: ENCOUNTER_LIST_REST.deleteFolder,
  input: z.strictObject({ id: IdSchema }),
  execute({ id }, env): void {
    const { tx, actor, emit } = env;
    const cid = campaignOf(actor);
    const before = getEncounterFolder(tx, cid, id);
    const contents = encounterEntriesIn(tx, cid, id);
    const level = arrangeable(encounterEntriesIn(tx, cid, before.parentId)).flatMap((e) =>
      e.id === id ? arrangeable(contents) : [e],
    );
    const arranged = level.some((e) => e.position !== 0);
    const changes = [
      ...placeEntries(env, level, before.parentId, arranged),
      ...rehomeEnded(
        tx,
        contents.filter((e) => e.tail),
        before.parentId,
      ),
    ];
    tx.delete(encounterFolder).where(eq(encounterFolder.id, id)).run();
    emit({
      type: EncounterFolderDeleted.type,
      campaignId: cid,
      payload: { folderId: id },
      changes: [...changes, encounterFolderChange(before, null)],
    });
  },
});

/**
 * FR-CBT-184: moves an encounter or a folder into `parentId` before `beforeId`, and numbers that
 * level's arranged entries (ended encounters trail and are never numbered, so a move never
 * touches the archive). The spot it already holds → no event. A folder never goes into itself or
 * below the depth cap. An ended encounter only changes folder.
 */
export const moveEncounterListEntry = defineCommand({
  name: ENCOUNTER_LIST_REST.move,
  input: MoveEncounterListBody,
  execute({ kind, id, parentId, beforeId }, env): void {
    const { tx, actor, emit } = env;
    const cid = campaignOf(actor);
    const from =
      kind === "encounter"
        ? getEncounter(tx, cid, id).folderId
        : getEncounterFolder(tx, cid, id).parentId;
    if (parentId !== null) getEncounterFolder(tx, cid, parentId);
    if (kind === "folder") {
      const folders = encounterFolderRecords(tx, cid);
      if (parentId !== null && folderSubtree(folders, id).has(parentId)) {
        throw conflict("A folder can't go inside itself");
      }
      if (!canMoveFolder(folders, id, parentId)) throw conflict(TOO_DEEP);
    }
    const moved = encounterEntriesIn(tx, cid, from).find((e) => e.id === id);
    if (!moved) throw notFound("Entry not found");
    // An ended encounter only changes folder: it trails its level, newest first.
    if (moved.tail) {
      if (from === parentId) return;
      emit({
        type: EncounterListMoved.type,
        campaignId: cid,
        payload: { kind, id },
        changes: rehomeEnded(tx, [moved], parentId),
      });
      return;
    }
    const all = encounterEntriesIn(tx, cid, parentId);
    const target = arrangeable(all);
    const others = target.filter((e) => e.id !== id);
    // Before an ended one = after every arranged entry (the ended ones trail).
    const beforeEnded = all.some((e) => e.id === beforeId && e.tail);
    const at =
      beforeId === null || beforeEnded ? others.length : others.findIndex((e) => e.id === beforeId);
    if (at < 0) throw conflict("The encounter list changed; try again");
    const level = [...others.slice(0, at), moved, ...others.slice(at)];
    if (from === parentId && level.every((e, i) => e.id === target[i]?.id)) return;
    emit({
      type: EncounterListMoved.type,
      campaignId: cid,
      payload: { kind, id },
      changes: placeEntries(env, level, parentId, true),
    });
  },
});

// ---------- duplicate, scene link ----------

/** FR-CBT-01: planned + started count against the cap. */
export function assertOpenRoom(tx: Read, cid: string): void {
  const open = tx
    .select({ id: encounter.id })
    .from(encounter)
    .where(and(eq(encounter.campaignId, cid), ne(encounter.status, "ended")))
    .all().length;
  if (open >= OPEN_ENCOUNTERS_MAX) {
    throw conflict(`At most ${OPEN_ENCOUNTERS_MAX} open encounters per campaign`);
  }
}

/**
 * FR-CBT-186: a planned copy of any encounter, planned, started or ended: "‹name› (copy)", same
 * entries (HP mode, side), party, builder options, folder and scene link (a started / ended one's
 * scene is where it was fought). Joins its folder as a new encounter does.
 */
export const duplicateEncounter = defineCommand({
  name: ENCOUNTER_LIST_REST.duplicate,
  input: z.strictObject({ id: IdSchema }),
  execute({ id: sourceId }, env): EncounterRecord {
    const { tx, ctx, actor, emit } = env;
    const cid = campaignOf(actor);
    const src = getEncounter(tx, cid, sourceId);
    assertOpenRoom(tx, cid);
    const id = ctx.ids.next();
    const now = ctx.clock.iso();
    tx.insert(encounter)
      .values({
        id,
        campaignId: cid,
        seq: encounterSeqNext,
        name: copyName(src.name, ENCOUNTER_NAME_MAX),
        status: "planned",
        sceneId: src.sceneId,
        partyCharacterIds: src.partyCharacterIds,
        createTokens: src.createTokens,
        addHidden: src.addHidden,
        round: 0,
        folderId: src.folderId,
        position: nextEncounterPosition(tx, cid, src.folderId),
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const after = readEncounter(tx, id);
    const entries = entriesOf(tx, src).map((e) => {
      const row = tx
        .insert(encounterEntry)
        .values({
          id: ctx.ids.next(),
          encounterId: id,
          seq: encounterEntrySeqNext,
          definitionId: e.definitionId,
          quantity: e.quantity,
          hpMode: e.hpMode,
          side: e.side,
        })
        .returning()
        .get();
      return entryChange(null, toEntryRecord(row, cid));
    });
    emit({
      type: EncounterDuplicated.type,
      campaignId: cid,
      payload: { encounterId: id, sourceId },
      changes: [encounterChange(null, after), ...entries],
    });
    return after;
  },
});

/** FR-CBT-187: the scene a planned encounter is for (null clears); Start still uses the viewed one. */
export const setEncounterScene = defineCommand({
  name: ENCOUNTER_LIST_REST.setScene,
  input: EncounterSceneBody.extend({ id: IdSchema }),
  execute({ id, sceneId }, { tx, ctx, actor, emit }): EncounterRecord {
    const cid = campaignOf(actor);
    const before = getEncounter(tx, cid, id);
    if (before.status !== "planned") throw conflict("Only a planned encounter can be changed");
    const next = sceneId === null ? null : getScene(tx as Tx, cid, sceneId).id;
    if (next === before.sceneId) return before;
    tx.update(encounter)
      .set({ sceneId: next, updatedAt: ctx.clock.iso() })
      .where(eq(encounter.id, id))
      .run();
    const after = readEncounter(tx, id);
    emit({
      type: EncounterSceneSet.type,
      campaignId: cid,
      payload: { encounterId: id, sceneId: next },
      changes: [encounterChange(before, after)],
    });
    return after;
  },
});

/** Where a new encounter goes (FR-CBT-183) and its scene (FR-CBT-187): checked insert values. */
export function placeNewEncounter(
  tx: Read,
  actor: Actor,
  input: { folderId?: string | null; sceneId?: string | null },
): { folderId: string | null; position: number; sceneId: string | null } {
  const cid = campaignOf(actor);
  const folderId = folderFor(tx, cid, input.folderId);
  return {
    folderId,
    position: nextEncounterPosition(tx, cid, folderId),
    sceneId: input.sceneId ? getScene(tx as Tx, cid, input.sceneId).id : null,
  };
}
