// `bun run play:restore [<file> | --latest] [--yes] [--no-assets]` (#489): put a backup back as the
// live campaign data of `bun run play`. No argument: a numbered list to pick from. `<file>` is a
// name in the backup dir or a path. The server must be stopped. Same dirs as `play`.
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { ConfigError, resolvePlayDirs } from "../src/server/config";
import { liveLock } from "../src/server/runtime/lock";
import { checkPlayEnv, playServerEnv } from "./lib/play";
import {
  backupTable,
  listBackups,
  parseRestoreArgs,
  RestoreError,
  restorePlayData,
  when,
} from "./lib/play-restore";

const USAGE = "usage: bun run play:restore [<file> | --latest] [--yes] [--no-assets]";

function fail(msg: string, code = 1): never {
  console.error(`play:restore: ${msg}`);
  process.exit(code);
}

const args = parseRestoreArgs(process.argv.slice(2));
if (!args) fail(`unknown or conflicting arguments\n${USAGE}`, 2);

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

const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+D closes without an answer: nothing is restored.
  const closed = new Promise<string>((r) => rl.once("close", () => r("")));
  const answer = await Promise.race([rl.question(question), closed]);
  rl.close();
  return answer.trim();
}

console.log(`play:restore: data dir    ${dirs.dataDir}`);
console.log(`play:restore: backup dir  ${dirs.backupDir}`);

const list = listBackups(dirs.backupDir);
const picking = args.file === null && !args.latest;
if (picking) {
  if (list.length === 0) fail("no backups there.");
  for (const line of backupTable(list, new Date())) console.log(line);
  if (!interactive) fail(`name one of these files, or --latest, with --yes.\n${USAGE}`, 2);
}

const held = liveLock(dirs.dataDir, (m) => console.error(`play:restore: ${m}`));
if (held) {
  fail(`a ${held.owner} (pid ${held.pid}) is running on this data dir. Stop it first.`);
}

let source: string;
if (args.file !== null) {
  const inBackups = path.resolve(dirs.backupDir, args.file);
  source = existsSync(inBackups) ? inBackups : path.resolve(args.file);
} else if (args.latest) {
  // Never a copy saved before a restore: that would undo the restore, not repeat it.
  const latest = list.find((b) => b.kind === "backup");
  if (!latest) fail("no backups there.");
  source = latest.file;
} else {
  const answer = await ask(`Restore which one? (1-${list.length}, Enter = none) `);
  const picked = /^\d+$/.test(answer) ? list[Number(answer) - 1] : undefined;
  if (!picked) fail("nothing picked. Nothing changed.");
  source = picked.file;
}

if (!args.yes) {
  if (!interactive) fail(`add --yes to restore ${source} without a question.`, 2);
  const answer = await ask(
    `Replace the current campaign data with ${path.basename(source)}? (y/N) `,
  );
  if (!/^y(es)?$/i.test(answer)) fail("nothing changed.");
}

try {
  const r = restorePlayData({
    source,
    dataDir: dirs.dataDir,
    dbPath,
    assetDir,
    backupDir: dirs.backupDir,
    assets: args.assets,
    notice: (m) => console.log(`play:restore: ${m}`),
  });
  if (r.saved?.endsWith(".db")) {
    console.log(`play:restore: the data from before is saved as ${path.basename(r.saved)}`);
    console.log(`play:restore: to go back to it: bun run play:restore ${path.basename(r.saved)}`);
  } else if (r.saved) {
    console.log(`play:restore: the data from before is damaged (${r.damaged}).`);
    console.log(`play:restore: its files are kept as they were in ${r.saved}`);
    console.log(
      `play:restore: to try them again: bun run play:restore "${path.join(r.saved, path.basename(dbPath))}"`,
    );
  }
  if (r.assetsCopied !== null) {
    console.log(`play:restore: images copied back: ${r.assetsCopied}`);
  }
  if (r.unreadable.length > 0) {
    console.log(
      `play:restore: WARNING: could not be read, so not copied (${r.unreadable.length}):`,
    );
    for (const f of r.unreadable) console.log(`play:restore:   ${f}`);
  }
  console.log(`play:restore: restored ${path.basename(source)}`);
  console.log(`play:restore: campaigns    ${r.campaigns.join(", ") || "none"}`);
  console.log(`play:restore: last change  ${r.lastChange ? when(r.lastChange) : "none"}`);
} catch (err) {
  fail(err instanceof RestoreError ? err.message : String(err));
}
