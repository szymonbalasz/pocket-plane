// `bun run play:backup`: the start-up backup of `bun run play` (#382), on demand, e.g. right
// after a session. Safe while the server runs: `VACUUM INTO` copies the last committed state.
// Same dirs as `play` (PP_PLAY_DATA_DIR, PP_PLAY_BACKUP_DIR), same file names and rotation.
import { existsSync } from "node:fs";
import { ConfigError, resolvePlayDirs } from "../src/server/config";
import { liveLock } from "../src/server/runtime/lock";
import { checkPlayEnv, playServerEnv } from "./lib/play";
import { BackupError, backupPlayData, backupSummary } from "./lib/play-backup";

const USAGE = "usage: bun run play:backup";
const argv = process.argv.slice(2);
if (argv.length > 0) {
  console.error(`play:backup: unknown argument ${argv.join(" ")}\n${USAGE}`);
  process.exit(2);
}

function fail(msg: string): never {
  console.error(`play:backup: ${msg}`);
  process.exit(1);
}

let dirs: ReturnType<typeof resolvePlayDirs>;
let dbPath: string;
let assetDir: string;
try {
  checkPlayEnv(process.env);
  dirs = resolvePlayDirs(process.env);
  const env = playServerEnv(process.env, dirs);
  dbPath = env.PP_DB_PATH as string;
  assetDir = env.PP_ASSET_DIR as string;
} catch (err) {
  fail(err instanceof ConfigError ? err.message : String(err));
}

// Beside a server it is safe; a restore is moving these very files.
const held = liveLock(dirs.dataDir, (m) => console.error(`play:backup: ${m}`));
if (held?.owner === "restore") {
  fail(`a restore (pid ${held.pid}) is running on this data dir. Try again when it is done.`);
}
if (!existsSync(dbPath)) fail(`no campaign DB at ${dbPath}; nothing to back up.`);

try {
  const r = backupPlayData({ dbPath, assetDir, backupDir: dirs.backupDir });
  console.log(`play:backup: ${backupSummary(r)}`);
  if (r.pruned.length > 0) console.log(`play:backup: removed ${r.pruned.length} older backup(s)`);
  console.log(`play:backup: backup dir ${dirs.backupDir}`);
} catch (err) {
  fail(
    `backup to ${dirs.backupDir} failed: ${err instanceof BackupError ? err.message : String(err)}`,
  );
}
