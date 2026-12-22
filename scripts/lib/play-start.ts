// What `bun run play` does to the data before the server opens it (#382, #489): put an interrupted
// restore right, then back up. Under the data dir's lock, so neither meets a running restore.
import { acquireLock } from "../../src/server/runtime/lock";
import { type BackupResult, backupPlayData } from "./play-backup";
import { recoverRestore } from "./play-restore";

export function prepareData(opts: {
  dataDir: string;
  dbPath: string;
  assetDir: string;
  backupDir: string;
  /** `--no-backup`: false. */
  backup: boolean;
  notice: (msg: string) => void;
}): BackupResult | null {
  // As `server`: to everyone else this is a server that isn't up yet (the MCP server says so too).
  const lock = acquireLock(opts.dataDir, "server", new Date().toISOString(), opts.notice);
  try {
    const recovered = recoverRestore(opts.dbPath);
    if (recovered) opts.notice(recovered);
    return opts.backup ? backupPlayData(opts) : null;
  } finally {
    lock.release();
  }
}
