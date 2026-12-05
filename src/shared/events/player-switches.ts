// Domain events of the player switches (map-variants §6.2, ADR-0082). Logged, not undoable. The
// scene row and every re-derived copy (tokens, mirrors, props, structure, fog, vision, explored)
// ride the same event's changes; each row reaches players by its record type's rule.
import { z } from "zod";
import { defineEvent } from "./types";

/** FR-MVAR-21: `map.setPlayerSwitches` changed at least one of a scene's switches. */
export const PlayerSwitchesSet = defineEvent({
  type: "PlayerSwitchesSet",
  payload: z.object({ sceneId: z.string() }).strict(),
  logged: true,
  undoable: false,
});
