import { describe, expect, test } from "bun:test";
import { assetPath } from "@shared/assets-pipeline/schemas";
import { EVICT_AFTER_MS, ImageCache, type LoadableImage, type Timers } from "./image-cache";

class FakeImage implements LoadableImage {
  static made: FakeImage[] = [];
  src = "";
  onload: (() => unknown) | null = null;
  onerror: (() => unknown) | null = null;
  constructor() {
    FakeImage.made.push(this);
  }
  load() {
    this.onload?.();
  }
  fail() {
    this.onerror?.();
  }
}

const fresh = () => {
  FakeImage.made = [];
  return new ImageCache(() => new FakeImage());
};

describe("asset image loader (FR-ASSET-16)", () => {
  test("FR-ASSET-16 assetUrl builds /api/assets/:id/:file", () => {
    expect(assetPath("AbC_-012345678901234567", "thumb")).toBe(
      "/api/assets/AbC_-012345678901234567/thumb",
    );
  });

  test("FR-ASSET-16 one load per URL shared by all consumers; loading → ready", () => {
    const c = fresh();
    const url = assetPath("A".repeat(22), "display");
    let calls = 0;
    c.subscribe(url, () => calls++);
    const a = c.get(url);
    const b = c.get(url);
    expect(a).toBe(b);
    expect(FakeImage.made).toHaveLength(1);
    expect(FakeImage.made[0]?.src).toBe(url);
    expect(a.state).toBe("loading");
    FakeImage.made[0]?.load();
    expect(c.get(url).state).toBe("ready");
    expect(calls).toBe(1);
    expect(c.get(assetPath("A".repeat(22), "thumb"))).not.toBe(a);
  });

  test("FR-ASSET-16 error retries once after a reconnect snapshot, then is final", () => {
    const c = fresh();
    const url = assetPath("B".repeat(22), "thumb");
    c.get(url);
    FakeImage.made[0]?.fail();
    expect(c.get(url).state).toBe("error");
    expect(FakeImage.made).toHaveLength(1); // no retry by itself

    c.retryErrors();
    expect(c.get(url).state).toBe("loading");
    expect(FakeImage.made).toHaveLength(2);
    c.retryErrors(); // a second consumer reacting to the same snapshot: no extra load
    expect(FakeImage.made).toHaveLength(2);
    FakeImage.made[0]?.load(); // stale element: ignored
    expect(c.get(url).state).toBe("loading");
    FakeImage.made[1]?.fail();
    expect(c.get(url).state).toBe("error");

    c.retryErrors();
    expect(FakeImage.made).toHaveLength(2);
    expect(c.get(url).state).toBe("error");
  });

  test("FR-ASSET-16 a later record change re-arms a failed load (retry); other states untouched", () => {
    const c = fresh();
    const url = assetPath("D".repeat(22), "display");
    expect(c.retry(url)).toBe(false); // unknown URL
    c.get(url);
    expect(c.retry(url)).toBe(false); // loading
    FakeImage.made[0]?.fail();
    expect(c.retry(url)).toBe(true);
    expect(c.get(url).state).toBe("loading");
    expect(FakeImage.made).toHaveLength(2);
    FakeImage.made[1]?.load();
    expect(c.get(url).state).toBe("ready");
    expect(c.retry(url)).toBe(false); // ready
    expect(FakeImage.made).toHaveLength(2);
  });

  test("FR-ASSET-16 a retry can succeed", () => {
    const c = fresh();
    const url = assetPath("C".repeat(22), "display");
    c.get(url);
    FakeImage.made[0]?.fail();
    c.retryErrors();
    FakeImage.made[1]?.load();
    expect(c.get(url).state).toBe("ready");
    expect(c.get(url).image).toBe(FakeImage.made[1] as FakeImage);
  });
});

/** Manual timers: `tick(ms)` runs what is due. */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const due = new Map<number, { at: number; fn: () => void }>();
  const timers: Timers = {
    set: (fn, ms) => {
      due.set(++seq, { at: now + ms, fn });
      return seq;
    },
    clear: (h) => {
      due.delete(h as number);
    },
  };
  const tick = (ms: number) => {
    now += ms;
    for (const [k, t] of [...due]) {
      if (t.at > now) continue;
      due.delete(k);
      t.fn();
    }
  };
  return { timers, tick, pending: () => due.size };
}

describe("idle eviction of big images (FR-ASSET-16 loader)", () => {
  const BIG = 64 * 2 ** 20;
  const setup = (bytes = BIG) => {
    FakeImage.made = [];
    const t = fakeTimers();
    const evicted: string[] = [];
    const c = new ImageCache(() => new FakeImage(), {
      sizeOf: () => bytes,
      onEvict: (url) => evicted.push(url),
      timers: t.timers,
    });
    return { c, t, evicted };
  };
  const url = assetPath("E".repeat(22), "display");

  test("a big ready entry with no subscriber for the idle time is dropped; next use reloads", () => {
    const { c, t, evicted } = setup();
    const off = c.subscribe(url, () => {});
    c.get(url);
    FakeImage.made[0]?.load();
    off();
    t.tick(EVICT_AFTER_MS - 1);
    expect(c.peek(url)?.state).toBe("ready");
    t.tick(1);
    expect(evicted).toEqual([url]);
    expect(c.peek(url)).toBeUndefined();
    expect(FakeImage.made[0]?.onload).toBeNull(); // released: a late event can't touch the cache
    expect(c.get(url).state).toBe("loading");
    expect(FakeImage.made).toHaveLength(2); // one new load
  });

  test("a subscriber back within the idle time (variant switch and back) keeps it", () => {
    const { c, t, evicted } = setup();
    const off = c.subscribe(url, () => {});
    c.get(url);
    FakeImage.made[0]?.load();
    off();
    t.tick(EVICT_AFTER_MS / 2);
    const off2 = c.subscribe(url, () => {});
    expect(t.pending()).toBe(0);
    t.tick(EVICT_AFTER_MS * 2);
    expect(evicted).toEqual([]);
    expect(c.get(url).image).toBe(FakeImage.made[0] as FakeImage);
    off2();
    t.tick(EVICT_AFTER_MS);
    expect(evicted).toEqual([url]);
  });

  test("small images, loading and error entries are never evicted; loaded unwatched → idle", () => {
    const small = setup(1024);
    small.c.subscribe(url, () => {})();
    small.c.get(url);
    FakeImage.made[0]?.load();
    small.t.tick(EVICT_AFTER_MS * 3);
    expect(small.evicted).toEqual([]);

    const { c, t, evicted } = setup();
    const off = c.subscribe(url, () => {});
    c.get(url);
    off(); // still loading: nothing scheduled
    expect(t.pending()).toBe(0);
    FakeImage.made[0]?.load(); // ready with nobody watching: idle from now
    t.tick(EVICT_AFTER_MS);
    expect(evicted).toEqual([url]);

    const errUrl = assetPath("F".repeat(22), "display");
    const off3 = c.subscribe(errUrl, () => {});
    c.get(errUrl);
    FakeImage.made.at(-1)?.fail();
    off3();
    t.tick(EVICT_AFTER_MS * 2);
    expect(c.peek(errUrl)?.state).toBe("error"); // the retry state is kept
  });

  test("without sizeOf nothing is evicted (the default)", () => {
    FakeImage.made = [];
    const c = new ImageCache(() => new FakeImage());
    c.subscribe(url, () => {})();
    c.get(url);
    FakeImage.made[0]?.load();
    expect(c.peek(url)?.state).toBe("ready");
  });
});
