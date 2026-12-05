// Prop tools shared math (PROPX §13 unit): the covering footprint (FR-PROPX-02) with a grid
// offset and a map that isn't whole cells, and the fog stride points (FR-PROPX-05).
import { describe, expect, test } from "bun:test";
import { PROP_FOG_POINTS_MAX, propSamplePoints } from "./geometry";
import { coveringBox, propOverlapsMap } from "./props";

const grid = (f: Partial<Parameters<typeof coveringBox>[0]> = {}) => ({
  mapWidth: 1400,
  mapHeight: 980,
  gridCellSize: 70,
  gridOffsetX: 0,
  gridOffsetY: 0,
  ...f,
});

describe("FR-PROPX-02 covering footprint", () => {
  test("FR-PROPX-02 whole cells, no offset: exactly the map's cells", () => {
    expect(coveringBox(grid())).toEqual({ col: 0, row: 0, w: 20, h: 14 });
  });

  test("FR-PROPX-02 a grid offset and a map that isn't whole cells: every overlapping cell", () => {
    const m = grid({ gridCellSize: 64, gridOffsetX: 10, gridOffsetY: 20 });
    const b = coveringBox(m);
    expect(b).toEqual({ col: -1, row: -1, w: 23, h: 16 });
    expect(propOverlapsMap(m, { ...b, w: 1, h: 1 })).toBe(true);
    // One more cell on any side would not overlap the map.
    const cs = m.gridCellSize;
    const x = (c: number) => m.gridOffsetX + c * cs;
    const y = (r: number) => m.gridOffsetY + r * cs;
    expect(x(b.col) <= 0 && x(b.col) + cs > 0).toBe(true);
    expect(x(b.col + b.w - 1) < m.mapWidth && x(b.col + b.w) >= m.mapWidth).toBe(true);
    expect(y(b.row) <= 0 && y(b.row) + cs > 0).toBe(true);
    expect(y(b.row + b.h - 1) < m.mapHeight && y(b.row + b.h) >= m.mapHeight).toBe(true);
  });

  test("FR-PROPX-01 / -02 the footprint is capped at 2,048 cells a side", () => {
    expect(coveringBox(grid({ mapWidth: 8192, mapHeight: 8192, gridCellSize: 2 }))).toEqual({
      col: 0,
      row: 0,
      w: 2048,
      h: 2048,
    });
  });
});

describe("FR-PROPX-05 stride points", () => {
  test("FR-PROPX-05 ≤ 4,096 cells → every cell centre (no points)", () => {
    expect(propSamplePoints({ col: 0, row: 0, w: 64, h: 64 })).toBeUndefined();
    expect(propSamplePoints({ col: 0, row: 0, w: 20, h: 14 })).toBeUndefined();
  });

  test("FR-PROPX-05 big footprints: ≤ 4,096 points, corners and the last row and column in", () => {
    for (const [w, h] of [
      [65, 64],
      [100, 100],
      [1024, 1024],
      [2048, 2048],
      [2048, 3],
      [23, 2048],
      [1999, 1777],
    ] as const) {
      const p = { col: -3, row: 5, w, h };
      const pts = propSamplePoints(p) as [number, number][];
      expect(pts.length).toBeLessThanOrEqual(PROP_FOG_POINTS_MAX);
      expect(pts.length).toBeGreaterThan(PROP_FOG_POINTS_MAX / 4);
      const has = (c: number, r: number) => pts.some(([x, y]) => x === c + 0.5 && y === r + 0.5);
      const last = { c: p.col + w - 1, r: p.row + h - 1 };
      for (const [c, r] of [
        [p.col, p.row],
        [last.c, p.row],
        [p.col, last.r],
        [last.c, last.r],
      ] as const) {
        expect(has(c, r)).toBe(true);
      }
      // Every point is a cell centre inside the footprint.
      for (const [x, y] of pts) {
        expect(x - 0.5 >= p.col && x - 0.5 <= last.c && Number.isInteger(x - 0.5)).toBe(true);
        expect(y - 0.5 >= p.row && y - 0.5 <= last.r && Number.isInteger(y - 0.5)).toBe(true);
      }
    }
    // 2,048 × 2,048: stride 33 (32 would give 65 × 65 with the last row and column).
    expect(propSamplePoints({ col: 0, row: 0, w: 2048, h: 2048 })).toHaveLength(4096);
  });
});
