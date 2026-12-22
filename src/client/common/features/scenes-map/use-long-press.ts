// FR-NOTES-29 / FR-MAP-18: a long-press on a token (touch) opens its token menu. The press itself
// starts in the stage's `pointerdown` handler; `long-press.ts` has the timing.
import type { TokenView } from "@shared/scenes-map/schemas";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CanvasNow, Presses } from "./canvas-now";
import { LongPress } from "./long-press";

export function useLongPress(
  onTokenMenu: ((t: TokenView, at: { x: number; y: number }) => void) | undefined,
  live: boolean,
  { tokensRef, liveRef }: CanvasNow,
  { pressNode }: Presses,
) {
  const onTokenMenuRef = useRef(onTokenMenu);
  onTokenMenuRef.current = onTokenMenu;
  const longPress = useMemo(
    () =>
      new LongPress((at) => {
        const node = pressNode.current;
        const t = tokensRef.current.find((x) => x.id === at.tokenId);
        if (!t || !liveRef.current || node?.isDragging()) return;
        // This press is the menu's now: it never becomes a drag.
        node?.dragDistance(Number.MAX_SAFE_INTEGER);
        onTokenMenuRef.current?.(t, { x: at.x, y: at.y });
      }),
    [pressNode, tokensRef, liveRef],
  );
  const endPress = useCallback(() => {
    longPress.end();
    const n = pressNode.current;
    pressNode.current = null;
    n?.setAttr("dragDistance", undefined);
  }, [longPress, pressNode]);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") longPress.move(e.clientX, e.clientY);
    };
    // After the canvas's own pointerup (a token's click / tap reads `fired` first).
    const up = (e: PointerEvent) => {
      if (e.pointerType === "touch") endPress();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      endPress();
    };
  }, [longPress, endPress]);
  useEffect(() => {
    if (!live) endPress();
  }, [live, endPress]);
  return { longPress, endPress };
}
