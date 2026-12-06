// `gsb:import` core over one MCP session: target campaign → ledger → diff → (dry run: plan_check)
// or (apply: images, create / edit, read back, ledger row per item). Never deletes an entry,
// never shares one, never retries a write.
import { existsSync } from "node:fs";
import { entryNameKey, NAME_MAX } from "@shared/compendium/schemas";
import type { Dataset, Item } from "./dataset";
import { GsbError } from "./dataset";
import { type Diff, diff, type Filters, isFiltered } from "./diff";
import { type Ledger, type LedgerRow, ledgerPath, loadLedger, saveLedger } from "./ledger";
import {
  entryHash,
  type ItemEntry,
  MAPPER_VERSION,
  type Mapped,
  mapItem,
  uniqueNames,
} from "./map";
import { FATAL_CODES, type ToolCaller, ToolFailure } from "./tools";

export const PLAN_CHUNK = 50;
export const NAMES_SHOWN = 20;
const HOMEBREW = "Homebrew";
/** FR-CMP-86: every entry this import writes carries this origin (not the DM's own homebrew). */
export const ORIGIN = "griffons-saddlebag";

interface StoredEntry {
  id: string;
  kind: string;
  name: string;
  facets: unknown;
  body: unknown;
  imageAssetIds: string[];
  source: string | null;
  origin?: string;
}
interface SearchHit {
  id: string;
  name: string;
  sourceLabel: string;
  origin?: string;
  group?: { count: number };
}
/** A homebrew item: the DM's own or one of this import's (an earlier run's, maybe unmarked). */
const homebrewHit = (h: SearchHit) => h.sourceLabel === HOMEBREW || h.origin === ORIGIN;

export interface ImportOptions {
  caller: ToolCaller;
  dataset: Dataset;
  /** Ledger label: the profile name, or `play`. */
  target: string;
  ledgerDir: string;
  filters: Filters;
  apply: boolean;
  overwrite: boolean;
  now?: () => string;
  /** Progress lines (stderr in the CLI). */
  progress?: (line: string) => void;
  progressEvery?: number;
  exists?: (p: string) => boolean;
  /** Tests only: stands in for a bumped `MAPPER_VERSION`. */
  mapperVersion?: number;
}

export interface ItemNote {
  uid: string;
  name: string;
  message: string;
}
export interface Failure extends ItemNote {
  code: string;
}

export const BUCKETS = [
  "new",
  "changed",
  "unchanged",
  "removed",
  "locallyEdited",
  "deleted",
  "adopt",
  "clash",
  /** Entries of an earlier import without the origin yet (FR-CMP-86): marked, nothing else. */
  "unmarked",
] as const;
export type Bucket = (typeof BUCKETS)[number];

export interface Summary {
  mode: "dry-run" | "apply";
  target: string;
  campaign: { id: string; name: string };
  ledger: string;
  datasetHash: string;
  /** The dataset hash differs from the last full import's. */
  datasetChanged: boolean;
  filtered: boolean;
  overwrite: boolean;
  /** No new, changed or removed item (unfiltered: the campaign is in step with the dataset). */
  nothingChanged: boolean;
  counts: Record<Bucket, number>;
  /** First `NAMES_SHOWN` names per bucket (removed: uids; the ledger keeps no names). */
  names: Record<Bucket, { shown: string[]; more: number }>;
  /** Items this run would write (or wrote). */
  work: number;
  planIssues: ItemNote[];
  warnings: ItemNote[];
  result?: {
    created: number;
    updated: number;
    adopted: number;
    marked: number;
    skipped: number;
    failed: number;
    removed: number;
  };
  failures: Failure[];
  stopped?: { code: string; message: string };
}

type Work =
  | { op: "create"; item: Item; m: Mapped; row?: LedgerRow }
  | { op: "edit"; item: Item; m: Mapped; row: LedgerRow; stored: StoredEntry };

const clipQ = (s: string) => [...s.trim()].slice(0, NAME_MAX).join("");
const storedHash = (e: StoredEntry) => entryHash(e);

/** `patch` for `homebrew_edit`: the whole mapped entry; stored keys it lacks are removed (null). */
export function patchOf(stored: StoredEntry, entry: ItemEntry, imageAssetIds?: string[]) {
  const over = (old: unknown, next: object): Record<string, unknown> => ({
    ...Object.fromEntries(
      Object.keys((old ?? {}) as object)
        .filter((k) => !(k in next))
        .map((k) => [k, null]),
    ),
    ...next,
  });
  return {
    name: entry.name,
    facets: over(stored.facets, entry.facets),
    body: over(stored.body, entry.body),
    ...(imageAssetIds ? { imageAssetIds } : {}),
    origin: ORIGIN,
  };
}

async function getEntry(caller: ToolCaller, id: string): Promise<StoredEntry | null> {
  try {
    return (await caller.call<{ entry: StoredEntry }>("compendium_get", { id })).entry;
  } catch (err) {
    if (err instanceof ToolFailure && err.code === "not_found") return null;
    throw err;
  }
}

/** The campaign's homebrew item named `name` whose text carries `uid` (an earlier import). */
export async function findImported(
  caller: ToolCaller,
  name: string,
  uid: string,
): Promise<StoredEntry | null> {
  const q = clipQ(name);
  const key = entryNameKey(name);
  const search = (args: Record<string, unknown>) =>
    caller.call<{ results: SearchHit[] }>("compendium_search", args);
  const { results } = await search({ q, kind: "item" });
  for (const r of results.filter((x) => entryNameKey(x.name) === key)) {
    const members = r.group ? (await search({ sameAs: r.id, q })).results : [r];
    for (const hit of members) {
      if (!homebrewHit(hit) || entryNameKey(hit.name) !== key) continue;
      const e = await getEntry(caller, hit.id);
      const text = (e?.body as { text?: unknown } | undefined)?.text;
      if (e && e.source === null && typeof text === "string" && text.includes(uid)) return e;
    }
  }
  return null;
}

/**
 * The active campaign's homebrew items (id → origin, absent = none), from the item search's pages
 * (duplicate groups opened with `sameAs`): one cheap existence check per run instead of a read per
 * entry.
 */
export async function homebrewItemIds(
  caller: ToolCaller,
): Promise<Map<string, string | undefined>> {
  const ids = new Map<string, string | undefined>();
  let cursor: string | null = null;
  do {
    const page: { results: SearchHit[]; nextCursor: string | null } = await caller.call(
      "compendium_search",
      cursor ? { kind: "item", cursor } : { kind: "item" },
    );
    for (const r of page.results) {
      if (r.group) {
        const { results } = await caller.call<{ results: SearchHit[] }>("compendium_search", {
          sameAs: r.id,
        });
        for (const m of results) if (homebrewHit(m)) ids.set(m.id, m.origin);
      } else if (homebrewHit(r)) ids.set(r.id, r.origin);
    }
    cursor = page.nextCursor;
  } while (cursor);
  return ids;
}

/** A refusal that holds for every later call too: no active campaign (`conflict`). */
const NO_CAMPAIGN = /^No active campaign|isn't active/;
export const isFatal = (code: string, message: string) =>
  FATAL_CODES.has(code) || (code === "conflict" && NO_CAMPAIGN.test(message));

const emptyCounts = () => Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;

function namesOf(list: readonly string[]) {
  return { shown: list.slice(0, NAMES_SHOWN), more: Math.max(0, list.length - NAMES_SHOWN) };
}

export async function runImport(o: ImportOptions): Promise<Summary> {
  const { caller, dataset } = o;
  const now = o.now ?? (() => new Date().toISOString());
  const exists = o.exists ?? existsSync;
  const progress = o.progress ?? (() => {});

  const { campaigns } = await caller.call<{
    campaigns: { id: string; name: string; active: boolean }[];
  }>("campaigns_list", {});
  const active = campaigns.find((c) => c.active);
  if (!active) throw new GsbError("No active campaign: open one in the DM client, then rerun.");
  const file = ledgerPath(o.ledgerDir, o.target, active.id);
  const ledger: Ledger = loadLedger(file);
  const filtered = isFiltered(o.filters);
  const d: Diff = diff(dataset.items, ledger, o.filters, o.mapperVersion);

  const buckets: Record<Bucket, string[]> = Object.fromEntries(
    BUCKETS.map((b) => [b, [] as string[]]),
  ) as Record<Bucket, string[]>;
  buckets.new = d.new.map((i) => i.name);
  buckets.changed = d.changed.map((i) => i.name);
  buckets.unchanged = d.unchanged.map((i) => i.name);
  buckets.removed = d.removed;

  const warnings: ItemNote[] = [];
  const renames = uniqueNames(dataset.items);
  const mapped = (item: Item) => {
    const m = mapItem(item, dataset.dataDir, exists, renames.get(item.uid));
    for (const w of m.warnings) warnings.push({ uid: item.uid, name: item.name, message: w });
    return m;
  };

  const work: Work[] = [];
  const order = new Map(dataset.items.map((it, i) => [it.uid, i]));
  for (const item of d.new) work.push({ op: "create", item, m: mapped(item) });

  // Entries gone from the campaign (DM delete, fixtures reset): `deleted`, changed or not.
  let existing: Map<string, string | undefined> | null = null;
  if (d.changed.length + d.unchanged.length > 0) {
    progress(`[gsb] listing the homebrew items of "${active.name}"`);
    existing = await homebrewItemIds(caller);
  }
  const gone = (item: Item) =>
    existing !== null && !existing.has((ledger.items[item.uid] as LedgerRow).entryId);
  const recreate = (item: Item) => {
    buckets.deleted.push(item.name);
    if (o.overwrite) {
      work.push({ op: "create", item, m: mapped(item), row: ledger.items[item.uid] });
    }
  };
  // FR-CMP-86: entries an earlier run wrote before the origin existed get it, nothing else.
  const marks: { item: Item; entryId: string }[] = [];
  const mark = (item: Item, origin: string | undefined) => {
    if (origin === ORIGIN) return;
    buckets.unmarked.push(item.name);
    marks.push({ item, entryId: (ledger.items[item.uid] as LedgerRow).entryId });
  };
  buckets.unchanged = [];
  for (const item of d.unchanged) {
    if (gone(item)) recreate(item);
    else {
      buckets.unchanged.push(item.name);
      mark(item, existing?.get((ledger.items[item.uid] as LedgerRow).entryId));
    }
  }

  // Changed upstream: the stored entry decides edit / locallyEdited / deleted.
  const reads = d.changed.filter((i) => !gone(i));
  for (const item of d.changed) if (gone(item)) recreate(item);
  for (const [n, item] of reads.entries()) {
    if ((n + 1) % (o.progressEvery ?? 25) === 0 || n + 1 === reads.length) {
      progress(`[gsb] reading changed entries ${n + 1}/${reads.length}`);
    }
    const row = ledger.items[item.uid] as LedgerRow;
    const stored = await getEntry(caller, row.entryId);
    if (!stored) {
      buckets.deleted.push(item.name);
      if (o.overwrite) work.push({ op: "create", item, m: mapped(item), row });
    } else if (storedHash(stored) !== row.writtenHash) {
      buckets.locallyEdited.push(item.name);
      if (o.overwrite) work.push({ op: "edit", item, m: mapped(item), row, stored });
      else mark(item, stored.origin);
    } else {
      work.push({ op: "edit", item, m: mapped(item), row, stored });
    }
  }
  work.sort((a, b) => (order.get(a.item.uid) ?? 0) - (order.get(b.item.uid) ?? 0));

  const summary: Summary = {
    mode: o.apply ? "apply" : "dry-run",
    target: o.target,
    campaign: { id: active.id, name: active.name },
    ledger: file,
    datasetHash: dataset.manifest.datasetHash,
    datasetChanged: ledger.datasetHash !== dataset.manifest.datasetHash,
    filtered,
    overwrite: o.overwrite,
    nothingChanged:
      d.new.length + d.changed.length + d.removed.length + buckets.deleted.length + marks.length ===
      0,
    counts: emptyCounts(),
    names: {} as Summary["names"],
    work: work.length + marks.length,
    planIssues: [],
    warnings,
    failures: [],
  };
  const finish = () => {
    for (const b of BUCKETS) {
      summary.counts[b] = buckets[b].length;
      summary.names[b] = namesOf(buckets[b]);
    }
    return summary;
  };

  if (!o.apply) {
    await dryRun(caller, work, buckets, summary.planIssues);
    return finish();
  }
  await applyWork(o, work, ledger, file, progress, summary);
  if (summary.result && !summary.stopped) await applyMarks(caller, marks, summary);
  if (summary.result && !o.overwrite) {
    summary.result.skipped += buckets.locallyEdited.length + buckets.deleted.length;
  }
  // Removed upstream: reported and marked, the entry is kept.
  let removed = 0;
  if (!summary.stopped) {
    const at = now();
    for (const uid of d.removed) {
      const row = ledger.items[uid];
      if (row) {
        row.removedAt = at;
        removed++;
      }
    }
    for (const it of d.unchanged) {
      const row = ledger.items[it.uid];
      if (row?.removedAt !== undefined) delete row.removedAt;
    }
    if (!filtered && summary.failures.length === 0) {
      ledger.datasetHash = dataset.manifest.datasetHash;
    }
    ledger.importedAt = at;
    saveLedger(file, ledger);
  }
  if (summary.result) summary.result.removed = removed;
  return finish();
}

/** plan_check on the create / edit calls (no images: their ids exist only after upload). */
async function dryRun(
  caller: ToolCaller,
  todo: Work[],
  buckets: Record<Bucket, string[]>,
  issues: ItemNote[],
) {
  for (let from = 0; from < todo.length; from += PLAN_CHUNK) {
    const chunk = todo.slice(from, from + PLAN_CHUNK);
    const calls = chunk.map((w) =>
      w.op === "create"
        ? { tool: "homebrew_create", input: { entry: w.m.entry, shared: false, origin: ORIGIN } }
        : {
            tool: "homebrew_edit",
            input: { id: w.row.entryId, patch: patchOf(w.stored, w.m.entry) },
          },
    );
    const r = await caller.call<{
      ok: boolean;
      issues: { call: number; path: (string | number)[]; message: string }[];
    }>("plan_check", { calls });
    const nameTaken = new Set<number>();
    for (const iss of r.issues) {
      const w = chunk[iss.call] as Work;
      if (w.op === "create" && iss.path.join(".") === "input.entry.name") {
        nameTaken.add(iss.call);
        continue;
      }
      issues.push({
        uid: w.item.uid,
        name: w.item.name,
        message: `${iss.path.join(".")}: ${iss.message}`,
      });
    }
    for (const i of nameTaken) {
      const w = chunk[i] as Work;
      const found = await findImported(caller, w.m.entry.name, w.item.uid);
      buckets[found ? "adopt" : "clash"].push(w.item.name);
    }
  }
}

async function uploadImages(
  caller: ToolCaller,
  w: Work,
): Promise<{ ids: string[]; shas: string[] }> {
  // Always uploaded: the server answers the same bytes with the same id ("existing"), so this is
  // cheap and never trusts a ledger id whose asset may be gone.
  const ids: string[] = [];
  const shas: string[] = [];
  for (const im of w.m.images) {
    const { assetId: id } = await caller.call<{ assetId: string }>("asset_upload", {
      path: im.path,
      name: w.m.entry.name,
      context: "compendium-item",
    });
    if (ids.includes(id)) continue;
    ids.push(id);
    shas.push(im.sha256);
  }
  return { ids, shas };
}

async function applyWork(
  o: ImportOptions,
  todo: Work[],
  ledger: Ledger,
  file: string,
  progress: (line: string) => void,
  summary: Summary,
) {
  const { caller } = o;
  const res = {
    created: 0,
    updated: 0,
    adopted: 0,
    marked: 0,
    skipped: 0,
    failed: 0,
    removed: 0,
  };
  summary.result = res;
  const every = o.progressEvery ?? 25;
  for (const [n, w] of todo.entries()) {
    try {
      // The run writes into the campaign it started with; a switch (or none) stops it.
      const { campaigns } = await caller.call<{
        campaigns: { id: string; name: string; active: boolean }[];
      }>("campaigns_list", {});
      const now = campaigns.find((c) => c.active);
      if (now?.id !== summary.campaign.id) {
        throw new ToolFailure(
          "campaign_changed",
          `The active campaign is now ${now ? `"${now.name}"` : "none"}, not "${summary.campaign.name}": open it again, then rerun`,
        );
      }
      const { ids, shas } = await uploadImages(caller, w);
      const want = { ...w.m.entry, imageAssetIds: ids };
      let entryId: string;
      if (w.op === "edit") {
        await caller.call("homebrew_edit", {
          id: w.row.entryId,
          patch: patchOf(w.stored, w.m.entry, ids),
        });
        entryId = w.row.entryId;
        res.updated++;
      } else {
        try {
          const r = await caller.call<{ entryId: string }>("homebrew_create", {
            entry: w.m.entry,
            shared: false,
            imageAssetIds: ids,
            origin: ORIGIN,
          });
          entryId = r.entryId;
          res.created++;
        } catch (err) {
          if (!(err instanceof ToolFailure) || err.code !== "conflict") throw err;
          const found = await findImported(caller, w.m.entry.name, w.item.uid);
          if (!found) {
            throw new ToolFailure(
              "conflict",
              "Name taken by a homebrew item that isn't from this import (rename one of them)",
            );
          }
          entryId = found.id;
          if (storedHash(found) !== entryHash(want) || found.origin !== ORIGIN) {
            await caller.call("homebrew_edit", {
              id: found.id,
              patch: patchOf(found, w.m.entry, ids),
            });
          }
          res.adopted++;
        }
      }
      const back = await getEntry(caller, entryId);
      if (!back) throw new ToolFailure("not_found", `Entry ${entryId} vanished after the write`);
      ledger.items[w.item.uid] = {
        entryId,
        contentHash: w.item.contentHash,
        writtenHash: storedHash(back),
        imageAssetIds: back.imageAssetIds,
        imageSha256s: shas.filter((_, i) => back.imageAssetIds.includes(ids[i] as string)),
        mapperVersion: o.mapperVersion ?? MAPPER_VERSION,
      };
      saveLedger(file, ledger);
    } catch (err) {
      const f = err instanceof ToolFailure ? err : null;
      const code = f?.code ?? "internal";
      const message = f
        ? [f.message, ...f.issues.map((i) => `${i.path.join(".")}: ${i.message}`)].join("; ")
        : String(err);
      if (isFatal(code, message)) {
        summary.stopped = { code, message };
        summary.failures.push({ uid: w.item.uid, name: w.item.name, code, message });
        res.failed++;
        res.skipped += todo.length - n - 1;
        break;
      }
      summary.failures.push({ uid: w.item.uid, name: w.item.name, code, message });
      res.failed++;
    }
    if ((n + 1) % every === 0 || n + 1 === todo.length) {
      progress(
        `[gsb] ${n + 1}/${todo.length} (created ${res.created}, updated ${res.updated}, adopted ${res.adopted}, failed ${res.failed})`,
      );
    }
  }
}

/**
 * FR-CMP-86: sets the origin on an earlier run's entries. `homebrew_edit` keeps everything else,
 * and the origin isn't in `entryHash`, so the ledger's hashes (and locally edited) still hold.
 */
async function applyMarks(
  caller: ToolCaller,
  marks: readonly { item: Item; entryId: string }[],
  summary: Summary,
) {
  const res = summary.result as NonNullable<Summary["result"]>;
  for (const m of marks) {
    try {
      await caller.call("homebrew_edit", { id: m.entryId, patch: { origin: ORIGIN } });
      res.marked++;
    } catch (err) {
      const f = err instanceof ToolFailure ? err : null;
      const code = f?.code ?? "internal";
      const message = f?.message ?? String(err);
      summary.failures.push({ uid: m.item.uid, name: m.item.name, code, message });
      res.failed++;
      if (isFatal(code, message)) {
        summary.stopped = { code, message };
        break;
      }
    }
  }
}
