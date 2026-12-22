import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BackupError,
  backupName,
  backupPlayData,
  backupSummary,
  backupsToDelete,
  mirrorAssets,
  vacuumCopy,
} from "./play-backup";

const dirs: string[] = [];
function scratch(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), "pp-play-backup-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A WAL-mode DB left open (like a running server's), so rows sit in the -wal file. */
function liveDb(file: string, rows: number): Database {
  const db = new Database(file, { create: true });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;");
  db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)");
  const ins = db.query("INSERT INTO t (v) VALUES (?)");
  for (let i = 0; i < rows; i++) ins.run(`row-${i}`);
  return db;
}

const at = (s: number) => new Date(2026, 9, 29, 20, 15, s);

describe("play backups (#382)", () => {
  test("#382 play:backup mid-session: copies the committed rows while a write is open", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    const live = liveDb(dbPath, 5);
    try {
      live.exec("BEGIN IMMEDIATE; INSERT INTO t (v) VALUES ('uncommitted');");
      const r = backupPlayData({
        dbPath,
        assetDir: path.join(d, "assets"),
        backupDir: path.join(d, "backups"),
        now: at(1),
      });
      live.exec("COMMIT");
      const copy = new Database(r.db as string, { readonly: true });
      expect((copy.query("SELECT count(*) AS n FROM t").get() as { n: number }).n).toBe(5);
      copy.close();
      expect(backupSummary(r)).toBe(
        "backup pocket-plane-20261029-201501.db (assets: 0 copied, 0 unchanged)",
      );
    } finally {
      live.close();
    }
  });

  test("#382 VACUUM INTO copy opens and matches the row counts, WAL included", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    const live = liveDb(dbPath, 25);
    try {
      const r = backupPlayData({
        dbPath,
        assetDir: path.join(d, "assets"),
        backupDir: path.join(d, "backups"),
        now: at(7),
      });
      expect(path.basename(r.db ?? "")).toBe("pocket-plane-20261029-201507.db");
      const copy = new Database(r.db as string, { readonly: true });
      expect((copy.query("SELECT count(*) AS n FROM t").get() as { n: number }).n).toBe(25);
      copy.close();
      expect(readdirSync(path.join(d, "backups")).filter((f) => f.endsWith(".partial"))).toEqual(
        [],
      );
    } finally {
      live.close();
    }
  });

  test("#382 no DB yet: no copy, nothing created next to the missing DB", () => {
    const d = scratch();
    const r = backupPlayData({
      dbPath: path.join(d, "pocket-plane.db"),
      assetDir: path.join(d, "assets"),
      backupDir: path.join(d, "backups"),
    });
    expect(r.db).toBeNull();
    expect(readdirSync(d)).toEqual(["backups"]);
  });

  test("#382 keeps the newest 10 copies; same-second starts get a suffix", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    liveDb(dbPath, 1).close();
    const backupDir = path.join(d, "backups");
    mkdirSync(backupDir);
    writeFileSync(path.join(backupDir, "notes.txt"), "not a backup");
    for (let s = 0; s < 12; s++) {
      backupPlayData({ dbPath, assetDir: path.join(d, "assets"), backupDir, now: at(s) });
    }
    const again = backupPlayData({ dbPath, assetDir: "", backupDir, now: at(11) });
    expect(path.basename(again.db ?? "")).toBe("pocket-plane-20261029-201511-2.db");
    const left = readdirSync(backupDir)
      .filter((f) => f.endsWith(".db"))
      .sort();
    expect(left).toHaveLength(10);
    expect(left[0]).toBe("pocket-plane-20261029-201503.db");
    expect(left.at(-1)).toBe("pocket-plane-20261029-201511.db");
    expect(left).toContain("pocket-plane-20261029-201511-2.db");
    expect(readdirSync(backupDir)).toContain("notes.txt");
    expect(backupName(at(5))).toBe("pocket-plane-20261029-201505.db");
  });

  test("#489 rotation: 30 restarts in one evening keep last week's and the days before", () => {
    const name = (m: number, d: number, h = 20, min = 0) =>
      backupName(new Date(2026, m - 1, d, h, min, 0));
    const evening = Array.from({ length: 30 }, (_, i) => name(12, 22, 19, i));
    const older = [name(12, 21), name(12, 15), name(12, 15, 18), name(12, 8)];
    const gone = backupsToDelete([...older, ...evening]);
    // The newest 10 of the evening stay, and the newest of every older day.
    expect(gone.toSorted()).toEqual([...evening.slice(0, 20), name(12, 15, 18)].toSorted());
  });

  test("#489 rotation: newest 10, one per day for 14 days, one per week for 8 weeks", () => {
    // One backup a day at 20:00, 120 days up to Tuesday 2026-12-22.
    const at = (i: number) => new Date(2026, 11, 22 - i, 20, 0, 0);
    const files = Array.from({ length: 120 }, (_, i) => backupName(at(i)));
    const gone = new Set(backupsToDelete(files));
    const kept = files.map((_, i) => i).filter((i) => !gone.has(files[i] as string));
    // Days 0-13; weeks run Monday to Sunday, so older ones keep their Sunday (day 2, 9, 16, …).
    expect(kept).toEqual([...Array.from({ length: 14 }, (_, i) => i), 16, 23, 30, 37, 44]);
    // A kept set is stable: rotating again removes nothing.
    expect(backupsToDelete(files.filter((f) => !gone.has(f)))).toEqual([]);
  });

  test("#489 rotation: a long break empties nothing; other names are never listed", () => {
    const monthly = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) =>
      backupName(new Date(2020, m - 1, 5, 20, 0, 0)),
    );
    expect(backupsToDelete(monthly)).toEqual([]);
    const others = Array.from(
      { length: 40 },
      (_, i) => `pocket-plane-before-restore-20261222-1930${String(i).padStart(2, "0")}.db`,
    );
    expect(backupsToDelete([...others, "notes.txt", "assets", "pocket-plane.db"])).toEqual([]);
  });

  test("#489 with the clock set back, the backup just made is kept", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    liveDb(dbPath, 1).close();
    const backupDir = path.join(d, "backups");
    mkdirSync(backupDir);
    for (let i = 0; i < 71; i++) {
      writeFileSync(path.join(backupDir, backupName(new Date(2026, 11, 22 - i, 20, 0, 0))), "x");
    }
    const r = backupPlayData({ dbPath, assetDir: "", backupDir, now: new Date(2025, 0, 1) });
    expect(readdirSync(backupDir)).toContain(path.basename(r.db as string));
    expect(r.pruned.length).toBeGreaterThan(0);
  });

  test("#489 a failed copy leaves nothing, and a killed one's leftovers go before the next", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    liveDb(dbPath, 500).close();
    const backupDir = path.join(d, "backups");
    mkdirSync(backupDir);
    // The copy is written, then can't take its name: a folder is there.
    const target = path.join(backupDir, "copy.db");
    mkdirSync(path.join(target, "x"), { recursive: true });
    expect(() => vacuumCopy(dbPath, target)).toThrow();
    expect(readdirSync(backupDir)).toEqual(["copy.db"]);
    rmSync(target, { recursive: true });

    const dead = Bun.spawnSync([process.execPath, "-e", ""]).pid;
    const mine = `pocket-plane-20261222-190000.db.${process.ppid}.partial`; // still running
    for (const f of [
      "pocket-plane-20261221-190000.db.partial",
      `pocket-plane-20261221-190000.db.${dead}.partial`,
      `pocket-plane-20261221-190000.db.${dead}.partial-journal`,
      mine,
      "notes.partial",
    ]) {
      writeFileSync(path.join(backupDir, f), "x");
    }
    const folder = path.join(backupDir, "pocket-plane-before-restore-20261221-190000.partial");
    mkdirSync(folder);
    writeFileSync(path.join(folder, "pocket-plane.db"), "x");
    const r = backupPlayData({ dbPath, assetDir: "", backupDir });
    expect(readdirSync(backupDir).toSorted()).toEqual(
      ["notes.partial", mine, path.basename(r.db as string)].toSorted(),
    );
  });

  test("#382 assets mirror copies new / changed files only and never deletes", () => {
    const d = scratch();
    const from = path.join(d, "assets");
    const to = path.join(d, "backups", "assets");
    mkdirSync(path.join(from, "ab"), { recursive: true });
    writeFileSync(path.join(from, "ab", "one.webp"), "one");
    writeFileSync(path.join(from, "two.webp"), "two");
    expect(mirrorAssets(from, to)).toEqual({ copied: 2, unchanged: 0 });
    expect(mirrorAssets(from, to)).toEqual({ copied: 0, unchanged: 2 });

    writeFileSync(path.join(from, "three.webp"), "three");
    writeFileSync(path.join(from, "two.webp"), "two, edited");
    rmSync(path.join(from, "ab", "one.webp"));
    expect(mirrorAssets(from, to)).toEqual({ copied: 2, unchanged: 0 });
    expect(readFileSync(path.join(to, "two.webp"), "utf8")).toBe("two, edited");
    expect(readFileSync(path.join(to, "ab", "one.webp"), "utf8")).toBe("one");

    // Same size, newer mtime → copied again.
    writeFileSync(path.join(from, "three.webp"), "THREE");
    utimesSync(path.join(from, "three.webp"), new Date(), new Date(Date.now() + 60_000));
    expect(mirrorAssets(from, to)).toEqual({ copied: 1, unchanged: 1 });
    expect(mirrorAssets(path.join(d, "missing"), to)).toEqual({ copied: 0, unchanged: 0 });
  });

  test("#382 a failed backup throws BackupError with the reason", () => {
    const d = scratch();
    const dbPath = path.join(d, "pocket-plane.db");
    liveDb(dbPath, 1).close();
    const blocker = path.join(d, "backups");
    writeFileSync(blocker, "a file where the backup dir should be");
    expect(() => backupPlayData({ dbPath, assetDir: "", backupDir: blocker })).toThrow(BackupError);
    // Not a database: VACUUM INTO fails, nothing counts as a backup.
    const bad = path.join(d, "bad.db");
    writeFileSync(bad, "not sqlite at all, just text that is long enough to be read as a header");
    const out = path.join(d, "out");
    expect(() => backupPlayData({ dbPath: bad, assetDir: "", backupDir: out })).toThrow(
      BackupError,
    );
    expect(readdirSync(out)).toEqual([]);
  });
});
