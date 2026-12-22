// Timing for the perf gates in `*.bench.ts`, run alone via `bun run bench` (AGENTS §9.4), never in
// `bun test`: parallel suites skew wall-clock budgets (BL-28, BL-32).

export const PATIENCE_MS = 15_000;
/** Test timeout for a timed gate: the N runs plus the patience window, with room under load. */
export const GATE_TIMEOUT = 60_000;

/**
 * Lowest of `runs` measurements after `warm` discarded ones. Best of N, not the median: load only
 * adds time, so the minimum is the load-tolerant cost estimate. While it is still over `budget`,
 * keep measuring, one per 200 ms (few, spread out), for up to PATIENCE_MS: a burst of load longer
 * than the N runs then passes, a real regression still fails.
 */
export async function bestOf(
  measure: () => number,
  budget: number,
  runs = 15,
  warm = 3,
): Promise<number> {
  for (let i = 0; i < warm; i++) measure();
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i++) min = Math.min(min, measure());
  const deadline = performance.now() + PATIENCE_MS;
  while (min > budget && performance.now() < deadline) {
    await Bun.sleep(200);
    min = Math.min(min, measure());
  }
  return min;
}

/** Fastest ms of one call to `fn` (see `bestOf`). */
export function best(fn: () => void, budget: number, runs = 15, warm = 3): Promise<number> {
  return bestOf(
    () => {
      const t0 = performance.now();
      fn();
      return performance.now() - t0;
    },
    budget,
    runs,
    warm,
  );
}

/**
 * The yardstick for machine speed: object copies, Sets, Maps, string keys and short arrays. No app
 * code in it, so a slowdown there never moves it. Mostly built-ins on purpose: loops of plain
 * arithmetic and overlap tests came out up to 1.6× apart on one CPU model (the JIT settles
 * differently from run to run), this one stays within 15 % of the placement worst case on every
 * GitHub machine tried. Returns a checksum so nothing is optimised away. Changing it means
 * measuring `CALIBRATION_MS` again.
 */
export function calibrationLoop(): number {
  let seed = 5;
  const next = (n: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  const boxes = Array.from({ length: 300 }, () => ({
    x: next(1500),
    y: next(800),
    w: 30 + next(60),
    h: 30 + next(60),
  }));
  let sum = 0;
  for (let round = 0; round < 120; round++) {
    const moved = boxes.map((b) => ({ ...b, w: b.w + round })).filter((b) => b.w > 40);
    const edges = new Set(moved.map((b) => b.x + b.w));
    const byKey = new Map(moved.map((b) => [`${b.x},${b.y}`, b]));
    sum += [...edges, ...moved.flatMap((b) => [b.x, b.y])].length + byKey.size;
  }
  return sum;
}

/**
 * `calibrationLoop`'s ms on the reference machine, the one a scaled budget is written for: GitHub's
 * Xeon 6975P (2026-12-22).
 */
export const CALIBRATION_MS = 8.9;

export interface ScaledResult {
  /** Fastest call, ms on this machine. */
  ms: number;
  /** This machine's calibration, ms. */
  calibration: number;
  /** The fastest call on the reference machine: what the budget is compared with. */
  scaled: number;
}

/**
 * `best` for a budget too close to today's cost for GitHub's machines, which differ by 2× from
 * night to night: `fn` and the calibration loop are timed in turns, best of N each, and the result
 * is `fn`'s ms scaled to the reference machine. Same patience as `bestOf` while over budget.
 */
export async function bestScaled(
  fn: () => void,
  budget: number,
  runs = 15,
  warm = 3,
): Promise<ScaledResult> {
  const time = (f: () => void) => {
    const t0 = performance.now();
    f();
    return performance.now() - t0;
  };
  for (let i = 0; i < warm; i++) {
    calibrationLoop();
    fn();
  }
  let calibration = Number.POSITIVE_INFINITY;
  let ms = Number.POSITIVE_INFINITY;
  const round = () => {
    calibration = Math.min(calibration, time(calibrationLoop));
    ms = Math.min(ms, time(fn));
    return (ms / calibration) * CALIBRATION_MS;
  };
  // The ratio of the two minima, never the lowest ratio seen: one slow calibration would hide a
  // slowdown.
  let scaled = 0;
  for (let i = 0; i < runs; i++) scaled = round();
  const deadline = performance.now() + PATIENCE_MS;
  while (scaled > budget && performance.now() < deadline) {
    await Bun.sleep(200);
    scaled = round();
  }
  return { ms, calibration, scaled };
}

/** A measurement for `bestOf`: the p95 ms of one batch of `n` calls, `fn(i)` for i = 0 … n − 1. */
export function p95(fn: (i: number) => void, n: number): () => number {
  return () => {
    const times: number[] = [];
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      fn(i);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return times[Math.floor(n * 0.95)] as number;
  };
}

/** Logs a benchmark's numbers for the build report. */
export function logResults(title: string, results: Record<string, number>): void {
  console.log(
    `${title}:\n${Object.entries(results)
      .map(([k, v]) => `  ${k}: ${Number.isInteger(v) ? v : v.toFixed(2)}`)
      .join("\n")}`,
  );
}
