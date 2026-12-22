// What MapCanvas hands each of its hooks. `CanvasNow` is for handlers, timers and listeners that
// outlive a render: refs set on every render, so they see what the canvas shows now.
import type { RecordStore } from "@shared/protocol/store";
import type { SceneView, TokenView } from "@shared/scenes-map/schemas";
import type Konva from "konva";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { FreeAreaState } from "../play-shell/free-area";
import type { Rect } from "../play-shell/geometry";
import type {
  Camera,
  CameraEvent,
  CameraMode,
  createSizeCameras,
  FitReason,
  FitVisible,
  SizeCamera,
} from "./camera";
import type { EffectiveGrid } from "./canvas-context";
import type { TokenDrag } from "./drag-preview";
import type { LaserSender } from "./laser";
import type { LayerContextMenu, LayerMenuContext, MenuPoint } from "./layers";
import type { MoveOverlay } from "./overlay";
import type { CanvasToolDef } from "./tools";

export interface CanvasNow {
  /** The canvas's own element, and its Konva stage (null until the element has a size). */
  box: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<Konva.Stage | null>;
  liveRef: RefObject<boolean>;
  /** The active registry tool (FR-SCN-06), and whether it draws. */
  toolDefRef: RefObject<CanvasToolDef | null>;
  drawingRef: RefObject<boolean>;
  /** Space held: the stage pans with any tool. */
  spaceRef: RefObject<boolean>;
  sceneRef: RefObject<SceneView>;
  gridRef: RefObject<EffectiveGrid>;
  /** The scene's tokens as held (not the shown cells). */
  tokensRef: RefObject<readonly TokenView[]>;
  sizeRef: RefObject<{ w: number; h: number }>;
  /** DM selection and targeting (FR-MAP-31, -33). */
  selectedRef: RefObject<ReadonlySet<string>>;
  targetingRef: RefObject<boolean>;
  /** This client's token drag in progress (FR-MAP-39), if any. */
  dragRef: RefObject<TokenDrag | null>;
}

/** The camera, what its last fit reported (the canvas's `data-fit-*`) and what the refits read. */
export interface FitCamera {
  cam: Camera;
  setCam: Dispatch<SetStateAction<Camera>>;
  camRef: RefObject<Camera>;
  cameraMode: CameraMode;
  cameraModeRef: RefObject<CameraMode>;
  fitFloor: boolean;
  fitRect: string;
  fitVisible: FitVisible;
  fitReason: FitReason;
  free: FreeAreaState;
  freeRef: RefObject<FreeAreaState>;
  obstaclesRef: RefObject<readonly Rect[]>;
  /** FR-MAP-82 / -89 (3): the token ids the last fit framed on its scene. */
  drawn: RefObject<{ scene: string; ids: ReadonlySet<string> } | null>;
  /** The fitted camera last shown at each viewport size, and the last fit's own state. */
  sizeCams: ReturnType<typeof createSizeCameras<SizeCamera>>;
  fitState: RefObject<SizeCamera | null>;
  layoutNow: RefObject<() => string>;
  /** FR-MAP-113: the `viewport` settle count the pending resize refit waits for. */
  resizeSince: RefObject<number | undefined>;
  /** Applies a camera event; fits now, or once the placer has settled (`deferred`). */
  onCamera(e: CameraEvent, deferred?: boolean, reason?: FitReason): void;
}

/** The tokens as drawn and the records the layers read. */
export interface ShownTokens {
  /** Draw order, at shown cells (move overlay applied). */
  shown: TokenView[];
  overlayRef: RefObject<MoveOverlay>;
  setOverlay: Dispatch<SetStateAction<MoveOverlay>>;
  storeRef: RefObject<RecordStore>;
  /** FR-FOG-36: a blind player; their layers read `layerStore`, without others' templates. */
  blind: boolean;
  blindRef: RefObject<boolean>;
  layerStore: RecordStore;
}

/** The presses in progress on one canvas, shared by what starts, follows and ends them. */
export interface Presses {
  /** A left press the active tool received; its release goes to the tool too. */
  toolPress: RefObject<boolean>;
  ruling: RefObject<boolean>;
  /** Left press with the Select tool: empty-canvas click detection (FR-MAP-31). */
  press: RefObject<{ x: number; y: number; onToken: boolean } | null>;
  /** DM box select in progress (FR-MAP-32). */
  boxing: RefObject<boolean>;
  laser: RefObject<LaserSender | null>;
  /** FR-MAP-71 step (4): a right press on a layer menu, waiting for its release or a 4 px drag. */
  rightRef: RefObject<{
    screen: MenuPoint;
    p: MenuPoint;
    laser: boolean;
    menu: LayerContextMenu;
    ctx: LayerMenuContext;
  } | null>;
  /** FR-SCN-58: the browser's `contextmenu` for this right press opens no token menu. */
  skipTokenMenu: RefObject<boolean>;
  /** The token node under the current touch press (its drag waits past the slop meanwhile). */
  pressNode: RefObject<Konva.Node | null>;
}
