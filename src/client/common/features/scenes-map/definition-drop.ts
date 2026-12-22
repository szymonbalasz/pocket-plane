// A Creatures row dropped on the DM's canvas (FR-MAP-13): the pointer cell is the token's top-left.
import { DEFINITION_DRAG_MIME, DefinitionDragData } from "@shared/entities/schemas";
import { pxToCell } from "@shared/scenes-map/geometry";
import type * as React from "react";
import type { CanvasNow } from "./canvas-now";

/** The canvas element's drag-and-drop handlers. */
export function definitionDrop(
  live: boolean,
  { stageRef, gridRef }: CanvasNow,
  onDropDefinition?: (definitionId: string, cell: { col: number; row: number }) => void,
) {
  const acceptsDrop = (e: React.DragEvent) =>
    onDropDefinition !== undefined && live && e.dataTransfer.types.includes(DEFINITION_DRAG_MIME);
  return {
    onDragOver(e: React.DragEvent) {
      if (!acceptsDrop(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    onDrop(e: React.DragEvent) {
      if (!acceptsDrop(e)) return;
      e.preventDefault();
      const parsed = (() => {
        try {
          return DefinitionDragData.safeParse(
            JSON.parse(e.dataTransfer.getData(DEFINITION_DRAG_MIME)),
          );
        } catch {
          return null;
        }
      })();
      const stage = stageRef.current;
      if (!parsed?.success || !stage) return;
      stage.setPointersPositions(e.nativeEvent);
      const p = stage.getRelativePointerPosition();
      if (!p) return;
      onDropDefinition?.(parsed.data.definitionId, pxToCell(gridRef.current, p.x, p.y));
    },
  };
}
