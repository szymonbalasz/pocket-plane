// Image levels, the DOM side (`image-levels.ts` picks): copies of a large loaded image, made
// lazily, one per level, with `createImageBitmap` from the file's bytes (decoded and scaled off the
// main thread; HTTP cache makes the refetch cheap): halved ones, and level 0 at full size, so the
// browser never decodes the big image on the main thread mid-zoom. Fallback for the halved ones: a
// canvas drawn from the image. The full-size copy is closed once nobody has drawn it for
// `FULL_IDLE_MS`; all are kept per URL until the image cache drops the image (`releaseImageLevels`).
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  cappedLevel,
  drawLevel,
  type LevelSize,
  levelSizes,
  THE_IMAGE,
  wantedLevel,
} from "./image-levels";

/** The full-size copy (the biggest) is closed when no consumer has drawn it for this long. */
export const FULL_IDLE_MS = 10_000;

type LevelSource = ImageBitmap | HTMLCanvasElement;

interface LevelSet {
  image: HTMLImageElement;
  sizes: LevelSize[];
  /** Index 0 = the full-size copy. */
  made: (LevelSource | undefined)[];
  /** The level each mounted consumer drew at its last commit. */
  drawing: Map<object, number>;
  /** When a consumer last drew level 0 (performance.now ms). */
  lastFull: number;
  fullTimer: ReturnType<typeof setTimeout> | null;
  building: Set<number>;
  failed: Set<number>;
  bytes: Promise<Blob | null> | null;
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
    drawing: new Map(),
    lastFull: 0,
    fullTimer: null,
    building: new Set(),
    failed: new Set(),
    bytes: null,
    listeners: new Set(),
    version: 0,
    released: false,
  };
  sets.set(url, s);
  return s;
}

function release(s: LevelSet): void {
  s.released = true;
  if (s.fullTimer) clearTimeout(s.fullTimer);
  for (const m of s.made) if (m && "close" in m) m.close();
  for (const m of s.made) if (m && !("close" in m)) m.width = 0;
  s.made = [];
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

async function makeLevel(url: string, s: LevelSet, i: number): Promise<LevelSource | null> {
  const size = s.sizes[i] as LevelSize;
  if (canBitmap()) {
    s.bytes ??= fetch(url, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.blob() : null))
      .catch(() => null);
    const blob = await s.bytes;
    const opts: ImageBitmapOptions = {
      resizeWidth: size.w,
      resizeHeight: size.h,
      resizeQuality: "high",
    };
    // Full size: from the bytes only (a copy of the image element would decode it here).
    if (i === 0) return blob ? createImageBitmap(blob) : null;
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
  return i === 0 ? null : canvasLevel(s.image, size);
}

function build(url: string, s: LevelSet, i: number): void {
  if (i < 0 || s.made[i] || s.building.has(i) || s.failed.has(i) || s.released) return;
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

const now = () => (typeof performance === "undefined" ? 0 : performance.now());

/** Close the full-size copy once no consumer has drawn it for FULL_IDLE_MS. */
function watchFull(s: LevelSet): void {
  if (s.fullTimer || !s.made[0] || s.released) return;
  s.fullTimer = setTimeout(() => {
    s.fullTimer = null;
    const full = s.made[0];
    if (!full || s.released) return;
    const drawn = [...s.drawing.values()].includes(0);
    if (drawn || now() - s.lastFull < FULL_IDLE_MS) return watchFull(s);
    s.made[0] = undefined;
    if ("close" in full) full.close();
    s.version++;
    for (const fn of s.listeners) fn();
  }, FULL_IDLE_MS);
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
  /** What to draw: a level copy, or the image itself (`level` = THE_IMAGE). */
  source: CanvasImageSource;
  /** Its size in px (crops scale from the image's size to this). */
  size: LevelSize;
  /** The image's own size (level 0's). */
  full: LevelSize;
  level: number;
}

/**
 * The level of `image` (loaded from `url`) to draw for `need` = screen css px per image px (drawn
 * map px × camera scale ÷ image px; devicePixelRatio is applied here). Builds the wanted level in
 * the background and draws the best ready one meanwhile (never blurrier than wanted).
 */
export function useImageLevel(
  url: string | null,
  image: HTMLImageElement | null,
  need: number,
): DrawnLevel | null {
  const s = useLevelSet(url, image);
  const current = useRef<{ url: string | null; level: number | null }>({ url, level: null });
  if (current.current.url !== url) current.current = { url, level: null };
  const [me] = useState(() => ({}));
  let out: DrawnLevel | null = null;
  if (image) {
    const full = { w: image.naturalWidth || image.width, h: image.naturalHeight || image.height };
    out = { source: image, size: full, full, level: THE_IMAGE };
    if (s && s.sizes.length > 1) {
      const wanted = wantedLevel(s.sizes, need * dpr(), current.current.level);
      current.current.level = wanted;
      build(url as string, s, wanted);
      const at = drawLevel(wanted, (i) => s.made[i] !== undefined, s.sizes.length);
      const made = at === THE_IMAGE ? undefined : s.made[at];
      if (made) out = { source: made, size: s.sizes[at] as LevelSize, full, level: at };
    }
  }
  const drawn = out?.level ?? THE_IMAGE;
  // Commit phase: what this consumer really draws (a closed bitmap must never be drawn).
  useLayoutEffect(() => {
    if (!s) return;
    s.drawing.set(me, drawn);
    if (drawn === 0) s.lastFull = now();
    else watchFull(s);
    return () => {
      s.drawing.delete(me);
      watchFull(s);
    };
  }, [s, me, drawn]);
  return out;
}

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
