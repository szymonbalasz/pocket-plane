// Image levels, DOM side: a big image draws as itself until the level the zoom needs is made
// (createImageBitmap from the file's bytes), then from that level; releasing frees the copies.
// Server render (one pass per call) with stubbed fetch / createImageBitmap.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { THE_IMAGE } from "./image-levels";
import {
  type DrawnLevel,
  releaseImageLevels,
  useCappedImage,
  useImageLevel,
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
  // No options = the full-size copy (all images here are 8192 wide).
  g.createImageBitmap = async (_src: unknown, o?: ImageBitmapOptions) => {
    const b = new FakeBitmap(o?.resizeWidth ?? 8192, o?.resizeHeight ?? 8192);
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
  test("zoomed out: the image until the 1024 level is made, then the level; zoomed in: a full-size copy", async () => {
    const url = "/api/assets/level-a/display";
    const big = img(8192, 8192);
    const first = levelOf(url, big, 0.1);
    expect(first?.source).toBe(big);
    expect(first?.level).toBe(THE_IMAGE);
    await settle();
    await settle();
    const after = levelOf(url, big, 0.1);
    expect(after?.level).toBe(3);
    expect(after?.size).toEqual({ w: 1024, h: 1024 });
    expect(after?.full).toEqual({ w: 8192, h: 8192 });
    expect(made.at(-1)).toMatchObject({ width: 1024, height: 1024 });
    // Zoomed in past half resolution: the 1024 copy (blurry, never a main-thread decode of the
    // image) until the full-size copy is made off the main thread.
    const n = made.length;
    expect(levelOf(url, big, 0.9)?.level).toBe(3);
    await settle();
    await settle();
    expect(made.length).toBe(n + 1);
    const zoomed = levelOf(url, big, 0.9);
    expect(zoomed?.level).toBe(0);
    expect(zoomed?.size).toEqual({ w: 8192, h: 8192 });
    releaseImageLevels(url);
    expect(made.slice(-2).every((b) => b.closed)).toBe(true);
  });

  test("small images draw as they are, no copies", () => {
    const n = made.length;
    const small = img(1400, 980);
    expect(levelOf("/api/assets/level-b/display", small, 0.1)?.source).toBe(small);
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
