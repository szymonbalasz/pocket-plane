// Battle scenes' `mapn-notes` layer (FR-MAPN-18): order 46 in the Konva layer `top`, above fog,
// tokens and their labels, below template labels, drawing previews and pointers. A note shows on
// every map variant of its scene (FR-MAPN-22: it belongs to the scene). Its right-click menu
// (FR-MAPN-20) is marked `first`: a pin goes ahead of the DM's token menu and of a player's
// "nothing" on a token, under every tool (FR-SCN-58's seam, FR-MAP-71 step 4).
import { MAP_NOTE_TYPE } from "@shared/map-notes/schemas";
import { useMemo } from "react";
import { useSync } from "../../sync/store";
import { DM_ONLY_SWITCH } from "../scene-tools/layer-switches";
import { useCanvas } from "../scenes-map/canvas-context";
import type { LayerContextMenu, LayerMenuContext } from "../scenes-map/layers";
import { useLayerToggles } from "../scenes-map/tool-store";
import { battleSpace, type NoteSpace, noteAt, notesOn } from "./logic";
import { measureTitle } from "./measure";
import { NotePins } from "./NotePins";
import { notesShownFor, useNotesShown } from "./shown";
import { openMenu } from "./store";
import { MAPN_TOOL_ID } from "./tool-id";

function spaceOf(ctx: Pick<LayerMenuContext, "grid" | "scene">): NoteSpace {
  return battleSpace({
    mapWidth: ctx.scene.mapWidth,
    mapHeight: ctx.scene.mapHeight,
    gridCellSize: ctx.grid.gridCellSize,
    gridOffsetX: ctx.grid.gridOffsetX,
    gridOffsetY: ctx.grid.gridOffsetY,
  });
}

export function MapNotesLayer() {
  const ctx = useCanvas();
  const { client, scene, grid, cam, colors, live, myPlayerId, tool, activeTool } = ctx;
  const byId = useSync((s) => s.store.records[MAP_NOTE_TYPE]);
  const [showNotes] = useNotesShown();
  const dmOnlyOff = useLayerToggles((s) => s.off[DM_ONLY_SWITCH.key] === true);
  const notes = useMemo(
    () => notesOn(byId, scene.id, { client, showNotes, dmOnlyOff }),
    [byId, scene.id, client, showNotes, dmOnlyOff],
  );
  const { mapWidth, mapHeight } = scene;
  const { gridCellSize, gridOffsetX, gridOffsetY } = grid;
  const space = useMemo(
    () => battleSpace({ mapWidth, mapHeight, gridCellSize, gridOffsetX, gridOffsetY }),
    [mapWidth, mapHeight, gridCellSize, gridOffsetX, gridOffsetY],
  );
  const noteTool = activeTool?.id === MAPN_TOOL_ID;
  return (
    <NotePins
      client={client}
      sceneId={scene.id}
      notes={notes}
      space={space}
      scale={cam.scale}
      colors={colors}
      live={live}
      myPlayerId={myPlayerId}
      takesLeft={tool === "select" || noteTool}
      selectTool={tool === "select"}
      ownRightClick={false}
    />
  );
}

/** The notes a right press can hit: the drawn ones (Show map notes, DM-only items). */
function menuNoteAt(p: { x: number; y: number }, ctx: LayerMenuContext) {
  const notes = notesOn(ctx.store.records[MAP_NOTE_TYPE], ctx.scene.id, {
    client: ctx.client,
    showNotes: notesShownFor(ctx.store.you?.campaignId),
    dmOnlyOff: ctx.off[DM_ONLY_SWITCH.key] === true,
  });
  return noteAt(p, notes, spaceOf(ctx), ctx.cam.scale, measureTitle);
}

/** FR-MAPN-20: Open, Edit, Show / Hide, Delete where allowed (the menu decides which). */
export const mapNotesContextMenu: LayerContextMenu = {
  first: () => true,
  hit: (p, ctx) => menuNoteAt(p, ctx) !== null,
  open(p, screen, ctx) {
    const n = menuNoteAt(p, ctx);
    if (n) openMenu(n.id, screen);
  },
};
