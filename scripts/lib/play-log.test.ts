import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { WORKTREE_ROOT } from "../../src/server/config";
import { logName, logsToDelete, openPlayLog } from "./play-log";

const dirs: string[] = [];
function scratch(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), "pp-play-log-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const SECRET = "play-log-secret-123";
const TOKEN = "aB3_xY-9kLmNoPqRsTuVwX";

describe("play log file (#489)", () => {
  test("#489 14 days kept, today included; other files are never listed", () => {
    const now = new Date(2026, 11, 22, 23, 0, 0);
    const files = Array.from({ length: 20 }, (_, i) => logName(new Date(2026, 11, 22 - i)));
    expect(files[0]).toBe("play-20261222.log");
    expect(logsToDelete([...files, "notes.log", "play-old.log"], now)).toEqual(files.slice(14));
  });

  test("#489 one file per day, without colours, secret or link token", () => {
    const dir = path.join(scratch(), "logs");
    mkdirSync(dir);
    writeFileSync(path.join(dir, "play-20261101.log"), "old");
    let now = new Date(2026, 11, 22, 23, 59, 0);
    const log = openPlayLog({ dir, secrets: [SECRET], now: () => now });
    log.raw(`\u001b[31mGET /api/join/${TOKEN} failed\u001b[0m, secret ${SECRET}`);
    now = new Date(2026, 11, 23, 0, 1, 0);
    log.say("play: past midnight");
    expect(readdirSync(dir).toSorted()).toEqual(["play-20261222.log", "play-20261223.log"]);
    expect(readFileSync(path.join(dir, "play-20261222.log"), "utf8")).toBe(
      "GET /api/join/[hidden] failed, secret [hidden]\n",
    );
    expect(readFileSync(log.file(), "utf8")).toBe(
      `${now.toISOString()} INFO play: past midnight\n`,
    );
  });

  test("#489 a log that can't be written warns once and never throws", () => {
    const blocker = path.join(scratch(), "logs");
    writeFileSync(blocker, "a file where the folder should be");
    const warned: string[] = [];
    const log = openPlayLog({ dir: blocker, secrets: [], warn: (m) => warned.push(m) });
    log.raw("one");
    log.raw("two");
    expect(warned).toHaveLength(1);
  });

  // The whole `bun run play`, with a server that throws a moment after it started.
  for (const [kind, code] of [
    ["exception", "throw err"],
    ["rejection", "void Promise.reject(err)"],
  ] as const) {
    test(`#489 bun run play: an uncaught ${kind} in the server is in the file with its stack`, async () => {
      const root = scratch();
      const dataDir = path.join(root, "play");
      const tmp = path.join(root, "tmp");
      mkdirSync(tmp);
      const preload = path.join(root, "crash.ts");
      writeFileSync(
        preload,
        // Once it listens (its port is in the lock), however long the start took.
        `import { readFileSync } from "node:fs";
        const up = () => {
          try { return JSON.parse(readFileSync(process.env.PP_DATA_DIR + "/server.lock", "utf8")).port; }
          catch { return null; }
        };
        if (process.argv[1]?.endsWith("index.ts")) {
          const poll = setInterval(function crashSite() {
            if (!up()) return;
            clearInterval(poll);
            setTimeout(function crashSite() {
              const err = new Error("boom for /p/${TOKEN} and " + process.env.PP_DM_SECRET);
              ${code};
            }, 200);
          }, 50);
        }`,
      );
      const proc = Bun.spawn(["bun", "scripts/play.ts", "--no-build"], {
        cwd: WORKTREE_ROOT,
        env: {
          ...process.env,
          BUN_OPTIONS: `--preload=${preload}`,
          PP_PLAY_DATA_DIR: dataDir,
          PP_PLAY_BACKUP_DIR: path.join(root, "backups"),
          PP_PLAY_PORT: "0",
          PP_DM_SECRET: SECRET,
          PP_TEST_MODE: "",
          PP_TEST_CRASH: "",
          // `play` refuses a data dir under the OS temp dir.
          TMPDIR: tmp,
          TEMP: tmp,
          TMP: tmp,
        },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      const out = await new Response(proc.stdout).text();
      expect(await proc.exited).toBe(1);
      const text = readFileSync(path.join(dataDir, "logs", logName(new Date())), "utf8");
      expect(text).toContain("listening on");
      expect(text).toContain("boom for /p/[hidden] and [hidden]");
      expect(text).toContain("crashSite");
      expect(text).toMatch(/ERROR play: the server ended \(exit code 1\)\n$/);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain(SECRET);
      expect(out).not.toContain(SECRET);
    }, 30_000);
  }
});
