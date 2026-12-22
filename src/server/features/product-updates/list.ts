// The DM's list (FR-UPD-09–12): the updates in memory with their first runs, newest first, and the
// active campaign's last session. No player path reads it (FR-UPD-19).
import { firstRunDayOf } from "@shared/product-updates/first-run";
import { lastSessionOf } from "@shared/product-updates/last-session";
import {
  type LastSession,
  UPDATES_LIST_MAX,
  type UpdateRow,
  type UpdatesResponse,
} from "@shared/product-updates/schemas";
import type { ProductUpdate } from "@shared/product-updates/update-file";
import { tableSessions } from "@shared/session-timeline/table-sessions";
import type { Tx } from "../../db/client";
import type { Services } from "../../services";
import { activeCampaign } from "../campaign-management/commands";
import { campaignFeatures } from "../campaign-management/features";
import { statsMemory } from "../stats";
import { firstRuns } from "./runs";

/** The files read at this server's start, by id. */
export type UpdateFiles = ReadonlyMap<string, ProductUpdate>;

/** Newest first run first, then the newest file. An update whose first run wasn't stored is left out. */
export function updateRows(db: Pick<Tx, "select">, files: UpdateFiles): UpdateRow[] {
  const runs = firstRuns(db);
  return [...files.values()]
    .flatMap((u) => {
      const firstRunAt = runs.get(u.id);
      if (firstRunAt === undefined) return [];
      return [{ ...u, firstRunAt, firstRunDay: firstRunDayOf(u.id, firstRunAt) }];
    })
    .sort((a, b) => cmp(b.firstRunAt, a.firstRunAt) || cmp(b.id, a.id));
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function lastSession(s: Services): LastSession | null {
  const c = activeCampaign(s.db);
  if (!c) return null;
  const sessions = statsMemory(s).cache.sessions(s.db, c.id);
  return lastSessionOf(tableSessions(sessions, campaignFeatures(s.db, c.id)), s.clock.now());
}

export const listUpdates = (s: Services, files: UpdateFiles): UpdatesResponse => ({
  updates: updateRows(s.db, files).slice(0, UPDATES_LIST_MAX),
  lastSession: lastSession(s),
});
