// Walk commands (WALK §9). The DM's intents start, pause, resume, stop and pace a walk; the runner's
// `walk.step` moves its members one leg through the ordinary move paths, so fog, guards, combat and
// mirrors treat it as any move. One step is one transaction: everyone moves or nobody does.
import { OverviewItemsMoved } from "@shared/events/overview-scenes";
import { WalkChanged, WalkStepped } from "@shared/events/walks";
import { type OverviewItemRecord, POSITION_MAX } from "@shared/overview-scenes/schemas";
import { footprint, overlapsMap } from "@shared/scenes-map/geometry";
import type { TokenRecord } from "@shared/scenes-map/schemas";
import { nextLeg } from "@shared/walks/legs";
import {
  StartWalkInput,
  WALK_INTENTS,
  WalkIdInput,
  type WalkKind,
  WalkLeaveInput,
  type WalkPoint,
  type WalkRecord,
  WalkSpeedInput,
} from "@shared/walks/schemas";
import { and, eq, inArray } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { overviewItem, token, walk } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { ITEM_LOCKED } from "../overview-scenes/items";
import { getOverview, itemChange, readItem, toItemRecord } from "../overview-scenes/rows";
import { applyMove } from "../scenes-map/commands";
import { campaignOf, getScene, toTokenRecord } from "../scenes-map/rows";
import type { TokenHooks } from "../scenes-map/token-hooks";
import { campaignWalks, findWalk, getWalk, walkChange } from "./rows";

export const WALK_STEP = "walk.step";
const OFF_THE_MAP = "Someone would walk off the map";

type Members =
  | { kind: "overview"; list: OverviewItemRecord[] }
  | { kind: "map"; list: TokenRecord[] };

/** The members still there, in `ids` order. */
function membersOf(
  { tx }: Pick<CommandEnv, "tx">,
  kind: WalkKind,
  sceneId: string,
  ids: readonly string[],
): Members {
  const inOrder = <T extends { id: string }>(rows: T[]) =>
    ids.flatMap((id) => rows.find((r) => r.id === id) ?? []);
  if (kind === "map") {
    const where = and(eq(token.sceneId, sceneId), inArray(token.id, [...ids]));
    return { kind, list: inOrder(tx.select().from(token).where(where).all().map(toTokenRecord)) };
  }
  const where = and(eq(overviewItem.overviewId, sceneId), inArray(overviewItem.id, [...ids]));
  return {
    kind,
    list: inOrder(tx.select().from(overviewItem).where(where).all().map(toItemRecord)),
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** The lead's point on the path's terms, and its side. */
function leadOf(m: Members): { at: WalkPoint; side: number } {
  if (m.kind === "map") {
    const t = m.list[0] as TokenRecord;
    return { at: { x: t.col, y: t.row }, side: footprint(t.size) };
  }
  const i = m.list[0] as OverviewItemRecord;
  const side = i.w ?? 1;
  return { at: { x: round2(i.x + side / 2), y: round2(i.y + (i.h ?? side) / 2) }, side };
}

/** FR-WALK-04: the group keeps its shape, so every member must fit at every point. */
function assertFits(
  env: CommandEnv,
  cid: string,
  sceneId: string,
  m: Members,
  at: WalkPoint,
  path: readonly WalkPoint[],
): void {
  const off = invalid(OFF_THE_MAP, [{ path: ["path"], message: OFF_THE_MAP }]);
  const by = path.map((p) => ({ dx: p.x - at.x, dy: p.y - at.y }));
  if (m.kind === "map") {
    if (path.some((p) => !Number.isInteger(p.x) || !Number.isInteger(p.y))) {
      throw invalid("Pick whole cells", [{ path: ["path"], message: "Not a cell" }]);
    }
    const s = getScene(env.tx, cid, sceneId);
    const fits = (t: TokenRecord) =>
      by.every((d) => overlapsMap(s, t.col + d.dx, t.row + d.dy, t.size));
    if (!m.list.every(fits)) throw off;
    return;
  }
  const inside = (v: number) => Math.abs(v) <= POSITION_MAX;
  if (!m.list.every((i) => by.every((d) => inside(i.x + d.dx) && inside(i.y + d.dy)))) throw off;
}

/** Writes `after` (null or without members: the walk ends) and returns its change. */
function writeWalk(env: CommandEnv, before: WalkRecord, after: WalkRecord | null): RecordChange {
  const kept = after && after.memberIds.length > 0 ? after : null;
  if (kept) env.tx.update(walk).set(kept).where(eq(walk.id, before.id)).run();
  else env.tx.delete(walk).where(eq(walk.id, before.id)).run();
  return walkChange(before, kept);
}

function emitChanged(env: CommandEnv, cid: string, sceneId: string, changes: RecordChange[]) {
  if (changes.length === 0) return;
  env.emit({ type: WalkChanged.type, campaignId: cid, payload: { sceneId }, changes });
}

/** Takes `ids` out of whatever walks they are on; a walk with nobody left ends. */
function leaveWalks(env: CommandEnv, cid: string, ids: ReadonlySet<string>): RecordChange[] {
  return campaignWalks(env.tx, cid)
    .filter((w) => w.memberIds.some((id) => ids.has(id)))
    .map((w) => writeWalk(env, w, { ...w, memberIds: w.memberIds.filter((id) => !ids.has(id)) }));
}

/** FR-WALK-04: miniatures of an overview or tokens of a battle scene set off; a new walk replaces theirs. */
export const startWalk = defineCommand({
  name: WALK_INTENTS.start,
  input: StartWalkInput,
  execute({ kind, sceneId, memberIds, path, speed }, env): { walkId: string } {
    const { tx, ctx } = env;
    const cid = campaignOf(env.actor);
    if (kind === "overview") getOverview(tx, cid, sceneId);
    else getScene(tx, cid, sceneId);
    const members = membersOf(env, kind, sceneId, memberIds);
    if (members.list.length !== memberIds.length) throw notFound("Someone isn't on this map");
    if (members.kind === "overview") {
      if (members.list.some((i) => i.kind !== "miniature")) {
        throw invalid("Only miniatures walk", [
          { path: ["memberIds"], message: "Not a miniature" },
        ]);
      }
      if (members.list.some((i) => i.locked)) throw conflict(ITEM_LOCKED);
    }
    const { at, side } = leadOf(members);
    if (path.every((p) => p.x === at.x && p.y === at.y)) {
      throw invalid("Pick another spot", [{ path: ["path"], message: "Already there" }]);
    }
    assertFits(env, cid, sceneId, members, at, path);
    const left = leaveWalks(env, cid, new Set(memberIds));
    const record: WalkRecord = {
      id: ctx.ids.next(),
      campaignId: cid,
      sceneId,
      kind,
      memberIds,
      at,
      path,
      speed,
      side,
      state: "walking",
    };
    tx.insert(walk).values(record).run();
    emitChanged(env, cid, sceneId, [...left, walkChange(null, record)]);
    return { walkId: record.id };
  },
});

function change(name: string, patch: Partial<WalkRecord> | null) {
  return defineCommand({
    name,
    input: WalkIdInput,
    execute({ walkId }, env): void {
      const cid = campaignOf(env.actor);
      const w = getWalk(env.tx, cid, walkId);
      if (patch?.state === w.state) return;
      emitChanged(env, cid, w.sceneId, [writeWalk(env, w, patch && { ...w, ...patch })]);
    },
  });
}

/** FR-WALK-10: everyone stands where the last leg took them; Resume goes on along the same path. */
export const pauseWalk = change(WALK_INTENTS.pause, { state: "paused" });
export const resumeWalk = change(WALK_INTENTS.resume, { state: "walking" });
/** FR-WALK-11: they stay here and the rest of the path is dropped. */
export const stopWalk = change(WALK_INTENTS.stop, null);

export const setWalkSpeed = defineCommand({
  name: WALK_INTENTS.setSpeed,
  input: WalkSpeedInput,
  execute({ walkId, speed }, env): void {
    const cid = campaignOf(env.actor);
    const w = getWalk(env.tx, cid, walkId);
    if (w.speed === speed) return;
    emitChanged(env, cid, w.sceneId, [writeWalk(env, w, { ...w, speed })]);
  },
});

/** FR-WALK-12: these stop, the others walk on. Nobody walking → nothing. */
export const leaveWalk = defineCommand({
  name: WALK_INTENTS.leave,
  input: WalkLeaveInput,
  execute({ memberIds }, env): void {
    const cid = campaignOf(env.actor);
    const changes = leaveWalks(env, cid, new Set(memberIds));
    const first = changes[0]?.before as WalkRecord | undefined;
    if (first) emitChanged(env, cid, first.sceneId, changes);
  },
});

/**
 * One leg (FR-WALK-05, -06), run by the runner only (it isn't an intent). `WalkStepped` comes first, so the runner
 * knows the leg's `ms` before the moves are sent. Returns the wait until the next leg; null: over
 * (the last leg has been walked, nobody is left) or paused meanwhile.
 */
export function stepWalkCommand(hooks: TokenHooks) {
  return defineCommand({
    name: WALK_STEP,
    input: WalkIdInput,
    execute({ walkId }, env): { ms: number } | null {
      const cid = campaignOf(env.actor);
      const w = findWalk(env.tx, cid, walkId);
      if (w?.state !== "walking") return null;
      const members = membersOf(env, w.kind, w.sceneId, w.memberIds);
      const leg = nextLeg(w.kind, w.at, w.path, w.speed, w.side);
      if (!leg || members.list.length === 0) {
        emitChanged(env, cid, w.sceneId, [writeWalk(env, w, null)]);
        return null;
      }
      const memberIds = members.list.map((m) => m.id);
      env.emit({
        type: WalkStepped.type,
        campaignId: cid,
        payload: { walkId, sceneId: w.sceneId, ms: leg.ms },
        changes: [writeWalk(env, w, { ...w, memberIds, at: leg.at, path: leg.path })],
      });
      const dx = leg.at.x - w.at.x;
      const dy = leg.at.y - w.at.y;
      if (members.kind === "map") {
        for (const t of members.list) {
          applyMove({ tokenId: t.id, col: t.col + dx, row: t.row + dy }, env, hooks);
        }
        return { ms: leg.ms };
      }
      const now = env.ctx.clock.iso();
      const changes = members.list.map((i) => {
        env.tx
          .update(overviewItem)
          .set({ x: round2(i.x + dx), y: round2(i.y + dy), updatedAt: now })
          .where(eq(overviewItem.id, i.id))
          .run();
        return itemChange(i, readItem(env.tx, i.id));
      });
      env.emit({
        type: OverviewItemsMoved.type,
        campaignId: cid,
        payload: { overviewId: w.sceneId, itemIds: memberIds },
        changes,
      });
      return { ms: leg.ms };
    },
  });
}
