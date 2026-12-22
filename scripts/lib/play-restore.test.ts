// `bun run play:restore` (#489): what goes live, what is saved, and that no failure costs data.
// Temp dirs only.
import { Database } from "bun:sqlite";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { WORKTREE_ROOT } from "../../src/server/config";
import { acquireLock, lockPath } from "../../src/server/runtime/lock";
import { backupName, backupPlayData } from "./play-backup";
import {
  backupTable,
  listBackups,
  parseRestoreArgs,
  RestoreError,
  readCampaignDb,
  recoverRestore,
  restorePlayData,
} from "./play-restore";
import { prepareData } from "./play-start";

const roots: string[] = [];
afterEach(() => {
  for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true });
});

const T0 = new Date(2026, 11, 20, 20, 0, 0);
const NOW = new Date(2026, 11, 22, 19, 30, 0);

function playDir() {
  const root = mkdtempSync(path.join(os.tmpdir(), "pp-play-restore-"));
  roots.push(root);
  const dataDir = path.join(root, "play");
  mkdirSync(dataDir);
  const p = {
    root,
    dataDir,
    dbPath: path.join(dataDir, "pocket-plane.db"),
    assetDir: path.join(dataDir, "assets"),
    backupDir: path.join(root, "backups"),
  };
  return {
    ...p,
    backup: (now = T0) => backupPlayData({ ...p, now }).db as string,
    restore: (source: string, more: Partial<Parameters<typeof restorePlayData>[0]> = {}) =>
      restorePlayData({ ...p, source, assets: true, now: NOW, ...more }),
  };
}
type Play = ReturnType<typeof playDir>;

function createDb(file: string, name: string, id = "db-1"): void {
  const db = new Database(file, { create: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("CREATE TABLE campaign (id INTEGER PRIMARY KEY, name TEXT)");
  db.run("CREATE TABLE event_log (seq INTEGER PRIMARY KEY, at TEXT)");
  db.run("CREATE TABLE db_meta (key TEXT PRIMARY KEY, value TEXT)");
  db.query("INSERT INTO campaign (name) VALUES (?)").run(name);
  db.query("INSERT INTO db_meta VALUES ('db-id', ?)").run(id);
  db.run("INSERT INTO event_log (at) VALUES ('2026-12-20T18:00:00.000Z')");
  db.close();
}

/** Renames the campaign and leaves the change in the `-wal` only, as a hard kill does. */
function renameThenKill(p: Play, name: string): void {
  const hot = path.join(p.root, "hot");
  mkdirSync(hot);
  const file = path.join(hot, "x.db");
  cpSync(p.dbPath, file);
  const db = new Database(file, { readwrite: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA wal_autocheckpoint = 0");
  db.query("UPDATE campaign SET name = ?").run(name);
  for (const s of ["", "-wal", "-shm"]) cpSync(file + s, p.dbPath + s);
  db.close();
  rmSync(hot, { recursive: true });
}

const names = (file: string) => readCampaignDb(file).campaigns;
/** Every file of the live DB (and any leftover of a swap), byte for byte. */
const liveFiles = (p: Play) =>
  Object.fromEntries(
    readdirSync(p.dataDir)
      .filter((f) => f.startsWith("pocket-plane.db"))
      .map((f) => [f, Bun.hash(readFileSync(path.join(p.dataDir, f))).toString()]),
  );

describe("play:restore (#489)", () => {
  test("#489 a leftover -wal doesn't replay over the restored DB, and its changes are saved", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    renameThenKill(p, "After the backup");
    expect(existsSync(`${p.dbPath}-wal`)).toBe(true);
    const r = p.restore(backup);
    expect(r.campaigns).toEqual(["At the backup"]);
    expect(r.lastChange?.toISOString()).toBe("2026-12-20T18:00:00.000Z");
    expect(Object.keys(liveFiles(p))).toEqual(["pocket-plane.db"]);
    expect(names(p.dbPath)).toEqual(["At the backup"]);
    // The saved copy holds what sat in the WAL; restoring it brings that back.
    expect(path.basename(r.saved ?? "")).toBe("pocket-plane-before-restore-20261222-193000.db");
    expect(names(r.saved as string)).toEqual(["After the backup"]);
    expect(p.restore(r.saved as string).campaigns).toEqual(["After the backup"]);
    expect(existsSync(lockPath(p.dataDir))).toBe(false);
  });

  test("#489 refuses while a server holds the data dir", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    const backup = p.backup();
    const before = liveFiles(p);
    const lock = acquireLock(p.dataDir, "server", "now");
    expect(() => p.restore(backup)).toThrow(/Stop the server first/);
    lock.release();
    expect(liveFiles(p)).toEqual(before);
    expect(readdirSync(p.backupDir)).toHaveLength(1);
  });

  test("#489 refuses a file that is empty, no database, damaged, not ours, missing or the live DB", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    const good = p.backup();
    const file = (name: string, bytes: Uint8Array | string) => {
      const f = path.join(p.root, name);
      writeFileSync(f, bytes);
      return f;
    };
    const other = path.join(p.root, "other.db");
    const db = new Database(other, { create: true });
    db.run("CREATE TABLE t (x)");
    db.close();
    const torn = new Uint8Array(readFileSync(good));
    torn.fill(0xff, 4096, 8192);
    const before = liveFiles(p);
    for (const [bad, why] of [
      [file("empty.db", ""), /not a Pocket Plane database/],
      [file("text.db", "just text, long enough to be read as a header ".repeat(20)), RestoreError],
      [file("torn.db", torn), /can't be restored/],
      [other, /not a Pocket Plane database/],
      [path.join(p.root, "nope.db"), /no backup file/],
      [p.dbPath, /is the live database/],
    ] as const) {
      expect(() => p.restore(bad)).toThrow(why);
      expect(liveFiles(p)).toEqual(before);
    }
    expect(readdirSync(p.backupDir)).toEqual([path.basename(good)]);
  });

  test("#489 a failed check of the restored DB puts the old files back, byte for byte", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    renameThenKill(p, "Tonight");
    const before = liveFiles(p);
    expect(Object.keys(before)).toHaveLength(3);
    const verify = () => {
      expect(names(p.dbPath)).toEqual(["At the backup"]); // the swap had happened
      throw new Error("bad disk");
    };
    expect(() => p.restore(backup, { verify })).toThrow(/bad disk.*from before is back/);
    expect(liveFiles(p)).toEqual(before);
  });

  test("#489 a rename that fails at any step of the swap leaves the old files, byte for byte", () => {
    for (let step = 1; step <= 4; step++) {
      const p = playDir();
      createDb(p.dbPath, "At the backup");
      const backup = p.backup();
      renameThenKill(p, "Tonight");
      const before = liveFiles(p);
      let n = 0;
      const rename = (from: string, to: string) => {
        if (++n === step) throw new Error(`rename ${step} refused`);
        cpSync(from, to);
        rmSync(from);
      };
      expect(() => p.restore(backup, { rename })).toThrow(`rename ${step} refused`);
      expect(liveFiles(p)).toEqual(before);
    }
  });

  test("#489 a restore killed half-way: undone while the new DB isn't in place, else finished", () => {
    const p = playDir();
    createDb(p.dbPath, "Old");
    renameThenKill(p, "Old, tonight");
    const before = liveFiles(p);
    const move = (s: string) => {
      cpSync(p.dbPath + s, `${p.dbPath}.restore-old${s}`);
      rmSync(p.dbPath + s);
    };
    expect(recoverRestore(p.dbPath)).toBeNull();
    expect(liveFiles(p)).toEqual(before);
    // Killed after the DB alone was set aside, its -wal still there.
    move("");
    expect(recoverRestore(p.dbPath)).toMatch(/undone/);
    expect(liveFiles(p)).toEqual(before);
    // Killed with everything aside and the new one not yet renamed.
    for (const s of ["", "-wal", "-shm"]) move(s);
    createDb(`${p.dbPath}.restore-new`, "New");
    expect(recoverRestore(p.dbPath)).toMatch(/undone/);
    expect(liveFiles(p)).toEqual(before);
    // Killed after the new DB was in place.
    for (const s of ["", "-wal", "-shm"]) move(s);
    createDb(p.dbPath, "New");
    expect(recoverRestore(p.dbPath)).toMatch(/finished/);
    expect(names(p.dbPath)).toEqual(["New"]);
    expect(Object.keys(liveFiles(p)).filter((f) => f.includes(".restore"))).toEqual([]);
  });

  test("#489 an interrupted restore whose new DB isn't sound is undone, not finished", () => {
    for (const bad of ["garbage where the new DB should be ".repeat(200), ""]) {
      const p = playDir();
      createDb(p.dbPath, "Old");
      renameThenKill(p, "Old, tonight");
      const before = liveFiles(p);
      for (const s of ["", "-wal", "-shm"]) {
        cpSync(p.dbPath + s, `${p.dbPath}.restore-old${s}`);
        rmSync(p.dbPath + s);
      }
      writeFileSync(p.dbPath, bad);
      expect(recoverRestore(p.dbPath)).toMatch(/undone \(its database failed the check: .*is back/);
      expect(liveFiles(p)).toEqual(before);
    }
  });

  test("#489 killed while a failed restore is undone: the old data comes back", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    renameThenKill(p, "Tonight");
    const before = liveFiles(p);
    // The first thing the undo does to the new DB is one rename; killed right after it.
    const rename = (from: string, to: string) => {
      cpSync(from, to);
      rmSync(from);
      if (from === p.dbPath && to.endsWith(".restore-new")) throw new Error("killed");
    };
    const verify = () => {
      throw new Error("bad disk");
    };
    expect(() => p.restore(backup, { rename, verify })).toThrow("killed");
    expect(existsSync(p.dbPath)).toBe(false);
    expect(recoverRestore(p.dbPath)).toMatch(/undone/);
    expect(liveFiles(p)).toEqual(before);
  });

  // chmod means nothing on Windows, nor to root.
  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "#489 images that can't be read are listed and skipped, both ways; a failed write still stops",
    () => {
      const p = playDir();
      createDb(p.dbPath, "Live");
      const live = path.join(p.assetDir, "live.webp");
      const mirror = path.join(p.backupDir, "assets");
      const mirrored = path.join(mirror, "mirrored.webp");
      mkdirSync(p.assetDir);
      mkdirSync(mirror, { recursive: true });
      for (const f of [live, path.join(p.assetDir, "fine.webp"), mirrored]) writeFileSync(f, "x");
      const backup = path.join(p.backupDir, backupName(T0));
      cpSync(p.dbPath, backup);
      chmodSync(live, 0);
      chmodSync(mirrored, 0);
      expect(p.restore(backup, { assets: false }).unreadable).toEqual([live]);
      expect(p.restore(backup).unreadable).toEqual([live, mirrored]);
      expect(readdirSync(mirror).toSorted()).toEqual(["fine.webp", "mirrored.webp"]);
      // The mirror can't be written: not the image's fault, so nothing is restored.
      writeFileSync(path.join(p.assetDir, "new.webp"), "x");
      chmodSync(mirror, 0o500);
      const before = liveFiles(p);
      try {
        expect(() => p.restore(backup)).toThrow(/could not be saved first.*not changed/);
      } finally {
        chmodSync(mirror, 0o700);
      }
      expect(liveFiles(p)).toEqual(before);
    },
  );

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "#489 an image folder that can't be read doesn't stop a restore, also when the mirror has it",
    () => {
      const p = playDir();
      createDb(p.dbPath, "Live");
      const locked = path.join(p.assetDir, "locked");
      mkdirSync(locked, { recursive: true });
      writeFileSync(path.join(locked, "original"), "x");
      writeFileSync(path.join(p.assetDir, "lost.webp"), "x");
      const backup = p.backup();
      rmSync(path.join(p.assetDir, "lost.webp"));
      // Without access at all, then listable but not enterable: its files are what can't be read.
      for (const [mode, listed] of [
        [0, locked],
        [0o400, path.join(locked, "original")],
      ] as const) {
        chmodSync(locked, mode);
        try {
          const r = p.restore(backup);
          expect(r.unreadable).toEqual([listed]);
          expect(r.assetsCopied).toBe(mode === 0 ? 1 : 0); // the lost one, the first time
        } finally {
          chmodSync(locked, 0o700);
        }
      }
      expect(readdirSync(locked)).toEqual(["original"]);
    },
  );

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "#489 a live DB that can't be read: the message says what to do, and that works",
    () => {
      const p = playDir();
      createDb(p.dbPath, "At the backup");
      const backup = p.backup();
      renameThenKill(p, "Tonight");
      chmodSync(p.dbPath, 0);
      expect(() => p.restore(backup)).toThrow(
        /pocket-plane\.db can't be read.*not changed\. To restore anyway, move pocket-plane\.db and its -wal and -shm/,
      );
      const kept = path.join(p.root, "kept");
      mkdirSync(kept);
      for (const s of ["", "-wal", "-shm"]) {
        renameSync(p.dbPath + s, path.join(kept, `pocket-plane.db${s}`));
      }
      expect(p.restore(backup)).toMatchObject({ campaigns: ["At the backup"], saved: null });
      chmodSync(path.join(kept, "pocket-plane.db"), 0o600);
      expect(names(path.join(kept, "pocket-plane.db"))).toEqual(["Tonight"]);
    },
  );

  test("#489 a disk that fails while the current DB is checked isn't a damaged campaign", () => {
    const query = Database.prototype.query;
    for (const [code, damaged] of [
      ["SQLITE_FULL", false],
      ["SQLITE_IOERR_WRITE", false],
      ["SQLITE_CORRUPT", true],
    ] as const) {
      const p = playDir();
      createDb(p.dbPath, "Live");
      const backup = p.backup();
      const before = liveFiles(p);
      const spy = spyOn(Database.prototype, "query").mockImplementation(function (
        this: Database,
        sql: string,
      ) {
        if (this.filename.endsWith(".restore-scratch")) {
          throw Object.assign(new Error(`failed with ${code}`), { code });
        }
        return query.call(this, sql);
      } as typeof query);
      try {
        if (damaged) {
          expect(p.restore(backup).damaged).toBe(`failed with ${code}`);
        } else {
          expect(() => p.restore(backup)).toThrow(`could not be saved first: failed with ${code}`);
          expect(liveFiles(p)).toEqual(before);
          expect(readdirSync(p.backupDir)).toEqual([path.basename(backup)]);
        }
      } finally {
        spy.mockRestore();
      }
    }
  });

  test("#489 a full disk stops the restore with its own reason; it isn't a damaged campaign", () => {
    for (const code of ["SQLITE_FULL", "ENOSPC"]) {
      const p = playDir();
      createDb(p.dbPath, "Live");
      const backup = p.backup();
      const before = liveFiles(p);
      const copy = () => {
        throw Object.assign(new Error("database or disk is full"), { code });
      };
      expect(() => p.restore(backup, { copy })).toThrow(
        /could not be saved first: database or disk is full.*not changed/,
      );
      expect(liveFiles(p)).toEqual(before);
      expect(readdirSync(p.backupDir)).toEqual([path.basename(backup)]);
    }
  });

  test("#489 the working files of a restore are refused as a source, and stay", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    for (const s of [".restore-old", ".restore-new"]) {
      const file = `${p.dbPath}${s}`;
      createDb(file, "Before the restore");
      const before = liveFiles(p);
      expect(() => p.restore(file)).toThrow(/interrupted restore/);
      expect(liveFiles(p)).toEqual(before);
      rmSync(file);
    }
  });

  test("#489 play prepares the data under the lock: nothing is touched while a restore runs", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    createDb(`${p.dbPath}.restore-new`, "Being restored");
    const before = liveFiles(p);
    const said: string[] = [];
    const prepare = () => prepareData({ ...p, backup: true, notice: (m) => said.push(m) });
    const lock = acquireLock(p.dataDir, "restore", "now");
    expect(prepare).toThrow(/Wait for the restore to finish/);
    expect(liveFiles(p)).toEqual(before);
    expect(existsSync(p.backupDir)).toBe(false);
    lock.release();
    expect(names(prepare()?.db as string)).toEqual(["Live"]);
    expect(existsSync(lockPath(p.dataDir))).toBe(false);
  });

  test("#489 a live DB too damaged to copy is kept as a folder with its raw files", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    writeFileSync(p.dbPath, "garbage where the campaign was ".repeat(50));
    writeFileSync(`${p.dbPath}-wal`, "torn wal");
    const r = p.restore(backup);
    expect(r.campaigns).toEqual(["At the backup"]);
    expect(path.basename(r.saved ?? "")).toBe("pocket-plane-before-restore-20261222-193000");
    expect(r.damaged).toMatch(/not a database/);
    const raw = (f: string) => readFileSync(path.join(r.saved as string, f), "utf8");
    expect(raw("pocket-plane.db-wal")).toBe("torn wal");
    expect(raw("pocket-plane.db")).toStartWith("garbage");
  });

  test("#489 a play folder that is gone: the backup and its images come back", () => {
    const p = playDir();
    createDb(p.dbPath, "Lost folder");
    mkdirSync(p.assetDir);
    writeFileSync(path.join(p.assetDir, "map.webp"), "map");
    const backup = p.backup();
    rmSync(p.dataDir, { recursive: true });
    const r = p.restore(backup);
    expect(r).toMatchObject({ campaigns: ["Lost folder"], saved: null, assetsCopied: 1 });
    expect(readFileSync(path.join(p.assetDir, "map.webp"), "utf8")).toBe("map");
  });

  test("#489 images: missing ones come back, none is deleted or replaced, newer ones reach the mirror", () => {
    const p = playDir();
    const live = (f: string) => path.join(p.assetDir, f);
    createDb(p.dbPath, "Live");
    mkdirSync(p.assetDir);
    writeFileSync(live(".pocket-plane-db"), "another-db\n");
    writeFileSync(live("lost.webp"), "lost");
    writeFileSync(live("same.webp"), "same");
    const backup = p.backup();
    rmSync(live("lost.webp"));
    writeFileSync(live("same.webp"), "same, but newer");
    writeFileSync(live("after.webp"), "uploaded after the backup");
    expect(p.restore(backup, { assets: false }).assetsCopied).toBeNull();
    expect(existsSync(live("lost.webp"))).toBe(false);
    expect(p.restore(backup).assetsCopied).toBe(1);
    expect(readFileSync(live("lost.webp"), "utf8")).toBe("lost");
    expect(readFileSync(live("same.webp"), "utf8")).toBe("same, but newer");
    expect(existsSync(live("after.webp"))).toBe(true);
    // The next start's clean-up may delete it (the restored DB doesn't know it): it is mirrored.
    expect(existsSync(path.join(p.backupDir, "assets", "after.webp"))).toBe(true);
    // The folder is the restored DB's now, else every start refuses the clean-up with an error.
    expect(readFileSync(live(".pocket-plane-db"), "utf8")).toBe("db-1\n");
    // A backup from before its DB had an id: the next start marks both.
    const db = new Database(p.dbPath);
    db.run("DELETE FROM db_meta");
    db.close();
    p.restore(p.backup(NOW));
    expect(existsSync(live(".pocket-plane-db"))).toBe(false);
  });

  test("#489 trying 10 backups in a row never loses tonight's data", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    renameThenKill(p, "Tonight");
    const saved = Array.from(
      { length: 10 },
      (_, m) => p.restore(backup, { now: new Date(2026, 11, 22, 20, m, 0) }).saved as string,
    );
    expect(saved.filter((f) => existsSync(f))).toHaveLength(10);
    expect(p.restore(saved[0] as string).campaigns).toEqual(["Tonight"]);
  });

  test("#489 a saved copy goes only beyond the newest 5 and after 14 days, never the one being restored", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    const backup = p.backup(new Date(2026, 10, 1, 20, 0, 0));
    const day = (d: number) => new Date(2026, 11, d, 20, 0, 0);
    const saved = [1, 2, 3, 4, 5, 6].map((d) => p.restore(backup, { now: day(d) }).saved as string);
    const there = () => saved.map((f) => existsSync(f));
    // The 15th, the copy just made included: 1 and 2 are beyond the newest 5, neither over 14 days old.
    p.restore(backup, { now: day(15) });
    expect(there()).toEqual([true, true, true, true, true, true]);
    // The 17th: 1 and 2 are too old, but 1 is the one being restored; 3 is beyond the newest 5, 14 days old.
    p.restore(saved[0] as string, { now: day(17) });
    expect(there()).toEqual([true, false, true, true, true, true]);
    // Much later the newest 5 still stay.
    p.restore(backup, { now: new Date(2027, 5, 1, 20, 0, 0) });
    expect(listBackups(p.backupDir).filter((b) => b.kind === "before-restore")).toHaveLength(5);
    expect(existsSync(backup)).toBe(true);
  });

  test("#489 a raw folder stays while the DB inside it is the one being restored", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    const backup = p.backup();
    for (let d = 1; d <= 5; d++) p.restore(backup, { now: new Date(2026, 1, d, 20, 0, 0) });
    const folder = path.join(p.backupDir, "pocket-plane-before-restore-20260101-200000");
    mkdirSync(folder);
    createDb(path.join(folder, "pocket-plane.db"), "In the folder");
    const r = p.restore(path.join(folder, "pocket-plane.db"));
    expect(r.campaigns).toEqual(["In the folder"]);
    expect(existsSync(folder)).toBe(true);
    p.restore(backup);
    expect(existsSync(folder)).toBe(false);
  });

  test("#489 with the clock set back, the copy just made is kept", () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    const backup = p.backup();
    for (let m = 0; m < 5; m++) p.restore(backup, { now: new Date(2026, 11, 22, 20, m, 0) });
    renameThenKill(p, "Tonight");
    // A year back: by its name it is the oldest copy there.
    const r = p.restore(backup, { now: new Date(2025, 11, 22, 20, 0, 0) });
    expect(names(r.saved as string)).toEqual(["Tonight"]);
  });

  test("#489 the list: newest first, with date, age and size", () => {
    const p = playDir();
    createDb(p.dbPath, "Live");
    const backup = p.backup();
    p.backup(new Date(2026, 11, 22, 18, 45, 0));
    p.restore(backup);
    const rows = backupTable(listBackups(p.backupDir), new Date(2026, 11, 22, 19, 31, 0));
    expect(rows.map((r) => r.replace(/\s+/g, " "))).toEqual([
      "1. 2026-12-22 19:30 1 minute ago 0.0 MB pocket-plane-before-restore-20261222-193000.db (saved before a restore)",
      "2. 2026-12-22 18:45 46 minutes ago 0.0 MB pocket-plane-20261222-184500.db",
      "3. 2026-12-20 20:00 47 hours ago 0.0 MB pocket-plane-20261220-200000.db",
    ]);
  });

  test("#489 arguments", () => {
    const base = { file: null, latest: false, yes: false, assets: true };
    expect(parseRestoreArgs([])).toEqual(base);
    expect(parseRestoreArgs(["a.db", "--yes", "--no-assets"])).toEqual({
      ...base,
      file: "a.db",
      yes: true,
      assets: false,
    });
    for (const bad of [["a.db", "b.db"], ["a.db", "--latest"], ["--force"]]) {
      expect(parseRestoreArgs(bad)).toBeNull();
    }
  });

  test("#489 the command: no terminal lists and exits 2; --latest skips saved copies; --yes is needed", async () => {
    const p = playDir();
    createDb(p.dbPath, "At the backup");
    p.backup();
    p.restore(p.backup(new Date(2026, 11, 21, 20, 0, 0)));
    const tmp = path.join(p.root, "tmp");
    mkdirSync(tmp);
    const command = async (script: string, ...argv: string[]) => {
      const proc = Bun.spawn(["bun", script, ...argv], {
        cwd: WORKTREE_ROOT,
        // Both dirs explicit: the child also reads the checkout's `.env`. Its own temp dir, since
        // `play` refuses a data dir under the OS one.
        env: {
          ...process.env,
          PP_PLAY_DATA_DIR: p.dataDir,
          PP_PLAY_BACKUP_DIR: p.backupDir,
          TMPDIR: tmp,
          TEMP: tmp,
          TMP: tmp,
        },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      const [out, err] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      return { code: await proc.exited, text: out + err };
    };
    const run = (...argv: string[]) => command("scripts/play-restore.ts", ...argv);
    const before = liveFiles(p);
    const listed = await run();
    expect(listed.code).toBe(2);
    expect(listed.text).toContain("1. 2026-12-22 19:30");
    expect((await run("--latest")).code).toBe(2);
    expect((await run("--latest", "x.db")).code).toBe(2);
    expect((await run("nope.db", "--yes")).code).toBe(1);
    expect(liveFiles(p)).toEqual(before);
    const restoring = acquireLock(p.dataDir, "restore", "now");
    const backups = readdirSync(p.backupDir);
    const noBackup = await command("scripts/play-backup.ts");
    restoring.release();
    expect(noBackup).toMatchObject({ code: 1 });
    expect(noBackup.text).toContain("a restore (pid");
    expect(readdirSync(p.backupDir)).toEqual(backups);
    const lock = acquireLock(p.dataDir, "server", "now");
    const refused = await run("--latest", "--yes");
    lock.release();
    expect(refused).toMatchObject({ code: 1 });
    expect(refused.text).toContain("is running");
    const done = await run("--latest", "--yes");
    expect(done.code).toBe(0);
    expect(done.text).toContain(`restored ${backupName(new Date(2026, 11, 21, 20, 0, 0))}`);
    expect(done.text).toContain("campaigns    At the backup");
  }, 30_000);
});
