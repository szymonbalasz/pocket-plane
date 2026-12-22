// product-updates (UPD): what changed in the app, one small file each in `updates/`. At start the
// server reads them and stores when it first ran each one; the DM reads the list
// (`GET /api/updates`) and shows some of it to the players (`upd.show` → notification kind
// `product-updates`, in `notifications/kinds.ts`). No record type.
import { realContext } from "../../commands/context";
import type { Feature, Services } from "../../services";
import { showCommand } from "./commands";
import { readUpdateFiles, updatesDir } from "./files";
import { seedRuns } from "./fixture-commands";
import type { UpdateFiles } from "./list";
import { RECORD_RUNS, recordRuns } from "./runs";

const memory = new WeakMap<Services, UpdateFiles>();

/** The updates this server read at start (none before that, e.g. in the fixture loader). */
export const updateFiles = (s: Services): UpdateFiles => memory.get(s) ?? new Map();

/** The start step (FR-UPD-06, -08): `dir` is a test seam. Never throws. */
export function loadUpdates(s: Services, dir = updatesDir(s.config)): void {
  const files = readUpdateFiles(dir, s.log);
  memory.set(s, new Map(files.map((u) => [u.id, u])));
  try {
    const n = recordRuns(
      s.db,
      realContext(s.clock),
      files.map((u) => u.id),
    );
    if (n > 0) s.log.info(`product updates: ${n} new`);
  } catch (err) {
    s.log.warn(
      `product updates: first runs not stored (${(err as Error).message}); new ones aren't listed until the next start`,
    );
  }
}

export const productUpdates: Feature = {
  name: "product-updates",
  register(r) {
    const s = r.services;
    r.command(
      showCommand(() => updateFiles(s)),
      { intent: true },
    );
    r.command(seedRuns);
    r.onStart(RECORD_RUNS, (svc) => loadUpdates(svc));
  },
};
