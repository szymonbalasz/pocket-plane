// `bun run flaky:list [--runs=<n>]`: the e2e tests that needed a retry in the last n (default 20)
// finished CI runs on `main`, most often first. Exit 1 when one needed it in more than half of its
// runs: a test that fails its first try that often is broken, and the retry hides it. Nightly
// (`nightly.yml`); needs `gh` logged in and the full git history.
//
// Reads the `e2e bundle <name> flaky` warnings scripts/e2e.ts writes, one API call per e2e job.
// A test's runs are those that contain the last commit to its spec file, so a repaired test starts
// afresh; under MIN_RUNS of them there is no verdict yet.
import { appendFileSync } from "node:fs";
import { pool } from "./lib/test-files";

const DEFAULT_RUNS = 20;
/** Fewer runs than this since the spec last changed: listed, never a failure. */
export const MIN_RUNS = 5;
const CALLS_AT_ONCE = 16;

export interface FlakyRun {
  sha: string;
  /** Test keys (`testKey`) that passed only on a retry. */
  tests: string[];
}
export interface Offender {
  test: string;
  retried: number;
  /** Runs since the spec last changed. */
  runs: number;
  repeat: boolean;
}

/** The tests of one `e2e bundle … flaky` warning ("1) e2e/a.e2e.ts:20:3 › name | 2) …"). */
export function parseWarning(message: string): string[] {
  return message
    .split(/ \| (?=\d+\) )/)
    .map(testKey)
    .filter((t) => t !== "");
}

/** "1) [project] › e2e/a.e2e.ts:20:3 › name" → "e2e/a.e2e.ts › name" (line numbers move). */
export function testKey(header: string): string {
  const m = /(e2e\/\S+?\.ts):\d+:\d+ › (.*)$/.exec(header.trim());
  return m ? `${m[1]} › ${m[2]!.trim()}` : "";
}

/**
 * Tests by share of runs that needed a retry. `counts(file, sha)`: whether the run on `sha` has
 * the spec's current version.
 */
export function offenders(
  runs: FlakyRun[],
  counts: (file: string, sha: string) => boolean,
): Offender[] {
  const tests = new Set(runs.flatMap((r) => r.tests));
  return [...tests]
    .map((test) => {
      const file = test.split(" › ")[0]!;
      const mine = runs.filter((r) => counts(file, r.sha));
      const retried = mine.filter((r) => r.tests.includes(test)).length;
      const repeat = mine.length >= MIN_RUNS && retried > mine.length / 2;
      return { test, retried, runs: mine.length, repeat };
    })
    .filter((o) => o.retried > 0)
    .sort((a, b) => b.retried / b.runs - a.retried / a.runs || a.test.localeCompare(b.test));
}

async function sh(cmd: string[]): Promise<{ code: number; out: string; err: string }> {
  const p = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { code, out, err };
}
/** A `gh` answer; an error stops the script (a silent gap would read as "no flakes"). */
async function gh<T>(args: string[]): Promise<T> {
  const r = await sh(["gh", ...args]);
  if (r.code !== 0) throw new Error(`gh ${args.join(" ")}: ${r.err.trim()}`);
  return JSON.parse(r.out) as T;
}

/** The last `n` runs of ci.yml on main that ran to an end (superseded ones left out). */
async function finishedRuns(n: number): Promise<{ databaseId: number; headSha: string }[]> {
  const fields = "databaseId,headSha,conclusion";
  const list = await gh<{ databaseId: number; headSha: string; conclusion: string }[]>(
    `run list --workflow ci.yml --branch main --limit ${n * 4} --json ${fields}`.split(" "),
  );
  return list.filter((r) => ["success", "failure"].includes(r.conclusion)).slice(0, n);
}

async function main() {
  const arg = process.argv.map((a) => /^--runs=(\d+)$/.exec(a)).find(Boolean);
  const runs = await finishedRuns(Number(arg?.[1] ?? DEFAULT_RUNS));
  const jobsOf = await pool(runs, CALLS_AT_ONCE, async (r) => {
    const { jobs } = await gh<{ jobs: { databaseId: number; name: string }[] }>(
      `run view ${r.databaseId} --json jobs`.split(" "),
    );
    return jobs.filter((j) => j.name.startsWith("e2e")).map((j) => ({ run: r, id: j.databaseId }));
  });
  const flaky = new Map<number, string[]>(runs.map((r) => [r.databaseId, []]));
  await pool(jobsOf.flat(), CALLS_AT_ONCE, async ({ run, id }) => {
    const notes = await gh<{ title: string | null; message: string }[]>([
      "api",
      `repos/{owner}/{repo}/check-runs/${id}/annotations`,
    ]);
    for (const n of notes) {
      if (/^e2e bundle \S+ flaky$/.test(n.title ?? "")) {
        flaky.get(run.databaseId)!.push(...parseWarning(n.message));
      }
    }
  });

  const found = runs.map((r) => ({ sha: r.headSha, tests: flaky.get(r.databaseId)! }));
  // "file sha" → the run has the spec's last change.
  const has = new Map<string, boolean>();
  const files = [...new Set(found.flatMap((r) => r.tests.map((t) => t.split(" › ")[0]!)))];
  for (const file of files) {
    const last = (await sh(["git", "log", "-1", "--format=%H", "--", file])).out.trim();
    if (!last) continue; // the spec is gone
    for (const { sha } of found) {
      const r = await sh(["git", "merge-base", "--is-ancestor", last, sha]);
      if (r.code > 1) throw new Error(`git merge-base ${last} ${sha}: ${r.err.trim()}`);
      has.set(`${file} ${sha}`, r.code === 0);
    }
  }
  const list = offenders(found, (file, sha) => has.get(`${file} ${sha}`) ?? false);

  const lines = list.map(
    (o) => `${o.repeat ? "REPEAT" : "retried"} ${o.retried} of ${o.runs} runs: ${o.test}`,
  );
  console.log(
    `flaky:list: ${runs.length} main run(s), ${list.length} test(s) needed a retry since their spec last changed`,
  );
  for (const l of lines) console.log(`  ${l}`);
  const repeat = list.filter((o) => o.repeat);
  if (process.env.GITHUB_ACTIONS) {
    for (const o of repeat) {
      console.log(
        `::error file=${o.test.split(" › ")[0]},title=fails its first try::${o.retried} of ${o.runs} main runs: ${o.test}`,
      );
    }
    const out = process.env.GITHUB_STEP_SUMMARY;
    if (out) {
      const body = lines.length > 0 ? lines.map((l) => `- ${l}`) : ["None."];
      appendFileSync(out, ["### Tests that needed a retry", "", ...body, ""].join("\n"));
    }
  }
  process.exit(repeat.length > 0 ? 1 : 0);
}

if (import.meta.main) await main();
