// Image levels, the DOM side (`image-levels.ts` picks): halved copies of a large loaded image,
// made lazily, one per level, with `createImageBitmap` from the file's bytes (decoded and scaled
// off the main thread; HTTP cache makes the refetch cheap). Fallback: a canvas drawn from the
// image. Kept per URL until the image cache drops the image (`releaseImageLevels`).
// Zoomed in past the halved copies, full resolution comes from 2048 px tiles (`useImageTiles`):
// cut off the main thread (one decode per batch, then a crop per tile), only the visible ones
// drawn, each closed once nobody has drawn or wanted it for TILE_IDLE_MS. The image element itself
// then never draws, so the browser never decodes it mid-zoom and never has to keep two 8192 px
// images in its GPU budget.
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  cappedLevel,
  drawLevel,
  idleTiles,
  type LevelSize,
  levelSizes,
  type TileRect,
  wantedLevel,
} from "./image-levels";

/** A tile nobody drew or wanted for this long is closed (GPU / memory budget). */
export const TILE_IDLE_MS = 10_000;
const TILE_SWEEP_MS = 2_500;

type LevelSource = ImageBitmap | HTMLCanvasElement;

interface LevelSet {
  image: HTMLImageElement;
  sizes: LevelSize[];
  /** Index 0 unused (the image itself). */
  made: (LevelSource | undefined)[];
  building: Set<number>;
  failed: Set<number>;
  bytes: Promise<Blob | null> | null;
  /** Full-resolution tiles by key, cut in batches. */
  tiles: Map<string, ImageBitmap>;
  /** When each tile key was last wanted (performance.now ms). */
  tileSeen: Map<string, number>;
  /** The tile keys each mounted consumer drew or wanted at its last commit (never closed). */
  tileDrawn: Map<object, Set<string>>;
  tileJob: boolean;
  /** Tiles can't be made here (no createImageBitmap / decode failed): the image draws instead. */
  tileFailed: boolean;
  tileTimer: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
  /** Bumped on every level made: the snapshot `useSyncExternalStore` compares. */
  version: number;
  released: boolean;
}

const sets = new Map<string, LevelSet>();

function setFor(url: string, image: HTMLImageElement): LevelSet {
  const had = sets.get(url);
  if (had && had.image === image) return had;
  if (had) release(had);
  const s: LevelSet = {
    image,
    sizes: levelSizes(image.naturalWidth || image.width, image.naturalHeight || image.height),
    made: [],
    building: new Set(),
    failed: new Set(),
    bytes: null,
    tiles: new Map(),
    tileSeen: new Map(),
    tileDrawn: new Map(),
    tileJob: false,
    tileFailed: false,
    tileTimer: null,
    listeners: new Set(),
    version: 0,
    released: false,
  };
  sets.set(url, s);
  return s;
}

function release(s: LevelSet): void {
  s.released = true;
  for (const m of s.made) if (m && "close" in m) m.close();
  for (const m of s.made) if (m && !("close" in m)) m.width = 0;
  s.made = [];
  if (s.tileTimer) clearTimeout(s.tileTimer);
  for (const t of s.tiles.values()) t.close();
  s.tiles.clear();
}

/** The image cache dropped `url` (idle eviction): free its levels. */
export function releaseImageLevels(url: string): void {
  const s = sets.get(url);
  if (!s) return;
  sets.delete(url);
  release(s);
  for (const fn of s.listeners) fn();
}

const canBitmap = () => typeof createImageBitmap === "function";

function canvasLevel(src: CanvasImageSource, size: LevelSize): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = size.w;
  c.height = size.h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, size.w, size.h);
  return c;
}

function bytes(url: string, s: LevelSet): Promise<Blob | null> {
  s.bytes ??= fetch(url, { credentials: "same-origin" })
    .then((r) => (r.ok ? r.blob() : null))
    .catch(() => null);
  return s.bytes;
}

async function makeLevel(url: string, s: LevelSet, i: number): Promise<LevelSource | null> {
  const size = s.sizes[i] as LevelSize;
  if (canBitmap()) {
    const blob = await bytes(url, s);
    const opts: ImageBitmapOptions = {
      resizeWidth: size.w,
      resizeHeight: size.h,
      resizeQuality: "high",
    };
    try {
      const bmp = await createImageBitmap(blob ?? s.image, opts);
      if (bmp.width === size.w && bmp.height === size.h) return bmp;
      // Resize options ignored (older engines): scale it on a canvas.
      const c = canvasLevel(bmp, size);
      bmp.close();
      return c;
    } catch {
      // Fall through to the canvas copy.
    }
  }
  return canvasLevel(s.image, size);
}

function build(url: string, s: LevelSet, i: number): void {
  if (i <= 0 || s.made[i] || s.building.has(i) || s.failed.has(i) || s.released) return;
  s.building.add(i);
  void makeLevel(url, s, i).then(
    (out) => done(s, i, out),
    () => done(s, i, null),
  );
}

function done(s: LevelSet, i: number, out: LevelSource | null): void {
  s.building.delete(i);
  if (s.released) {
    if (out && "close" in out) out.close();
    return;
  }
  if (out) s.made[i] = out;
  else s.failed.add(i);
  s.version++;
  for (const fn of s.listeners) fn();
}

function notify(s: LevelSet): void {
  s.version++;
  for (const fn of s.listeners) fn();
}

/** One batch: decode the file once (off the main thread), crop each missing tile, close the full. */
async function cutTiles(url: string, s: LevelSet, want: readonly TileRect[]): Promise<void> {
  s.tileJob = true;
  try {
    const blob = await bytes(url, s);
    if (!blob) throw new Error("no bytes");
    const full = await createImageBitmap(blob);
    try {
      for (const t of want) {
        if (s.released) break;
        if (s.tiles.has(t.key)) continue;
        s.tiles.set(t.key, await createImageBitmap(full, t.bx, t.by, t.bw, t.bh));
        // Yield between crops: never one long main-thread task.
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      full.close();
    }
  } catch {
    s.tileFailed = true;
  }
  s.tileJob = false;
  if (s.released) {
    for (const t of s.tiles.values()) t.close();
    s.tiles.clear();
    return;
  }
  sweepLater(s);
  notify(s);
}

const now = () => (typeof performance === "undefined" ? 0 : performance.now());

/** Close tiles no consumer drew or wanted at its last commit, once idle for TILE_IDLE_MS. */
function sweepLater(s: LevelSet): void {
  if (s.tileTimer || s.tiles.size === 0 || s.released) return;
  s.tileTimer = setTimeout(() => {
    s.tileTimer = null;
    if (s.released) return;
    const drawn = new Set<string>();
    for (const keys of s.tileDrawn.values()) for (const k of keys) drawn.add(k);
    const close = idleTiles(s.tiles.keys(), drawn, s.tileSeen, now(), TILE_IDLE_MS);
    for (const k of close) {
      s.tiles.get(k)?.close();
      s.tiles.delete(k);
    }
    if (close.length > 0) notify(s);
    sweepLater(s);
  }, TILE_SWEEP_MS);
}

function useLevelSet(url: string | null, image: HTMLImageElement | null): LevelSet | null {
  const s = url && image ? setFor(url, image) : null;
  const subscribe = useCallback(
    (fn: () => void) => {
      if (!s) return () => {};
      s.listeners.add(fn);
      return () => {
        s.listeners.delete(fn);
      };
    },
    [s],
  );
  const snap = useCallback(() => (s ? `${s.version}:${s.released}` : ""), [s]);
  useSyncExternalStore(subscribe, snap, snap);
  return s && !s.released ? s : null;
}

const dpr = () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);

export interface DrawnLevel {
  /** What to draw: a level copy, or the image itself; in tiled mode the underlay under the tiles. */
  source: CanvasImageSource;
  /** Its size in px (crops scale from the image's size to this). */
  size: LevelSize;
  /** The image's own size (level 0). */
  full: LevelSize;
  /** The level `source` is (0 = the image itself). */
  level: number;
  /**
   * Zoomed in past the halved copies: full resolution from tiles (`useImageTiles`); `source` is a
   * small copy drawn under them while they are cut (the image itself only before any copy exists).
   */
  tiled: boolean;
  /**
   * A big image with no copy made yet, one on its way: `source` is the image itself, which a
   * canvas would decode on the main thread (up to a second). Callers draw a placeholder instead.
   */
  pending?: boolean;
}

/**
 * The level of `image` (loaded from `url`) to draw for `need` = screen css px per image px (drawn
 * map px × camera scale ÷ image px; devicePixelRatio is applied here). Builds the wanted level in
 * the background and draws the best ready one meanwhile (never blurrier than wanted). Past the
 * halved copies (full resolution wanted) a big image is `tiled`.
 */
export function useImageLevel(
  url: string | null,
  image: HTMLImageElement | null,
  need: number,
): DrawnLevel | null {
  const s = useLevelSet(url, image);
  const current = useRef<{ url: string | null; level: number | null }>({ url, level: null });
  if (current.current.url !== url) current.current = { url, level: null };
  if (!image) return null;
  const full = { w: image.naturalWidth || image.width, h: image.naturalHeight || image.height };
  const plain = { source: image, size: full, full, level: 0, tiled: false };
  if (!s || s.sizes.length <= 1) return plain;
  const last = s.sizes.length - 1;
  // A copy is coming (copies can be made here and the smallest hasn't failed).
  const coming = canBitmap() && !s.failed.has(last);
  const wanted = wantedLevel(s.sizes, need * dpr(), current.current.level);
  current.current.level = wanted;
  if (wanted === 0 && canBitmap() && !s.tileFailed) {
    // Tiled: the underlay is the sharpest ready copy; the smallest is made for it if none is.
    build(url as string, s, last);
    for (let i = 1; i <= last; i++) {
      const m = s.made[i];
      if (m) return { source: m, size: s.sizes[i] as LevelSize, full, level: i, tiled: true };
    }
    return { ...plain, tiled: true, pending: coming };
  }
  build(url as string, s, wanted);
  const at = drawLevel(wanted, (i) => s.made[i] !== undefined, s.sizes.length);
  const made = s.made[at];
  if (made) return { source: made, size: s.sizes[at] as LevelSize, full, level: at, tiled: false };
  // Nothing made: make the smallest too (fastest), so the placeholder is up briefly.
  if (wanted !== last) build(url as string, s, last);
  return { ...plain, pending: coming && (s.building.size > 0 || s.made.some(Boolean)) };
}

/**
 * Tiles of `image` for a tiled draw: `want` (visible first, then a margin) are cut in batches off
 * the main thread; `draw` are the keys this consumer draws (recorded at commit; never closed while
 * drawn). Returns the tiles by key (a closed one has width 0: skip it).
 */
export function useImageTiles(
  url: string | null,
  image: HTMLImageElement | null,
  want: readonly TileRect[],
  draw: readonly string[],
): ReadonlyMap<string, ImageBitmap> {
  const s = useLevelSet(url, image);
  const [me] = useState(() => ({}));
  if (s && want.length > 0) {
    const t = now();
    for (const tile of want) s.tileSeen.set(tile.key, t);
    if (!s.tileJob && !s.tileFailed && want.some((tile) => !s.tiles.has(tile.key))) {
      void cutTiles(url as string, s, want);
    }
  }
  // Drawn and wanted keys are both kept while mounted (a sweep never forces a re-cut of a view).
  const drawKey = [...new Set([...draw, ...want.map((t) => t.key)])].join(";");
  useLayoutEffect(() => {
    if (!s) return;
    s.tileDrawn.set(me, new Set(drawKey ? drawKey.split(";") : []));
    sweepLater(s);
    return () => {
      s.tileDrawn.delete(me);
    };
  }, [s, me, drawKey]);
  return s?.tiles ?? EMPTY;
}

const EMPTY: ReadonlyMap<string, ImageBitmap> = new Map();

/**
 * A copy of `image` no larger than `maxEdge` on its long side (the image itself if it fits), or
 * null while it is being made.
 */
export function useCappedImage(
  url: string | null,
  image: HTMLImageElement | null,
  maxEdge: number,
): HTMLImageElement | LevelSource | null {
  const s = useLevelSet(url, image);
  if (!image) return null;
  if (
    !s ||
    Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height) <= maxEdge
  )
    return image;
  const i = cappedLevel(s.sizes, maxEdge);
  if (i === 0) return image;
  build(url as string, s, i);
  if (s.failed.has(i)) return image;
  return s.made[i] ?? null;
}
