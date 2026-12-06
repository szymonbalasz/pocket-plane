import { describe, expect, test } from "bun:test";
import {
  cappedLevel,
  drawLevel,
  LEVEL_HYSTERESIS,
  levelSizes,
  scaleCrop,
  THE_IMAGE,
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

  test("while the wanted level is made: the closest ready copy, sharper first; the image only when none", () => {
    const ready = (set: number[]) => (i: number) => set.includes(i);
    expect(drawLevel(3, ready([3]), 4)).toBe(3);
    expect(drawLevel(3, ready([1, 2]), 4)).toBe(2);
    expect(drawLevel(1, ready([0, 2, 3]), 4)).toBe(0);
    // Nothing as sharp ready: a smaller copy (brief blur) rather than decoding the image again.
    expect(drawLevel(1, ready([2, 3]), 4)).toBe(2);
    expect(drawLevel(0, ready([1, 2, 3]), 4)).toBe(1);
    expect(drawLevel(0, ready([0, 1]), 4)).toBe(0);
    expect(drawLevel(3, ready([]), 4)).toBe(THE_IMAGE);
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
