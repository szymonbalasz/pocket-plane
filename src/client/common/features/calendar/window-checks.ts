// Test-only: FR-CAL-02's checks on one client's real registry, with the calendar on (the DM's and
// the players' tests run them on their own `windows.ts`, which can't import each other).
import type { You } from "@shared/protocol/frames";
import type { Viewport } from "../play-shell/geometry";
import { fitLauncher, fittedBarWidth, launcherMetrics } from "../play-shell/launcher-fit";
import { bruteBest, launcherSequence, placeFields } from "../play-shell/layout-checks";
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

/**
 * Character token centres per size: two on the Town map as the W1 walkthrough measured them, and
 * at 1280 × 720 four in a row across the middle, where no window has a spot clear of all of them.
 */
const PARTIES: [Viewport, [number, number][]][] = [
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
  [
    { w: 1280, h: 720 },
    [
      [410, 312],
      [458, 312],
      [640, 360],
      [690, 360],
    ],
  ],
];

/**
 * Where the Calendar opens after `open`, per party: whether it lies over a character's token, and
 * whether every clear spot would (the oracle; FR-SHELL-45: a token is covered only then).
 */
export function opensOver(registry: WindowRegistry, you: You, open: readonly string[]) {
  const available = availableKinds(registry, recordStore(you));
  const def = registry.get(CALENDAR_WINDOW_KIND);
  if (!def) throw new Error("Calendar not registered");
  return PARTIES.map(([vp, at]) => {
    const tokens = at.map(([x, y]) => ({ x: x - 23, y: y - 23, w: 46, h: 46, pc: true }));
    const { steps } = launcherSequence(registry, vp, [...open, CALENDAR_WINDOW_KIND], {
      available,
      avoid: () => tokens,
    });
    const s = steps.at(-1);
    if (!s?.rect) throw new Error("Calendar not open");
    const scene = { windows: s.others, hard: s.hard, tokens };
    return {
      rect: s.rect,
      party: at.length,
      covers: placeFields(s.rect, def, vp, scene)[1] === 1,
      unavoidable: bruteBest(def, vp, scene)[1] === 1,
    };
  });
}
