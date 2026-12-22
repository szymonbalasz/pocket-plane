// Canvas tools on the stage (FR-SCN-06, FR-FOG-17): Space held pans with any tool, a stage event as
// the active tool receives it, and when the tool drops a gesture in progress.
import { pxToVertex } from "@shared/scene-tools/geometry";
import { pxToCell } from "@shared/scenes-map/geometry";
import { type RefObject, useEffect, useRef } from "react";
import { isKeyboardFocus, spaceAction, trackFocusModality } from "../play-shell/keys";
import type { CanvasNow, Presses } from "./canvas-now";
import type { CanvasToolDef, ToolPointer } from "./tools";

/**
 * Space + drag pans with any tool; typing in a field keeps Space. A focused control presses on
 * Space when Tab put focus there or the pointer is off the map; focused by the pointer (e.g. a
 * fog bar toggle just clicked) with the pointer over the map, Space pans and never presses it
 * (FR-SHELL-83, #199, FR-FOG-17).
 */
export function useSpacePan(
  setSpace: (on: boolean) => void,
  { spaceRef }: CanvasNow,
  /** The pointer is over the canvas (Space pans then even while a button has focus). */
  overMap: RefObject<boolean>,
) {
  /** Space taken for a pan (from a focused control too): its keyup must not click it either. */
  const spaceTaken = useRef(false);
  useEffect(() => {
    trackFocusModality(document);
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const opts = { keyboard: isKeyboardFocus(e.target), overMap: overMap.current };
      if (spaceAction(e.target, opts) === "browser") return;
      e.preventDefault();
      spaceTaken.current = true;
      if (!spaceRef.current) setSpace(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (spaceTaken.current) e.preventDefault();
      spaceTaken.current = false;
      setSpace(false);
    };
    const blur = () => {
      spaceTaken.current = false;
      setSpace(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [setSpace, spaceRef, overMap]);
}

export function useToolDispatch(
  shown: {
    client: "dm" | "player";
    sceneId: string;
    toolDef: CanvasToolDef | null;
    live: boolean;
  },
  { stageRef, sceneRef, gridRef, toolDefRef }: CanvasNow,
  { toolPress }: Presses,
  /** Set here: a stage pointer event as the active tool receives it. */
  toolPointerRef: RefObject<(evt: MouseEvent) => ToolPointer | null>,
  sendIntent: (name: string, payload: unknown) => Promise<unknown>,
  sendSignal: (name: string, data: unknown) => boolean,
) {
  const { client, sceneId, toolDef, live } = shown;
  toolPointerRef.current = (evt) => {
    const stage = stageRef.current;
    if (!stage) return null;
    stage.setPointersPositions(evt);
    const p = stage.getRelativePointerPosition();
    if (!p) return null;
    const g = gridRef.current;
    return {
      x: p.x,
      y: p.y,
      cell: pxToCell(g, p.x, p.y),
      vertex: pxToVertex(g, p.x, p.y),
      screen: { x: evt.clientX, y: evt.clientY },
      button: evt.button,
      ctrl: evt.ctrlKey || evt.metaKey,
      shift: evt.shiftKey,
      alt: evt.altKey,
      clicks: evt.detail,
      client,
      scene: sceneRef.current,
      grid: g,
      intent: sendIntent,
      signal: sendSignal,
    };
  };
  // A gesture in progress is dropped on a tool switch, a scene switch, leaving `live` and unmount
  // (FR-SCN-34, FR-FOG-22).
  useEffect(
    () => () => {
      toolPress.current = false;
      toolDef?.pointer?.cancel?.("tool");
    },
    [toolDef, toolPress],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a scene switch drops the gesture.
  useEffect(
    () => () => {
      toolPress.current = false;
      toolDefRef.current?.pointer?.cancel?.("scene");
    },
    [sceneId, toolPress, toolDefRef],
  );
  useEffect(() => {
    if (live) return;
    toolPress.current = false;
    toolDefRef.current?.pointer?.cancel?.("live");
  }, [live, toolPress, toolDefRef]);
}
