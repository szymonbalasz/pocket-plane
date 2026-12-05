// Player switches (MVAR §6.2, ADR-0082): a scene's four players-only switches (Fog, Tokens, Props,
// Structure) and the server-only copies that enforce them. `rederiveScene` is the one writer of
// the copies for a whole scene (a switch change, activation, a scene copy); a single write that
// creates or moves a token, mirror or prop takes its copy from the scene here (`tokenCopies`,
// `mirrorSight`, `propCopies`), and a new structure row its `doorsOff`. Leaf module: reads only.
//
// The visibility line (`playerSwitchesVisibilityHook`, scenes-map's `visibility-hooks.ts`):
// `hides` = the record's copy is on, for every player. Hooks are OR'd, so this runs before (and
// beats) fog's owner / placer exemptions (FR-MVAR-23: a player's own token too), and
// `tokenHiddenFor` (so `map.moveToken` / `checkMove` / `drag` answer `not_found`) and every fog
// subject's visibility fn pick it up. A switched-off token's drag frames stay with the DM
// (scenes-map's `drag.ts`).
import { SCENE_PROP_TYPE } from "@shared/scene-tools/schemas";
import { TOKEN_TYPE } from "@shared/scenes-map/schemas";
import { TOKEN_MIRROR_TYPE } from "@shared/token-mirrors/schemas";
import { eq } from "drizzle-orm";
import { scene } from "../../db/schema";
import type { SceneRead, SceneVisibilityHook } from "../scenes-map/visibility-hooks";

/** A scene's player switches (FR-MVAR-20); on = today's behaviour. */
export interface PlayerSwitches {
  fog: boolean;
  tokens: boolean;
  props: boolean;
  structure: boolean;
}

export const ALL_ON: PlayerSwitches = { fog: true, tokens: true, props: true, structure: true };

/** The scene's switches; a missing scene reads as all on (nothing to hide). */
export function sceneSwitches(read: SceneRead, sceneId: string): PlayerSwitches {
  const r = read
    .select({
      fog: scene.playersFog,
      tokens: scene.playersTokens,
      props: scene.playersProps,
      structure: scene.playersStructure,
    })
    .from(scene)
    .where(eq(scene.id, sceneId))
    .get();
  return r ?? ALL_ON;
}

/** The switch that covers a record type, or null (templates, pings: never switched, §4). */
export function switchOf(type: string): keyof PlayerSwitches | null {
  if (type === TOKEN_TYPE || type === TOKEN_MIRROR_TYPE) return "tokens";
  if (type === SCENE_PROP_TYPE) return "props";
  return null;
}

/**
 * FR-MVAR-26: the `playersOff` copy for a token / mirror / prop about to be written on a scene,
 * as an insert / update field. Other types: nothing (they carry no copy).
 */
export function switchCopy(
  read: SceneRead,
  type: string,
  sceneId: string,
): { playersOff?: boolean } {
  const k = switchOf(type);
  return k === null ? {} : { playersOff: !sceneSwitches(read, sceneId)[k] };
}

/** FR-MVAR-25: a new `scene_structure` row's `doorsOff` copy. */
export const doorsOffOf = (read: SceneRead, sceneId: string) =>
  !sceneSwitches(read, sceneId).structure;

const off = (record: object) => (record as { playersOff?: boolean }).playersOff === true;

/** FR-MVAR-23 / -24 / -26: the visibility line. */
export const playerSwitchesVisibilityHook: SceneVisibilityHook = {
  name: "map-variants.player-switches",
  hides: (_type, record) => off(record),
};
