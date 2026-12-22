// `upd.recordRuns` (FR-UPD-06, -07): at start, the time this server first ran each update. A start
// step, not a command: no intent, no event, no log row.

import { firstRunOf } from "@shared/product-updates/first-run";
import { eq } from "drizzle-orm";
import type { CommandContext } from "../../commands/context";
import { crashPoint } from "../../commands/crash";
import type { Db, Tx } from "../../db/client";
import { dbMeta, productUpdateRun } from "../../db/schema";

/** `db_meta` key: this server ran the feature before (its value = when). */
export const UPDATES_MARK = "product-updates";
export const RECORD_RUNS = "upd.recordRuns";

export const hasMark = (db: Pick<Tx, "select">): boolean =>
  db.select().from(dbMeta).where(eq(dbMeta.key, UPDATES_MARK)).get() !== undefined;

export const setMark = (tx: Pick<Tx, "insert">, at: string) =>
  tx.insert(dbMeta).values({ key: UPDATES_MARK, value: at }).onConflictDoNothing().run();

/** id → its first run, every id this server ever ran. */
export const firstRuns = (db: Pick<Tx, "select">): Map<string, string> =>
  new Map(
    db
      .select()
      .from(productUpdateRun)
      .all()
      .map((r) => [r.updateId, r.firstRunAt]),
  );

/** Stores the ids met for the first time, in one transaction with the mark; returns how many. */
export function recordRuns(db: Db, ctx: CommandContext, ids: readonly string[]): number {
  return db.transaction((tx) => {
    const firstStart = !hasMark(tx);
    const known = firstRuns(tx);
    const fresh = ids.filter((id) => !known.has(id));
    const now = ctx.clock.now();
    for (const id of fresh) {
      tx.insert(productUpdateRun)
        .values({ updateId: id, firstRunAt: firstRunOf(id, now, firstStart) })
        .run();
    }
    if (firstStart) setMark(tx, ctx.clock.iso());
    crashPoint("before-commit", RECORD_RUNS);
    return fresh.length;
  });
}
