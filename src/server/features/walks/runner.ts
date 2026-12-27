// Keeps walks walking (FR-WALK-05): one timer per walking walk, on the hub's timers, so nothing walks in a
// fixture load or after a shutdown. It listens to every event: a walk started, resumed, paused or
// ended sets or clears its timer; a leg's own moves send `walk.leg` ahead of themselves; anyone
// else's move, lock or delete of a member takes it out of its walk (FR-WALK-12).
import { OverviewDeleted } from "@shared/events/overview-scenes";
import { SceneDeleted } from "@shared/events/scenes-map";
import { WalkStepped } from "@shared/events/walks";
import { OVERVIEW_ITEM_TYPE, type OverviewItemRecord } from "@shared/overview-scenes/schemas";
import { TOKEN_TYPE, type TokenRecord } from "@shared/scenes-map/schemas";
import {
  WALK_INTENTS,
  WALK_LEG_SIGNAL,
  WALK_TYPE,
  type WalkLeg,
  type WalkRecord,
} from "@shared/walks/schemas";
import type { Actor, DispatchedEvent, RecordChange } from "../../events/types";
import type { Services } from "../../services";
import type { Viewer } from "../../ws/records";
import { WALK_STEP } from "./commands";
import { campaignWalks } from "./rows";

/** Guards exempt the DM, whose order the walk is (ADR-0040). */
const dmOf = (campaignId: string): Actor => ({ role: "dm", playerId: null, campaignId });

/** Where a member stands, in the walk's terms; null = it is no member's record. */
function placeOf(type: string, r: unknown): { x: number; y: number; sceneId: string } | null {
  if (type === TOKEN_TYPE) {
    const t = r as TokenRecord;
    return { x: t.col, y: t.row, sceneId: t.sceneId };
  }
  if (type === OVERVIEW_ITEM_TYPE) {
    const i = r as OverviewItemRecord;
    return { x: i.x, y: i.y, sceneId: i.overviewId };
  }
  return null;
}

/** Moved, locked or gone by this change: it no longer walks. */
function takenOut(c: RecordChange): boolean {
  if (c.before === null) return false;
  const from = placeOf(c.type, c.before);
  if (!from) return false;
  if (c.after === null) return true;
  const to = placeOf(c.type, c.after);
  return (
    from.x !== to?.x || from.y !== to.y || (c.after as Partial<OverviewItemRecord>).locked === true
  );
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export class WalkRunner {
  /** Walk ID → cancel its next step. */
  private readonly timers = new Map<string, () => void>();
  /** The leg being committed: its walk and, once `WalkStepped` is out, how long it takes. */
  private stepping: { walkId: string; ms: number } | null = null;

  constructor(private readonly s: Services) {}

  listen({ event }: DispatchedEvent): void {
    const cid = event.campaignId;
    if (cid === null) return;
    for (const c of event.changes) if (c.type === WALK_TYPE) this.follow(c.id, c.after);
    if (this.stepping) {
      if (event.type === WalkStepped.type) {
        this.stepping.ms = WalkStepped.payload.parse(event.payload).ms;
      } else this.sendLeg(cid, event.changes, this.stepping.ms);
      return;
    }
    const ids = event.changes.filter(takenOut).map((c) => c.id);
    if (event.type === SceneDeleted.type || event.type === OverviewDeleted.type) {
      this.endWalksOf(cid, new Set(event.changes.filter((c) => !c.after).map((c) => c.id)));
    }
    if (ids.length === 0) return;
    const out = new Set(ids);
    const walking = campaignWalks(this.s.db, cid).flatMap((w) => w.memberIds);
    const memberIds = walking.filter((id) => out.has(id));
    if (memberIds.length > 0) {
      this.s.commands.run(WALK_INTENTS.leave, { memberIds }, { actor: dmOf(cid) });
    }
  }

  private endWalksOf(cid: string, sceneIds: ReadonlySet<string>): void {
    for (const w of campaignWalks(this.s.db, cid)) {
      if (sceneIds.has(w.sceneId)) this.stop(cid, w.id);
    }
  }

  private stop(cid: string, walkId: string): void {
    this.s.commands.run(WALK_INTENTS.stop, { walkId }, { actor: dmOf(cid) });
  }

  /** A walk's record changed: it waits for its next step, or no longer. */
  private follow(walkId: string, after: unknown): void {
    const w = after as WalkRecord | null;
    if (w?.state !== "walking") {
      this.timers.get(walkId)?.();
      this.timers.delete(walkId);
      return;
    }
    if (this.timers.has(walkId) || this.stepping?.walkId === walkId) return;
    this.schedule(w.campaignId, walkId, 0);
  }

  private schedule(cid: string, walkId: string, ms: number): void {
    const cancel = this.s.hub?.later(() => this.step(cid, walkId), ms);
    if (cancel) this.timers.set(walkId, cancel);
  }

  private step(cid: string, walkId: string): void {
    this.timers.delete(walkId);
    this.stepping = { walkId, ms: 0 };
    const started = this.s.clock.now();
    let next: { ms: number } | null = null;
    let failed = false;
    try {
      const actor = dmOf(cid);
      next = this.s.commands.run(WALK_STEP, { walkId }, { actor }) as { ms: number } | null;
    } catch (err) {
      // E.g. the map changed under them: the walk ends where they stand.
      this.s.log.warn(`walk ${walkId} ended: ${(err as Error).message}`);
      failed = true;
    } finally {
      this.stepping = null;
    }
    // The leg began with the step, however long the step took.
    if (next) this.schedule(cid, walkId, Math.max(0, next.ms - (this.s.clock.now() - started)));
    else if (failed && campaignWalks(this.s.db, cid).some((w) => w.id === walkId)) {
      this.stop(cid, walkId);
    }
  }

  /**
   * FR-WALK-08: `walk.leg` goes out ahead of the moves (this listener runs before the broadcaster).
   * A viewer gets a member only if they see it before and after the leg, so a glide never shows
   * where someone came from or went to out of sight.
   */
  private sendLeg(cid: string, changes: readonly RecordChange[], ms: number): void {
    const moved = changes.flatMap((c) => {
      const from = c.before === null ? null : placeOf(c.type, c.before);
      const to = c.after === null ? null : placeOf(c.type, c.after);
      if (!from || !to || (from.x === to.x && from.y === to.y)) return [];
      return [{ c, sceneId: to.sceneId, dx: round2(to.x - from.x), dy: round2(to.y - from.y) }];
    });
    const first = moved[0];
    if (!first || !this.s.hub || ms <= 0) return;
    const sees = (type: string, r: unknown, v: Viewer) =>
      this.s.records.view(type, r, v).vis !== "hidden";
    const { sceneId, dx, dy } = first;
    this.s.hub.sendServerSignal(cid, WALK_LEG_SIGNAL, { role: "dm" }, (v) => {
      const ids = moved
        .filter(({ c }) => sees(c.type, c.before, v) && sees(c.type, c.after, v))
        .map(({ c }) => c.id);
      const leg: WalkLeg = { sceneId, ids, dx, dy, ms };
      return ids.length > 0 ? leg : null;
    });
  }
}
