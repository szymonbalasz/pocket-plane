import { expect, test } from "bun:test";
import { MIN_RUNS, offenders, parseWarning } from "./flaky-tests";

const A = "e2e/a.e2e.ts › one";
const runs = (n: number, flakyIn: number, tests = [A]) =>
  Array.from({ length: n }, (_, i) => ({ sha: `s${i}`, tests: i < flakyIn ? tests : [] }));
const always = () => true;

test("flaky:list: a warning's tests, without numbers and line numbers; names may hold ' | ' and ' › '", () => {
  expect(
    parseWarning(
      "1) e2e/a.e2e.ts:20:3 › one | 2) [chromium] › e2e/sub/b.e2e.ts:5:1 › group › two | three",
    ),
  ).toEqual([A, "e2e/sub/b.e2e.ts › group › two | three"]);
  expect(parseWarning("")).toEqual([]);
});

test("flaky:list: a repeat offender needed a retry in more than half of the runs", () => {
  expect(offenders(runs(20, 11), always)).toEqual([
    { test: A, retried: 11, runs: 20, repeat: true },
  ]);
  expect(offenders(runs(20, 10), always)[0]?.repeat).toBe(false);
  expect(offenders(runs(20, 0), always)).toEqual([]);
});

test("flaky:list: only runs with the spec's current version count, and too few give no verdict", () => {
  // Newest first: the spec was repaired in the last 5 runs, which are clean.
  const old = runs(20, 20).map((r, i) => (i < 5 ? { ...r, tests: [] } : r));
  const since = (n: number) => (_: string, sha: string) => Number(sha.slice(1)) < n;
  expect(offenders(old, since(5))).toEqual([]);
  expect(offenders(runs(20, 20), since(MIN_RUNS - 1))[0]).toMatchObject({ runs: 4, repeat: false });
  expect(offenders(runs(20, 20), since(MIN_RUNS))[0]).toMatchObject({ runs: 5, repeat: true });
});

test("flaky:list: the most often retried first", () => {
  const both = runs(10, 8).map((r, i) => (i < 3 ? { ...r, tests: ["e2e/b.e2e.ts › two", A] } : r));
  expect(offenders(both, always).map((o) => [o.test, o.retried])).toEqual([
    [A, 8],
    ["e2e/b.e2e.ts › two", 3],
  ]);
});
