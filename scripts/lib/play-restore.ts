// `bun run play:restore` (#489): put a backup back as the live DB of a play dir. Nothing live is
// changed until the backup's copy is checked and the current data is saved; the old files are set
// aside, not deleted, until the restored DB has opened and passed its check.
import { Database } from "bun:sqlite";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { DB_MARKER } from "../../src/server/features/assets-pipeline/store";
import { acquireLock, LockHeldError, RESTORE_ASIDE } from "../../src/server/runtime/lock";
import { renameRetrying } from "../../src/server/runtime/rename";
import {
  BACKUP_NAME,
  backupStamp,
  clearPartials,
  ensureDir,
  mirrorAssets,
  partialOf,
  vacuumCopy,
} from "./play-backup";

/**
 * Copies of the data a restore replaced, apart from the rotation. One goes only when it is beyond
 * the newest 5 *and* older than 14 days: whoever tries one backup after another makes many copies,
 * and only the first holds the data they started from.
 */
export const BEFORE_RESTORE_KEEP = { newest: 5, days: 14 } as const;
/** `.db` = a proper copy; without it, a folder with the raw files of a DB too damaged to copy. */
const BEFORE_RESTORE = /^pocket-plane-before-restore-(\d{8}-\d{6})(?:-(\d+))?(?:\.db)?$/;

/** SQLite's side files. A `-wal` left by a hard kill holds the last changes of *its* DB only. */
const SIDECARS = ["-wal", "-shm", "-journal"] as const;
/** The checked copy of the backup, beside the live DB (same disk, so the swap is a rename). */
const STAGED = ".restore-new";
/** A throwaway copy of the live files, so saving them never opens (and changes) the originals. */
const SCRATCH = ".restore-scratch";
/** The live files during the swap. */
const ASIDE = RESTORE_ASIDE;

export class RestoreError extends Error {
  override name = "RestoreError";
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function removeDb(file: string): void {
  for (const s of [...SIDECARS, ""]) rmSync(file + s, { force: true });
}

/**
 * Not the DB's fault but the machine's (disk full, no access, no memory): says nothing about
 * whether the DB is sound.
 */
function isMachineError(err: unknown): boolean {
  const code = String((err as { code?: unknown } | null)?.code ?? "");
  return (
    /^E[A-Z0-9]+$/.test(code) ||
    /^SQLITE_(FULL|IOERR|CANTOPEN|READONLY|PERM|AUTH|BUSY|LOCKED|NOMEM)/.test(code)
  );
}

// ---------- the list ----------

export interface BackupFile {
  file: string;
  name: string;
  /** `before-restore`: the data an earlier restore replaced. */
  kind: "backup" | "before-restore";
  at: Date;
  size: number;
}

/** `<yyyymmdd-hhmmss>`, local time, as in the file names. */
function stampDate(s: string): Date {
  const n = (a: number, b: number) => Number(s.slice(a, b));
  return new Date(n(0, 4), n(4, 6) - 1, n(6, 8), n(9, 11), n(11, 13), n(13, 15));
}

/** Restorable copies in the backup dir, newest first by the time in their name. */
export function listBackups(backupDir: string): BackupFile[] {
  if (!existsSync(backupDir)) return [];
  const found = readdirSync(backupDir).flatMap((name) => {
    const rotated = BACKUP_NAME.exec(name);
    const m = rotated ?? (name.endsWith(".db") ? BEFORE_RESTORE.exec(name) : null);
    if (!m?.[1]) return [];
    const file = path.join(backupDir, name);
    return [
      {
        file,
        name,
        kind: rotated ? ("backup" as const) : ("before-restore" as const),
        at: stampDate(m[1]),
        size: statSync(file).size,
        n: Number(m[2] ?? 1),
      },
    ];
  });
  return found
    .sort((a, b) => b.at.getTime() - a.at.getTime() || b.n - a.n)
    .map(({ n: _n, ...b }) => b);
}

function age(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  const [n, unit] =
    min < 60
      ? [min, "minute"]
      : min < 48 * 60
        ? [Math.floor(min / 60), "hour"]
        : [Math.floor(min / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `2026-12-22 19:30`, local time. */
export function when(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The numbered list: date, age, size, name. */
export function backupTable(list: readonly BackupFile[], now: Date): string[] {
  const w = String(list.length).length;
  return list.map((b, i) => {
    const size = `${(b.size / 1024 / 1024).toFixed(1)} MB`.padStart(9);
    const note = b.kind === "before-restore" ? "  (saved before a restore)" : "";
    return `${String(i + 1).padStart(w)}. ${when(b.at)}  ${age(now.getTime() - b.at.getTime()).padEnd(14)} ${size}  ${b.name}${note}`;
  });
}

// ---------- reading a DB file ----------

export interface CampaignSummary {
  campaigns: string[];
  /** Time of the newest event-log line; null when there is none. */
  lastChange: Date | null;
  /** The DB's own id (`db_meta`), which the asset folder carries as a marker. */
  dbId: string | null;
}

/** Opens a DB file, checks it is sound and ours, and reads what's in it. Throws otherwise. */
export function readCampaignDb(file: string, opts: { fold?: boolean } = {}): CampaignSummary {
  const db = new Database(
    file,
    opts.fold ? { readwrite: true, create: false } : { readonly: true },
  );
  try {
    // Folds a WAL into the file, so the file alone is the whole DB.
    if (opts.fold) {
      const r = db.query("PRAGMA journal_mode = DELETE").get() as { journal_mode: string } | null;
      if (r?.journal_mode !== "delete") throw new RestoreError("its -wal could not be folded in");
    }
    const check = db.query("PRAGMA integrity_check").all() as { integrity_check: string }[];
    if (check[0]?.integrity_check !== "ok") {
      throw new RestoreError(
        `integrity check failed (${check[0]?.integrity_check ?? "no answer"})`,
      );
    }
    const tables = new Set(
      (db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) //
        .map((t) => t.name),
    );
    // An empty file is a valid, sound SQLite DB: it must also be a Pocket Plane one.
    if (!tables.has("campaign")) throw new RestoreError("not a Pocket Plane database");
    const campaigns = db.query("SELECT name FROM campaign ORDER BY rowid").all() as {
      name: string;
    }[];
    const last = tables.has("event_log")
      ? (db.query("SELECT max(at) AS at FROM event_log").get() as { at: string | null }).at
      : null;
    const id = tables.has("db_meta")
      ? (db.query("SELECT value FROM db_meta WHERE key = 'db-id'").get() as {
          value: string;
        } | null)
      : null;
    return {
      campaigns: campaigns.map((c) => c.name),
      lastChange: last ? new Date(last) : null,
      dbId: id?.value ?? null,
    };
  } finally {
    db.close();
  }
}

// ---------- the swap ----------

/**
 * Moves the set-aside files back; whatever wasn't set aside yet is still in its place. The DB goes
 * last: while it is aside, `recoverRestore` knows the swap isn't undone yet.
 */
function putBack(dbPath: string): void {
  for (const s of [...SIDECARS, ""]) {
    if (existsSync(dbPath + ASIDE + s)) renameRetrying(dbPath + ASIDE + s, dbPath + s);
  }
}

/**
 * Takes the new DB out of the live place again. One rename: before it `recoverRestore` checks the
 * new DB, after it the old files go back. Side files there are the new DB's, never the old one's.
 */
function takeOut(dbPath: string, rename: (from: string, to: string) => void): void {
  for (const s of SIDECARS) if (existsSync(dbPath + s)) rmSync(dbPath + s);
  rename(dbPath, dbPath + STAGED);
}

/** The DB goes last here too: while it is there, `recoverRestore` knows a swap was under way. */
function dropAside(dbPath: string): void {
  removeDb(dbPath + ASIDE);
}

/**
 * A restore killed half-way (power loss): puts the old data back when the new DB wasn't in place
 * yet or isn't sound, else clears the leftovers. Without this a start would create an empty campaign
 * DB. Run under the lock, by `play` and `play:restore`. Returns what it did, null when nothing.
 */
export function recoverRestore(dbPath: string): string | null {
  let done: string | null = null;
  if (existsSync(dbPath + ASIDE)) {
    let why: string | null = "";
    if (existsSync(dbPath)) {
      try {
        readCampaignDb(dbPath, { fold: true });
        why = null;
      } catch (err) {
        why = ` (its database failed the check: ${message(err)})`;
        takeOut(dbPath, renameRetrying);
      }
    }
    if (why === null) {
      dropAside(dbPath);
      done = "an interrupted restore had finished; cleared its leftovers.";
    } else {
      putBack(dbPath);
      done = `an interrupted restore was undone${why}; the data from before it is back.`;
    }
  }
  // The DB is set aside first and put back last, so side files alone are never the live ones.
  removeDb(dbPath + ASIDE);
  removeDb(dbPath + STAGED);
  removeDb(dbPath + SCRATCH);
  return done;
}

function copyDbFiles(from: string, to: string, sidecars: readonly string[]): void {
  for (const s of ["", ...sidecars]) {
    if (existsSync(from + s)) copyFileSync(from + s, to + s);
  }
}

function fsyncFile(file: string): void {
  const fd = openSync(file, "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Copies the backup beside the live DB and checks that copy: what is checked is what goes live. */
function stage(source: string, dbPath: string): CampaignSummary {
  const staged = dbPath + STAGED;
  try {
    copyDbFiles(source, staged, ["-wal", "-journal"]);
    // A copy keeps the source's mode, and a synced folder may hold it read-only.
    chmodSync(staged, 0o600 | (existsSync(dbPath) ? statSync(dbPath).mode & 0o777 : 0o644));
    const summary = readCampaignDb(staged, { fold: true });
    // Folded in: the file alone is the DB, and only that is swapped in.
    for (const s of SIDECARS) rmSync(staged + s, { force: true });
    fsyncFile(staged);
    return summary;
  } catch (err) {
    removeDb(staged);
    throw new RestoreError(`${source} can't be restored: ${message(err)}. Nothing changed.`);
  }
}

interface Saved {
  /** A `.db`, or a folder with the raw files of a damaged DB; null when there was nothing to save. */
  file: string | null;
  /** Why it is a folder. */
  damaged: string | null;
}

/** What is wrong with the DB in `scratch` (a copy of the live files), null when it is sound. */
function damageOf(scratch: string): string | null {
  if (!existsSync(scratch)) return "the database file is missing";
  try {
    readCampaignDb(scratch, { fold: true });
    return null;
  } catch (err) {
    if (isMachineError(err)) throw err;
    return message(err);
  }
}

/**
 * Saves the live DB beside the backups: a proper copy (its WAL included), or, only when the DB
 * itself is damaged, a folder with the raw files as they are. Anything else (disk full) throws.
 */
function saveCurrent(
  dbPath: string,
  backupDir: string,
  now: Date,
  copy: (from: string, to: string) => void,
): Saved {
  clearPartials(backupDir);
  if (!["", ...SIDECARS].some((s) => existsSync(dbPath + s))) return { file: null, damaged: null };
  const base = path.join(backupDir, `pocket-plane-before-restore-${backupStamp(now)}`);
  let target = base;
  for (let i = 2; existsSync(target) || existsSync(`${target}.db`); i++) target = `${base}-${i}`;

  const scratch = dbPath + SCRATCH;
  removeDb(scratch);
  let damaged: string | null;
  try {
    copyDbFiles(dbPath, scratch, ["-wal", "-journal"]);
    damaged = damageOf(scratch);
    if (damaged === null) {
      copy(scratch, `${target}.db`);
      return { file: `${target}.db`, damaged };
    }
  } finally {
    removeDb(scratch);
  }
  const partial = partialOf(target);
  try {
    mkdirSync(partial);
    copyDbFiles(dbPath, path.join(partial, path.basename(dbPath)), SIDECARS);
    renameRetrying(partial, target);
  } catch (err) {
    rmSync(partial, { recursive: true, force: true });
    throw err;
  }
  return { file: target, damaged };
}

/** The live DB files that can't be read, and why (a failing disk, no access); null when all can. */
function unreadableLive(dbPath: string): string | null {
  for (const s of ["", ...SIDECARS]) {
    if (!existsSync(dbPath + s)) continue;
    try {
      readFileSync(dbPath + s);
    } catch (err) {
      return `${path.basename(dbPath + s)} can't be read (${message(err)})`;
    }
  }
  return null;
}

/** `keep`: the copy just made and the file being restored (maybe inside a raw folder) always stay. */
function pruneBeforeRestore(backupDir: string, now: Date, keep: readonly string[]): string[] {
  const limit = now.getTime() - BEFORE_RESTORE_KEEP.days * 86_400_000;
  const kept = keep.map((f) => path.resolve(f));
  const old = readdirSync(backupDir)
    .flatMap((name) => {
      const m = BEFORE_RESTORE.exec(name);
      if (!m?.[1]) return [];
      const key = `${m[1]}-${(m[2] ?? "1").padStart(4, "0")}`;
      return [{ name, key, at: stampDate(m[1]).getTime() }];
    })
    .sort((a, b) => (a.key < b.key ? 1 : -1))
    .slice(BEFORE_RESTORE_KEEP.newest)
    .filter((b) => b.at < limit)
    .map((b) => path.resolve(backupDir, b.name))
    .filter((f) => !kept.some((k) => k === f || k.startsWith(f + path.sep)));
  for (const f of old) rmSync(f, { recursive: true, force: true });
  return old;
}

export interface RestoreResult extends CampaignSummary {
  /** Where the replaced data is: a `.db`, or a folder of raw files; null when there was none. */
  saved: string | null;
  /** Why `saved` is a folder of raw files; null when it is a proper copy. */
  damaged: string | null;
  /** Images and folders that could not be read, so neither saved nor copied back. */
  unreadable: string[];
  /** Images copied back from the mirror; null with `assets: false`. */
  assetsCopied: number | null;
}

export function restorePlayData(opts: {
  source: string;
  dataDir: string;
  dbPath: string;
  assetDir: string;
  backupDir: string;
  /** Copy images missing in the live folder back from the mirror. */
  assets: boolean;
  now?: Date;
  notice?: (msg: string) => void;
  /** Tests: replaces the check of the restored DB in its place. */
  verify?: (dbPath: string) => CampaignSummary;
  /** Tests: replaces the renames of the swap. */
  rename?: (from: string, to: string) => void;
  /** Tests: replaces the copy of the current data. */
  copy?: (from: string, to: string) => void;
}): RestoreResult {
  const { source, dataDir, dbPath, assetDir, backupDir } = opts;
  const now = opts.now ?? new Date();
  const verify = opts.verify ?? readCampaignDb;
  const rename = opts.rename ?? renameRetrying;
  if (!existsSync(source) || !statSync(source).isFile()) {
    throw new RestoreError(`no backup file at ${source}. Nothing changed.`);
  }
  // The working files of a restore: the clean-up below would delete what it was asked to restore.
  if (path.basename(source).includes(".restore-")) {
    throw new RestoreError(
      `${source} belongs to an interrupted restore, which the next \`bun run play\` or play:restore puts right. Nothing changed.`,
    );
  }
  if (path.resolve(source) === path.resolve(dbPath)) {
    throw new RestoreError(`${source} is the live database, not a backup. Nothing changed.`);
  }

  // Held to the end, so no server can start on a half-restored folder.
  let lock: ReturnType<typeof acquireLock>;
  try {
    lock = acquireLock(dataDir, "restore", now.toISOString(), opts.notice);
  } catch (err) {
    if (err instanceof LockHeldError) throw new RestoreError(`${err.message} Nothing changed.`);
    throw err;
  }
  try {
    const recovered = recoverRestore(dbPath);
    if (recovered) opts.notice?.(recovered);

    const staged = stage(source, dbPath);
    let saved: Saved;
    const unreadable: string[] = [];
    const skip = { onlyMissing: true, unreadable: (f: string) => void unreadable.push(f) };
    let assetsCopied: number | null = null;
    const mirror = path.join(backupDir, "assets");
    try {
      ensureDir(backupDir);
      saved = saveCurrent(dbPath, backupDir, now, opts.copy ?? vacuumCopy);
      // The next start deletes images the restored DB doesn't know (FR-ASSET-07): the mirror must
      // hold them, or going back to the saved data would come back without them. An unreadable one
      // can't be saved by stopping either: a failing disk is when a restore is needed.
      mirrorAssets(assetDir, mirror, skip);
      if (opts.assets) {
        // Not into what the first pass could not read: that would fail, and stop the restore.
        const back = { ...skip, skip: new Set(unreadable) };
        assetsCopied = mirrorAssets(mirror, assetDir, back).copied;
      }
    } catch (err) {
      removeDb(dbPath + STAGED);
      const blocked = unreadableLive(dbPath);
      const wayOut = blocked
        ? ` To restore anyway, move ${path.basename(dbPath)} and its -wal and -shm files out of ${path.dirname(dbPath)} (keep them: they may hold the latest changes), then run play:restore again.`
        : "";
      throw new RestoreError(
        `the current data could not be saved first: ${blocked ?? message(err)}. The campaign was not changed.${wayOut}`,
      );
    }

    let summary: CampaignSummary;
    let swapped = false;
    try {
      if (existsSync(dbPath)) rename(dbPath, dbPath + ASIDE);
      for (const s of SIDECARS) {
        if (existsSync(dbPath + s)) rename(dbPath + s, dbPath + ASIDE + s);
      }
      rename(dbPath + STAGED, dbPath);
      swapped = true;
      summary = verify(dbPath);
      claimAssets(assetDir, staged.dbId);
    } catch (err) {
      // Only once the new DB is in place are the files there the new ones.
      if (swapped) takeOut(dbPath, rename);
      putBack(dbPath);
      removeDb(dbPath + STAGED);
      throw new RestoreError(
        `the backup could not be put in place: ${message(err)}. The data from before is back.`,
      );
    }
    try {
      dropAside(dbPath);
      pruneBeforeRestore(backupDir, now, saved.file ? [source, saved.file] : [source]);
    } catch (err) {
      // The restore itself is done; the next start clears what is left.
      opts.notice?.(`could not remove old files: ${message(err)}`);
    }
    return { ...summary, saved: saved.file, damaged: saved.damaged, unreadable, assetsCopied };
  } finally {
    lock.release();
  }
}

/**
 * The asset folder carries its DB's id, and a server skips its clean-up (with an error at every
 * start) when they differ: after an empty start on a lost folder, say. It is the restored DB's now.
 * A backup from before its DB had an id: no marker, and the next start writes both.
 */
function claimAssets(assetDir: string, dbId: string | null): void {
  const marker = path.join(assetDir, DB_MARKER);
  if (!existsSync(marker) || readFileSync(marker, "utf8").trim() === dbId) return;
  if (dbId) writeFileSync(marker, `${dbId}\n`);
  else rmSync(marker);
}

// ---------- arguments ----------

export interface RestoreArgs {
  file: string | null;
  latest: boolean;
  yes: boolean;
  assets: boolean;
}

/** Null = a usage error. */
export function parseRestoreArgs(argv: readonly string[]): RestoreArgs | null {
  const out: RestoreArgs = { file: null, latest: false, yes: false, assets: true };
  for (const a of argv) {
    if (a === "--latest") out.latest = true;
    else if (a === "--yes") out.yes = true;
    else if (a === "--no-assets") out.assets = false;
    else if (a.startsWith("-") || out.file !== null) return null;
    else out.file = a;
  }
  return out.file !== null && out.latest ? null : out;
}
