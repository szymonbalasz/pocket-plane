// `hold.saveDefence` / `hold.removeDefence` (HREP §6.7, FR-HREP-48; DM only): one transaction each
// with the event-log row, quiet when no player can see the change.
import { DEFENCES_MAX, type DefenceInput } from "@shared/strongholds/defences";
import { defencesOf } from "@shared/strongholds/details";
import {
  DEFENCE_GONE,
  type DefenceResult,
  FACILITY_GONE,
  HOLD_INTENTS,
  limitMessage,
  RemoveDefenceIntent,
  SaveDefenceIntent,
} from "@shared/strongholds/schemas";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, notFound } from "../../commands/errors";
import { campaignOf } from "../scenes-map/rows";
import { emitUpdated, loadHold } from "./commands";
import { detailsByIds, putDefences } from "./details";

const storedIn = (env: CommandEnv, strongholdId: string) =>
  defencesOf(detailsByIds(env.tx, [strongholdId]), strongholdId).map((d) => ({
    ...d,
    // Stored rows always have the flag; a player's copy never gets here.
    dmOnly: "dmOnly" in d && d.dmOnly === true,
  }));

export function saveDefenceIn(
  env: CommandEnv,
  strongholdId: string,
  { id: sent, ...fields }: DefenceInput,
): DefenceResult {
  const hold = loadHold(env, campaignOf(env.actor), strongholdId);
  const stored = storedIn(env, strongholdId);
  if (sent !== undefined && !stored.some((d) => d.id === sent)) throw notFound(DEFENCE_GONE);
  if (sent === undefined && stored.length >= DEFENCES_MAX)
    throw conflict(limitMessage("Defence", DEFENCES_MAX));
  if (fields.better && !hold.facilities.some((f) => f.id === fields.better?.facilityId))
    throw notFound(FACILITY_GONE);
  const defenceId = sent ?? env.ctx.ids.next();
  const next = { id: defenceId, ...fields };
  const rows =
    sent === undefined ? [...stored, next] : stored.map((d) => (d.id === sent ? next : d));
  const changes = putDefences(env, hold, rows);
  if (changes.length > 0) emitUpdated(env, { strongholdId, part: "defence", defenceId }, changes);
  return { defenceId };
}

export const saveDefence = defineCommand({
  name: HOLD_INTENTS.saveDefence,
  input: SaveDefenceIntent,
  execute: ({ strongholdId, defence }, env) => saveDefenceIn(env, strongholdId, defence),
});

export const removeDefence = defineCommand({
  name: HOLD_INTENTS.removeDefence,
  input: RemoveDefenceIntent,
  execute({ strongholdId, defenceId }, env): void {
    const hold = loadHold(env, campaignOf(env.actor), strongholdId);
    const stored = storedIn(env, strongholdId);
    if (!stored.some((d) => d.id === defenceId)) throw notFound(DEFENCE_GONE);
    const rows = stored.filter((d) => d.id !== defenceId);
    emitUpdated(env, { strongholdId, part: "defence", defenceId }, putDefences(env, hold, rows));
  },
});
