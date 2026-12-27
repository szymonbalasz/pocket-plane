// How a walk is cut into legs (FR-WALK-05, -06). Pure. On an overview a leg is a short straight
// stretch, ending on every waypoint; on a battle scene it is one cell, diagonals included, so fog,
// sight and combat see each cell of the way.
import type { WalkKind, WalkPoint } from "./schemas";

/** An overview leg's length in time; a waypoint may cut or stretch one. */
export const OVERVIEW_LEG_MS = 400;
/** At speed 1: miniature sides per second, so a walk looks the same on a city and a world map. */
export const OVERVIEW_SIDES_PER_S = 1;
/** At speed 1: cells per second, a diagonal taking √2 as long. */
export const MAP_CELLS_PER_S = 2;

export interface Leg {
  at: WalkPoint;
  /** The points left after it. */
  path: WalkPoint[];
  ms: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const same = (a: WalkPoint, b: WalkPoint) => a.x === b.x && a.y === b.y;

/** The next leg, or null at the end of the path. */
export function nextLeg(
  kind: WalkKind,
  at: WalkPoint,
  path: readonly WalkPoint[],
  speed: number,
  side: number,
): Leg | null {
  const ahead = path.findIndex((p) => !same(p, at));
  const to = path[ahead];
  if (!to) return null;
  const dx = to.x - at.x;
  const dy = to.y - at.y;
  let next: WalkPoint;
  let ms: number;
  if (kind === "map") {
    const cells = Math.max(Math.abs(dx), Math.abs(dy));
    next = { x: at.x + Math.round(dx / cells), y: at.y + Math.round(dy / cells) };
    ms = (Math.hypot(next.x - at.x, next.y - at.y) * 1000) / (MAP_CELLS_PER_S * speed);
  } else {
    const perMs = (OVERVIEW_SIDES_PER_S * speed * side) / 1000;
    const left = Math.hypot(dx, dy);
    const step = perMs * OVERVIEW_LEG_MS;
    // A remainder shorter than half a leg joins this one.
    const whole = left <= step * 1.5;
    next = whole
      ? to
      : { x: round2(at.x + (dx * step) / left), y: round2(at.y + (dy * step) / left) };
    ms = (whole ? left : step) / perMs;
  }
  return {
    at: next,
    path: path.slice(same(next, to) ? ahead + 1 : ahead),
    ms: Math.max(16, Math.round(ms)),
  };
}
