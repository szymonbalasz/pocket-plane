// `bun run play [--no-build] [--no-backup]` (#382): the real server on a play data dir outside
// the checkout (PP_PLAY_DATA_DIR or the OS per-user default), not disposable, no test mode,
// its own port (PP_PLAY_PORT, default 4090). Backs up the DB and assets before each start, then
// installs the lockfile's packages and builds (not with --no-build). What it prints also goes to `<play dir>/logs/play-<yyyymmdd>.log`, crashes included (#489).
import { mkdirSync } from "node:fs";
import path from "node:path";
import {
  ConfigError,
  localUrl,
  parseConfig,
  resolvePlayDirs,
  WORKTREE_ROOT,
} from "../src/server/config";
import { liveLock } from "../src/server/runtime/lock";
import { checkPlayEnv, playServerEnv } from "./lib/play";
import { BackupError, backupSummary } from "./lib/play-backup";
import { errorText, openPlayLog, type PlayLog } from "./lib/play-log";
import { installPackages } from "./lib/play-packages";
import { prepareData } from "./lib/play-start";
import { forwardLines, spawnServer } from "./lib/server-process";

const USAGE = "usage: bun run play [--no-build] [--no-backup]";
const argv = process.argv.slice(2);
const unknown = argv.filter((a) => a !== "--no-build" && a !== "--no-backup");
if (unknown.length > 0) {
  console.error(`play: unknown argument ${unknown.join(" ")}\n${USAGE}`);
  process.exit(2);
}

let log: PlayLog | null = null;
/** One line of `play` itself, on the terminal and in the log file. */
function say(msg: string): void {
  console.log(`play: ${msg}`);
  log?.say(`play: ${msg}`);
}

function fail(msg: string): never {
  console.error(`play: ${msg}`);
  log?.say(`play: ${msg}`, "ERROR");
  process.exit(1);
}

let env: Record<string, string | undefined>;
let config: ReturnType<typeof parseConfig>;
let dirs: ReturnType<typeof resolvePlayDirs>;
try {
  checkPlayEnv(process.env);
  dirs = resolvePlayDirs(process.env);
  env = playServerEnv(process.env, dirs);
  // Same checks the server makes (secret, values), before anything is touched.
  config = parseConfig(env, { requireSlot: true, requireSecret: true });
} catch (err) {
  fail(err instanceof ConfigError ? err.message : String(err));
}

const held = liveLock(dirs.dataDir, (m) => console.error(`play: ${m}`));
if (held) {
  fail(
    `a ${held.owner} (pid ${held.pid}) already runs on ${dirs.dataDir}${held.port ? ` at ${localUrl(config.host, held.port)}` : ""}.`,
  );
}
mkdirSync(dirs.dataDir, { recursive: true });

log = openPlayLog({ dir: path.join(dirs.dataDir, "logs"), secrets: [config.dmSecret] });
for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  // The server notices that this process is gone and stops cleanly (server-process.ts).
  process.on(event, (err: unknown) => fail(`stopped by an unexpected error: ${errorText(err)}`));
}
say(`starting, log file ${log.file()}`);

const backup = !argv.includes("--no-backup");
if (!backup) say("--no-backup: skipping the start-up backup.");
try {
  const r = prepareData({
    dataDir: dirs.dataDir,
    dbPath: config.dbPath,
    assetDir: config.assetDir,
    backupDir: dirs.backupDir,
    backup,
    notice: say,
  });
  if (r) say(backupSummary(r));
} catch (err) {
  fail(
    err instanceof BackupError
      ? `backup to ${dirs.backupDir} failed: ${err.message}. The server was not started. Fix it, or start with --no-backup.`
      : `${err instanceof Error ? err.message : String(err)} The server was not started.`,
  );
}

if (!argv.includes("--no-build")) {
  await installPackages(say);
  const build = Bun.spawn([process.execPath, "run", "build"], {
    cwd: WORKTREE_ROOT,
    env: { ...process.env, ...(process.stdout.isTTY && { FORCE_COLOR: "1" }) },
    stdio: ["inherit", "pipe", "pipe"],
  });
  const line = (l: string) => {
    console.log(l);
    log?.raw(l);
  };
  await Promise.all([forwardLines(build.stdout, line), forwardLines(build.stderr, line)]);
  if ((await build.exited) !== 0) fail("the client build failed; the server was not started.");
}

say(`DM URL      ${localUrl(config.host, config.port)}/`);
say(`data dir    ${dirs.dataDir}`);
say(`backup dir  ${dirs.backupDir}`);

// Same path as `bun run start` (scripts/start.ts).
const server = spawnServer(["--client"], {
  env,
  onLine(l, stream) {
    if (stream === "stderr") console.error(l);
    else console.log(l);
    log?.raw(l);
  },
});
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  void server.stop();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("SIGBREAK", stop);

const code = await server.proc.exited;
await server.drained();
const signal = server.proc.signalCode;
const how = `the server ended (${signal ? `signal ${signal}` : `exit code ${code}`})`;
if (stopping || code === 0) say(how);
else {
  console.error(`play: ${how}. See ${log.file()}`);
  log.say(`play: ${how}`, "ERROR");
}
process.exit(code);
