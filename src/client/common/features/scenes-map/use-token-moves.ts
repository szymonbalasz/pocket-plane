// Moving tokens (FR-MAP-15, -28, -124): whom this client may move, the optimistic move with its
// intent, the arrow keys, and a drag that ends because the connection or the canvas went away.
import { cellToPx, overlapsMap } from "@shared/scenes-map/geometry";
import { MAP_INTENTS, type TokenView } from "@shared/scenes-map/schemas";
import { useCallback, useEffect, useRef } from "react";
import { footprintBox, visibleArea } from "./camera";
import type { CanvasNow, FitCamera, Presses, ShownTokens } from "./canvas-now";
import type { PreviewStore } from "./drag-preview";
import type { DragProbe } from "./drag-probe";
import { toastReject } from "./intents";
import { grownBy, ownKeyTarget, panToShow, useArrowSteps } from "./key-move";
import { settleMove, shownCell, startMove } from "./overlay";
import type { PointerStore } from "./pointers";
import { useMapTool } from "./tool-store";

export function useTokenMoves(
  shown: {
    client: "dm" | "player";
    sceneId: string;
    myPlayerId: string | null;
    size: { w: number; h: number };
    live: boolean;
    /** FR-MAP-33: token drag off. */
    targeting: boolean;
  },
  stores: { pointers: PointerStore; previews: PreviewStore; probe: DragProbe },
  { cam, setCam, onCamera }: FitCamera,
  { overlayRef, setOverlay }: ShownTokens,
  { stageRef, liveRef, sceneRef, gridRef, tokensRef, selectedRef, dragRef }: CanvasNow,
  { boxing, laser, rightRef }: Presses,
  sendIntent: (name: string, payload: unknown) => Promise<unknown>,
) {
  const { client, sceneId, myPlayerId, size, live, targeting } = shown;
  const { pointers, previews, probe } = stores;
  // ---- FR-MAP-28: a drag in progress when the connection drops snaps back, unsent ----
  useEffect(() => {
    if (live) return;
    for (const n of stageRef.current?.find(".map-token") ?? []) {
      if (n.isDragging()) n.stopDrag();
    }
    // Safety net: a drag whose `dragend` never reached `dragEnd` would repeat its preview frame
    // forever once live again; end it here and put the token back on its cell.
    const left = dragRef.current;
    if (left) {
      dragRef.current = null;
      left.abort();
      const node = stageRef.current?.find(".map-token").find((n) => n.id() === left.tokenId);
      node?.position(cellToPx(gridRef.current, left.from.col, left.from.row));
      previews.setState({ local: null });
    }
    pointers.setState({ drag: null });
    probe.clear();
    laser.current = null;
    rightRef.current = null;
  }, [live, pointers, previews, probe, stageRef, dragRef, gridRef, laser, rightRef]);
  // Unmount mid-drag: no more frames or checks from this canvas.
  useEffect(
    () => () => {
      dragRef.current?.abort();
      probe.clear();
    },
    [probe, dragRef],
  );

  const canMove = useCallback(
    (t: TokenView) =>
      !targeting && (client === "dm" || (myPlayerId !== null && t.ownerPlayerId === myPlayerId)),
    [client, myPlayerId, targeting],
  );
  const move = useCallback(
    (t: TokenView, col: number, row: number) => {
      const { overlay: next, key } = startMove(overlayRef.current, t.id, col, row);
      overlayRef.current = next;
      setOverlay(next);
      const settle = () => setOverlay((o) => settleMove(o, t.id, key));
      const sent = sendIntent(MAP_INTENTS.moveToken, { tokenId: t.id, col, row });
      sent.then(settle, (err) => {
        settle();
        toastReject(err);
      });
      return sent;
    },
    [sendIntent, overlayRef, setOverlay],
  );

  // ---- FR-MAP-124: arrow keys move what a drag would, a cell a press ----
  /** The own token a player last pressed; their keys move it (they have no selection). */
  const lastOwn = useRef<string | null>(null);
  const keyTargets = (): TokenView[] => {
    const movable = tokensRef.current.filter(canMove);
    if (client === "dm") return movable.filter((t) => selectedRef.current.has(t.id));
    const own = ownKeyTarget(movable, lastOwn.current);
    return own ? [own] : [];
  };
  useArrowSteps(
    sceneId,
    () => liveRef.current && useMapTool.getState().tool === "select" && keyTargets().length > 0,
    (step) => {
      if (!liveRef.current || useMapTool.getState().tool !== "select") return null;
      if (dragRef.current || boxing.current) return null;
      // The overlay holds the last step until the render showing its record.
      const moved = keyTargets().map((t) => {
        const at = shownCell(overlayRef.current, t);
        return { t, col: at.col + step.dx, row: at.row + step.dy };
      });
      // At the map's edge nothing moves, and a group keeps its shape (FR-MAP-14).
      if (moved.some((m) => !overlapsMap(sceneRef.current, m.col, m.row, m.t.size))) return null;
      const grid = gridRef.current;
      const seen = footprintBox(
        moved.map((m) => ({ col: m.col, row: m.row, size: m.t.size })),
        grid,
      );
      const next = seen ? panToShow(cam, grownBy(seen, grid.gridCellSize), visibleArea(size)) : cam;
      if (next !== cam) {
        setCam(next);
        onCamera("pan");
      }
      return Promise.all(moved.map((m) => move(m.t, m.col, m.row)));
    },
  );

  return { canMove, move, lastOwn };
}
