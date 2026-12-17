// Map note commands (MAPN §9, §10; protocol §213): WS intents for the DM and players. Each is one
// transaction: validate → write → one event-log entry → one event (FR-MAPN-26). IDs and time from
// ctx. A player's checks, in order: the note (or scene) must be one they see, else `not_found` (a
// hidden note's ID never answers `forbidden`, MAPN §11); then DM-only fields and ownership, else
// `forbidden`. Other campaigns' scenes, notes and assets → `not_found`.
import {
  MapNoteDeleted,
  MapNoteMoved,
  MapNotePlaced,
  MapNoteUpdated,
  MapNoteVisibilitySet,
} from "@shared/events/map-notes";
import {
  DM_AUTHOR_NAME,
  insideBattleMap,
  MAPN_INTENTS,
  MapNoteIdInput,
  type MapNoteRecord,
  MoveMapNoteInput,
  OVERVIEW_POSITION_MAX,
  type PlaceMapNoteResult,
  SetMapNoteHiddenInput,
} from "@shared/map-notes/schemas";
import type { SceneRecord } from "@shared/scenes-map/schemas";
import { PlaceTrapNoteInput, UpdateTrapNoteInput } from "@shared/traps/trap";
import { and, eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { forbidden, invalid, notFound } from "../../commands/errors";
import type { Tx } from "../../db/client";
import { mapNote, mapNoteSeqNext, overview, player } from "../../db/schema";
import type { Actor } from "../../events/types";
import { requireAsset } from "../assets-pipeline/commands";
import { shownOverviewOf } from "../overview-scenes/rows";
import { activeSceneOf, campaignOf, findScene } from "../scenes-map/rows";
import { assertNoteCaps, findNote, type NoteAuthorKind, noteChange, readNote } from "./rows";

const SCENE_NOT_FOUND = "Scene not found";
/** MAPN §11: the toast's wording on a client ("That map note was removed"). */
const NOTE_NOT_FOUND = "Note not found";

/** What a note sits on: a battle scene (its grid bounds the point) or an overview. */
type Target = { kind: "scene"; id: string; scene: SceneRecord } | { kind: "overview"; id: string };

/** A battle scene or an overview of the campaign, else `not_found`. */
function targetOf(tx: Tx, cid: string, sceneId: string): Target {
  const s = findScene(tx, cid, sceneId);
  if (s) return { kind: "scene", id: s.id, scene: s };
  const o = tx
    .select({ id: overview.id })
    .from(overview)
    .where(and(eq(overview.id, sceneId), eq(overview.campaignId, cid)))
    .get();
  if (o) return { kind: "overview", id: o.id };
  throw notFound(SCENE_NOT_FOUND);
}

/** The shown battle scene or overview (the player scene gate, protocol §190), or null. */
function shownOf(tx: Tx, cid: string): string | null {
  return activeSceneOf(tx, cid)?.id ?? shownOverviewOf(tx, cid)?.id ?? null;
}

/** FR-MAPN-02: a battle scene: inside the map; an overview: ±16384 (also the schema's bound). */
function assertBounds(t: Target, x: number, y: number): void {
  const inside =
    t.kind === "scene"
      ? insideBattleMap(t.scene, x, y)
      : Math.abs(x) <= OVERVIEW_POSITION_MAX && Math.abs(y) <= OVERVIEW_POSITION_MAX;
  if (!inside) throw invalid("Outside the map", [{ path: ["x"], message: "Out of bounds" }]);
}

const kindOf = (authorPlayerId: string | null): NoteAuthorKind =>
  authorPlayerId === null ? "dm" : "player";

/** FR-MAPN-14: every image is the campaign's (`assets.require`), else `not_found` / `invalid`. */
const requireImages = (env: CommandEnv, ids: readonly string[]): string[] =>
  ids.map((id) => requireAsset(env, id).id);

/** FR-MAPN-14: DM only. A player sending pictures (even none) → `forbidden`. */
function refusePlayerImages(actor: Actor, imageAssetIds: unknown): void {
  if (actor.role === "player" && imageAssetIds !== undefined) {
    throw forbidden("Only the DM adds pictures");
  }
}

/** FR-TRAP-12: a trap is the DM's, on DM notes only. A player sending `trap` (even null) → `forbidden`. */
function refusePlayerTrap(actor: Actor, trap: unknown): void {
  if (actor.role === "player" && trap !== undefined) throw forbidden("Only the DM sets traps");
}

/**
 * A note of the campaign the actor sees, else `not_found`: the DM sees every note; a player a
 * note that isn't hidden on the shown scene or overview (FR-MAPN-11).
 */
function getNote(tx: Tx, actor: Actor, noteId: string): MapNoteRecord {
  const cid = campaignOf(actor);
  const n = findNote(tx, noteId);
  if (!n || n.campaignId !== cid) throw notFound(NOTE_NOT_FOUND);
  if (actor.role === "player" && (n.hidden || shownOf(tx, cid) !== n.sceneId)) {
    throw notFound(NOTE_NOT_FOUND);
  }
  return n;
}

/** FR-MAPN-05: the DM edits any note; a player only their own. */
function assertCanEdit(actor: Actor, n: MapNoteRecord): void {
  if (actor.role === "player" && n.authorPlayerId !== actor.playerId) {
    throw forbidden("Not your note");
  }
}

function authorOf(tx: Tx, actor: Actor): { authorPlayerId: string | null; authorName: string } {
  if (actor.role !== "player") return { authorPlayerId: null, authorName: DM_AUTHOR_NAME };
  const row = tx
    .select({ id: player.id, name: player.name })
    .from(player)
    .where(eq(player.id, actor.playerId as string))
    .get();
  if (!row) throw forbidden();
  return { authorPlayerId: row.id, authorName: row.name };
}

const payloadOf = (n: MapNoteRecord) => ({ sceneId: n.sceneId, noteId: n.id });

/**
 * FR-MAPN-01, -02, -03, -08, -09, -10, -14: a DM note starts hidden unless `hidden: false`; a
 * player's is never hidden and carries no pictures. A player places on the shown thing only.
 */
export const placeNote = defineCommand({
  name: MAPN_INTENTS.place,
  input: PlaceTrapNoteInput,
  roles: ["dm", "player"],
  execute(input, env): PlaceMapNoteResult {
    const { tx, ctx, actor, emit } = env;
    const cid = campaignOf(actor);
    const target = targetOf(tx, cid, input.sceneId);
    if (actor.role === "player") {
      if (shownOf(tx, cid) !== target.id) throw notFound(SCENE_NOT_FOUND);
      if (input.hidden !== undefined) throw forbidden("Player notes are always shown");
      refusePlayerImages(actor, input.imageAssetIds);
      refusePlayerTrap(actor, input.trap);
    }
    assertBounds(target, input.x, input.y);
    const author = authorOf(tx, actor);
    assertNoteCaps(tx, cid, target.id, kindOf(author.authorPlayerId), 1);
    const imageAssetIds = requireImages(env, input.imageAssetIds ?? []);
    const id = ctx.ids.next();
    const now = ctx.clock.iso();
    tx.insert(mapNote)
      .values({
        id,
        campaignId: cid,
        sceneId: target.id,
        seq: mapNoteSeqNext,
        x: input.x,
        y: input.y,
        title: input.title,
        text: input.text,
        icon: input.icon,
        ...author,
        hidden: actor.role === "player" ? false : (input.hidden ?? true),
        imageAssetIds,
        createdAt: now,
        updatedAt: now,
        trap: actor.role === "player" ? null : (input.trap ?? null),
      })
      .run();
    const after = readNote(tx, id);
    emit({
      type: MapNotePlaced.type,
      campaignId: cid,
      payload: payloadOf(after),
      changes: [noteChange(null, after)],
    });
    return { noteId: id };
  },
});

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * FR-MAPN-05, -14: changed fields only; pictures DM only. No change → ack, no event.
 * FR-TRAP-12, -13: `trap` DM only, on DM notes; null clears.
 */
export const updateNote = defineCommand({
  name: MAPN_INTENTS.update,
  input: UpdateTrapNoteInput,
  roles: ["dm", "player"],
  execute(input, env): void {
    const { tx, ctx, actor, emit } = env;
    const before = getNote(tx, actor, input.noteId);
    refusePlayerImages(actor, input.imageAssetIds);
    refusePlayerTrap(actor, input.trap);
    assertCanEdit(actor, before);
    // FR-TRAP-12: player notes never carry a trap (the DM editing one may clear nothing into it).
    if (input.trap && before.authorPlayerId !== null) {
      throw forbidden("Only DM notes carry a trap");
    }
    const set: Partial<typeof mapNote.$inferInsert> = {};
    if (input.title !== undefined && input.title !== before.title) set.title = input.title;
    if (input.text !== undefined && input.text !== before.text) set.text = input.text;
    if (input.icon !== undefined && input.icon !== before.icon) set.icon = input.icon;
    if (input.imageAssetIds !== undefined) {
      const ids = requireImages(env, input.imageAssetIds);
      if (!sameList(ids, before.imageAssetIds)) set.imageAssetIds = ids;
    }
    if (input.trap !== undefined && !Bun.deepEquals(input.trap, before.trap ?? null, true)) {
      set.trap = input.trap;
    }
    if (Object.keys(set).length === 0) return;
    tx.update(mapNote)
      .set({ ...set, updatedAt: ctx.clock.iso() })
      .where(eq(mapNote.id, before.id))
      .run();
    const after = readNote(tx, before.id);
    emit({
      type: MapNoteUpdated.type,
      campaignId: before.campaignId,
      payload: payloadOf(after),
      changes: [noteChange(before, after)],
    });
  },
});

/** FR-MAPN-02, -06: who may edit may move; bounds as placing. Same point → ack, no event. */
export const moveNote = defineCommand({
  name: MAPN_INTENTS.move,
  input: MoveMapNoteInput,
  roles: ["dm", "player"],
  execute(input, env): void {
    const { tx, ctx, actor, emit } = env;
    const before = getNote(tx, actor, input.noteId);
    assertCanEdit(actor, before);
    assertBounds(targetOf(tx, before.campaignId, before.sceneId), input.x, input.y);
    if (input.x === before.x && input.y === before.y) return;
    tx.update(mapNote)
      .set({ x: input.x, y: input.y, updatedAt: ctx.clock.iso() })
      .where(eq(mapNote.id, before.id))
      .run();
    const after = readNote(tx, before.id);
    emit({
      type: MapNoteMoved.type,
      campaignId: before.campaignId,
      payload: payloadOf(after),
      changes: [noteChange(before, after)],
    });
  },
});

/**
 * FR-MAPN-09, -13: Show / Hide a DM note. A player's note → `invalid`. A player: `not_found` for
 * a note they can't see (MAPN §11), else `forbidden`. Same state → ack, no event.
 */
export const setNoteHidden = defineCommand({
  name: MAPN_INTENTS.setHidden,
  input: SetMapNoteHiddenInput,
  roles: ["dm", "player"],
  execute(input, env): void {
    const { tx, ctx, actor, emit } = env;
    const before = getNote(tx, actor, input.noteId);
    if (actor.role === "player") throw forbidden("Only the DM shows or hides notes");
    if (before.authorPlayerId !== null) {
      throw invalid("Player notes are always shown", [
        { path: ["noteId"], message: "A player's note" },
      ]);
    }
    if (before.hidden === input.hidden) return;
    tx.update(mapNote)
      .set({ hidden: input.hidden, updatedAt: ctx.clock.iso() })
      .where(eq(mapNote.id, before.id))
      .run();
    const after = readNote(tx, before.id);
    emit({
      type: MapNoteVisibilitySet.type,
      campaignId: before.campaignId,
      payload: payloadOf(after),
      changes: [noteChange(before, after)],
    });
  },
});

/** FR-MAPN-07: no Recycle bin, no undo. */
export const deleteNote = defineCommand({
  name: MAPN_INTENTS.delete,
  input: MapNoteIdInput,
  roles: ["dm", "player"],
  execute(input, env): void {
    const { tx, actor, emit } = env;
    const before = getNote(tx, actor, input.noteId);
    assertCanEdit(actor, before);
    tx.delete(mapNote).where(eq(mapNote.id, before.id)).run();
    emit({
      type: MapNoteDeleted.type,
      campaignId: before.campaignId,
      payload: payloadOf(before),
      changes: [noteChange(before, null)],
    });
  },
});
