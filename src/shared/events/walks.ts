// Domain events of walks (WALK §9). Not logged, as `TokenMoved` (ADR-0016): the moves of a leg are
// ordinary `TokenMoved` / `OverviewItemsMoved` events of the same transaction, after `WalkStepped`.
import { z } from "zod";
import { defineEvent } from "./types";

const quiet = { logged: false, undoable: false } as const;

/** Started, paused, resumed, stopped, finished, a new speed, or a member left. */
export const WalkChanged = defineEvent({
  type: "WalkChanged",
  payload: z.object({ sceneId: z.string() }).strict(),
  ...quiet,
});

export const WalkStepped = defineEvent({
  type: "WalkStepped",
  payload: z.object({ walkId: z.string(), sceneId: z.string(), ms: z.number() }).strict(),
  ...quiet,
});
