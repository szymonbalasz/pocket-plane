// Image levels, DOM side: a big image draws as itself until the level the zoom needs is made
// (createImageBitmap from the file's bytes), then from that level; zoomed in past the copies it
// is tiled (2048 px tiles cut from one decode, a small copy under them); releasing frees it all.
// Server render (one pass per call) with stubbed fetch / createImageBitmap.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { tileAt } from "./image-levels";
import {
  type DrawnLevel,
  releaseImageLevels,
  useCappedImage,
  useImageLevel,
  useImageTiles,
} from "./useImageLevel";

class FakeBitmap {
  closed = false;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {
    this.closed = true;
  }
}

const made: FakeBitmap[] = [];
const g = globalThis as unknown as Record<string, unknown>;
const saved = { fetch: g.fetch, cib: g.createImageBitmap };
beforeAll(() => {
  g.fetch = async () => new Response(new Blob(["x"]));
  // (blob, {resize}) → a level; (blob) → the full decode; (bitmap, sx, sy, sw, sh) → a tile.
  g.createImageBitmap = async (_src: unknown, a?: ImageBitmapOptions | number, ...r: number[]) => {
    const b =
      typeof a === "number"
        ? new FakeBitmap(r[1] ?? 0, r[2] ?? 0)
        : new FakeBitmap(a?.resizeWidth ?? 8192, a?.resizeHeight ?? 8192);
    made.push(b);
    return b;
  };
});
afterAll(() => {
  g.fetch = saved.fetch;
  g.createImageBitmap = saved.cib;
});

const img = (w: number, h: number) =>
  ({ naturalWidth: w, naturalHeight: h, width: w, height: h }) as HTMLImageElement;
const settle = () => new Promise((r) => setTimeout(r, 0));

function levelOf(url: string, image: HTMLImageElement, need: number): DrawnLevel | null {
  let out: DrawnLevel | null = null;
  function Probe() {
    out = useImageLevel(url, image, need);
    return null;
  }
  renderToString(<Probe />);
  return out;
}

describe("image levels in the client (big maps and props)", () => {
  test("zoomed out: the image until the 1024 level is made, then the level; zoomed in: the image", async () => {
    const url = "/api/assets/level-a/display";
    const big = img(8192, 8192);
    const first = levelOf(url, big, 0.1);
    expect(first?.source).toBe(big);
    expect(first?.level).toBe(0);
    // A copy is on its way: callers show a placeholder, never decode the image on the main thread.
    expect(first?.pending).toBe(true);
    await settle();
    await settle();
    const after = levelOf(url, big, 0.1);
    expect(after?.level).toBe(3);
    expect(after?.size).toEqual({ w: 1024, h: 1024 });
    expect(after?.full).toEqual({ w: 8192, h: 8192 });
    expect(made.at(-1)).toMatchObject({ width: 1024, height: 1024 });
    // Zoomed in past half resolution: tiled, the made copy drawn under the tiles (no new copy).
    const n = made.length;
    const zin = levelOf(url, big, 0.9);
    expect(zin?.tiled).toBe(true);
    expect(zin?.level).toBe(3);
    expect(made.length).toBe(n);
    releaseImageLevels(url);
    expect(made.at(-1)?.closed).toBe(true);
  });

  test("tiles: the wanted ones cut from one full decode (closed after), then released", async () => {
    const url = "/api/assets/level-t/display";
    const big = img(8192, 8192);
    const size = { w: 8192, h: 8192 };
    const want = [tileAt(size, 1, 1), tileAt(size, 2, 1)];
    let tiles: ReadonlyMap<string, ImageBitmap> = new Map();
    function Probe() {
      tiles = useImageTiles(url, big, want, ["1,1", "2,1"]);
      return null;
    }
    const before = made.length;
    renderToString(<Probe />);
    expect(tiles.size).toBe(0);
    for (let i = 0; i < 5; i++) await settle();
    renderToString(<Probe />);
    expect([...tiles.keys()]).toEqual(["1,1", "2,1"]);
    expect(tiles.get("1,1")).toMatchObject({ width: 2050, height: 2050 });
    const cut = made.slice(before);
    expect(cut).toHaveLength(3);
    expect(cut[0]?.closed).toBe(true); // the full decode
    const kept = [...tiles.values()] as unknown as FakeBitmap[];
    releaseImageLevels(url);
    expect(kept.every((t) => t.closed)).toBe(true);
  });

  test("before any copy is made, a zoomed-in big image is tiled over the image itself", () => {
    const big = img(8192, 4096);
    const out = levelOf("/api/assets/level-u/display", big, 2);
    expect(out?.tiled).toBe(true);
    expect(out?.source).toBe(big);
    releaseImageLevels("/api/assets/level-u/display");
  });

  test("small images draw as they are, no copies", () => {
    const n = made.length;
    const small = img(1400, 980);
    const out = levelOf("/api/assets/level-b/display", small, 0.1);
    expect(out?.source).toBe(small);
    expect(out?.pending).toBeFalsy();
    expect(made.length).toBe(n);
  });

  test("capped copy (fog grey): null while made, then the 4096 level; small → the image", async () => {
    const url = "/api/assets/level-c/display";
    const big = img(8192, 4096);
    let out: unknown = "unset";
    function Probe() {
      out = useCappedImage(url, big, 4096);
      return null;
    }
    renderToString(<Probe />);
    expect(out).toBeNull();
    await settle();
    await settle();
    renderToString(<Probe />);
    expect(out).toMatchObject({ width: 4096, height: 2048 });
    releaseImageLevels(url);
    const small = img(2000, 1000);
    function Small() {
      out = useCappedImage("/api/assets/level-d/display", small, 4096);
      return null;
    }
    renderToString(<Small />);
    expect(out).toBe(small);
  });
});
