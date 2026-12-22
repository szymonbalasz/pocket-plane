// How the presses on the canvas end (FR-MAP-12, -22, -24, -31, -32, -71): the box corner follows the
// pointer over windows too, one window `pointerup` ends whatever is in progress, Esc drops it. The
// presses start in `stage-handlers.ts`.
import { TOKEN_MIRROR_TYPE } from "@shared/token-mirrors/schemas";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { DM_ONLY_SWITCH, withoutDmOnly } from "../scene-tools/layer-switches";
import { shownMirrorsOf, withMirrorTargets } from "../token-mirrors/mirror-store";
import type { CanvasNow, Presses, ShownTokens } from "./canvas-now";
import type { MarkPerson } from "./mark-colors";
import { addTrailPoints, type PointerStore, SELF_KEY } from "./pointers";
import { isClick, tokensInBox } from "./selection-logic";
import { useLayerToggles, useMapTool } from "./tool-store";
import { escapeOrder, stagePans, type ToolPointer } from "./tools";

export function useGestures(
  who: {
    client: "dm" | "player";
    self: MarkPerson;
    onEmptyClick?(): void;
    onBoxSelect?(tokenIds: string[]): void;
  },
  pointers: PointerStore,
  { shown, storeRef }: ShownTokens,
  now: CanvasNow,
  presses: Presses,
  toolPointerRef: RefObject<(evt: MouseEvent) => ToolPointer | null>,
) {
  const { client, self, onEmptyClick, onBoxSelect } = who;
  const { stageRef, liveRef, toolDefRef, spaceRef, sceneRef, gridRef, targetingRef, dragRef } = now;
  const { toolPress, ruling, press, boxing, laser, rightRef } = presses;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const endBox = useCallback(() => {
    boxing.current = false;
    pointers.setState({ box: null });
    stageRef.current?.draggable(stagePans(useMapTool.getState().tool, spaceRef.current));
  }, [pointers, boxing, stageRef, spaceRef]);
  /** Box corner follows the pointer anywhere on the page (windows may cover the canvas). */
  const trackBox = useCallback(
    (e: PointerEvent) => {
      const stage = stageRef.current;
      const box = pointers.getState().box;
      if (!boxing.current || !stage || !box) return;
      stage.setPointersPositions(e);
      const p = stage.getRelativePointerPosition();
      if (p) pointers.setState({ box: { ...box, x1: p.x, y1: p.y } });
    },
    [pointers, boxing, stageRef],
  );
  useEffect(() => {
    window.addEventListener("pointermove", trackBox);
    return () => window.removeEventListener("pointermove", trackBox);
  }, [trackBox]);
  const endGestures = useCallback(
    (e?: PointerEvent) => {
      if (toolPress.current) {
        toolPress.current = false;
        const tp = e ? toolPointerRef.current(e) : null;
        if (tp) toolDefRef.current?.pointer?.up?.(tp);
      }
      const p = press.current;
      press.current = null;
      if (p && e) {
        const click = isClick(e.clientX - p.x, e.clientY - p.y);
        trackBox(e);
        const box = pointers.getState().box;
        if (boxing.current && box && !click) {
          // FR-SCN-05: tokens the DM-only items switch hides are not drawn, so not picked.
          const off = useLayerToggles.getState().off;
          const pickable = withoutDmOnly(shownRef.current, client, off);
          const ids = tokensInBox(pickable, gridRef.current, box);
          // FR-MIR-04: targeting, a drawn mirror in the box adds its token.
          const mirrors = targetingRef.current
            ? shownMirrorsOf(
                storeRef.current.records[TOKEN_MIRROR_TYPE],
                sceneRef.current.id,
                off[DM_ONLY_SWITCH.key] === true,
              )
            : [];
          onBoxSelect?.(withMirrorTargets(ids, mirrors, pickable, gridRef.current, box));
        } else if (click && !p.onToken) {
          onEmptyClick?.();
        }
      }
      if (boxing.current) endBox();
      if (ruling.current) {
        ruling.current = false;
        pointers.setState({ ruler: null });
      }
      if (laser.current) {
        laser.current.end();
        laser.current = null;
        addTrailPoints(pointers, SELF_KEY, self, [], true, performance.now());
      }
      // FR-MAP-71 (4): a release < 4 px from a deferred right press opens the layer's menu.
      const right = rightRef.current;
      rightRef.current = null;
      if (
        right &&
        e &&
        liveRef.current &&
        isClick(e.clientX - right.screen.x, e.clientY - right.screen.y)
      ) {
        right.menu.open(right.p, { x: e.clientX, y: e.clientY }, right.ctx);
      }
    },
    [
      pointers,
      client,
      self,
      onBoxSelect,
      onEmptyClick,
      endBox,
      trackBox,
      storeRef,
      toolPointerRef,
      liveRef,
      toolDefRef,
      sceneRef,
      gridRef,
      targetingRef,
      toolPress,
      ruling,
      press,
      boxing,
      laser,
      rightRef,
    ],
  );
  useEffect(() => {
    window.addEventListener("pointerup", endGestures);
    return () => window.removeEventListener("pointerup", endGestures);
  }, [endGestures]);
  // Esc mid-drag cancels the token drag (FR-MAP-15) or the box (FR-MAP-32) and stops there, so
  // the selection is kept (capture: before the DM's Esc-clears handler).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = escapeOrder(dragRef.current !== null, boxing.current, toolDefRef.current);
      if (!target) return;
      if (target === "tool") {
        // FR-SCN-06: Esc goes to the tool; it stops here only if a gesture was dropped.
        toolPress.current = false;
        if (toolDefRef.current?.pointer?.cancel?.("escape") === true) e.stopPropagation();
        return;
      }
      e.stopPropagation();
      if (target === "drag") {
        dragRef.current?.cancel();
        // Konva fires `dragend`: the token snaps back and `end` goes out (dragEnd above).
        for (const n of stageRef.current?.find(".map-token") ?? []) {
          if (n.isDragging()) n.stopDrag();
        }
        return;
      }
      press.current = null;
      endBox();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [endBox, stageRef, dragRef, toolDefRef, toolPress, press, boxing]);
}
