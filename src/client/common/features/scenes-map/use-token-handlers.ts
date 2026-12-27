// What a token node calls on the canvas (`CanvasContextValue["token"]`): the live drag with its
// preview frames and probe (FR-MAP-15, -39), and clicks (FR-MAP-31).
import { cellToPx, dropCell, footprint } from "@shared/scenes-map/geometry";
import { MAP_SIGNALS, type TokenView } from "@shared/scenes-map/schemas";
import { type RefObject, useMemo } from "react";
import { leaveOnDrag } from "../walks/use-walk-glides";
import type { TokenHandlers } from "./canvas-context";
import type { CanvasNow } from "./canvas-now";
import { clearPreviews, type PreviewStore, TokenDrag } from "./drag-preview";
import { type DragProbe, probesDrag } from "./drag-probe";
import type { LongPress } from "./long-press";
import type { PointerStore } from "./pointers";
import { tokenTakesLeftPress } from "./tools";

export function useTokenHandlers(
  who: {
    client: "dm" | "player";
    myPlayerId: string | null;
    onTokenClick?(t: TokenView, toggle: boolean): void;
    onTokenDoubleClick?(t: TokenView): void;
  },
  stores: { pointers: PointerStore; previews: PreviewStore; probe: DragProbe },
  { sceneRef, gridRef, liveRef, toolDefRef, selectedRef, dragRef }: CanvasNow,
  does: {
    move(t: TokenView, col: number, row: number): Promise<unknown>;
    sendSignal(name: string, data: unknown): boolean;
    sendIntent(name: string, input: unknown): Promise<unknown>;
    longPress: LongPress;
    /** The own token a player last pressed (FR-MAP-124). */
    lastOwn: RefObject<string | null>;
    resizeRefit: RefObject<{ drop(): void } | null>;
  },
): TokenHandlers {
  const { client, myPlayerId, onTokenClick, onTokenDoubleClick } = who;
  const { pointers, previews, probe } = stores;
  const { move, sendSignal, sendIntent, longPress, lastOwn, resizeRefit } = does;
  return useMemo<TokenHandlers>(
    () => ({
      dragStart(t, node) {
        // A drag is no long-press (FR-NOTES-29).
        longPress.cancel();
        lastOwn.current = t.id;
        leaveOnDrag([t.id], sendIntent);
        const n = footprint(t.size);
        pointers.setState({
          drag: {
            tokenId: t.id,
            size: n,
            from: { col: t.col, row: t.row },
            to: { col: t.col, row: t.row },
          },
        });
        // FR-MAP-39: preview frames for others; others' previews of T are ignored meanwhile.
        dragRef.current = new TokenDrag(
          sceneRef.current.id,
          t.id,
          { col: t.col, row: t.row },
          (d) => sendSignal(MAP_SIGNALS.drag, d),
        );
        probe.start(t.id, { col: t.col, row: t.row }, probesDrag(client, t));
        previews.setState({ local: { tokenId: t.id, x: node.x(), y: node.y() } });
        if (!selectedRef.current.has(t.id)) onTokenClick?.(t, false);
        const c = node.getStage()?.container();
        if (c) c.style.cursor = "grabbing";
      },
      dragMove(t, node) {
        dragRef.current?.move(node.x(), node.y());
        previews.setState({ local: { tokenId: t.id, x: node.x(), y: node.y() } });
        const to = dropCell(gridRef.current, node.x(), node.y());
        const d = pointers.getState().drag;
        if (d && (d.to.col !== to.col || d.to.row !== to.row))
          pointers.setState({ drag: { ...d, to } });
        probe.move(to);
      },
      dragEnd(t, node) {
        pointers.setState({ drag: null });
        previews.setState({ local: null });
        clearPreviews(previews, [t.id]);
        const c = node.getStage()?.container();
        if (c) c.style.cursor = "";
        const drag = dragRef.current;
        dragRef.current = null;
        const drop = dropCell(gridRef.current, node.x(), node.y());
        // Drop → `map.moveToken`, then `end`; Esc, not live or unmoved → snap back (FR-MAP-15/28/39).
        let settled: Promise<unknown> | undefined;
        const at = drag
          ? drag.finish(drop, liveRef.current, (to) => {
              settled = move(t, to.col, to.row);
            })
          : { col: t.col, row: t.row };
        // FR-FOG-54: the dragger's sight preview lasts until the drop's ack / reject.
        probe.finish(settled);
        node.position(cellToPx(gridRef.current, at.col, at.row));
        resizeRefit.current?.drop();
      },
      click(t, toggle) {
        if (!tokenTakesLeftPress(toolDefRef.current)) return;
        // The release of a long-press that opened the menu is no click.
        if (longPress.fired) return;
        if (t.ownerPlayerId === myPlayerId) lastOwn.current = t.id;
        onTokenClick?.(t, toggle);
      },
      dblClick(t) {
        if (!tokenTakesLeftPress(toolDefRef.current)) return;
        onTokenDoubleClick?.(t);
      },
    }),
    [
      pointers,
      previews,
      probe,
      client,
      myPlayerId,
      onTokenClick,
      onTokenDoubleClick,
      move,
      sendSignal,
      sendIntent,
      longPress,
      lastOwn,
      resizeRefit,
      sceneRef,
      gridRef,
      liveRef,
      toolDefRef,
      selectedRef,
      dragRef,
    ],
  );
}
