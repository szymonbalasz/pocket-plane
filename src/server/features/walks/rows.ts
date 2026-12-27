// Row ↔ record mapping and lookups for walks.
import { WALK_TYPE, type WalkRecord } from "@shared/walks/schemas";
import { and, eq } from "drizzle-orm";
import { notFound } from "../../commands/errors";
import type { Tx } from "../../db/client";
import { walk } from "../../db/schema";
import type { RecordChange } from "../../events/types";

type Read = Pick<Tx, "select">;

const toWalkRecord = (r: typeof walk.$inferSelect): WalkRecord => ({ ...r });

export const walkChange = (before: WalkRecord | null, after: WalkRecord | null): RecordChange => ({
  type: WALK_TYPE,
  id: (after ?? before)?.id as string,
  before,
  after,
});

export function findWalk(tx: Read, cid: string, id: string): WalkRecord | null {
  const r = tx
    .select()
    .from(walk)
    .where(and(eq(walk.id, id), eq(walk.campaignId, cid)))
    .get();
  return r ? toWalkRecord(r) : null;
}

/** A walk of the campaign, else `not_found`. */
export function getWalk(tx: Read, cid: string, id: string): WalkRecord {
  const w = findWalk(tx, cid, id);
  if (!w) throw notFound("They aren't walking any more");
  return w;
}

export const campaignWalks = (tx: Read, cid: string): WalkRecord[] =>
  tx.select().from(walk).where(eq(walk.campaignId, cid)).all().map(toWalkRecord);
