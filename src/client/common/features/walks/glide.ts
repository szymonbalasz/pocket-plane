// How a walk looks (FR-WALK-14, -15): `walk.leg` says how a member's next move is drawn, the move
// itself follows in its own frame, and the member glides from where it is drawn to its new place,
// waddling. It is drawn through the drag-preview store, so the name, the selection and the spell
// effects follow as they do in a drag. A move without a leg (a drop, a teleport) snaps as ever.
// DOM-free for `bun test`.
import type { WalkLeg } from "@shared/walks/schemas";
import type { PreviewStore, WalkPose } from "../scenes-map/drag-preview";

type Point = { x: number; y: number };

/** A glide lasts a little longer than its leg, so a late next leg shows no stop. */
const STRETCH = 1.15;
/** The waddle grows and settles over this long. */
const EASE_MS = 160;
export const TILT_DEG = 9;
/** Of the side. */
export const LIFT = 0.07;
/** Footfalls per second, whatever the speed: slower looks stuck, faster a blur. */
const FOOTFALLS = { min: 1.8, max: 6, perSide: 2 };

export interface GlideEnv {
  now(): number;
  frame(fn: () => void): unknown;
  cancelFrame(h: unknown): void;
  /** The viewer's Map effects level lets things move (FR-WALK-15). */
  waddles(): boolean;
  /** This client is dragging it: its own drag wins. */
  held(id: string): boolean;
}

interface Glide {
  from: Point;
  to: Point;
  start: number;
  ms: number;
  /** Half-turns per ms. */
  pace: number;
  phase: number;
  /** 0 standing, 1 full waddle. */
  amp: number;
}

/** Members of one group don't step in time. */
function phaseOf(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 628;
  return h / 100;
}

function placeAt(g: Glide, now: number): Point {
  const k = Math.min(1, Math.max(0, (now - g.start) / g.ms));
  return { x: g.from.x + (g.to.x - g.from.x) * k, y: g.from.y + (g.to.y - g.from.y) * k };
}

export const poseOf = (phase: number, amp: number): WalkPose => ({
  tilt: Math.sin(phase) * TILT_DEG * amp,
  lift: Math.abs(Math.sin(phase)) * LIFT * amp,
});

export class WalkGlides {
  private readonly legs = new Map<string, WalkLeg>();
  private readonly glides = new Map<string, Glide>();
  private handle: unknown = null;
  private last = 0;

  constructor(
    private readonly store: PreviewStore,
    private readonly env: GlideEnv,
  ) {}

  /** The signal, just before the move's frame. */
  expect(leg: WalkLeg): void {
    for (const id of leg.ids) this.legs.set(id, leg);
  }

  /** The member's record landed at `to` (canvas px); `unit` = canvas px per leg unit. */
  landed(id: string, to: Point, side: number, unit: number): void {
    const leg = this.legs.get(id);
    this.legs.delete(id);
    const g = this.glides.get(id);
    if (!leg || this.env.held(id)) {
      // Something else of it changed: the glide goes on. Another place: someone moved it.
      if (g && (this.env.held(id) || g.to.x !== to.x || g.to.y !== to.y)) this.drop(id);
      return;
    }
    const now = this.env.now();
    const from = g ? placeAt(g, now) : { x: to.x - leg.dx * unit, y: to.y - leg.dy * unit };
    const sides = (Math.hypot(leg.dx, leg.dy) * unit) / side;
    const falls = (sides * FOOTFALLS.perSide * 1000) / leg.ms;
    this.glides.set(id, {
      from,
      to,
      start: now,
      ms: leg.ms * STRETCH,
      pace: (Math.min(FOOTFALLS.max, Math.max(FOOTFALLS.min, falls)) * Math.PI) / 1000,
      phase: g?.phase ?? phaseOf(id),
      amp: g?.amp ?? 0,
    });
  }

  /**
   * After a frame's members have landed: draws every glide at once, so nobody of a group shows at
   * the end of the leg for a moment.
   */
  flush(): void {
    if (this.glides.size === 0) return;
    const now = this.env.now();
    if (this.handle === null) this.last = now;
    this.draw(now);
    if (this.handle === null) this.loop();
  }

  drop(id: string): void {
    this.legs.delete(id);
    if (this.glides.delete(id)) this.write({}, [id]);
  }

  clear(): void {
    this.legs.clear();
    const ids = [...this.glides.keys()];
    this.glides.clear();
    if (this.handle !== null) this.env.cancelFrame(this.handle);
    this.handle = null;
    if (ids.length > 0) this.write({}, ids);
  }

  private loop(): void {
    this.handle = this.env.frame(() => {
      this.handle = null;
      this.draw(this.env.now());
      if (this.glides.size > 0) this.loop();
    });
  }

  private draw(now: number): void {
    const dt = Math.max(0, now - this.last);
    this.last = now;
    const waddles = this.env.waddles();
    const set: Record<string, Point & { at: number; pose: WalkPose }> = {};
    const gone: string[] = [];
    for (const [id, g] of this.glides) {
      const moving = now - g.start < g.ms;
      const grow = moving && waddles ? dt : -dt;
      g.amp = waddles ? Math.min(1, Math.max(0, g.amp + grow / EASE_MS)) : 0;
      g.phase += g.pace * dt;
      if (this.env.held(id) || (!moving && g.amp === 0)) {
        this.glides.delete(id);
        gone.push(id);
      } else set[id] = { ...placeAt(g, now), at: now, pose: poseOf(g.phase, g.amp) };
    }
    this.write(set, gone);
  }

  private write(set: Record<string, Point & { at: number; pose: WalkPose }>, gone: string[]): void {
    this.store.setState((s) => {
      const previews = { ...s.previews, ...set };
      for (const id of gone) delete previews[id];
      return { previews };
    });
  }
}
