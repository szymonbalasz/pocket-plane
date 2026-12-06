// Image loader core (FR-ASSET-16): one load per URL shared by every consumer; `error` loads
// retry once after the next reconnect snapshot. Big maps / props: a `ready` entry whose decoded
// size is at least `evictMinBytes` and that has had no subscriber for `evictAfterMs` is dropped
// (`onEvict` frees it); its next use loads it again. DOM-free so it runs under `bun test`.

export type ImageState = "loading" | "ready" | "error";

/** The subset of HTMLImageElement the cache uses. */
export interface LoadableImage {
  src: string;
  onload: ((this: never, ev: never) => unknown) | null;
  onerror: ((this: never, ev: never) => unknown) | null;
}

export interface CacheEntry<I extends LoadableImage> {
  url: string;
  state: ImageState;
  image: I;
  /** Retries after a reconnect so far (max 1). */
  retries: number;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface EvictOptions<I> {
  /** Decoded bytes of a ready image; without it nothing is evicted. */
  sizeOf?: (image: I) => number;
  /** Only entries this big are evicted (default 16 MiB: a 2048² image). */
  evictMinBytes?: number;
  /** Idle time with no subscriber before eviction (default 45 s). */
  evictAfterMs?: number;
  onEvict?: (url: string, image: I) => void;
  timers?: Timers;
}

export const EVICT_MIN_BYTES = 16 * 2 ** 20;
export const EVICT_AFTER_MS = 45_000;

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class ImageCache<I extends LoadableImage> {
  private entries = new Map<string, CacheEntry<I>>();
  private listeners = new Map<string, Set<() => void>>();
  private idle = new Map<string, unknown>();
  private readonly timers: Timers;

  constructor(
    private readonly create: () => I,
    private readonly evict: EvictOptions<I> = {},
  ) {
    this.timers = evict.timers ?? realTimers;
  }

  /** The entry for `url`, starting its load on first use. */
  get(url: string): CacheEntry<I> {
    let e = this.entries.get(url);
    if (!e) {
      e = { url, state: "loading", image: this.create(), retries: 0 };
      this.entries.set(url, e);
      this.start(e);
    }
    return e;
  }

  peek(url: string): CacheEntry<I> | undefined {
    return this.entries.get(url);
  }

  subscribe(url: string, fn: () => void): () => void {
    let set = this.listeners.get(url);
    if (!set) {
      set = new Set();
      this.listeners.set(url, set);
    }
    set.add(fn);
    this.cancelIdle(url);
    return () => {
      set.delete(fn);
      if (set.size === 0) this.scheduleIdle(url);
    };
  }

  private cancelIdle(url: string): void {
    const h = this.idle.get(url);
    if (h === undefined) return;
    this.timers.clear(h);
    this.idle.delete(url);
  }

  private scheduleIdle(url: string): void {
    if (!this.evict.sizeOf || this.entries.get(url)?.state !== "ready") return;
    this.cancelIdle(url);
    this.idle.set(
      url,
      this.timers.set(() => {
        this.idle.delete(url);
        this.evictIfIdle(url);
      }, this.evict.evictAfterMs ?? EVICT_AFTER_MS),
    );
  }

  private evictIfIdle(url: string): void {
    const e = this.entries.get(url);
    const sizeOf = this.evict.sizeOf;
    if (e?.state !== "ready" || !sizeOf) return;
    if ((this.listeners.get(url)?.size ?? 0) > 0) return;
    if (sizeOf(e.image) < (this.evict.evictMinBytes ?? EVICT_MIN_BYTES)) return;
    this.entries.delete(url);
    this.listeners.delete(url);
    e.image.onload = null;
    e.image.onerror = null;
    this.evict.onEvict?.(url, e.image);
  }

  /** After a reconnect snapshot: every `error` entry not yet retried loads once more. */
  retryErrors(): void {
    for (const e of this.entries.values()) {
      if (e.state !== "error" || e.retries >= 1) continue;
      e.retries += 1;
      // A fresh element: some browsers don't refire for the same element and src.
      e.image = this.create();
      this.set(e, "loading");
      this.start(e);
    }
  }

  /**
   * A later record change carries this asset again (e.g. a scene switch or a token update):
   * re-arm a failed load. Only `error` entries reload; returns true if a load started.
   */
  retry(url: string): boolean {
    const e = this.entries.get(url);
    if (e?.state !== "error") return false;
    e.image = this.create();
    this.set(e, "loading");
    this.start(e);
    return true;
  }

  private start(e: CacheEntry<I>): void {
    const img = e.image;
    img.onload = () => {
      if (e.image === img) this.set(e, "ready");
    };
    img.onerror = () => {
      if (e.image === img) this.set(e, "error");
    };
    img.src = e.url;
  }

  private set(e: CacheEntry<I>, state: ImageState): void {
    e.state = state;
    const subs = this.listeners.get(e.url);
    for (const fn of subs ?? []) fn();
    // Loaded with nobody watching (its consumer left meanwhile): idle from now.
    if (state === "ready" && (subs?.size ?? 0) === 0) this.scheduleIdle(e.url);
  }
}
