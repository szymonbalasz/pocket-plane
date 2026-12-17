// Overviews' pins (FR-MAPN-18): above every item, on the overview's top layer, both clients.
// Players get a pin click, drag and menu here too (OQ-MAPN-07 amends OVW §7). No layer menus on
// overviews: the pin opens its own right-click menu, ahead of the active tool's.
import { MAP_NOTE_TYPE } from "@shared/map-notes/schemas";
import { useMemo } from "react";
import { useSync } from "../../sync/store";
import {
  SELECT_TOOL_ID,
  useOverviewCanvas,
  useOverviewTool,
} from "../overview-scenes/overview-canvas-context";
import { useOverviewEditor } from "../overview-scenes/overview-editor";
import { DM_ONLY_SWITCH } from "../scene-tools/layer-switches";
import { useLayerToggles } from "../scenes-map/tool-store";
import { notesOn, overviewSpace } from "./logic";
import { NotePins } from "./NotePins";
import { useNotesShown } from "./shown";
import { MAPN_TOOL_ID } from "./tool-id";

export function OverviewNotesLayer() {
  const { client, overviewId, colors, live, myPlayerId } = useOverviewCanvas();
  const scale = useOverviewEditor((s) => s.view.scale);
  const tool = useOverviewTool((s) => s.tool);
  const byId = useSync((s) => s.store.records[MAP_NOTE_TYPE]);
  const [showNotes] = useNotesShown();
  const dmOnlyOff = useLayerToggles((s) => s.off[DM_ONLY_SWITCH.key] === true);
  const notes = useMemo(
    () => notesOn(byId, overviewId, { client, showNotes, dmOnlyOff }),
    [byId, overviewId, client, showNotes, dmOnlyOff],
  );
  return (
    <NotePins
      client={client}
      sceneId={overviewId}
      notes={notes}
      space={overviewSpace}
      scale={scale > 0 ? scale : 1}
      colors={colors}
      live={live}
      myPlayerId={myPlayerId}
      takesLeft={tool === SELECT_TOOL_ID || tool === MAPN_TOOL_ID}
      selectTool={tool === SELECT_TOOL_ID}
      ownRightClick
    />
  );
}
