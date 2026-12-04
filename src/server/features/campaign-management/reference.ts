// FR-CAMP-52–54: the campaign's reference folder. The server stores the path and, when the DM
// lists campaigns, says whether it is a folder it can see. It never lists, reads or serves the
// folder's contents (ADR-0007): agents read it with their own file tools.
import { stat } from "node:fs/promises";
import { type CampaignListItem, ReferenceDir } from "@shared/campaign-management/reference";
import { CampaignReferenceSet } from "@shared/events/campaign-management";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { defineCommand, IdSchema } from "../../commands/commands";
import { notFound } from "../../commands/errors";
import { campaign } from "../../db/schema";

/** FR-CAMP-54: how long a list read waits on a slow path (an unreachable share) before `false`. */
export const REFERENCE_STAT_MS = 1500;

/**
 * FR-CAMP-54: true only for an existing folder the server may stat; any error or a stat slower
 * than `REFERENCE_STAT_MS` → false. Async, so a hung network path never blocks the server.
 */
export async function referenceFound(dir: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((r) => {
    timer = setTimeout(() => r(false), REFERENCE_STAT_MS);
  });
  const check = stat(dir).then(
    (st) => st.isDirectory(),
    () => false,
  );
  try {
    return await Promise.race([check, late]);
  } finally {
    clearTimeout(timer);
  }
}

export interface CampaignListRow {
  id: string;
  name: string;
  active: boolean;
  referenceDir: string | null;
}

/** FR-CAMP-54: a list row; the reference keys only when a folder is set. */
export async function toCampaignListItem(row: CampaignListRow): Promise<CampaignListItem> {
  const item: CampaignListItem = { id: row.id, name: row.name, active: row.active };
  if (row.referenceDir !== null) {
    item.referenceDir = row.referenceDir;
    item.referenceFound = await referenceFound(row.referenceDir);
  }
  return item;
}

/**
 * `campaign.setReferenceDir {id, dir | null}` (DM, REST; FR-CAMP-53). A path that doesn't exist
 * is accepted: the folder may live on another machine or come later. Same value → no-op, no
 * event. Else `CampaignReferenceSet {campaignId}`, no record change. Two DM tabs: last wins.
 */
export const setReferenceDir = defineCommand({
  name: "campaign.setReferenceDir",
  input: z.object({ id: IdSchema, dir: ReferenceDir.nullable() }),
  execute({ id, dir }, { tx, ctx, emit }) {
    const row = tx.select().from(campaign).where(eq(campaign.id, id)).get();
    if (!row) throw notFound("Campaign not found");
    if (row.referenceDir !== dir) {
      tx.update(campaign)
        .set({ referenceDir: dir, updatedAt: ctx.clock.iso() })
        .where(eq(campaign.id, id))
        .run();
      emit({
        type: CampaignReferenceSet.type,
        campaignId: id,
        payload: { campaignId: id },
        changes: [],
      });
    }
    // The route adds `referenceFound` after the commit (async stat, never inside the transaction).
    return { id, name: row.name, active: row.active, referenceDir: dir } satisfies CampaignListRow;
  },
});
