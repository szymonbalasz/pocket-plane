// `party_item` holders (FR-PARTY-19, -22; *(S9)* FR-LOOT-36, -37): the party inventory and each
// stronghold's Stores. Merge by key within one holder (a DM-only Stores row only with DM-only
// rows), caps per holder (60 each), reduce at the source (deleted at 0). Callers: `party.addItem`,
// `party.moveItem`, `party.removeItem`, `hold.delete` (Stores → party, FR-LOOT-38). Every write keeps
// the row's award times (FR-TLINE-22); the list rules are `@shared/party-board/award-times`.
import { joinTimes, keepNewest, knownTimes } from "@shared/party-board/award-times";
import {
  mergeConflictMessage,
  planHolderMerge,
  planTake,
  rowCapOf,
} from "@shared/party-board/items";
import {
  type ItemEnd,
  onlyLeftMessage,
  PARTY_ITEM_TYPE,
  type PartyItemRecord,
} from "@shared/party-board/schemas";
import { eq } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { conflict } from "../../commands/errors";
import { partyItem, partyItemSeqNext, stronghold } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { getItem } from "./commands";
import { holderItems } from "./rows";

export type HolderEnd = Extract<ItemEnd, { kind: "party" | "stores" }>;

export const holderOf = (r: Pick<PartyItemRecord, "strongholdId">): HolderEnd =>
  r.strongholdId === undefined
    ? { kind: "party" }
    : { kind: "stores", strongholdId: r.strongholdId };

const strongholdOf = (end: HolderEnd) => (end.kind === "stores" ? end.strongholdId : null);

/** FR-LOOT-32 copy for a new row: its stronghold is DM-only now. */
function storesHiddenNow(env: CommandEnv, end: HolderEnd): boolean {
  if (end.kind !== "stores") return false;
  const row = env.tx
    .select({ dmOnly: stronghold.dmOnly })
    .from(stronghold)
    .where(eq(stronghold.id, end.strongholdId))
    .get();
  return row?.dmOnly === true;
}

/** `qty` units' share of a row's times; not awarded yet stays so. */
const newestOf = (row: PartyItemRecord, qty: number): string[] | null => {
  const known = knownTimes(row);
  return known && keepNewest(known, qty);
};

/**
 * FR-TLINE-22: times of units new to `end`: `at`, or null where players can't see them yet. `at` = the
 * `createdAt` of the loot entry that brings them (SESS §8: a moved entry finds its item by it).
 */
export const timesOnArrival = (
  env: CommandEnv,
  end: HolderEnd,
  dmOnly: boolean,
  at: string,
): string[] | null => (dmOnly || storesHiddenNow(env, end) ? null : [at]);

/**
 * FR-TLINE-22: the times units take along when they leave `row` for `end`. Out of a DM-only Stores,
 * or no longer a DM-only item: **only now**, or not awarded yet if players can't see them there
 * either, so no row ever carries the time the DM stashed something. Else the row's newest, up to
 * `qty`: players know those.
 */
export function timesLeaving(
  env: CommandEnv,
  row: PartyItemRecord,
  qty: number,
  end: HolderEnd,
  at: string,
  staysDmOnly = false,
): string[] | null {
  if (row.storesHidden || (row.dmOnly && !staysDmOnly))
    return timesOnArrival(env, end, staysDmOnly, at);
  return newestOf(row, qty);
}

/**
 * Target side: merge into the holder's row with the same key (and DM-only flag) or insert; caps
 * → `conflict` naming the side ("Party inventory is full (60)", "Stores are full (60)", qty).
 * `times` = when these units were awarded, null = not yet (FR-TLINE-22).
 */
export function putToHolder(
  env: CommandEnv,
  cid: string,
  end: HolderEnd,
  item: { name: string; notes: string; qty: number },
  times: readonly string[] | null,
  dmOnly = false,
): { change: RecordChange; after: PartyItemRecord } {
  const rows = holderItems(env.tx, cid, strongholdOf(end));
  const plan = planHolderMerge(rows, item, rowCapOf(end), dmOnly);
  if (plan.kind === "conflict")
    throw conflict(
      mergeConflictMessage(plan.reason, end, end.kind === "party" ? "Party" : "Stores"),
    );
  const now = env.ctx.clock.iso();
  if (plan.kind === "merge") {
    env.tx
      .update(partyItem)
      .set({
        qty: plan.qty,
        awardedAt: joinTimes(knownTimes(plan.row), times, plan.qty),
        updatedAt: now,
      })
      .where(eq(partyItem.id, plan.row.id))
      .run();
    const after = getItem(env, cid, plan.row.id);
    return {
      change: { type: PARTY_ITEM_TYPE, id: plan.row.id, before: plan.row, after },
      after,
    };
  }
  const id = env.ctx.ids.next();
  env.tx
    .insert(partyItem)
    .values({
      id,
      campaignId: cid,
      seq: partyItemSeqNext,
      name: item.name,
      qty: item.qty,
      notes: item.notes,
      strongholdId: strongholdOf(end),
      storesHidden: storesHiddenNow(env, end),
      dmOnly: end.kind === "stores" && dmOnly,
      awardedAt: times && keepNewest(times, item.qty),
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const after = getItem(env, cid, id);
  return { change: { type: PARTY_ITEM_TYPE, id, before: null, after }, after };
}

/**
 * Source side: the row reduced by `qty` (deleted at 0), or "Only ‹n› left"; its change. What stays
 * keeps the newest award times.
 */
export function takeFromHolder(env: CommandEnv, row: PartyItemRecord, qty: number): RecordChange {
  const plan = planTake(row.qty, qty);
  if (plan.kind === "conflict") throw conflict(onlyLeftMessage(row.qty));
  if (plan.deleted) {
    env.tx.delete(partyItem).where(eq(partyItem.id, row.id)).run();
    return { type: PARTY_ITEM_TYPE, id: row.id, before: row, after: null };
  }
  env.tx
    .update(partyItem)
    .set({
      qty: plan.remaining,
      awardedAt: newestOf(row, plan.remaining),
      updatedAt: env.ctx.clock.iso(),
    })
    .where(eq(partyItem.id, row.id))
    .run();
  return {
    type: PARTY_ITEM_TYPE,
    id: row.id,
    before: row,
    after: getItem(env, row.campaignId, row.id),
  };
}
