// The client and shared sources at a pinned commit, for perf gates that time today's code against
// itself then (`bestAgainst`, src/shared/bench-kit.ts). Needs that commit in the clone: the nightly
// bench job checks out the full history.
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "../../../../..");

function run(cmd: string[]) {
  const p = Bun.spawnSync(cmd, { cwd: ROOT, stdout: "ignore", stderr: "pipe" });
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString().trim()}`);
}

/** A temp copy of the tree at `sha`, with this checkout's node_modules; `remove` it when done. */
export function pinnedTree(sha: string): { dir: string; remove: () => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pp-pinned-"));
  // The link itself goes, never what it points to.
  const remove = () => rmSync(dir, { recursive: true, force: true });
  try {
    const tar = path.join(dir, "tree.tar");
    run(["git", "archive", `--output=${tar}`, sha, "src/client", "src/shared", "tsconfig.json"]);
    run(["tar", "-xf", tar, "-C", dir]);
    symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
  } catch (err) {
    remove();
    throw err;
  }
  return { dir, remove };
}
