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

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The yardstick for machine speed: a fixed mix of what our pure TypeScript does (small objects,
 * overlap tests over arrays, Sets, a many-key sort). No app code in it, so a slowdown there never
 * moves it. Returns a checksum so nothing is optimised away. Changing it changes every budget
 * scaled by it (`CALIBRATION_MS`).
 */
export function calibrationLoop(): number {
  let seed = 1;
  const next = (n: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  const box = (): Box => ({ x: next(1500), y: next(800), w: 40 + next(80), h: 40 + next(80) });
  const blocks = Array.from({ length: 60 }, box);
  const edges = Array.from({ length: 200 }, box);
  let sum = 0;
  for (let round = 0; round < 8; round++) {
    const xs = new Set(edges.map((t) => t.x + t.w + round));
    const ys = new Set(edges.map((t) => t.y - round));
    const spots: { r: Box; free: boolean; area: number; d: number }[] = [];
    for (const x of xs) {
      for (const y of ys) {
        if ((x + y) % 7 !== 0) continue;
        const r = { x, y, w: 30, h: 30 };
        let free = true;
        let area = 0;
        for (const b of blocks) {
          const w = Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x);
          const h = Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y);
          if (w > 0 && h > 0) {
            free = false;
            area += w * h;
          }
        }
        spots.push({ r, free, area, d: Math.abs(x - 68) + Math.abs(y - 60) });
      }
    }
    spots.sort((a, b) => Number(b.free) - Number(a.free) || a.area - b.area || a.d - b.d);
    sum += spots[0]!.d + spots.at(-1)!.area;
  }
  return sum;
}

/**
 * `calibrationLoop`'s ms on the reference machine: the one a scaled budget is written for.
 */
export const CALIBRATION_MS = 20;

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
