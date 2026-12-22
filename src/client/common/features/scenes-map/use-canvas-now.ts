// What MapCanvas makes once and hands to its other hooks: the element's size, the refs to what it
// shows now, the presses in progress and its three stores. Shapes: `canvas-now.ts`.
import { MAP_INTENTS, type SceneView, type TokenView } from "@shared/scenes-map/schemas";
import type Konva from "konva";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { EffectiveGrid } from "./canvas-context";
import type { CanvasNow, Presses } from "./canvas-now";
import { createPreviewStore, type TokenDrag } from "./drag-preview";
import { DragProbe } from "./drag-probe";
import { createPointerStore } from "./pointers";
import type { CanvasToolDef } from "./tools";

export function useElementSize(ref: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** A ref that holds the latest render's `value`. */
function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export function useCanvasNow(
  box: RefObject<HTMLDivElement | null>,
  shown: {
    live: boolean;
    toolDef: CanvasToolDef | null;
    drawing: boolean;
    space: boolean;
    scene: SceneView;
    grid: EffectiveGrid;
    tokens: readonly TokenView[];
    size: { w: number; h: number };
    selected: ReadonlySet<string>;
    targeting: boolean;
  },
): CanvasNow {
  return {
    box,
    stageRef: useRef<Konva.Stage>(null),
    liveRef: useLatest(shown.live),
    toolDefRef: useLatest(shown.toolDef),
    drawingRef: useLatest(shown.drawing),
    spaceRef: useLatest(shown.space),
    sceneRef: useLatest(shown.scene),
    gridRef: useLatest(shown.grid),
    tokensRef: useLatest(shown.tokens),
    sizeRef: useLatest(shown.size),
    selectedRef: useLatest(shown.selected),
    targetingRef: useLatest(shown.targeting),
    dragRef: useRef<TokenDrag | null>(null),
  };
}

export function usePresses(): Presses {
  return {
    toolPress: useRef(false),
    ruling: useRef(false),
    press: useRef<{ x: number; y: number; onToken: boolean } | null>(null),
    boxing: useRef(false),
    laser: useRef(null),
    rightRef: useRef(null),
    skipTokenMenu: useRef(false),
    pressNode: useRef<Konva.Node | null>(null),
  };
}

/** Ruler, pings and trails; drag previews; and the probe of this client's own drag. */
export function useCanvasStores(sendIntent: (name: string, payload: unknown) => Promise<unknown>) {
  const sendIntentRef = useRef(sendIntent);
  sendIntentRef.current = sendIntent;
  const [pointers] = useState(createPointerStore);
  const [previews] = useState(createPreviewStore);
  /** FR-MAP-39 (sprint 4, seams S1): `map.checkMove` per previewed cell; hints to subscribers. */
  const [probe] = useState(
    () =>
      new DragProbe({
        check: (tokenId, to) =>
          sendIntentRef.current(MAP_INTENTS.checkMove, { tokenId, col: to.col, row: to.row }),
        now: () => performance.now(),
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      }),
  );
  return { pointers, previews, probe };
}
