// FR-MAP-82 (players only): a frame that newly draws tokens off-screen or under a window (or the
// toast box) refits once while the camera is `fitted`; the user's own gesture wins over it.
import type { SceneView, TokenView } from "@shared/scenes-map/schemas";
import { type RefObject, useEffect, useState } from "react";
import { pauseGate } from "../pause/gate";
import {
  createRevealRefit,
  footprintBox,
  refitsOnReveal,
  revealRefit,
  visibleArea,
} from "./camera";
import type { CanvasNow, FitCamera } from "./canvas-now";
import { tokenIdAt } from "./label-hit";
import { type PointerIntent, stagePans } from "./tools";

export function useRevealRefit(
  shown: {
    client: "dm" | "player";
    scene: SceneView;
    tokens: readonly TokenView[];
    tool: string;
  },
  { drawn, camRef, cameraModeRef, obstaclesRef, onCamera }: FitCamera,
  { stageRef, spaceRef, gridRef, sizeRef }: CanvasNow,
  /** Set here: what every press on the canvas does to a pending refit. */
  onPress: RefObject<(e: MouseEvent, intent: PointerIntent) => void>,
) {
  const { client, scene, tokens, tool } = shown;
  // FR-MAP-82 (players only): a frame that newly draws tokens off-screen or under a window (or
  // the toast box) refits once while `fitted`, after the frame is applied; a burst coalesces.
  const [reveal] = useState(() => createRevealRefit(() => onCamera("reveal")));
  useEffect(() => () => reveal.dispose(), [reveal]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a scene switch drops a pending refit
  useEffect(() => reveal.dispose(), [reveal, scene.id]);
  useEffect(() => {
    const prev = drawn.current;
    // A scene switch, or tokens before this scene's first fit has framed: that fit takes the
    // baseline (FR-MAP-89 (3)), so a token arriving after it counts as a reveal.
    if (!prev || prev.scene !== scene.id) return;
    drawn.current = { scene: scene.id, ids: new Set(tokens.map((t) => t.id)) };
    if (!refitsOnReveal(client)) return;
    const next = tokens.flatMap((t) => {
      const box = footprintBox([t], gridRef.current);
      return box ? [{ id: t.id, box }] : [];
    });
    const area = visibleArea(sizeRef.current);
    const mode = cameraModeRef.current;
    if (revealRefit(prev.ids, next, camRef.current, obstaclesRef.current, area, mode)) {
      // FR-SHELL-127: under the pause card the refit waits for resume.
      pauseGate.deferUntilResume("map.reveal", () => reveal.reveal());
    }
  }, [
    tokens,
    scene.id,
    client,
    reveal,
    drawn,
    camRef,
    cameraModeRef,
    obstaclesRef,
    gridRef,
    sizeRef,
  ]);
  /**
   * FR-MAP-82: a press on the canvas (capture phase, before Konva and the tools). The user wins:
   * a pan gesture (middle button; left on empty canvas where the stage pans) marks the camera
   * `moved` at its start and cancels a pending reveal refit; a press on a token or for a tool
   * cancels it and re-arms it at the release (the drop), the camera still `fitted`.
   */
  onPress.current = (e, intent) => {
    if (!refitsOnReveal(client) || intent === "ignore") return;
    if (intent === "pan") {
      reveal.gesture();
      onCamera("pan");
      return;
    }
    if (e.button !== 0) return;
    const stage = stageRef.current;
    let onToken = false;
    if (stage) {
      stage.setPointersPositions(e);
      const p = stage.getPointerPosition();
      // FR-MAP-89 (1): the token or its label row (name, marker, badges).
      onToken = p !== null && tokenIdAt(stage, p) !== null;
    }
    if (intent === "canvas" && !onToken && stagePans(tool, spaceRef.current)) {
      reveal.gesture();
      onCamera("pan");
    } else {
      reveal.press();
    }
  };
  useEffect(() => {
    const up = () => reveal.release();
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [reveal]);
  return reveal;
}
