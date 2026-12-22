// FR-HOLD-12 show / hide (a stronghold's `dmOnly` flip), in `hold.update`'s transaction: the
// copies that make a hidden stronghold's things hidden. The DB rewrite covers every row; the
// event's changes carry the reminders, the Stores items (≤ 60), `stores-coin` and **only the loot
// entries inside the current window** (newest 100; review ruling 8). Older rows a client holds
// keep their earlier form until its next snapshot.
//
// Finding a hideout is the award (FR-TLINE-22): a show dates its items now, and an entry players never
// could read stays the DM's. A hide notes what they had seen, so hiding by mistake changes nothing.

import { knownTimes } from "@shared/party-board/award-times";
import { PARTY_ITEM_TYPE, type PartyItemRecord } from "@shared/party-board/schemas";
import {
  LOOT_ENTRY_TYPE,
  LOOT_WINDOW,
  STORES_COIN_TYPE,
  type StoresCoinRecord,
} from "@shared/party-loot/schemas";
import { lootEntryVisibility } from "@shared/party-loot/visibility";
import type { StrongholdRecord } from "@shared/strongholds/schemas";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { lootEntry, partyItem, partyItemSeqNext, stronghold } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { getItem } from "../party-board/commands";
import { holderItems } from "../party-board/rows";
import { getEntry, storesCoinOf, storesEntries, toEntryRecord } from "../party-loot/rows";
import { refreshLinkHidden } from "../reminders/rows";

/** Ids of the campaign's loot window: the newest `LOOT_WINDOW` entries by `seq` (FR-LOOT-11). */
function windowIds(env: CommandEnv, cid: string): Set<string> {
  return new Set(
    env.tx
      .select({ id: lootEntry.id })
      .from(lootEntry)
      .where(eq(lootEntry.campaignId, cid))
      .orderBy(desc(lootEntry.seq))
      .limit(LOOT_WINDOW)
      .all()
      .map((r) => r.id),
  );
}

/** DM-only strongholds among `ids`, now (after the flip's write). */
function hiddenNow(env: CommandEnv, ids: readonly string[]): Set<string> {
  if (ids.length === 0) return new Set();
  return new Set(
    env.tx
      .select({ id: stronghold.id })
      .from(stronghold)
      .where(and(inArray(stronghold.id, [...ids]), eq(stronghold.dmOnly, true)))
      .all()
      .map((r) => r.id),
  );
}

/** What a flip writes on a Stores item besides its `storesHidden` copy (FR-TLINE-22). */
function itemPatch(item: PartyItemRecord, shown: boolean, now: string) {
  // Hidden: a row players saw without times (from before the column) is "seen, day unknown", [].
  const known = knownTimes(item);
  if (!shown) return { awardedAt: known && [...known] };
  // Shown: nothing on the row may date the stash. A DM-only item isn't awarded yet.
  return {
    awardedAt: known ? [...known] : item.dmOnly ? null : [now],
    seq: partyItemSeqNext,
    createdAt: now,
    updatedAt: now,
  };
}

const PLAYER = { role: "player" } as const;

/**
 * Runs after the stronghold row is written with its new `dmOnly`. `coinBefore` = its
 * `stores-coin` row read before the write.
 */
export function flipChanges(
  env: CommandEnv,
  after: StrongholdRecord,
  coinBefore: StoresCoinRecord | null,
): RecordChange[] {
  const cid = after.campaignId;
  const changes: RecordChange[] = [...refreshLinkHidden(env, after)];

  const shown = !after.dmOnly;
  const now = env.ctx.clock.iso();

  // Stores items: the copy on every row (≤ 60), each a change.
  for (const item of holderItems(env.tx, cid, after.id)) {
    env.tx
      .update(partyItem)
      .set({ storesHidden: after.dmOnly, ...itemPatch(item, shown, now) })
      .where(eq(partyItem.id, item.id))
      .run();
    changes.push({
      type: PARTY_ITEM_TYPE,
      id: item.id,
      before: item,
      after: getItem(env, cid, item.id),
    });
  }

  // Loot entries: every row rewritten (another Stores end keeps its own flag), window rows sent.
  const rows = storesEntries(env.tx, cid, after.id);
  const others = rows.flatMap((r) => [r.fromStrongholdId, r.toStrongholdId]);
  const hidden = hiddenNow(
    env,
    others.filter((id): id is string => id !== null),
  );
  const inWindow = windowIds(env, cid);
  for (const r of rows) {
    const storesHidden =
      (r.fromStrongholdId !== null && hidden.has(r.fromStrongholdId)) ||
      (r.toStrongholdId !== null && hidden.has(r.toStrongholdId));
    if (storesHidden === r.storesHidden) continue;
    const before = inWindow.has(r.id) ? getEntry(env.tx, cid, r.id) : null;
    const readable = lootEntryVisibility(toEntryRecord(r), PLAYER) !== "hidden";
    env.tx
      .update(lootEntry)
      .set({
        storesHidden,
        ...(!shown && readable ? { seenBeforeHide: true } : {}),
        // Nobody of the party at either end, and players never saw it: the DM's for good.
        ...(shown && !readable && !r.seenBeforeHide ? { itemHidden: true } : {}),
      })
      .where(eq(lootEntry.id, r.id))
      .run();
    if (before)
      changes.push({
        type: LOOT_ENTRY_TYPE,
        id: r.id,
        before,
        after: getEntry(env.tx, cid, r.id),
      });
  }

  const coinAfter = storesCoinOf(env.tx, cid, after.id);
  if (coinBefore || coinAfter)
    changes.push({ type: STORES_COIN_TYPE, id: after.id, before: coinBefore, after: coinAfter });
  return changes;
}
