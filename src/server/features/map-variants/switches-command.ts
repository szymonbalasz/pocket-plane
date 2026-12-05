// FR-MVAR-21 `map.setPlayerSwitches` (DM): sets the given switches of a scene (prep or active,
// locked or not). No change → success, no event. One transaction (FR-MVAR-26, ADR-0082): the scene
// row + the scene re-derived (`rederiveScene` writes the copies, as `fog.setPartyVision` does) +
// one event-log entry → `PlayerSwitchesSet {sceneId}`. Logged, not undoable.
import { PlayerSwitchesSet } from "@shared/events/player-switches";
import { MAP_INTENTS, SetPlayerSwitchesInput } from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import { defineCommand } from "../../commands/commands";
import { scene } from "../../db/schema";
import { mergeChanges, rederiveScene } from "../fog-of-war/rederive";
import { campaignOf, getScene, readScene, sceneChange } from "../scenes-map/rows";

export const setPlayerSwitches = defineCommand({
  name: MAP_INTENTS.setPlayerSwitches,
  input: SetPlayerSwitchesInput,
  roles: ["dm"],
  execute({ sceneId, fog, tokens, props, structure }, env): Record<string, never> {
    const cid = campaignOf(env.actor);
    const before = getScene(env.tx, cid, sceneId);
    const next = {
      playersFog: fog ?? before.playersFog,
      playersTokens: tokens ?? before.playersTokens,
      playersProps: props ?? before.playersProps,
      playersStructure: structure ?? before.playersStructure,
    };
    const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === before[k]);
    if (same) return {};
    env.tx
      .update(scene)
      .set({ ...next, updatedAt: env.ctx.clock.iso() })
      .where(eq(scene.id, sceneId))
      .run();
    const rows = rederiveScene(env, sceneId, { fogBefore: before.playersFog });
    env.emit({
      type: PlayerSwitchesSet.type,
      campaignId: cid,
      payload: { sceneId },
      changes: [sceneChange(before, readScene(env.tx, sceneId)), ...mergeChanges(rows)],
    });
    return {};
  },
});
