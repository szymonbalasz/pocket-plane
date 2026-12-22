// `play`'s package step (#489): after a pull that changes `bun.lock`, the packages in node_modules
// are the old ones and the build fails, or builds the wrong thing, just before a game. So `play`
// installs what the lockfile names first. It never stops the start: offline, the DM plays on with
// the packages that are there.
import { WORKTREE_ROOT } from "../../src/server/config";

/** `bun install` waits for minutes on a network that never answers; refused or no DNS takes 2 s. */
export const INSTALL_TIMEOUT_MS = 120_000;

const INSTALL = "bun install --frozen-lockfile";

export interface InstallResult {
  /** `null`: stopped by the time limit. */
  code: number | null;
  output: string;
}

/** Runs the install; `cmd` and `timeoutMs` for tests. */
export async function runInstall(
  cmd: string[] = [process.execPath, "install", "--frozen-lockfile"],
  timeoutMs = INSTALL_TIMEOUT_MS,
): Promise<InstallResult> {
  const proc = Bun.spawn(cmd, {
    cwd: WORKTREE_ROOT,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: undefined },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const done = Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]).then(([code, out, err]) => ({ code, output: `${out}\n${err}` }));
  let timer: Timer | undefined;
  const late = new Promise<InstallResult>((resolve) => {
    timer = setTimeout(() => {
      proc.kill();
      resolve({ code: null, output: "" });
    }, timeoutMs);
  });
  try {
    return await Promise.race([done, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Installs what `bun.lock` names. One line when packages changed, a warning when it failed. */
export async function installPackages(
  say: (line: string) => void,
  run: () => Promise<InstallResult> = runInstall,
): Promise<void> {
  let r: InstallResult;
  try {
    r = await run();
  } catch (err) {
    r = { code: -1, output: `error: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (r.code === 0) {
    const count = /(\d+) packages? installed/.exec(r.output)?.[1];
    if (count) say(`packages updated (${count} installed).`);
    else if (!r.output.includes("(no changes)")) say("packages updated.");
    return;
  }
  const why =
    r.code === null
      ? "no answer from the network"
      : (/^error: (.+)$/m.exec(r.output)?.[1] ?? `exit code ${r.code}`);
  // Stopped in the middle: some packages may be new, others old.
  const state = r.code === null ? " They may be half updated." : "";
  say(
    `WARNING: couldn't check the packages (${why}).${state} Going on with the ones that are here. If the build or the app fails, get online and run \`${INSTALL}\`.`,
  );
}
