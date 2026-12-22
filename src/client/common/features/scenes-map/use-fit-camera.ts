// The map's camera and its fits (FR-MAP-12, -44, -45), one per MapCanvas: the camera and what the
// last fit reported, the fits that wait for the window placer to settle, and the port the placer
// asks for dry fits (FR-SHELL-96). When a fit runs is `use-fit-triggers.ts`'s and
// `use-reveal-refit.ts`'s. The maths is in `camera.ts`.
import type { SceneView, TokenView } from "@shared/scenes-map/schemas";
import { useCallback, useEffect, useRef, useState } from "react";
import { setFitPort, useFreeArea } from "../play-shell/free-area";
import type { Rect } from "../play-shell/geometry";
import {
  appearanceKeeps,
  type Camera,
  type CameraEvent,
  type CameraMode,
  cameraOn,
  createSettledRefit,
  createSizeCameras,
  dryFitScene,
  endsYieldMemory,
  type FitInputs,
  type FitReason,
  type FitVisible,
  fitFor,
  fitTokensOf,
  footprintBox,
  isFullFit,
  layoutKey,
  placerSettled,
  rememberYield,
  type SizeCamera,
  type YieldMemory,
  yieldBack,
} from "./camera";
import type { EffectiveGrid } from "./canvas-context";
import type { CanvasNow, FitCamera } from "./canvas-now";

export function useFitCamera(
  shown: {
    client: "dm" | "player";
    scene: SceneView;
    tokens: readonly TokenView[];
    grid: EffectiveGrid;
    size: { w: number; h: number };
  },
  { tokensRef, gridRef, sizeRef }: CanvasNow,
): FitCamera {
  const { client, scene, tokens, grid, size } = shown;
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const [cameraMode, setCameraMode] = useState<CameraMode>("fitted");
  const cameraModeRef = useRef(cameraMode);
  /** FR-MAP-46: the last fit hit the 48 px cell floor (`data-fit-floor`). */
  const [fitFloor, setFitFloor] = useState(false);
  /** FR-MAP-58: the free rectangle the last fit used, "x,y,w,h" (`data-fit-rect`). */
  const [fitRect, setFitRect] = useState("");
  /** FR-MAP-59: every token footprint clear of windows and the toast box (`data-fit-visible`). */
  const [fitVisible, setFitVisible] = useState<FitVisible>("all");
  /** FR-MAP-82: the last fit's cause (`data-fit-reason`). */
  const [fitReason, setFitReason] = useState<FitReason>("open");
  const free = useFreeArea();
  const freeRef = useRef(free);
  freeRef.current = free;
  // FR-MAP-59 / -80 / -93 obstacles: the rendered windows of the placer's plan + the players' toast
  // box, or the DM's summary strip + shown stack (`fitObstacles`).
  const obstacles = free.obstacles;
  const obstaclesRef = useRef(obstacles);
  obstaclesRef.current = obstacles;
  const camRef = useRef(cam);
  camRef.current = cam;
  /** FR-MAP-82 / -89 (3): the token ids the last fit framed on its scene (the reveal baseline). */
  const drawn = useRef<{ scene: string; ids: ReadonlySet<string> } | null>(null);
  /** FR-MAP-94: the last full fit's cell (Fit, open, load, resize), screen px; the refits' bound. */
  const lastFullCell = useRef<number | null>(null);
  /** FR-MAP-93, -95: this client's fit inputs now; `windows` = the placer's candidate rects. */
  const fitInputs = useRef((_windows?: readonly Rect[]): FitInputs | null => null);
  fitInputs.current = (windows) => {
    if (size.w === 0) return null;
    const rooms = windows ? free.roomsWith(windows) : free;
    return {
      client,
      tokens: fitTokensOf(tokens),
      grid,
      map: { w: scene.mapWidth, h: scene.mapHeight },
      view: size,
      room: rooms.room,
      stripRoom: rooms.stripRoom,
      // BL-100: the rooms without remembered windows (not for a dry fit's candidate rects).
      ...(!windows && free.untouched && { untouched: free.untouched }),
    };
  };
  /** H2 FAIL 5: the fitted camera (and fit state) last shown at each viewport size. */
  const [sizeCams] = useState(() => createSizeCameras<SizeCamera>());
  /** The last fit's state, for `sizeCams` (recorded once per resize, at its first event). */
  const fitState = useRef<SizeCamera | null>(null);
  /** What this camera frames now (`layoutKey`). */
  const layoutNow = useRef((): string => "");
  layoutNow.current = () =>
    layoutKey(scene.id, fitTokensOf(tokensRef.current), freeRef.current.layout);
  /** FR-MAP-125: the camera and fit state before the Dice tray's yield refit. */
  const yieldMemory = useRef<YieldMemory<SizeCamera | null> | null>(null);
  /** The next `window` fit is the tray's yield. */
  const yieldPending = useRef(false);
  /** The next `window` fit is the tray's end: undo the yield, unless the camera moved on. */
  const yieldEnding = useRef(false);
  const fitNow = useRef((_reason: FitReason) => {});
  fitNow.current = (reason) => {
    const inputs = fitInputs.current();
    if (!inputs) return;
    if (reason === "window" && yieldEnding.current) {
      yieldEnding.current = false;
      const mem = yieldMemory.current;
      yieldMemory.current = null;
      const back = yieldBack(mem, camRef.current, cameraModeRef.current, inputs);
      if (back === "leave") return;
      if (back === "restore" && mem) {
        setCam(mem.from);
        const was = mem.before;
        if (was) {
          setFitFloor(was.floor);
          setFitVisible(was.visible);
          setFitRect(`${was.rect.x},${was.rect.y},${was.rect.w},${was.rect.h}`);
          setFitReason(was.reason);
        }
        fitState.current = was;
        return;
      }
    }
    // H2 FAIL 5 (FR-MAP-113 note): back at a size whose layout is the one it showed before, the
    // camera it had there (a resize round trip restores the map too).
    const kept = reason === "resize" ? sizeCams.take(size, layoutNow.current()) : null;
    // FR-MAP-95: every reason runs Fit's function with this client's obstacles, bounded by the
    // last full fit (FR-MAP-94).
    const fit = kept ?? {
      ...fitFor(reason, inputs, lastFullCell.current),
      lastFull: lastFullCell.current,
    };
    if (reason === "window" && yieldPending.current) {
      yieldPending.current = false;
      yieldMemory.current = rememberYield(yieldMemory.current, camRef.current, fitState.current, {
        x: fit.x,
        y: fit.y,
        scale: fit.scale,
      });
    }
    setCam({ x: fit.x, y: fit.y, scale: fit.scale });
    setFitFloor(fit.floor);
    setFitVisible(fit.visible);
    setFitRect(`${fit.rect.x},${fit.rect.y},${fit.rect.w},${fit.rect.h}`);
    setFitReason(fit.reason);
    if (kept) lastFullCell.current = kept.lastFull;
    else if (isFullFit(fit.reason)) lastFullCell.current = fit.scale * grid.gridCellSize;
    fitState.current = { ...fit, lastFull: lastFullCell.current };
    drawn.current = { scene: scene.id, ids: new Set(tokens.map((t) => t.id)) };
  };
  /**
   * FR-MAP-96, -98: the placer has settled: the layout applied, no placed window waiting for its
   * `settle`, grown windows measured; a resize refit also waits for the last `viewport` settle.
   */
  const settledReason = useRef<FitReason>("open");
  /**
   * FR-MAP-113 (BL-86): the `viewport` settle count the pending resize refit waits for (set at
   * each resize event: the settle after it). Never framed on an older settle's windows.
   */
  const resizeSince = useRef<number | undefined>(undefined);
  const settledFor = (reason: FitReason) =>
    placerSettled(
      freeRef.current,
      reason,
      { w: window.innerWidth, h: window.innerHeight },
      reason === "resize" ? resizeSince.current : undefined,
    );
  /** A resize refit whose viewport settle hasn't landed keeps waiting (FR-MAP-113). */
  const resizeHeld = () =>
    settledReason.current === "resize" &&
    resizeSince.current !== undefined &&
    freeRef.current.settles < resizeSince.current;
  /**
   * FR-MAP-61, -96: the appearance refit, after the `appear` settle. FR-MAP-90: every token already
   * inside the area and clear of every obstacle (PCs + 4 px) → the camera stays.
   */
  const [appearanceRefit] = useState(() =>
    createSettledRefit(
      () => {
        if (cameraModeRef.current !== "fitted") return;
        const boxes = fitTokensOf(tokensRef.current).flatMap((t) => {
          const b = footprintBox([t], gridRef.current);
          return b ? [{ ...b, pc: t.pc }] : [];
        });
        if (appearanceKeeps(camRef.current, boxes, obstaclesRef.current, sizeRef.current)) return;
        fitNow.current("appearance");
      },
      () => settledFor("appearance"),
    ),
  );
  /**
   * FR-MAP-96, -97, -98: the scene-open (load) fit, the yield refit and the resize refit run once
   * the placer's settle has applied (restored layout and zones, grown heights, the windows back
   * after a resize) before they frame.
   */
  const [settledFit] = useState(() =>
    createSettledRefit(
      () => {
        const reason = settledReason.current;
        if ((reason === "resize" || reason === "window") && cameraModeRef.current !== "fitted") {
          return;
        }
        fitNow.current(reason);
      },
      () => settledFor(settledReason.current),
      undefined,
      () => resizeHeld(),
    ),
  );
  useEffect(
    () => () => {
      appearanceRefit.dispose();
      settledFit.dispose();
    },
    [appearanceRefit, settledFit],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new token list, window rect set or canvas size re-arms a pending refit
  useEffect(() => {
    appearanceRefit.applied();
    settledFit.applied();
  }, [appearanceRefit, settledFit, tokens, obstacles, size]);
  /** Applies a camera event; fits now (or later, once the placer has settled). */
  const onCamera = useCallback(
    (e: CameraEvent, deferred = false, reason: FitReason = e as FitReason) => {
      const next = cameraOn(cameraModeRef.current, e);
      // FR-MAP-126: the camera is the user's now (or a full fit's): the tray's closing leaves it.
      if (endsYieldMemory(e)) {
        yieldMemory.current = null;
        yieldPending.current = false;
        yieldEnding.current = false;
      }
      cameraModeRef.current = next.mode;
      setCameraMode(next.mode);
      if (!next.fit) return;
      // Only fit events (open, fit, appearance, resize, reveal, window) fit.
      if (!deferred) fitNow.current(reason);
      else if (e === "appearance") appearanceRefit.request();
      else {
        settledReason.current = reason;
        settledFit.request();
      }
    },
    [appearanceRefit, settledFit],
  );
  // FR-SHELL-96, -108; FR-MAP-97: the base port the placer's L2b reads (the players' map yields).
  useEffect(() => {
    setFitPort({
      dryFit: (windows, reason) => {
        const inputs = fitInputs.current(windows);
        if (!inputs) return null;
        return dryFitScene(inputs, lastFullCell.current, reason);
      },
      lastFullCell: () => lastFullCell.current,
      // The placer wrote the windows; the refit frames them once they render.
      yieldRefit: (undoable) => {
        yieldPending.current = undoable === true;
        onCamera("window", true);
      },
      yieldEnded: () => {
        // A refit still waiting has nothing to undo: it frames the windows as they are by then.
        yieldPending.current = false;
        if (yieldMemory.current === null) return;
        yieldEnding.current = true;
        onCamera("window", true);
      },
    });
    return () => setFitPort(null);
  }, [onCamera]);

  return {
    cam,
    setCam,
    camRef,
    cameraMode,
    cameraModeRef,
    fitFloor,
    fitRect,
    fitVisible,
    fitReason,
    free,
    freeRef,
    obstaclesRef,
    drawn,
    sizeCams,
    fitState,
    layoutNow,
    resizeSince,
    onCamera,
  };
}
