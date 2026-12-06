// Image levels (big maps and props): a large image draws from a halved copy no bigger than the
// screen needs, full resolution only when zoomed in far enough. Level 0 is the image's size; each
// next level halves it, down to about `LEVEL_MIN_EDGE` on the long side. Pure picking math, DOM-free
// so it runs under `bun test`; the copies are made in `useImageLevel.ts`.

/** Images whose long edge is above this get levels; smaller ones always draw as they are. */
export const LEVEL_THRESHOLD = 2048;
/** The smallest level's long edge is at least this. */
export const LEVEL_MIN_EDGE = 1024;
/** A level is kept until the need moves this far past its bounds (no flip-flop at a boundary). */
export const LEVEL_HYSTERESIS = 0.15;

export interface LevelSize {
  w: number;
  h: number;
}

/** Level sizes, index 0 = the image; empty sides → just the image. */
export function levelSizes(
  w: number,
  h: number,
  threshold = LEVEL_THRESHOLD,
  minEdge = LEVEL_MIN_EDGE,
): LevelSize[] {
  const out: LevelSize[] = [{ w, h }];
  if (w <= 0 || h <= 0 || Math.max(w, h) <= threshold) return out;
  let lw = w;
  let lh = h;
  while (Math.max(lw, lh) / 2 >= minEdge) {
    lw = Math.max(1, Math.round(lw / 2));
    lh = Math.max(1, Math.round(lh / 2));
    out.push({ w: lw, h: lh });
  }
  return out;
}

/** Level `i`'s resolution as a fraction of the image's (1, ½, ¼ …). */
const fraction = (sizes: readonly LevelSize[], i: number) =>
  (sizes[i]?.w ?? 0) / (sizes[0]?.w || 1);

/**
 * The level to draw for `need` = device px per image px of the drawn rectangle (drawn width ×
 * camera scale × devicePixelRatio ÷ image width). Ideal: the smallest level with at least `need`.
 * `current` (the level drawn last) stays while it is within the hysteresis band: not short of the
 * need by more than `h`, nor so large that the next smaller level would beat the need by `h`.
 */
export function wantedLevel(
  sizes: readonly LevelSize[],
  need: number,
  current: number | null = null,
  h = LEVEL_HYSTERESIS,
): number {
  const last = sizes.length - 1;
  if (last <= 0 || !Number.isFinite(need) || need <= 0) return need > 0 ? 0 : Math.max(last, 0);
  if (current !== null && current >= 0 && current <= last) {
    const ratio = fraction(sizes, current) / need;
    const bigEnough = current === 0 || ratio >= 1 / (1 + h);
    const notWasteful = current === last || ratio < 2 * (1 + h);
    if (bigEnough && notWasteful) return current;
  }
  let i = 0;
  while (i < last && fraction(sizes, i + 1) >= need) i++;
  return i;
}

/** Drawn when no copy is ready: the loaded image itself. */
export const THE_IMAGE = -1;

/**
 * While `wanted` is being made: the closest ready copy, sharper ones first (`wanted`, then larger),
 * then smaller ones; `THE_IMAGE` only when no copy is ready. Level 0 is a full-size copy too, so a
 * zoom back to full resolution never waits on the browser decoding the image again on the main
 * thread (a brief blur instead of a freeze).
 */
export function drawLevel(wanted: number, ready: (i: number) => boolean, count: number): number {
  for (let i = wanted; i >= 0; i--) if (ready(i)) return i;
  for (let i = wanted + 1; i < count; i++) if (ready(i)) return i;
  return THE_IMAGE;
}

export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A crop in `from` px (usually level 0) → the same region in `to` px. */
export function scaleCrop(crop: Crop, from: LevelSize, to: LevelSize): Crop {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  return { x: crop.x * sx, y: crop.y * sy, width: crop.width * sx, height: crop.height * sy };
}

/** The largest level whose long edge is at most `maxEdge` (level 0 if the image already fits). */
export function cappedLevel(sizes: readonly LevelSize[], maxEdge: number): number {
  for (let i = 0; i < sizes.length; i++) {
    const s = sizes[i] as LevelSize;
    if (Math.max(s.w, s.h) <= maxEdge) return i;
  }
  return sizes.length - 1;
}
