// Building and upgrading rooms (HREP §6.2; DM only): `hold.startWork` with its payment and
// `hold.finishWork`. One transaction and one `StrongholdUpdated` each.
import { LOOT_ENTRY_TYPE, ZERO_COINS } from "@shared/party-loot/schemas";
import {
  finishedRooms,
  finishProblem,
  type PaySource,
  payProblem,
  startProblem,
} from "@shared/strongholds/building";
import {
  FACILITY_GONE,
  type Facility,
  FinishWorkIntent,
  HOLD_INTENTS,
  StartWorkIntent,
  type StrongholdRecord,
} from "@shared/strongholds/schemas";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import type { RecordChange } from "../../events/types";
import { potChange } from "../party-loot/commands";
import { insertLootEntry, partyPot } from "../party-loot/rows";
import { storesCoinChanges, storesCoinsBefore } from "../party-loot/stores";
import { campaignOf } from "../scenes-map/rows";
import { emitUpdated, holdChange, loadHold, writeHold } from "./commands";
import { refreshDetails } from "./details";

function roomIn(hold: StrongholdRecord, id: string): Facility {
  const f = hold.facilities.find((x) => x.id === id);
  if (!f) throw notFound(FACILITY_GONE);
  return f;
}

/** FR-HREP-10: one line in the loot log. The pot has no "outside" move: spending is negative loot. */
function pay(env: CommandEnv, hold: StrongholdRecord, f: Facility, from: PaySource, gp: number) {
  const cid = hold.campaignId;
  const text = `${f.name}: building`;
  const world = { kind: "world" as const };
  if (from === "party") {
    const before = partyPot(env.tx, cid);
    const entry = insertLootEntry(env, cid, {
      kind: "loot",
      from: world,
      to: { kind: "party" },
      text,
      coins: { ...ZERO_COINS, gp: -gp },
    });
    return { entry, changes: [potChange(before, partyPot(env.tx, cid))] };
  }
  const before = storesCoinsBefore(env, cid, [hold.id]);
  const entry = insertLootEntry(env, cid, {
    kind: "move",
    from: { kind: "stores", strongholdId: hold.id },
    to: world,
    text,
    coins: { ...ZERO_COINS, gp },
  });
  return { entry, changes: storesCoinChanges(env, cid, before) };
}

/**
 * FR-HREP-12: `id` is built; the room it replaces is replaced, its staff and the bonuses for it
 * move along. Emits nothing: the caller's event carries `changes` (`before` = the record it had).
 */
export function finishRoom(
  env: CommandEnv,
  hold: StrongholdRecord,
  id: string,
): { after: StrongholdRecord; changes: RecordChange[] } {
  const old = roomIn(hold, id).replacesId;
  const after = writeHold(env, hold, finishedRooms(hold, id));
  const moved = old === null ? undefined : { from: old, to: id };
  return { after, changes: refreshDetails(env, after, moved) };
}

/** FR-HREP-10, -11: planned → building, paid if asked; 0 build days → built at once. */
export const startWork = defineCommand({
  name: HOLD_INTENTS.startWork,
  input: StartWorkIntent,
  execute({ strongholdId, facilityId, pay: payment }, env): void {
    const before = loadHold(env, campaignOf(env.actor), strongholdId);
    const f = roomIn(before, facilityId);
    const problem = startProblem(before.facilities, f);
    if (problem) throw conflict(problem);
    const unpayable = payment && payProblem(before, f, payment.from);
    if (unpayable) throw invalid(unpayable);
    const paid = payment && pay(env, before, f, payment.from, payment.gp);
    let after = writeHold(env, before, {
      facilities: before.facilities.map((x) =>
        x.id === facilityId ? { ...x, state: "building" as const } : x,
      ),
    });
    let details: RecordChange[] = [];
    if (f.buildDays === 0) ({ after, changes: details } = finishRoom(env, after, facilityId));
    emitUpdated(
      env,
      { strongholdId, part: "facility", facilityId, ...(paid ? { entryId: paid.entry.id } : {}) },
      [
        holdChange(before, after),
        ...details,
        ...(paid
          ? [
              { type: LOOT_ENTRY_TYPE, id: paid.entry.id, before: null, after: paid.entry },
              ...paid.changes,
            ]
          : []),
      ],
    );
  },
});

/** FR-HREP-11: Finish now. */
export const finishWork = defineCommand({
  name: HOLD_INTENTS.finishWork,
  input: FinishWorkIntent,
  execute({ strongholdId, facilityId }, env): void {
    const before = loadHold(env, campaignOf(env.actor), strongholdId);
    const problem = finishProblem(roomIn(before, facilityId));
    if (problem) throw conflict(problem);
    const { after, changes } = finishRoom(env, before, facilityId);
    emitUpdated(env, { strongholdId, part: "facility", facilityId }, [
      holdChange(before, after),
      ...changes,
    ]);
  },
});
