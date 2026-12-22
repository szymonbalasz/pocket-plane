// FR-MAP-12 (sprint 4): the middle mouse pans with any tool, before Konva and the tools. This wires
// `middle-pan.ts` to the canvas element and the window.
import { type RefObject, useEffect, useState } from "react";
import type { CanvasNow, FitCamera } from "./canvas-now";
import { createMiddlePan, type MiddlePan } from "./middle-pan";
import type { PointerIntent } from "./tools";

export function useMiddlePan(
  { camRef, setCam, onCamera }: FitCamera,
  { box, stageRef, liveRef, toolDefRef, spaceRef }: CanvasNow,
  /** Told every press on the canvas and whose it is (FR-MAP-82). */
  onPress: RefObject<(e: MouseEvent, intent: PointerIntent) => void>,
  /** The mounted canvases' pans, for the window's `mouseup` guard (MapCanvas). */
  mounted: Set<MiddlePan>,
) {
  const [panning, setPanning] = useState(false);
  const [pan] = useState(() =>
    createMiddlePan({
      position: () => {
        const s = stageRef.current;
        return s ? { x: s.x(), y: s.y() } : camRef.current;
      },
      // Konva moves the stage directly (as its own drag pan does); the camera commits on release.
      move: (x, y) => stageRef.current?.position({ x, y }),
      end: (at) => {
        if (!at) return;
        setCam((c) => ({ ...c, ...at }));
        onCamera("pan");
      },
      panning: (on) => {
        setPanning(on);
        const c = stageRef.current?.container();
        if (c) c.style.cursor = on ? "grabbing" : "";
      },
    }),
  );
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Capture phase on the canvas box: before Konva's stage listeners (and so every tool).
    const down = (e: MouseEvent) => {
      const intent = pan.press(e, {
        tool: toolDefRef.current,
        space: spaceRef.current,
        live: liveRef.current,
      });
      if (e.type === "pointerdown") onPress.current(e, intent);
    };
    const move = (e: MouseEvent) => pan.move(e);
    const aux = (e: MouseEvent) => pan.auxclick(e);
    const blur = () => pan.cancel();
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("mousedown", down, true);
    el.addEventListener("auxclick", aux);
    window.addEventListener("mousemove", move, true);
    window.addEventListener("blur", blur);
    mounted.add(pan);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("mousedown", down, true);
      el.removeEventListener("auxclick", aux);
      window.removeEventListener("mousemove", move, true);
      window.removeEventListener("blur", blur);
      mounted.delete(pan);
      pan.cancel();
    };
  }, [pan, box, liveRef, toolDefRef, spaceRef, onPress, mounted]);

  return { pan, panning };
}
