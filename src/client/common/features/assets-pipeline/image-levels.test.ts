import { describe, expect, test } from "bun:test";
import {
  cappedLevel,
  drawLevel,
  idleTiles,
  LEVEL_HYSTERESIS,
  levelSizes,
  scaleCrop,
  TILE,
  TILE_PAD,
  type TileDraw,
  tileAt,
  tilePlan,
  wantedLevel,
} from "./image-levels";

const BIG = levelSizes(8192, 8192);

describe("image levels (big maps and props)", () => {
  test("halved levels down to about 1024 on the long edge; small images get none", () => {
    expect(BIG).toEqual([
      { w: 8192, h: 8192 },
      { w: 4096, h: 4096 },
      { w: 2048, h: 2048 },
      { w: 1024, h: 1024 },
    ]);
    expect(levelSizes(8192, 5734).map((s) => s.h)).toEqual([5734, 2867, 1434, 717]);
    expect(levelSizes(1400, 980)).toEqual([{ w: 1400, h: 980 }]);
    expect(levelSizes(2048, 2048)).toHaveLength(1);
    expect(levelSizes(3000, 1000)).toEqual([
      { w: 3000, h: 1000 },
      { w: 1500, h: 500 },
    ]);
    expect(levelSizes(0, 0)).toEqual([{ w: 0, h: 0 }]);
  });

  test("the smallest level with at least the pixels the screen needs", () => {
    // Whole 8192 map on a 1920 screen: ~0.12 device px per image px → 1024.
    expect(wantedLevel(BIG, 0.12)).toBe(3);
    expect(wantedLevel(BIG, 0.125)).toBe(3);
    expect(wantedLevel(BIG, 0.13)).toBe(2);
    expect(wantedLevel(BIG, 0.3)).toBe(1);
    expect(wantedLevel(BIG, 0.5)).toBe(1);
    expect(wantedLevel(BIG, 0.51)).toBe(0);
    expect(wantedLevel(BIG, 3)).toBe(0);
    expect(wantedLevel(BIG, 0.01)).toBe(3);
    expect(wantedLevel([{ w: 900, h: 900 }], 0.1)).toBe(0);
    expect(wantedLevel(BIG, 0)).toBe(3);
    expect(wantedLevel(BIG, Number.NaN)).toBe(3);
  });

  test("hysteresis: a zoom near a boundary keeps the level drawn", () => {
    const h = LEVEL_HYSTERESIS;
    // At 2048 (fraction 0.25): a little more need than 0.25 keeps it, past the band moves up.
    expect(wantedLevel(BIG, 0.26, 2)).toBe(2);
    expect(wantedLevel(BIG, 0.25 * (1 + h) * 0.99, 2)).toBe(2);
    expect(wantedLevel(BIG, 0.25 * (1 + h) * 1.01, 2)).toBe(1);
    // Zooming out from 2048: the 1024 level (0.125) takes over only once it beats the need by h.
    expect(wantedLevel(BIG, 0.124, 2)).toBe(2);
    expect(wantedLevel(BIG, 0.125 / (1 + h) / 1.01, 2)).toBe(3);
    // The full image has no level above; the smallest none below.
    expect(wantedLevel(BIG, 5, 0)).toBe(0);
    expect(wantedLevel(BIG, 0.001, 3)).toBe(3);
    // A stale index (another image) is ignored.
    expect(wantedLevel(BIG, 0.3, 9)).toBe(1);
  });

  test("while the wanted level is made: the smallest ready one at least as large, else smaller", () => {
    const ready = (set: number[]) => (i: number) => set.includes(i);
    expect(drawLevel(3, ready([3]), 4)).toBe(3);
    expect(drawLevel(3, ready([1, 2]), 4)).toBe(2);
    expect(drawLevel(3, ready([]), 4)).toBe(0);
    // Nothing as large ready: the nearest smaller copy, never the image (a main-thread decode).
    expect(drawLevel(1, ready([2, 3]), 4)).toBe(2);
    expect(drawLevel(2, ready([3]), 4)).toBe(3);
    // Without a count only larger ones are looked at.
    expect(drawLevel(1, ready([2, 3]))).toBe(0);
  });

  test("a crop scales with the level (props crop the image to their box)", () => {
    const crop = { x: 100, y: 50, width: 8000, height: 4000 };
    expect(scaleCrop(crop, { w: 8192, h: 8192 }, { w: 2048, h: 2048 })).toEqual({
      x: 25,
      y: 12.5,
      width: 2000,
      height: 1000,
    });
    expect(scaleCrop(crop, { w: 0, h: 0 }, { w: 10, h: 10 })).toEqual(crop);
  });

  test("capped level: the largest no bigger than the cap", () => {
    expect(cappedLevel(BIG, 4096)).toBe(1);
    expect(cappedLevel(BIG, 8192)).toBe(0);
    expect(cappedLevel(BIG, 500)).toBe(3);
    expect(cappedLevel(levelSizes(3000, 1000), 4096)).toBe(0);
  });
});

describe("tiles (full resolution, visible part only)", () => {
  const IMG = { w: 8192, h: 5734 };
  const FULL = { x: 0, y: 0, width: 8192, height: 5734 };

  test("tile grid: 2048 px tiles, the last ones cut to the image, bitmaps padded by a pixel", () => {
    expect(tileAt(IMG, 0, 0)).toMatchObject({
      x: 0,
      y: 0,
      w: 2048,
      h: 2048,
      bx: 0,
      by: 0,
      bw: 2049,
      bh: 2049,
    });
    expect(tileAt(IMG, 1, 1)).toMatchObject({
      x: 2048,
      y: 2048,
      bx: 2047,
      by: 2047,
      bw: 2050,
      bh: 2050,
    });
    // Row 2 is the last: 5734 − 4096 = 1638 px high, padded only above.
    expect(tileAt(IMG, 3, 2)).toMatchObject({
      key: "3,2",
      w: 2048,
      h: 1638,
      bx: 6143,
      by: 4095,
      bw: 2049,
      bh: 1639,
    });
    expect(TILE).toBe(2048);
    expect(TILE_PAD).toBe(1);
  });

  test("the whole map: every tile, edges shared exactly (no seams), sources inside the padding", () => {
    const plan = tilePlan(IMG, FULL, 8192, 5734, null);
    expect(plan.map((p) => p.tile.key)).toEqual([
      "0,0",
      "1,0",
      "2,0",
      "3,0",
      "0,1",
      "1,1",
      "2,1",
      "3,1",
      "0,2",
      "1,2",
      "2,2",
      "3,2",
    ]);
    const a = plan[0] as TileDraw;
    const b = plan[1] as TileDraw;
    expect(a.dst.x + a.dst.width).toBe(b.dst.x);
    expect(b.src).toEqual({ x: 1, y: 0, width: 2048, height: 2048 });
    // Drawn at another size (map px ≠ image px): same shared edges.
    const scaled = tilePlan(IMG, FULL, 11200, 7840, null);
    for (let i = 0; i + 1 < 4; i++) {
      const l = scaled[i] as TileDraw;
      expect(l.dst.x + l.dst.width).toBeCloseTo((scaled[i + 1] as TileDraw).dst.x, 9);
    }
  });

  test("only the tiles under the visible part; margin grows it by whole tiles", () => {
    // Visible: map px 2100..4000 × 100..1900 at 1:1 → tiles (1,0) only.
    const view = { x: 2100, y: 100, width: 1900, height: 1800 };
    expect(tilePlan(IMG, FULL, 8192, 5734, view).map((p) => p.tile.key)).toEqual(["1,0"]);
    expect(tilePlan(IMG, FULL, 8192, 5734, view, 1).map((p) => p.tile.key)).toEqual([
      "0,0",
      "1,0",
      "2,0",
      "0,1",
      "1,1",
      "2,1",
    ]);
    // Off the box: nothing.
    expect(tilePlan(IMG, FULL, 8192, 5734, { x: 9000, y: 0, width: 100, height: 100 })).toEqual([]);
  });

  test("a prop crop: only the cropped region's tiles, destination in the prop's box", () => {
    // Cover crop of a square box from the 8192 × 5734 image: x 1229..6963.
    const crop = { x: 1229, y: 0, width: 5734, height: 5734 };
    const plan = tilePlan(IMG, crop, 700, 700, null);
    expect(plan[0]?.tile.key).toBe("0,0");
    expect(plan[0]?.src.x).toBe(1229);
    expect(plan[0]?.dst.x).toBe(0);
    const last = plan.at(-1) as TileDraw;
    expect(last.tile.key).toBe("3,2");
    expect(last.dst.x + last.dst.width).toBeCloseTo(700, 9);
    expect(last.dst.y + last.dst.height).toBeCloseTo(700, 9);
  });
});

describe("tile sweep", () => {
  test("only tiles no consumer draws or wants, once idle; a still view keeps its ring", () => {
    const seen = new Map([
      ["0,0", 0],
      ["1,0", 0],
      ["2,0", 9_000],
    ]);
    const kept = new Set(["0,0"]);
    // 30 s idle: the drawn / wanted tile stays (no re-cut loop); the others go.
    expect(idleTiles(seen.keys(), kept, seen, 30_000, 10_000)).toEqual(["1,0", "2,0"]);
    // Wanted 1 s ago: not idle yet.
    expect(idleTiles(seen.keys(), new Set(), seen, 10_000, 10_000)).toEqual(["0,0", "1,0"]);
    expect(idleTiles(["9,9"], new Set(), new Map(), 0, 10_000)).toEqual(["9,9"]);
  });
});
