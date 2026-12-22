// UPD §12 CON-44 (ceilings: DM 1.5 MiB, players 512 KiB): the realistic-heavy harness on
// `session-sim`, then ten Shows of 20 updates, each as long as the rules allow.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { library } from "@fixtures/index";
import {
  PRODUCT_UPDATES_KIND,
  SHOW_MAX,
  SHOW_PAYLOAD_BYTES_MAX,
  UPD_SHOW_INTENT,
} from "@shared/product-updates/schemas";
import { eq } from "drizzle-orm";
import { notification } from "../../db/schema";
import { SNAPSHOT_CEILING } from "../../ws/hub";
import {
  buildRealisticHeavy,
  servicesFromBundle,
  snapshotSizes,
  type ViewerSize,
} from "../../ws/testing/snapshot-size";
import { activeCampaign } from "../campaign-management/commands";
import { loadInProcess } from "../fixtures-adapters/loader";
import { loadUpdates } from "./index";

const SHOWS = 10;
const dir = mkdtempSync(path.join(os.tmpdir(), "pp-updates-con44-"));
const ids = Array.from({ length: SHOW_MAX }, (_, i) => `2026-01-01-max-${i}`);

let b: Awaited<ReturnType<typeof servicesFromBundle>>;
let base: ViewerSize[];
let shown: ViewerSize[];

beforeAll(async () => {
  // 260 bytes: a 60-character title, 40 more bytes of text than characters.
  ids.forEach((id, i) => {
    const title = `${String(i).padStart(2, "0")}${"t".repeat(58)}`;
    const text = `${"é".repeat(40)}${"x".repeat(120)}`;
    const file = { title, text, kind: "changed", audience: "all" };
    writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(file));
  });
  b = await servicesFromBundle(await loadInProcess(library, "session-sim", { testMode: true }));
  buildRealisticHeavy(b.s);
  base = snapshotSizes(b.s);
  loadUpdates(b.s, dir);
  const campaignId = activeCampaign(b.s.db)?.id as string;
  for (let i = 0; i < SHOWS; i++) {
    b.s.commands.run(
      UPD_SHOW_INTENT,
      { ids },
      { actor: { role: "dm", playerId: null, campaignId } },
    );
  }
  shown = snapshotSizes(b.s);
}, 120_000);

afterAll(() => {
  b.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

test("UPD §12 CON-44: ten Shows of 20 of the longest updates stay under both snapshot ceilings", () => {
  const rows = b.s.db
    .select()
    .from(notification)
    .where(eq(notification.kind, PRODUCT_UPDATES_KIND))
    .all();
  expect(rows).toHaveLength(SHOWS);
  const bytes = new TextEncoder().encode(JSON.stringify(rows[0]?.payload)).length;
  expect(bytes).toBeGreaterThan(5_900);
  expect(bytes).toBeLessThanOrEqual(SHOW_PAYLOAD_BYTES_MAX);
  const players = Math.max(...shown.slice(1).map((v) => v.bytes));
  console.log(
    `CON-44 product updates: one Show ${bytes} B; ten: DM ${shown[0]?.bytes} B (+${(shown[0]?.bytes ?? 0) - (base[0]?.bytes ?? 0)}), players max ${players} B`,
  );
  for (const v of shown) {
    const ceiling = v.role === "dm" ? SNAPSHOT_CEILING.dm : SNAPSHOT_CEILING.player;
    expect({ viewer: v.label, over: v.bytes > ceiling }).toEqual({ viewer: v.label, over: false });
  }
});
