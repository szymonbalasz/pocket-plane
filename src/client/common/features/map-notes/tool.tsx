// FR-MAPN-01: the Note tool, both clients, on battle scenes (`canvas-tools.ts`) and overviews
// (`overview-tools.ts`). A click on the canvas opens the note form at that point (a form already
// placing a note moves there and keeps its text); the tool stays on. Esc closes the form. Not live:
// the rail turns the tool off; an open form keeps its text (MAPN §11). The panel holds the
// player's Show map notes switch (FR-MAPN-21; the DM's is in the Layers popover, and here too for
// overviews, which have no Layers popover). Kept light: the rail loads it eagerly.
import { MapPinPlusIcon } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import { Switch } from "../../components/ui/menus";
import { Label } from "../../components/ui/primitives";
import type { OverviewToolDef } from "../overview-scenes/overview-tools";
import { isClick } from "../scenes-map/selection-logic";
import type { CanvasToolDef, ToolCancelReason } from "../scenes-map/tools";
import { battleSpace, overviewSpace } from "./logic";
import { useNotesShown } from "./shown";
import { closeForm, openPlaceForm, useMapNotesUi } from "./store";
import { MAPN_TOOL_ID } from "./tool-id";

export const OUTSIDE_MAP = "Outside the map";

function NoteToolIcon(props: { className?: string }) {
  return <MapPinPlusIcon data-testid="mapn-tool" {...props} />;
}

/** FR-MAPN-21: the Show map notes switch (also the DM's Layers popover row). */
export function ShowNotesSwitch() {
  const [on, setOn] = useNotesShown();
  // Its own id per mount: the DM may have the Layers popover and the Note panel open at once.
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="text-xs">
        Show map notes
      </Label>
      <Switch id={id} data-testid="mapn-layers-switch" checked={on} onCheckedChange={setOn} />
    </div>
  );
}

function NoteToolPanel() {
  return (
    // Its own surface, like every tool panel (AoE, Add image): the rail's host draws none.
    <div
      className="flex w-56 flex-col gap-2 rounded-md border bg-background/95 p-2 shadow-md backdrop-blur"
      data-testid="mapn-tool-panel"
    >
      <p className="text-xs text-muted-foreground">Click the map to add a map note.</p>
      <ShowNotesSwitch />
    </div>
  );
}

/** A kit dialog, menu or list is open (From library, the icon tooltips' menus): its Esc first. */
const OPEN_OVERLAY = '[role="dialog"][data-state="open"], [role="menu"], [role="listbox"]';

/**
 * Esc closes an open form (true: Esc stops here), unless a dialog or menu is open over it; other
 * reasons (a tool switch, leaving live, a scene switch) keep it (MAPN §11).
 */
export function cancelNoteTool(
  reason: ToolCancelReason | "escape" | "tool" | "live",
  overlayOpen: () => boolean = () =>
    typeof document !== "undefined" && document.querySelector(OPEN_OVERLAY) !== null,
): boolean {
  if (reason !== "escape" || !useMapNotesUi.getState().form || overlayOpen()) return false;
  closeForm();
  return true;
}

const HINT = "Click the map to pin a map note";

/** Battle scenes: grid units inside the map (FR-MAPN-02). */
export const mapNoteTool: CanvasToolDef = {
  id: MAPN_TOOL_ID,
  label: "Map note",
  icon: NoteToolIcon,
  clients: ["dm", "player"],
  order: 50,
  panel: NoteToolPanel,
  cursor: "crosshair",
  pointer: {
    down(e) {
      // FR-MAPN-01: a click off the map image is refused (the clamp is for its edge only).
      const off = e.x < 0 || e.y < 0 || e.x > e.scene.mapWidth || e.y > e.scene.mapHeight;
      const at = off
        ? null
        : battleSpace({
            mapWidth: e.scene.mapWidth,
            mapHeight: e.scene.mapHeight,
            ...e.grid,
          }).fromPx(e.x, e.y);
      if (!at) {
        toast.error(OUTSIDE_MAP);
        return;
      }
      openPlaceForm(e.scene.id, at.x, at.y, e.screen);
    },
    cancel: cancelNoteTool,
  },
};

/** Where an overview press started (a drag pans; a click places). */
let press: { x: number; y: number } | null = null;

/** Overviews: units, ± 16384 (FR-MAPN-02). Players get it too (OQ-MAPN-07). */
export const overviewNoteTool: OverviewToolDef = {
  id: MAPN_TOOL_ID,
  label: "Map note",
  icon: NoteToolIcon,
  clients: ["dm", "player"],
  order: 50,
  hint: { dm: HINT, player: HINT },
  pans: true,
  edits: true,
  cursor: "crosshair",
  panel: NoteToolPanel,
  pointer: {
    down(e) {
      press = e.button === 0 ? e.screen : null;
    },
    up(e) {
      const p = press;
      press = null;
      if (!p || !e.live || !isClick(e.screen.x - p.x, e.screen.y - p.y)) return;
      const at = overviewSpace.fromPx(e.x, e.y);
      if (at) openPlaceForm(e.overviewId, at.x, at.y, e.screen);
    },
    cancel(reason) {
      press = null;
      return cancelNoteTool(reason);
    },
  },
};
