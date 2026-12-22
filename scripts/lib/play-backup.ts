// Backups on each `bun run play` start (#382), before the server opens the DB, and on demand
// with `bun run play:backup` (also while the server runs): a consistent copy of the DB via
// `VACUUM INTO` (rotation: `backupsToDelete`) and an add-only mirror of the assets.
import { Database } from "bun:sqlite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import path from "node:path";
import { isPidAlive } from "../../src/server/runtime/lock";

/** The rotation (#489): the newest copies, plus the newest of each day and each week. */
export const BACKUP_KEEP = { newest: 10, days: 14, weeks: 8 } as const;
/** A rotated copy. The copies `play:restore` saves have another name, so rotation never sees them. */
export const BACKUP_NAME = /^pocket-plane-(\d{8}-\d{6})(?:-(\d+))?\.db$/;

export class BackupError extends Error {
  override name = "BackupError";
}

export interface BackupResult {
  /** The new DB copy; null when there is no DB yet (first start). */
  db: string | null;
  /** Older copies the rotation removed. */
  pruned: string[];
  /** Asset files copied (new or changed) / already mirrored. */
  assets: { copied: number; unchanged: number };
}

/** `mkdirSync` recursive, but an existing directory is fine: Bun throws EEXIST on one that is a
 *  reparse point (a OneDrive folder), where Node returns. */
export function ensureDir(dir: string): void {
  try {
    mkdirSync(dir, { recursive: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST" || !statSync(dir).isDirectory()) throw err;
  }
}

/** One line for the console: the new copy (or no DB yet) and the asset mirror counts. */
export function backupSummary(r: BackupResult): string {
  const assets = `assets: ${r.assets.copied} copied, ${r.assets.unchanged} unchanged`;
  return r.db ? `backup ${path.basename(r.db)} (${assets})` : `no DB yet (${assets})`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `<yyyymmdd>`, local time. */
export function dayStamp(now: Date): string {
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

/** `<yyyymmdd-hhmmss>`, local time. */
export function backupStamp(now: Date): string {
  return `${dayStamp(now)}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/** `pocket-plane-<yyyymmdd-hhmmss>.db`, local time. */
export function backupName(now: Date): string {
  return `pocket-plane-${backupStamp(now)}.db`;
}

export function backupPlayData(opts: {
  dbPath: string;
  assetDir: string;
  backupDir: string;
  now?: Date;
}): BackupResult {
  const { dbPath, assetDir, backupDir } = opts;
  try {
    ensureDir(backupDir);
    clearPartials(backupDir);
    const db = existsSync(dbPath) ? copyDb(dbPath, backupDir, opts.now ?? new Date()) : null;
    const pruned = db ? prune(backupDir, db) : [];
    const assets = mirrorAssets(assetDir, path.join(backupDir, "assets"));
    return { db, pruned, assets };
  } catch (err) {
    if (err instanceof BackupError) throw err;
    throw new BackupError((err as Error).message);
  }
}

function copyDb(dbPath: string, backupDir: string, now: Date): string {
  const base = backupName(now).slice(0, -".db".length);
  let target = path.join(backupDir, `${base}.db`);
  for (let i = 2; existsSync(target); i++) target = path.join(backupDir, `${base}-${i}.db`);
  vacuumCopy(dbPath, target);
  return target;
}

/** The temp name of a copy being written: a failed one never counts as a backup. */
export const partialOf = (target: string) => `${target}.${process.pid}.partial`;

/**
 * Removes what killed copies left (each try has a new name, so they would fill the disk). One whose
 * process still runs stays: `play:backup` may run beside another backup.
 */
export function clearPartials(backupDir: string): void {
  for (const name of readdirSync(backupDir)) {
    const m = /^pocket-plane-.*?(?:\.(\d+))?\.partial(?:-journal)?$/.exec(name);
    if (!m) continue;
    const pid = Number(m[1] ?? 0);
    if (pid > 0 && pid !== process.pid && isPidAlive(pid)) continue;
    rmSync(path.join(backupDir, name), { recursive: true, force: true });
  }
}

/** A consistent, checked copy of `dbPath` (its WAL included) at `target`, or a throw and no file. */
export function vacuumCopy(dbPath: string, target: string): void {
  const partial = partialOf(target);
  try {
    writeCopy(dbPath, partial);
    renameSync(partial, target);
  } catch (err) {
    for (const f of [`${partial}-journal`, partial]) rmSync(f, { force: true });
    throw err;
  }
}

function writeCopy(dbPath: string, partial: string): void {
  rmSync(partial, { force: true });
  const src = new Database(dbPath, { readwrite: true, create: false });
  try {
    // A running server may hold a write lock for a moment (play:backup mid-session).
    src.run("PRAGMA busy_timeout = 5000");
    src.query("VACUUM INTO ?").run(partial);
  } finally {
    src.close();
  }
  const copy = new Database(partial, { readonly: true });
  let ok: string;
  try {
    ok = String((copy.query("PRAGMA quick_check").get() as Record<string, unknown>).quick_check);
  } finally {
    copy.close();
  }
  if (ok !== "ok") throw new BackupError(`the DB copy failed its integrity check (${ok})`);
}

/** Newest first by the stamp in the name, then the same-second suffix (-2, -3, …). */
function newestFirst(files: readonly string[]): { file: string; day: string; week: number }[] {
  return files
    .flatMap((file) => {
      const m = BACKUP_NAME.exec(file);
      if (!m?.[1]) return [];
      const day = m[1].slice(0, 8);
      const key = `${m[1]}-${(m[2] ?? "1").padStart(4, "0")}`;
      return [{ file, key, day, week: weekOf(day) }];
    })
    .sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
}

/** Weeks since 1970, Monday to Sunday, of a `<yyyymmdd>` day (1970-01-01 was a Thursday). */
function weekOf(day: string): number {
  const ms = Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8));
  return Math.floor((ms / 86_400_000 + 3) / 7);
}

/**
 * The rotation (#489), pure: which backup files go. Kept: the newest 10, the newest of each of the
 * last 14 days that have one, and the newest of each of the last 8 weeks that have one. Days and
 * weeks count only when they have a backup, so neither a long break nor a wrong clock empties the
 * folder. Names that aren't rotated backups are never listed.
 */
export function backupsToDelete(
  files: readonly string[],
  keep: { newest: number; days: number; weeks: number } = BACKUP_KEEP,
): string[] {
  const all = newestFirst(files);
  const days = new Set<string>();
  const weeks = new Set<number>();
  return all.flatMap((b, i) => {
    let kept = i < keep.newest;
    if (!days.has(b.day)) {
      days.add(b.day);
      kept ||= days.size <= keep.days;
    }
    if (!weeks.has(b.week)) {
      weeks.add(b.week);
      kept ||= weeks.size <= keep.weeks;
    }
    return kept ? [] : [b.file];
  });
}

/** `written`: the copy just made. It stays, even when a clock set back makes it the oldest. */
function prune(backupDir: string, written: string): string[] {
  const old = backupsToDelete(readdirSync(backupDir))
    .map((f) => path.join(backupDir, f))
    .filter((f) => f !== written);
  for (const f of old) rmSync(f, { force: true });
  return old;
}

/**
 * Copies files missing in the mirror or differing in size / mtime; never deletes there.
 * `onlyMissing`: a file that is already there stays as it is, whatever its size or time.
 * `unreadable`: gets the files and folders that can't be read, which are then skipped; without it
 * they throw. A write that fails (disk full) always throws.
 * `skip`: files and folders under `to` to leave alone (what can't be read can't be filled up either).
 */
export function mirrorAssets(
  from: string,
  to: string,
  opts: {
    onlyMissing?: boolean;
    unreadable?: (file: string) => void;
    skip?: ReadonlySet<string>;
  } = {},
): { copied: number; unchanged: number } {
  const out = { copied: 0, unchanged: 0 };
  if (!existsSync(from)) return out;
  /** Runs a read of `file`; null when it can't be read and the caller wants to go on. */
  const reading = <T>(file: string, read: () => T): T | null => {
    try {
      return read();
    } catch (err) {
      if (!opts.unreadable) throw err;
      opts.unreadable(file);
      return null;
    }
  };
  const walk = (rel: string) => {
    if (opts.skip?.has(path.join(to, rel))) return;
    const dir = path.join(from, rel);
    for (const e of reading(dir, () => readdirSync(dir, { withFileTypes: true })) ?? []) {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) {
        walk(r);
        continue;
      }
      if (!e.isFile()) continue;
      const src = path.join(from, r);
      const dst = path.join(to, r);
      if (opts.skip?.has(dst)) continue;
      const s = reading(src, () => statSync(src));
      if (!s) continue;
      const d = existsSync(dst) ? statSync(dst) : null;
      const same = d && d.size === s.size && Math.trunc(d.mtimeMs) === Math.trunc(s.mtimeMs);
      if (d && (same || opts.onlyMissing)) {
        out.unchanged++;
        continue;
      }
      ensureDir(path.dirname(dst));
      try {
        copyFileSync(src, `${dst}.partial`);
        renameSync(`${dst}.partial`, dst);
      } catch (err) {
        rmSync(`${dst}.partial`, { force: true });
        // The source's fault, or the target's? Reading it alone tells.
        if (reading(src, () => readFileSync(src)) === null) continue;
        throw err;
      }
      utimesSync(dst, s.atime, s.mtime);
      out.copied++;
    }
  };
  walk("");
  return out;
}
