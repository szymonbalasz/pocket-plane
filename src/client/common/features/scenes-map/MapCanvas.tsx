// The base-layer canvas (MAP §7), shared by both clients: a react-konva Stage with the layer registry
// (FR-MAP-29) and the canvas tool core (FR-SCN-06). No feature logic: the server decides. This file
// only wires the hooks beside it; their call order is the effects' order, so keep it:
// - `use-canvas-now`: refs to what the canvas shows now, presses in progress, stores.
// - `use-fit-camera`, `use-middle-pan`, `use-fit-triggers`, `use-reveal-refit`: the camera (FR-MAP-12,
//   -44) and what moves it.
// - `use-shown-tokens`, `use-token-moves`, `use-long-press`, `use-token-handlers`: the tokens as
//   drawn, their moves (FR-MAP-15, -124), menus by touch, drags and clicks.
// - `use-map-signals`, `use-gestures`, `use-tool-dispatch`: signals in (FR-MAP-25), how presses end
//   (FR-MAP-31, -32), Space and the active tool. Presses start in `stage-handlers` (FR-MAP-71).
import type { SceneView, TokenView } from "@shared/scenes-map/schemas";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Stage } from "react-konva";
import { SyncContext, useSendSignal } from "../../sync/store";
import { FogBlindChip } from "../fog-of-war/BlindChip";
import { useWalkGlides } from "../walks/use-walk-glides";
import {
  CanvasContext,
  type CanvasContextValue,
  type EffectiveGrid,
  gridOf,
} from "./canvas-context";
import { canvasLayers } from "./canvas-layers";
import { canvasTools } from "./canvas-tools";
import { definitionDrop } from "./definition-drop";
import { useLive, useMapIntent } from "./intents";
import { layerNodes } from "./layer-nodes";
import { layerSlots, stageLayers } from "./layers";
import { selfOf } from "./mark-colors";
import type { MiddlePan } from "./middle-pan";
import { stageHandlers } from "./stage-handlers";
import { useCanvasColors } from "./theme";
import { useLayerToggles, useMapTool } from "./tool-store";
import { activeTool, isDrawing, type PointerIntent, stagePans, type ToolPointer } from "./tools";
import { useCanvasNow, useCanvasStores, useElementSize, usePresses } from "./use-canvas-now";
import { useFitCamera } from "./use-fit-camera";
import { useFitTriggers } from "./use-fit-triggers";
import { useGestures } from "./use-gestures";
import { useLongPress } from "./use-long-press";
import { useMapSignals } from "./use-map-signals";
import { useMiddlePan } from "./use-middle-pan";
import { useRevealRefit } from "./use-reveal-refit";
import { useShownTokens } from "./use-shown-tokens";
import { useTokenHandlers } from "./use-token-handlers";
import { useTokenMoves } from "./use-token-moves";
import { useSpacePan, useToolDispatch } from "./use-tool-dispatch";

export interface MapCanvasProps {
  client: "dm" | "player";
  scene: SceneView;
  /** Tokens of `scene` the client holds. */
  tokens: readonly TokenView[];
  myPlayerId: string | null;
  /** Ping, pull and laser on (DM: only while the viewed scene is the active one, FR-MAP-08). */
  signalsOn: boolean;
  /** Grid preview while the DM edits it (FR-MAP-10). */
  gridOverride?: EffectiveGrid | null;
  /** DM selection (FR-MAP-31); absent on the player client (no selection). */
  selectedTokenIds?: readonly string[];
  /** FR-MAP-33: crosshair cursor, token drag off. */
  targeting?: boolean;
  /** DM: left click on a token; `toggle` = Ctrl, ⌘ or Shift held. Also a drag start of an unselected token. */
  onTokenClick?(t: TokenView, toggle: boolean): void;
  /** DM: a click (< 4 px travel) on empty canvas with the Select tool. */
  onEmptyClick?(): void;
  /** DM: Ctrl/⌘/Shift + left-drag on empty canvas; the ids whose footprint centre is inside. */
  onBoxSelect?(tokenIds: string[]): void;
  /** Right-click (long-press on touch) on a token: DM FR-MAP-18; player FR-NOTES-29. */
  onTokenMenu?(t: TokenView, at: { x: number; y: number }): void;
  /** Player: the token has a menu (FR-NOTES-29); absent → none. The DM's tokens always do. */
  hasTokenMenu?(t: TokenView): boolean;
  onTokenDoubleClick?(t: TokenView): void;
  /** DM: a Creatures row dropped on the canvas (FR-MAP-13); the pointer cell = top-left. */
  onDropDefinition?(definitionId: string, cell: { col: number; row: number }): void;
  /**
   * DM: the scene's tokens are still loading (ADR-0041): "Loading scene…" shows and the
   * scene-open fit (FR-MAP-44) waits for them.
   */
  loading?: boolean;
}

/**
 * FR-MAP-12 / OQ-MAP-45: the mounted canvases' middle pans. Konva ends any drag on a window
 * `mouseup` (capture); this guard is registered when the module loads, before any Stage exists,
 * so it runs first and keeps a middle release from ending a left drag (or reaching anyone while
 * a middle pan runs).
 */
const middlePans = new Set<MiddlePan>();
if (typeof window !== "undefined") {
  window.addEventListener(
    "mouseup",
    (e) => {
      let take = false;
      for (const p of middlePans) take = p.release(e) || take;
      if (take) e.stopImmediatePropagation();
    },
    true,
  );
}

export function MapCanvas(props: MapCanvasProps) {
  const { client, scene, tokens, myPlayerId, signalsOn } = props;
  /** This client's person: own pings and laser draw in the own colour (FR-MAP-68, -69). */
  const self = useMemo(() => selfOf(client, myPlayerId), [client, myPlayerId]);
  const syncStore = useContext(SyncContext);
  const box = useRef<HTMLDivElement>(null);
  const size = useElementSize(box);
  const colors = useCanvasColors();
  const tool = useMapTool((s) => s.tool);
  const live = useLive();
  // ---- canvas tools (FR-SCN-06): the active registry tool, if any, and Space-to-pan ----
  const toolDef = useMemo(() => activeTool(canvasTools, tool, client), [tool, client]);
  const drawing = isDrawing(toolDef);
  const [space, setSpace] = useState(false);
  /** The pointer is over the canvas (Space pans then even while a button has focus). */
  const overMap = useRef(false);
  useEffect(() => useMapTool.setState({ client }), [client]);
  const sendIntent = useMapIntent();
  const sendSignal = useSendSignal();
  /** A stage pointer event as the active tool receives it (FR-SCN-06). */
  const toolPointerRef = useRef<(evt: MouseEvent) => ToolPointer | null>(() => null);
  const stores = useCanvasStores(sendIntent);
  const { pointers, previews, probe } = stores;
  const grid = props.gridOverride ?? gridOf(scene);
  const loading = props.loading === true;
  const targeting = props.targeting ?? false;
  const selectedIds = props.selectedTokenIds;
  const selected = useMemo(() => new Set(selectedIds ?? []), [selectedIds]);
  const now = useCanvasNow(box, {
    live,
    toolDef,
    drawing,
    space,
    scene,
    grid,
    tokens,
    size,
    selected,
    targeting,
  });
  const { stageRef } = now;
  const presses = usePresses();
  /** FR-MAP-82: what a press on the canvas does to a pending reveal refit. */
  const revealPress = useRef((_e: MouseEvent, _intent: PointerIntent) => {});

  // ---- camera (FR-MAP-12, -44, -45): fit the tokens into the free area ----
  const camera = useFitCamera({ client, scene, tokens, grid, size }, now);
  const { cam, setCam, onCamera, cameraMode } = camera;
  const { fitFloor, fitRect, fitVisible, fitReason } = camera;
  // FR-MAP-12 (sprint 4): the middle mouse pans with any tool, before Konva and the tools.
  const { pan, panning } = useMiddlePan(camera, now, revealPress, middlePans);
  const resizeRefit = useFitTriggers(scene.id, size, loading, camera, now);
  const reveal = useRevealRefit({ client, scene, tokens, tool }, camera, now, revealPress);

  // ---- the tokens as drawn (FR-MAP-15, -40) and what the layers read (FR-FOG-36) ----
  const drawnTokens = useShownTokens({ client, scene, tokens, myPlayerId }, previews, probe);
  const { shown, blind, layerStore } = drawnTokens;

  const { canMove, move, lastOwn } = useTokenMoves(
    { client, sceneId: scene.id, myPlayerId, size, live, targeting },
    stores,
    camera,
    drawnTokens,
    now,
    presses,
    sendIntent,
  );
  // ---- FR-NOTES-29 / FR-MAP-18: a long-press on a token (touch) opens its token menu ----
  const { longPress, endPress } = useLongPress(props.onTokenMenu, live, now, presses);

  const { onTokenClick, onTokenDoubleClick } = props;
  const tokenHandlers = useTokenHandlers(
    { client, myPlayerId, onTokenClick, onTokenDoubleClick },
    stores,
    now,
    { move, sendSignal, sendIntent, longPress, lastOwn, resizeRefit },
  );

  useMapSignals(
    { client, sceneId: scene.id, size },
    { pointers, previews },
    camera,
    drawnTokens,
    now,
  );

  // After `useShownTokens`, whose frame handler drops the previews of what changed.
  useWalkGlides(
    { kind: "map", sceneId: scene.id, grid },
    previews,
    (id) => now.dragRef.current?.tokenId === id,
  );

  const signalsLive = signalsOn && live;
  const { onEmptyClick, onBoxSelect } = props;
  useGestures(
    { client, self, onEmptyClick, onBoxSelect },
    pointers,
    drawnTokens,
    now,
    presses,
    toolPointerRef,
  );

  // ---- canvas tools (FR-SCN-06, FR-FOG-17) ----
  useSpacePan(setSpace, now, overMap);
  useToolDispatch(
    { client, sceneId: scene.id, toolDef, live },
    now,
    presses,
    toolPointerRef,
    sendIntent,
    sendSignal,
  );

  const ctx: CanvasContextValue = {
    client,
    scene,
    grid,
    tokens: shown,
    cam,
    colors,
    pointers,
    previews,
    probe,
    tool,
    activeTool: toolDef,
    drawing,
    live,
    myPlayerId,
    selected,
    targeting,
    store: layerStore,
    canMove,
    token: tokenHandlers,
  };

  const onStage = stageHandlers(
    {
      ctx,
      tokens,
      self,
      signalsLive,
      sendSignal,
      setCam,
      onCamera,
      pan,
      reveal,
      longPress,
      endPress,
      toolPointerRef,
      onTokenMenu: props.onTokenMenu,
      hasTokenMenu: props.hasTokenMenu,
      onBoxSelect,
    },
    now,
    presses,
  );

  // FR-SCN-02/03/05: this client's layers; DM toggles that are off drop theirs. FR-MAP-29: in at
  // most four Konva layers (BL-07).
  const layersOff = useLayerToggles((s) => s.off);
  const layers = useMemo(
    () => stageLayers(layerSlots(canvasLayers, client, layersOff)),
    [client, layersOff],
  );

  const { onDropDefinition } = props;
  const drop = definitionDrop(live, now, onDropDefinition);

  return (
    <div
      ref={box}
      data-testid="map-canvas"
      role="application"
      aria-label="Map canvas"
      // FR-SHELL-83: a press on the map takes focus off the last control clicked.
      tabIndex={-1}
      onPointerDown={(e) => e.currentTarget.focus({ preventScroll: true })}
      data-scene-id={scene.id}
      data-tool={tool}
      data-drawing={drawing}
      data-space-pan={space}
      data-panning={panning ? "middle" : undefined}
      data-targeting={targeting}
      onPointerEnter={() => {
        overMap.current = true;
      }}
      onPointerLeave={() => {
        overMap.current = false;
      }}
      data-camera={cameraMode}
      data-cell-px={Math.round(cam.scale * grid.gridCellSize)}
      data-fit-floor={fitFloor}
      data-fit-visible={fitVisible}
      data-fit-rect={fitRect}
      data-fit-reason={fitReason}
      data-loading={loading}
      className="absolute inset-0 outline-none"
      style={{
        cursor: panning
          ? "grabbing"
          : space
            ? "grab"
            : toolDef
              ? (toolDef.cursor ?? "crosshair")
              : tool === "select" && !targeting
                ? undefined
                : "crosshair",
      }}
      onContextMenu={(e) => e.preventDefault()}
      {...drop}
    >
      {size.w > 0 && (
        <Stage
          ref={stageRef}
          width={size.w}
          height={size.h}
          x={cam.x}
          y={cam.y}
          scaleX={cam.scale}
          scaleY={cam.scale}
          draggable={stagePans(tool, space)}
          onDragEnd={(e) => {
            const stage = stageRef.current;
            if (!stage || e.target !== stage) return;
            setCam((c) => ({ ...c, x: stage.x(), y: stage.y() }));
            onCamera("pan");
          }}
          {...onStage}
        >
          <SyncContext.Provider value={syncStore}>
            <CanvasContext.Provider value={ctx}>{layerNodes(layers)}</CanvasContext.Provider>
          </SyncContext.Provider>
        </Stage>
      )}
      <FogBlindChip blind={blind} />
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            data-testid="map-scene-loading"
            role="status"
            className="rounded-md bg-background/90 px-3 py-1.5 text-sm text-muted-foreground shadow-sm"
          >
            Loading scene…
          </span>
        </div>
      )}
    </div>
  );
}
