// Image levels (big maps and props): a large image draws from a halved copy no bigger than the
// screen needs, the full image only when zoomed in far enough. Level 0 is the image itself; each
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

/**
 * While `wanted` is being made: the smallest ready copy at least as large; failing that the
 * nearest smaller ready copy (blurry for a moment beats the browser decoding the full image on the
 * main thread, a freeze of up to a second); 0, the image itself, only with no copy ready.
 */
export function drawLevel(
  wanted: number,
  ready: (i: number) => boolean,
  count = wanted + 1,
): number {
  for (let i = wanted; i > 0; i--) if (ready(i)) return i;
  for (let i = Math.max(1, wanted + 1); i < count; i++) if (ready(i)) return i;
  return 0;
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

// ---- Tiles: full resolution, only the visible part (zoomed in past the halved copies) ----

/** Tile side in image px. */
export const TILE = 2048;
/** Extra image px around each tile's bitmap, so filtering at a tile's edge reads its neighbour. */
export const TILE_PAD = 1;

export interface TileRect {
  key: string;
  col: number;
  row: number;
  /** The tile's own area, image px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The area its bitmap holds: the tile plus TILE_PAD, clamped to the image. */
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

/** The tile at (col, row) of a `w × h` image. */
export function tileAt(img: LevelSize, col: number, row: number, tile = TILE): TileRect {
  const x = col * tile;
  const y = row * tile;
  const tw = Math.min(tile, img.w - x);
  const th = Math.min(tile, img.h - y);
  const bx = Math.max(0, x - TILE_PAD);
  const by = Math.max(0, y - TILE_PAD);
  return {
    key: `${col},${row}`,
    col,
    row,
    x,
    y,
    w: tw,
    h: th,
    bx,
    by,
    bw: Math.min(img.w, x + tw + TILE_PAD) - bx,
    bh: Math.min(img.h, y + th + TILE_PAD) - by,
  };
}

export interface TileDraw {
  tile: TileRect;
  /** Source rectangle inside the tile's bitmap. */
  src: Crop;
  /** Destination rectangle in the drawn box's units (0..boxW × 0..boxH). */
  dst: Crop;
}

/**
 * The tiles that draw the image region `crop` (image px) into a `boxW × boxH` box, limited to the
 * box's visible part `view` (box units; null = the whole box), grown by `margin` tiles each way.
 * Each tile draws its part inside `crop`; neighbouring tiles share exact edges (the same image px
 * maps to the same box coordinate), so no seams.
 */
export function tilePlan(
  img: LevelSize,
  crop: Crop,
  boxW: number,
  boxH: number,
  view: Crop | null,
  margin = 0,
  tile = TILE,
): TileDraw[] {
  if (img.w <= 0 || img.h <= 0 || crop.width <= 0 || crop.height <= 0) return [];
  if (boxW <= 0 || boxH <= 0) return [];
  const sx = boxW / crop.width;
  const sy = boxH / crop.height;
  const vx0 = Math.max(0, view ? view.x : 0);
  const vy0 = Math.max(0, view ? view.y : 0);
  const vx1 = Math.min(boxW, view ? view.x + view.width : boxW);
  const vy1 = Math.min(boxH, view ? view.y + view.height : boxH);
  if (vx1 <= vx0 || vy1 <= vy0) return [];
  // The visible region in image px, inside the crop and the image.
  const ix0 = Math.max(0, crop.x + vx0 / sx);
  const iy0 = Math.max(0, crop.y + vy0 / sy);
  const ix1 = Math.min(img.w, crop.x + vx1 / sx);
  const iy1 = Math.min(img.h, crop.y + vy1 / sy);
  if (ix1 <= ix0 || iy1 <= iy0) return [];
  const cols = Math.ceil(img.w / tile);
  const rows = Math.ceil(img.h / tile);
  const c0 = Math.max(0, Math.floor(ix0 / tile) - margin);
  const r0 = Math.max(0, Math.floor(iy0 / tile) - margin);
  const c1 = Math.min(cols - 1, Math.ceil(ix1 / tile) - 1 + margin);
  const r1 = Math.min(rows - 1, Math.ceil(iy1 / tile) - 1 + margin);
  const cx0 = Math.max(0, crop.x);
  const cy0 = Math.max(0, crop.y);
  const cx1 = Math.min(img.w, crop.x + crop.width);
  const cy1 = Math.min(img.h, crop.y + crop.height);
  const out: TileDraw[] = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const t = tileAt(img, c, r, tile);
      const px0 = Math.max(t.x, cx0);
      const py0 = Math.max(t.y, cy0);
      const px1 = Math.min(t.x + t.w, cx1);
      const py1 = Math.min(t.y + t.h, cy1);
      if (px1 <= px0 || py1 <= py0) continue;
      out.push({
        tile: t,
        src: { x: px0 - t.bx, y: py0 - t.by, width: px1 - px0, height: py1 - py0 },
        dst: {
          x: (px0 - crop.x) * sx,
          y: (py0 - crop.y) * sy,
          width: (px1 - crop.x) * sx - (px0 - crop.x) * sx,
          height: (py1 - crop.y) * sy - (py0 - crop.y) * sy,
        },
      });
    }
  }
  return out;
}

/**
 * The tiles to close: not drawn or wanted by any mounted consumer (`kept`) and not wanted for
 * `idleMs` (`seen` = last wanted, ms). A view sitting still never loses its tiles.
 */
export function idleTiles(
  keys: Iterable<string>,
  kept: ReadonlySet<string>,
  seen: ReadonlyMap<string, number>,
  now: number,
  idleMs: number,
): string[] {
  const out: string[] = [];
  for (const k of keys) if (!kept.has(k) && now - (seen.get(k) ?? -Infinity) >= idleMs) out.push(k);
  return out;
}
