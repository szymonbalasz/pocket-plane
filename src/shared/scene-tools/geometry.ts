// Pure scene-tools math shared by server and clients (SCN §8 derived values): vertices, segment
// validity and dedupe (FR-SCN-07), the blocking rule (FR-SCN-10), prop / template / door cells
// (FR-SCN-18, -21, -36; the footprints fog reads, FR-SCN-35) and distance per diagonal rule
// (FR-SCN-30). Grid units throughout: vertices `(x, y)`, cells `(col, row)`. Sprint 3: segment
// points carry ≤ 2 decimals; the blocking rule runs on integers scaled by 200 (FR-SCN-10); walls
// and non-open doors are FOG's sight occluders (FR-SCN-37); door sample points (FR-SCN-36); the
// first-crossing wall hint for `map.checkMove` (FR-SCN-38). Sprint 4: template cells come from
// the shared coverage helper `@shared/scenes-map/area` (FR-SCN-41, -42). FR-SCN-61: window and
// one-way walls block moves like any wall; only `sightOccluders` tells them apart.
import { cells, footprintCells, templateArea } from "@shared/scenes-map/area";
import { distanceFt as distance5105, type Grid, type MapRect } from "@shared/scenes-map/geometry";
import {
  type DiagonalRule,
  DOOR_OPEN,
  type Door,
  FT_PER_CELL,
  type Segment,
  type TemplateGeometry,
  WALL_ONE_WAY,
  WALL_WINDOW,
  type Wall,
} from "./schemas";

export type Cell = readonly [col: number, row: number];
export interface CellPoint {
  col: number;
  row: number;
}
export interface Vertex {
  x: number;
  y: number;
}

// ---------- vertices ----------

/** Vertex → map px: `offset + x × cellSize`. */
export function vertexToPx(g: Grid, v: Vertex): { x: number; y: number } {
  return { x: g.gridOffsetX + v.x * g.gridCellSize, y: g.gridOffsetY + v.y * g.gridCellSize };
}

/** The vertex nearest a map point (structure and AoE tools snap to it). */
export function pxToVertex(g: Grid, x: number, y: number): Vertex {
  return {
    x: Math.round((x - g.gridOffsetX) / g.gridCellSize) + 0,
    y: Math.round((y - g.gridOffsetY) / g.gridCellSize) + 0,
  };
}

/**
 * The vertices of every cell that overlaps the map rectangle (FR-MAP-14 overlap):
 * `x0…x1 × y0…y1`, inclusive.
 */
export function vertexRange(m: MapRect): { x0: number; y0: number; x1: number; y1: number } {
  const cs = m.gridCellSize;
  return {
    x0: Math.floor(-m.gridOffsetX / cs) + 0,
    y0: Math.floor(-m.gridOffsetY / cs) + 0,
    x1: Math.ceil((m.mapWidth - m.gridOffsetX) / cs) + 0,
    y1: Math.ceil((m.mapHeight - m.gridOffsetY) / cs) + 0,
  };
}

// ---------- segments (FR-SCN-07) ----------

/** Same key for both directions: identical segments dedupe. */
export function segmentKey([x1, y1, x2, y2]: Segment): string {
  return x1 < x2 || (x1 === x2 && y1 <= y2) ? `${x1},${y1},${x2},${y2}` : `${x2},${y2},${x1},${y1}`;
}

/** FR-SCN-07 (sprint 3): a segment is at least 0.05 cell long. */
export const SEGMENT_MIN_LENGTH = 0.05;

function tooShort([x1, y1, x2, y2]: Segment): boolean {
  const dx = Math.round((x2 - x1) * 100);
  const dy = Math.round((y2 - y1) * 100);
  return dx * dx + dy * dy < (SEGMENT_MIN_LENGTH * 100) ** 2;
}

/**
 * Why a segment is refused, or null: shorter than 0.05 cell, or an endpoint outside the vertex
 * range ± 1. Exact on ≤ 2-decimal points (1/100-cell integers).
 */
export function segmentProblem(seg: Segment, m: MapRect): "length" | "bounds" | null {
  const [x1, y1, x2, y2] = seg;
  if (tooShort(seg)) return "length";
  const r = vertexRange(m);
  const inX = (x: number) => x >= r.x0 - 1 && x <= r.x1 + 1;
  const inY = (y: number) => y >= r.y0 - 1 && y <= r.y1 + 1;
  return inX(x1) && inX(x2) && inY(y1) && inY(y2) ? null : "bounds";
}

/** The segment of a wall or door tuple. */
export const segmentOf = (s: Wall | Door): Segment => [s[1], s[2], s[3], s[4]];

/** FR-SCN-56: a wall this close to a door (cells) lies under it; hand-placed points wobble. */
export const DOOR_ON_WALL_CELLS = 0.2;
/** FR-SCN-56: the sine of the steepest angle (30°) a wall under a door may make with it. */
const DOOR_ON_WALL_SINE = 0.5;
/** Float slack on the 0.05-cell overlap: a door of exactly that length still counts. */
const OVERLAP_SLACK = 1e-9;

/**
 * FR-SCN-56: what stays of `wall` once `door` replaces the part under it, or null if the wall
 * isn't under the door: it runs along the door (≤ 30°), within `DOOR_ON_WALL_CELLS` of it, and
 * they share at least 0.05 cell of the door's length. A wall that only touches a door's end, or
 * meets it at a corner, stays whole. Each piece left ends **exactly on the door's endpoint**, so
 * no sight gets through the joint and points keep ≤ 2 decimals. A piece under 0.05 cell is dropped.
 */
export function wallLeftByDoor(door: Segment, wall: Segment): Segment[] | null {
  const [ax, ay, bx, by] = door;
  const length = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / length;
  const uy = (by - ay) / length;
  const along = (x: number, y: number) => (x - ax) * ux + (y - ay) * uy;
  const off = (x: number, y: number) => (y - ay) * ux - (x - ax) * uy;
  const [wx1, wy1, wx2, wy2] = wall;
  // The wall's ends in door order: `p` nearer the door's start.
  const forward = along(wx1, wy1) <= along(wx2, wy2);
  const [px, py, qx, qy] = forward ? [wx1, wy1, wx2, wy2] : [wx2, wy2, wx1, wy1];
  const sp = along(px, py);
  const sq = along(qx, qy);
  const dp = off(px, py);
  const dq = off(qx, qy);
  if (Math.abs(dq - dp) > DOOR_ON_WALL_SINE * Math.hypot(qx - px, qy - py)) return null;
  const from = Math.max(sp, 0);
  const to = Math.min(sq, length);
  if (to - from < SEGMENT_MIN_LENGTH - OVERLAP_SLACK) return null;
  const offAt = (s: number) => dp + ((dq - dp) * (s - sp)) / (sq - sp);
  if (Math.abs(offAt(from)) > DOOR_ON_WALL_CELLS || Math.abs(offAt(to)) > DOOR_ON_WALL_CELLS) {
    return null;
  }
  const left: Segment[] = [];
  if (sp < 0) left.push([px, py, ax, ay]);
  if (sq > length) left.push([bx, by, qx, qy]);
  return left.filter((s) => !tooShort(s));
}

type P = readonly [number, number];

const orient = (a: P, b: P, c: P) =>
  Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const within = (a: P, b: P, c: P) =>
  Math.min(a[0], b[0]) <= c[0] &&
  c[0] <= Math.max(a[0], b[0]) &&
  Math.min(a[1], b[1]) <= c[1] &&
  c[1] <= Math.max(a[1], b[1]);

/** Segments `pq` and `rs` intersect or touch (collinear overlap counts). Exact on integers. */
export function segmentsTouch(p: P, q: P, r: P, s: P): boolean {
  const o1 = orient(p, q, r);
  const o2 = orient(p, q, s);
  const o3 = orient(r, s, p);
  const o4 = orient(r, s, q);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (
    (o1 === 0 && within(p, q, r)) ||
    (o2 === 0 && within(p, q, s)) ||
    (o3 === 0 && within(r, s, p)) ||
    (o4 === 0 && within(r, s, q))
  );
}

/** FR-SCN-10: 1/100-cell points, doubled for footprint centres → integers (×200). */
const SCALE = 200;
const scaled = (v: number) => Math.round(v * SCALE);

/** Footprint centre ×200: `(200 col + 100 n, 200 row + 100 n)`. */
const centreScaled = (c: CellPoint, n: number): P => [
  SCALE * c.col + (SCALE / 2) * n,
  SCALE * c.row + (SCALE / 2) * n,
];

/** The segments that block moves and sight: every wall, every door whose state ≠ open. */
function blockers(walls: readonly Wall[], doors: readonly Door[]): (Wall | Door)[] {
  return [...walls, ...doors.filter((d) => d[5] !== DOOR_OPEN)];
}

/**
 * FR-SCN-10 blocking rule: the `n`s of every wall, and every door whose state ≠ open, that the
 * straight segment between the footprint centres of `from` and `to` (footprint `n` cells per
 * side) intersects or touches. Integer math on coordinates scaled by 200 (1/100-cell points,
 * doubled for centres; |v| ≤ 410,000, so products stay exact). An unmoved token crosses nothing.
 * The caller decides who is checked (DM moves never are).
 */
export function blockingSegments(
  from: CellPoint,
  to: CellPoint,
  n: number,
  walls: readonly Wall[],
  doors: readonly Door[],
): number[] {
  if (from.col === to.col && from.row === to.row) return [];
  const a = centreScaled(from, n);
  const b = centreScaled(to, n);
  const hit = (s: Wall | Door) =>
    segmentsTouch(a, b, [scaled(s[1]), scaled(s[2])], [scaled(s[3]), scaled(s[4])]);
  const out: number[] = [];
  for (const w of walls) if (hit(w)) out.push(w[0]);
  for (const d of doors) if (d[5] !== DOOR_OPEN && hit(d)) out.push(d[0]);
  return out;
}

/** An occluder in grid units; `1` at the end = one-way (see `Seg`, `@shared/fog-of-war/vision`). */
export type SightSegment = readonly [x1: number, y1: number, x2: number, y2: number, oneWay?: 1];

/**
 * FR-SCN-37: walls and doors whose state ≠ open, as FOG's sight occluders (grid units). FR-SCN-61:
 * without windows; a one-way wall keeps its direction and says so.
 */
export function sightOccluders(structure: {
  walls: readonly Wall[];
  doors: readonly Door[];
}): SightSegment[] {
  const out: SightSegment[] = [];
  for (const w of structure.walls) {
    if (w[5] === WALL_WINDOW) continue;
    out.push(w[5] === WALL_ONE_WAY ? [...segmentOf(w), 1] : segmentOf(w));
  }
  for (const d of structure.doors) if (d[5] !== DOOR_OPEN) out.push(segmentOf(d));
  return out;
}

/** FR-SCN-38: half the hint piece's length, in cells, either side of the crossing. */
export const WALL_HINT_HALF = 0.5;

const round2 = (v: number) => Math.round(v * 100) / 100 + 0;

/**
 * FR-SCN-38 (#207, OQ-SCN-23): the wall guard's hint. Of the blocking segments the from → to
 * centre line crosses or touches (FR-SCN-10), the one whose crossing is nearest `from`; returns
 * that segment clipped to 0.5 cell either side of the crossing (along the segment, inside its
 * ends), rounded to 2 decimals, or null when nothing blocks. A collinear overlap crosses at the
 * overlap point nearest `from`. One piece only, so a scripted client can't map walls behind walls.
 */
export function wallHint(
  from: CellPoint,
  to: CellPoint,
  n: number,
  walls: readonly Wall[],
  doors: readonly Door[],
): Segment | null {
  if (from.col === to.col && from.row === to.row) return null;
  const a = centreScaled(from, n);
  const b = centreScaled(to, n);
  let best: { t: number; seg: Wall | Door } | null = null;
  for (const s of blockers(walls, doors)) {
    const p: P = [scaled(s[1]), scaled(s[2])];
    const q: P = [scaled(s[3]), scaled(s[4])];
    if (!segmentsTouch(a, b, p, q)) continue;
    const t = crossingParam(a, b, p, q);
    if (best === null || t < best.t) best = { t, seg: s };
  }
  if (best === null) return null;
  const cx = (a[0] + best.t * (b[0] - a[0])) / SCALE;
  const cy = (a[1] + best.t * (b[1] - a[1])) / SCALE;
  const [, x1, y1, x2, y2] = best.seg;
  const len = Math.hypot(x2 - x1, y2 - y1);
  // The crossing's parameter along the segment, then ± 0.5 cell, clipped to its ends.
  const s = ((cx - x1) * (x2 - x1) + (cy - y1) * (y2 - y1)) / (len * len);
  const s0 = Math.max(0, s - WALL_HINT_HALF / len);
  const s1 = Math.min(1, s + WALL_HINT_HALF / len);
  return [
    round2(x1 + s0 * (x2 - x1)),
    round2(y1 + s0 * (y2 - y1)),
    round2(x1 + s1 * (x2 - x1)),
    round2(y1 + s1 * (y2 - y1)),
  ];
}

/**
 * The smallest parameter `t ∈ [0, 1]` along `ab` where it meets the closed segment `pq` (the
 * caller checked they touch). Collinear → the nearest overlap point.
 */
function crossingParam(a: P, b: P, p: P, q: P): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ex = q[0] - p[0];
  const ey = q[1] - p[1];
  const den = dx * ey - dy * ex;
  if (den !== 0) {
    const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den;
    return Math.min(1, Math.max(0, t));
  }
  const dd = dx * dx + dy * dy;
  const tp = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / dd;
  const tq = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / dd;
  return Math.min(1, Math.max(0, Math.min(tp, tq)));
}

/** FR-SCN-10: any blocking segment on the path. */
export function moveBlocked(
  from: CellPoint,
  to: CellPoint,
  n: number,
  walls: readonly Wall[],
  doors: readonly Door[],
): boolean {
  return blockingSegments(from, to, n, walls, doors).length > 0;
}

// ---------- footprints (FR-SCN-18, -21, -35, -36) ----------

/** FR-SCN-18: a prop's footprint is its `w × h` cells (rotation swaps only the drawn sides). */
export function propCells(p: { col: number; row: number; w: number; h: number }): {
  col: number;
  row: number;
  w: number;
  h: number;
} {
  return { col: p.col, row: p.row, w: p.w, h: p.h };
}

/** FR-PROPX-05: a prop's fog derive samples at most this many points. */
export const PROP_FOG_POINTS_MAX = 4096;

/** Offsets 0, s, 2s, … along a side of `n` cells, the last cell always included. */
function strideAxis(n: number, s: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i += s) out.push(i);
  if (out.at(-1) !== n - 1) out.push(n - 1);
  return out;
}

/**
 * FR-PROPX-05: a footprint over 4,096 cells samples cell centres on a stride grid instead of every
 * cell (undefined = every cell centre, as before). Stride ⌈√(w·h / 4,096)⌉ cells, the last row and
 * column always included; the stride grows by one until that stays ≤ 4,096 points (2,048 × 2,048:
 * stride 33, 64 × 64 points). Points in cell units, as `cellCentres`.
 */
export function propSamplePoints(p: {
  col: number;
  row: number;
  w: number;
  h: number;
}): [number, number][] | undefined {
  if (p.w * p.h <= PROP_FOG_POINTS_MAX) return undefined;
  let s = Math.ceil(Math.sqrt((p.w * p.h) / PROP_FOG_POINTS_MAX));
  while (strideAxis(p.w, s).length * strideAxis(p.h, s).length > PROP_FOG_POINTS_MAX) s++;
  const cols = strideAxis(p.w, s);
  const out: [number, number][] = [];
  for (const r of strideAxis(p.h, s)) {
    for (const c of cols) out.push([p.col + c + 0.5, p.row + r + 0.5]);
  }
  return out;
}

/** FR-SCN-18: the drawn image sides of a `w × h` footprint at `rotation` (90° / 270° swap). */
export function propDrawnSides(p: { w: number; h: number; rotation: number }): {
  w: number;
  h: number;
} {
  return p.rotation % 180 === 0 ? { w: p.w, h: p.h } : { w: p.h, h: p.w };
}

/** FR-MAP-14 overlap of one cell with the map rectangle (the `cut`). */
function cellOnMap(m: MapRect, col: number, row: number): boolean {
  const cs = m.gridCellSize;
  const x = m.gridOffsetX + col * cs;
  const y = m.gridOffsetY + row * cs;
  return x < m.mapWidth && x + cs > 0 && y < m.mapHeight && y + cs > 0;
}

const EPS = 1e-9;

/**
 * FR-SCN-21 (sprint 4, FR-SCN-41): the cells **more than 50 % covered** by the template (exact
 * area, a tie counts on one side only), via FR-SCN-42's `cells(…, "half")`. Directions are
 * screen angles: 0 = east (+x), 90 = south (+y). `cut: true` keeps cells overlapping the map
 * (drawing, the count; may be empty: "0 squares"); `cut: false` keeps all (fog's `derive` and the
 * DM ephemeral audience, so `fogged` survives a map change) and, for a template that covers no
 * cell, the cell holding its origin (FR-SCN-46). Row-major order. *(DM #377)* A sphere / cylinder
 * with a `footprint` covers the squares within its radius by grid distance (the campaign's
 * diagonal `rule`, FR-SCN-30) of its origin block instead (`footprintCells`).
 */
export function templateCells(
  t: TemplateGeometry,
  scene: MapRect,
  { cut, rule = "5-10-5" }: { cut: boolean; rule?: DiagonalRule },
): Cell[] {
  // DM #377: a snapped sphere / cylinder: grid reach from its origin block under the campaign's
  // diagonal rule (FR-SCN-30), never empty.
  const all = t.footprint ? footprintCells(t, rule) : cells(templateArea(t), "half");
  if (cut) return all.filter(([c, r]) => cellOnMap(scene, c, r));
  return all.length > 0 ? all : [[Math.floor(t.x), Math.floor(t.y)]];
}

/**
 * FR-SCN-36: the cells that share an edge with the segment, on either side; for a diagonal
 * segment, the cells it passes through (positive length inside the cell). Row-major order.
 */
export function doorCells([x1, y1, x2, y2]: Segment): Cell[] {
  const out: Cell[] = [];
  if (x1 === x2) {
    for (let r = Math.min(y1, y2); r < Math.max(y1, y2); r++) out.push([x1 - 1, r], [x1, r]);
    return out.sort(rowMajor);
  }
  if (y1 === y2) {
    for (let c = Math.min(x1, x2); c < Math.max(x1, x2); c++) out.push([c, y1 - 1], [c, y1]);
    return out.sort(rowMajor);
  }
  for (let r = Math.min(y1, y2); r < Math.max(y1, y2); r++)
    for (let c = Math.min(x1, x2); c < Math.max(x1, x2); c++)
      if (clipLength([x1, y1, x2, y2], c, r) > EPS) out.push([c, r]);
  return out;
}

const rowMajor = (a: Cell, b: Cell) => a[1] - b[1] || a[0] - b[0];

/**
 * FR-SCN-36 (sprint 3, review A8): a door's fog sample points. Integer endpoints: the centres of
 * its `doorCells` (exactly sprint 2's cells, so the migration is byte-equal). Freeform: per each
 * of its ⌈length⌉ equal pieces, 2 points 0.5 cell either side of the piece's midpoint along the
 * normal.
 */
export function doorSamplePoints(seg: Segment): [x: number, y: number][] {
  if (seg.every(Number.isInteger)) return doorCells(seg).map(([c, r]) => [c + 0.5, r + 0.5]);
  const [x1, y1, x2, y2] = seg;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const k = Math.max(1, Math.ceil(len - 1e-9));
  const nx = (-(y2 - y1) / len) * 0.5;
  const ny = ((x2 - x1) / len) * 0.5;
  const out: [number, number][] = [];
  for (let i = 0; i < k; i++) {
    const t = (i + 0.5) / k;
    const mx = x1 + t * (x2 - x1);
    const my = y1 + t * (y2 - y1);
    out.push([mx + nx, my + ny], [mx - nx, my - ny]);
  }
  return out;
}

/** Liang–Barsky: the parameter length of the segment inside the closed cell `(c, r)`. */
function clipLength([x1, y1, x2, y2]: Segment, c: number, r: number): number {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const edges: [number, number][] = [
    [-dx, x1 - c],
    [dx, c + 1 - x1],
    [-dy, y1 - r],
    [dy, r + 1 - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return 0;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return 0;
  }
  return t1 - t0;
}

// ---------- distance (FR-SCN-30) ----------

/**
 * One distance fn for the ruler, the movement indicator and combat's movement used: `5-10-5`
 * (FR-MAP-22, #145) or `5` = `5 × max(dx, dy)`. Template sizes don't use it.
 */
export function distanceFt(a: CellPoint, b: CellPoint, rule: DiagonalRule = "5-10-5"): number {
  if (rule === "5") return FT_PER_CELL * Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
  return distance5105(a, b);
}
