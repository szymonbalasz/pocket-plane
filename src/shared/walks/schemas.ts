// Walks (WALK §8, §9): the DM sends miniatures of an overview, or tokens of a battle scene, along a
// path of points. The server moves them a leg at a time through the ordinary moves; clients draw the
// glide and the waddle between two places. Only the DM ever receives the path.
import { z } from "zod";
import { GROUP_ACTION_MAX, POSITION_MAX } from "../overview-scenes/schemas";

export const WALK_TYPE = "walk";

export const WALK_INTENTS = {
  start: "walk.start",
  pause: "walk.pause",
  resume: "walk.resume",
  stop: "walk.stop",
  setSpeed: "walk.setSpeed",
  leave: "walk.leave",
} as const;

/** Server signal, sent just before a leg's move (FR-WALK-08): how to draw that move. */
export const WALK_LEG_SIGNAL = "walk.leg";

/** Points per walk, the destination included. */
export const WALK_POINTS_MAX = 50;
export const WALK_SPEED = { min: 0.25, max: 4, step: 0.25, default: 1 } as const;

const Id = z.string().min(1).max(64);
const Coord = z.number().min(-POSITION_MAX).max(POSITION_MAX);

/** Overview: the lead's centre, in units. Battle scene: the lead's top-left cell (whole numbers). */
export const WalkPoint = z.strictObject({ x: Coord, y: Coord });
export type WalkPoint = z.infer<typeof WalkPoint>;

export const WalkKind = z.enum(["overview", "map"]);
export type WalkKind = z.infer<typeof WalkKind>;

export const WalkState = z.enum(["walking", "paused"]);
export type WalkState = z.infer<typeof WalkState>;

/** Server record and DM wire; never sent to a player. */
export const WalkRecord = z.object({
  id: Id,
  campaignId: Id,
  /** An overview's or a battle scene's ID, by `kind`. */
  sceneId: Id,
  kind: WalkKind,
  /** Item or token IDs, the lead first. */
  memberIds: z.array(Id),
  /** Where the lead's path has got to. It outlives the lead: the others keep walking it. */
  at: WalkPoint,
  /** The points still ahead. */
  path: z.array(WalkPoint),
  speed: z.number(),
  /** The lead's side: units on an overview, cells on a battle scene. */
  side: z.number(),
  state: WalkState,
});
export type WalkRecord = z.infer<typeof WalkRecord>;

const Speed = z.number().min(WALK_SPEED.min).max(WALK_SPEED.max);
const Members = z
  .array(Id)
  .min(1)
  .max(GROUP_ACTION_MAX)
  .refine((ids) => new Set(ids).size === ids.length, "Listed twice");

export const StartWalkInput = z.strictObject({
  kind: WalkKind,
  sceneId: Id,
  memberIds: Members,
  path: z.array(WalkPoint).min(1).max(WALK_POINTS_MAX),
  speed: Speed,
});
export type StartWalkInput = z.input<typeof StartWalkInput>;

export const WalkIdInput = z.strictObject({ walkId: Id });
export const WalkSpeedInput = z.strictObject({ walkId: Id, speed: Speed });
export const WalkLeaveInput = z.strictObject({ memberIds: Members });

/** `walk.leg`: the next move of these IDs is `dx, dy` (units or cells) and takes `ms`. */
export const WalkLeg = z.strictObject({
  sceneId: Id,
  ids: z.array(Id).min(1),
  dx: z.number(),
  dy: z.number(),
  ms: z.number().positive(),
});
export type WalkLeg = z.infer<typeof WalkLeg>;
