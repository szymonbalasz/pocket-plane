// FR-TLINE-22, "comes back from a character's sheet": sheets keep no award times, so the time is
// read back from the loot log, and only from entries players can see. Neither a label nor its
// absence then says anything about a DM-only Stores or item. Read-only.
import { itemNameFold } from "@shared/party-board/items";
import { lootEntryVisibility, redactLootEntry } from "@shared/party-loot/visibility";
import { and, asc, eq } from "drizzle-orm";
import type { Db, Tx } from "../../db/client";
import { lootEntry } from "../../db/schema";
import { toEntryRecord } from "./rows";

const PLAYER = { role: "player" } as const;

/**
 * The time of the newest entry that first brought an item of this name to the players: from
 * outside the party (a DM-only stronghold's Stores included, as players read it), or out of a shown
 * Stores they never saw one go into. None → [].
 */
export function lastAward(db: Pick<Db | Tx, "select">, campaignId: string, name: string): string[] {
  const fold = itemNameFold(name);
  const rows = db
    .select()
    .from(lootEntry)
    .where(and(eq(lootEntry.campaignId, campaignId), eq(lootEntry.kind, "item")))
    .orderBy(asc(lootEntry.seq))
    .all();
  const seenGoingIn = new Set<string>();
  let at: string | null = null;
  for (const row of rows) {
    if (itemNameFold(row.text) !== fold) continue;
    const record = toEntryRecord(row);
    if (lootEntryVisibility(record, PLAYER) === "hidden") continue;
    const { from, to, createdAt } = redactLootEntry(record);
    const cameIn =
      from.kind === "world" ||
      from.kind === "outside" ||
      (from.kind === "stores" && !seenGoingIn.has(from.strongholdId));
    if (cameIn && to.kind !== "world" && to.kind !== "outside") at = createdAt;
    if (to.kind === "stores") seenGoingIn.add(to.strongholdId);
  }
  return at === null ? [] : [at];
}
