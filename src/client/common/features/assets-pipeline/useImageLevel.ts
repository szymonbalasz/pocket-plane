// Image levels, the DOM side (`image-levels.ts` picks): halved copies of a large loaded image,
// made lazily, one per level, with `createImageBitmap` from the file's bytes (decoded and scaled
// off the main thread; HTTP cache makes the refetch cheap). Fallback: a canvas drawn from the
// image. Kept per URL until the image cache drops the image (`releaseImageLevels`).
import { useCallback, useRef, useSyncExternalStore } from "react";
import { cappedLevel, drawLevel, type LevelSize, levelSizes, wantedLevel } from "./image-levels";

type LevelSource = ImageBitmap | HTMLCanvasElement;

interface LevelSet {
  image: HTMLImageElement;
  sizes: LevelSize[];
  /** Index 0 unused (the image itself). */
  made: (LevelSource | undefined)[];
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
  /** What to draw: a level copy, or the image itself. */
  source: CanvasImageSource;
  /** Its size in px (crops scale from the image's size to this). */
  size: LevelSize;
  /** The image's own size (level 0). */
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
  if (!image) return null;
  const full = { w: image.naturalWidth || image.width, h: image.naturalHeight || image.height };
  if (!s || s.sizes.length <= 1) return { source: image, size: full, full, level: 0 };
  const wanted = wantedLevel(s.sizes, need * dpr(), current.current.level);
  current.current.level = wanted;
  build(url as string, s, wanted);
  const at = drawLevel(wanted, (i) => s.made[i] !== undefined);
  const made = s.made[at];
  return made
    ? { source: made, size: s.sizes[at] as LevelSize, full, level: at }
    : { source: image, size: full, full, level: 0 };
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
