import { describe, expect, test } from "bun:test";
import { mapTarget } from "./map-walk";
import { overviewTarget } from "./overview-walk";

describe("where a group may go (FR-WALK-04)", () => {
  test("FR-WALK-04 overview: the lead's centre goes to the point; nobody may leave the canvas", () => {
    const lead = { x: 0, y: 0, w: 100, h: 100 };
    const other = { x: 15000, y: 0, w: 100, h: 100 };
    expect(overviewTarget([lead], 3000.456, 20)).toEqual({ x: 3000.46, y: 20 });
    expect(overviewTarget([lead, other], 1000, 0)).toEqual({ x: 1000, y: 0 });
    expect(overviewTarget([lead, other], 3000, 0)).toBeNull();
    expect(overviewTarget([], 1, 1)).toBeNull();
  });

  test("FR-WALK-04 battle map: a cell where everyone still stands on the map", () => {
    const token = (id: string, col: number) =>
      ({ id, name: id, size: "medium", col, row: 0 }) as const;
    const e = (col: number, row: number) =>
      ({
        cell: { col, row },
        scene: { mapWidth: 700, mapHeight: 700 },
        grid: { gridCellSize: 70, gridOffsetX: 0, gridOffsetY: 0 },
      }) as never;
    const group = [token("a", 0), token("b", 3)];
    expect(mapTarget(group, e(6, 9))).toEqual({ x: 6, y: 9 });
    expect(mapTarget(group, e(7, 0))).toBeNull();
    expect(mapTarget([group[0] as never], e(9, 0))).toEqual({ x: 9, y: 0 });
    expect(mapTarget([], e(1, 1))).toBeNull();
  });
});
