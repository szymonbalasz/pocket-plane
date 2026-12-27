// The walks of the canvas on screen (FR-WALK-12, -14): feeds `WalkGlides` from the leg signal and the event
// frames, and publishes who is walking for the bar and for a drag, which takes its token out.
import type { OverviewItemRecord } from "@shared/overview-scenes/schemas";
import { OVERVIEW_ITEM_TYPE } from "@shared/overview-scenes/schemas";
import { cellToPx, footprint } from "@shared/scenes-map/geometry";
import { TOKEN_TYPE, type TokenRecord } from "@shared/scenes-map/schemas";
import {
  WALK_INTENTS,
  WALK_LEG_SIGNAL,
  WALK_TYPE,
  type WalkKind,
  WalkLeg,
  type WalkRecord,
} from "@shared/walks/schemas";
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useEventFrame, useRecords, useSignal } from "../../sync/store";
import type { PreviewStore } from "../scenes-map/drag-preview";
import { vfxPrefs } from "../spell-fx/prefs";
import { WalkGlides } from "./glide";

export type WalkGrid = { gridCellSize: number; gridOffsetX: number; gridOffsetY: number };

/** The DM's walks on the canvas on screen; a player holds none. */
export const useWalksShown = create<{ sceneId: string | null; walks: readonly WalkRecord[] }>(
  () => ({ sceneId: null, walks: [] }),
);

/** FR-WALK-12: a drag of a walking one stops it at once, not only on the drop. */
export function leaveOnDrag(
  ids: readonly string[],
  send: (name: string, input: unknown) => Promise<unknown>,
): void {
  const walking = new Set(useWalksShown.getState().walks.flatMap((w) => w.memberIds));
  const memberIds = ids.filter((id) => walking.has(id));
  // The drop itself takes it out too, so a failure here needs no toast.
  if (memberIds.length > 0) send(WALK_INTENTS.leave, { memberIds }).catch(() => {});
}

const waddles = () => ["full", "reduced"].includes(vfxPrefs().level());

export function useWalkGlides(
  shown: { kind: WalkKind; sceneId: string; grid?: WalkGrid },
  previews: PreviewStore,
  held: (id: string) => boolean,
): void {
  const { kind, sceneId, grid } = shown;
  const heldRef = useRef(held);
  heldRef.current = held;
  const [glides] = useState(
    () =>
      new WalkGlides(previews, {
        now: () => performance.now(),
        frame: (fn) => requestAnimationFrame(fn),
        cancelFrame: (h) => cancelAnimationFrame(h as number),
        waddles,
        held: (id) => heldRef.current(id),
      }),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: another scene on this canvas drops them too.
  useEffect(() => () => glides.clear(), [glides, sceneId]);
  useSignal(WALK_LEG_SIGNAL, (s) => {
    const leg = WalkLeg.safeParse(s.data);
    if (leg.success && leg.data.sceneId === sceneId) glides.expect(leg.data);
  });
  // After the canvas's own handler, which drops the previews of what changed.
  useEventFrame((f) => {
    for (const c of f.changes) {
      if (c.type !== TOKEN_TYPE && c.type !== OVERVIEW_ITEM_TYPE) continue;
      if (c.op === "delete") glides.drop(c.id);
      else if (c.type === OVERVIEW_ITEM_TYPE && kind === "overview") {
        const i = c.data as OverviewItemRecord;
        glides.landed(c.id, { x: i.x, y: i.y }, i.w ?? 1, 1);
      } else if (c.type === TOKEN_TYPE && kind === "map" && grid) {
        const t = c.data as TokenRecord;
        const cell = grid.gridCellSize;
        glides.landed(c.id, cellToPx(grid, t.col, t.row), footprint(t.size) * cell, cell);
      }
    }
    glides.flush();
  });

  const all = useRecords<WalkRecord>(WALK_TYPE);
  const walks = useMemo(() => all.filter((w) => w.sceneId === sceneId), [all, sceneId]);
  useEffect(() => useWalksShown.setState({ sceneId, walks }), [sceneId, walks]);
  useEffect(() => () => useWalksShown.setState({ sceneId: null, walks: [] }), []);
}
