// What makes the map fit itself, once each: a scene opened on this page, a window's appearance, a
// settled viewport resize, Reset layout and the rail's Fit button (FR-MAP-44, -45, -47). A pull's
// recentre is `use-map-signals.ts`'s; newly drawn tokens are `use-reveal-refit.ts`'s.
import { useEffect, useRef } from "react";
import { createResizeRefit } from "./camera";
import type { CanvasNow, FitCamera } from "./canvas-now";
import { useMapFit } from "./tool-store";

/** FR-MAP-89 (2): the first scene open on this page is the load fit (`data-fit-reason="load"`). */
let loadFitDone = false;

/** Returns the resize refit: a token drop runs one held back by the drag. */
export function useFitTriggers(
  sceneId: string,
  size: { w: number; h: number },
  /** The scene's tokens are still loading: the open fit waits (ADR-0041). */
  loading: boolean,
  camera: FitCamera,
  { sizeRef, dragRef }: CanvasNow,
) {
  const { free, freeRef, camRef, cameraModeRef, sizeCams, fitState, onCamera } = camera;
  const { layoutNow, resizeSince } = camera;
  // (a) a scene opens on this page, after the layout is applied (FR-SHELL-16).
  const fittedFor = useRef<string | null>(null);
  useEffect(() => {
    if (size.w === 0 || !free.ready || loading || fittedFor.current === sceneId) return;
    fittedFor.current = sceneId;
    onCamera("open", true, loadFitDone ? "open" : "load");
    loadFitDone = true;
  }, [sceneId, size, free.ready, loading, onCamera]);
  // (b) an appearance refits while `fitted`; the window lands (FR-SHELL-18 `appear`) first.
  const seenAppearances = useRef(free.appearances);
  useEffect(() => {
    if (free.appearances === seenAppearances.current) return;
    seenAppearances.current = free.appearances;
    onCamera("appearance", true);
  }, [free.appearances, onCamera]);
  // FR-MAP-47: a settled viewport resize refits while `fitted` (after a token drag drops).
  const resizeRefit = useRef<ReturnType<typeof createResizeRefit> | null>(null);
  useEffect(() => {
    const r = createResizeRefit(
      () => onCamera("resize", true),
      () => dragRef.current !== null,
    );
    resizeRefit.current = r;
    // FR-MAP-113: the refit for this resize waits for the viewport settle after it.
    const on = () => {
      resizeSince.current = freeRef.current.settles + 1;
      // H2 FAIL 5: the camera of the size this resize leaves (its first event), while fitted.
      const at = fitState.current;
      if (at && cameraModeRef.current === "fitted" && sizeRef.current.w > 0) {
        sizeCams.record(sizeRef.current, layoutNow.current(), { ...at, ...camRef.current });
        fitState.current = null;
      }
      r.resize();
    };
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("resize", on);
      r.dispose();
    };
  }, [
    onCamera,
    sizeCams,
    freeRef,
    camRef,
    cameraModeRef,
    fitState,
    layoutNow,
    resizeSince,
    sizeRef,
    dragRef,
  ]);
  // FR-SHELL-80: Reset layout on this page runs one Fit, with the windows it wrote.
  const seenFits = useRef(free.fitRequests);
  useEffect(() => {
    if (free.fitRequests === seenFits.current) return;
    seenFits.current = free.fitRequests;
    onCamera("fit");
  }, [free.fitRequests, onCamera]);
  // FR-MAP-45: the rail's Fit button.
  useEffect(
    () =>
      useMapFit.subscribe((s, prev) => {
        if (s.requests !== prev.requests) onCamera("fit");
      }),
    [onCamera],
  );
  return resizeRefit;
}
