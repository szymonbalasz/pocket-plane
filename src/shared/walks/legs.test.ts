import { describe, expect, test } from "bun:test";
import { MAP_CELLS_PER_S, nextLeg, OVERVIEW_LEG_MS } from "./legs";
import type { WalkKind, WalkPoint } from "./schemas";

function walkAll(kind: WalkKind, at: WalkPoint, path: WalkPoint[], speed = 1, side = 64) {
  const out: { at: WalkPoint; ms: number }[] = [];
  let leg = nextLeg(kind, at, path, speed, side);
  while (leg && out.length < 1000) {
    out.push({ at: leg.at, ms: leg.ms });
    leg = nextLeg(kind, leg.at, leg.path, speed, side);
  }
  return out;
}

describe("nextLeg", () => {
  test("FR-WALK-05 overview: even legs, every waypoint walked over, the end exact", () => {
    const legs = walkAll("overview", { x: 0, y: 0 }, [
      { x: 100, y: 0 },
      { x: 100, y: 50.25 },
    ]);
    expect(legs.some((l) => l.at.x === 100 && l.at.y === 0)).toBe(true);
    expect(legs.at(-1)?.at).toEqual({ x: 100, y: 50.25 });
    for (const l of legs) {
      expect(l.ms).toBeGreaterThanOrEqual(OVERVIEW_LEG_MS / 2);
      expect(l.ms).toBeLessThanOrEqual(OVERVIEW_LEG_MS * 1.5);
    }
    // 150.25 units at one 64-unit side a second.
    const total = legs.reduce((n, l) => n + l.ms, 0);
    expect(total).toBeGreaterThan(2300);
    expect(total).toBeLessThan(2400);
  });

  test("FR-WALK-03 speed and size: twice the speed or the side takes half as long", () => {
    const time = (speed: number, side: number) =>
      walkAll("overview", { x: 0, y: 0 }, [{ x: 1000, y: 0 }], speed, side).reduce(
        (n, l) => n + l.ms,
        0,
      );
    expect(time(2, 64) / time(1, 64)).toBeCloseTo(0.5, 1);
    expect(time(1, 128) / time(1, 64)).toBeCloseTo(0.5, 1);
  });

  test("FR-WALK-06 battle map: one cell a leg along the straight line, diagonals take longer", () => {
    const legs = walkAll("map", { x: 2, y: 2 }, [{ x: 7, y: 4 }], 1, 1);
    expect(legs.map((l) => l.at)).toHaveLength(5);
    expect(legs.at(-1)?.at).toEqual({ x: 7, y: 4 });
    let at = { x: 2, y: 2 };
    for (const l of legs) {
      expect(Math.max(Math.abs(l.at.x - at.x), Math.abs(l.at.y - at.y))).toBe(1);
      const cells = Math.hypot(l.at.x - at.x, l.at.y - at.y);
      expect(l.ms).toBe(Math.round((cells * 1000) / MAP_CELLS_PER_S));
      at = l.at;
    }
    const back = walkAll("map", { x: 7, y: 4 }, [{ x: 2, y: 2 }], 1, 1);
    expect(back.at(-1)?.at).toEqual({ x: 2, y: 2 });
  });

  test("points where they already stand are skipped; an empty path is the end", () => {
    const p = { x: 3, y: 3 };
    expect(nextLeg("map", p, [p, p], 1, 1)).toBeNull();
    expect(nextLeg("map", p, [p, { x: 4, y: 3 }], 1, 1)).toEqual({
      at: { x: 4, y: 3 },
      path: [],
      ms: 500,
    });
  });
});
