// Test-only: FR-CAL-02's checks on one client's real registry, with the calendar on (the DM's and
// the players' tests run them on their own `windows.ts`, which can't import each other).
import type { You } from "@shared/protocol/frames";
import type { Rect, Viewport } from "../play-shell/geometry";
import { fitLauncher, fittedBarWidth, launcherMetrics } from "../play-shell/launcher-fit";
import { launcherSequence, overlaps } from "../play-shell/layout-checks";
import { availableKinds, type WindowRegistry } from "../play-shell/registry";
import { TEST_KINDS } from "../play-shell/size-table";
import { CALENDAR_WINDOW_KIND } from "./kind";
import { recordStore } from "./test-store";

/** The launcher kinds a table with the calendar on (or off) sees, left to right. */
export function launcherKindsWith(registry: WindowRegistry, you: You, on: boolean): string[] {
  const kinds = availableKinds(registry, recordStore(you, { on }));
  return registry.defs
    .filter((d) => d.launcher && kinds.has(d.kind) && !TEST_KINDS.has(d.kind))
    .sort((a, b) => (a.launcher?.order ?? 0) - (b.launcher?.order ?? 0))
    .map((d) => d.kind);
}

/** FR-SHELL-43 at `width` with the calendar on: what is in the ⋯ menu, and the gutter beside the bar. */
export function launcherFitWith(registry: WindowRegistry, you: You, width: number) {
  const kinds = launcherKindsWith(registry, you, true);
  const label = (kind: string) => registry.get(kind)?.launcher?.label ?? "";
  const metrics = launcherMetrics(
    new Map(kinds.map((k) => [k, label(k)])),
    (l) => l.length * 7 + 1,
  );
  const items = kinds.map((kind) => ({
    kind,
    order: registry.get(kind)?.launcher?.order ?? 0,
    state: "closed" as const,
  }));
  const fit = fitLauncher(items, width, metrics);
  return { overflow: fit.overflow, gutter: (width - fittedBarWidth(fit, metrics)) / 2 };
}

/** Two characters' token centres on the Town map per size, as the W1 walkthrough measured them. */
const TOWN: [Viewport, [number, number][]][] = [
  [
    { w: 1280, h: 720 },
    [
      [410, 312],
      [458, 312],
    ],
  ],
  [
    { w: 1440, h: 900 },
    [
      [463, 363],
      [516, 363],
    ],
  ],
  [
    { w: 1600, h: 900 },
    [
      [543, 363],
      [596, 363],
    ],
  ],
];

/** Where the Calendar opens beside `open` at each size, and the character tokens it would cover. */
export function opensOver(registry: WindowRegistry, you: You, open: readonly string[]) {
  const available = availableKinds(registry, recordStore(you));
  return TOWN.map(([vp, at]) => {
    const pcs: Rect[] = at.map(([x, y]) => ({ x: x - 23, y: y - 23, w: 46, h: 46 }));
    const { steps } = launcherSequence(registry, vp, [...open, CALENDAR_WINDOW_KIND], {
      available,
      avoid: () => pcs.map((p) => ({ ...p, pc: true })),
    });
    const rect = steps.at(-1)?.rect;
    return { rect, covered: rect ? pcs.filter((p) => overlaps(rect, p)).length : -1 };
  });
}
