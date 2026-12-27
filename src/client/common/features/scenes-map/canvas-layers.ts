// Canvas layer registry (FR-MAP-29, FR-SCN-02/03). APPEND-ONLY (AGENTS §9.9): a feature adds one
// import and one line, at a free order between its neighbours (`LAYER_ORDER`; fog 30 is FOG's),
// and picks one of the four Konva layers (`layer`: base < fog < objects < top, BL-07), never a new
// one. A layer is a component rendering one Konva `<Group>` that reads `useCanvas()`; MapCanvas
// wraps it in a Group named by its id; entries with a `group` share one more Group.
import { FogLayer } from "../fog-of-war/FogLayer";
import { FOG_LAYER_SWITCH } from "../fog-of-war/plain-map";
import { MapNotesLayer, mapNotesContextMenu } from "../map-notes/MapNotesLayer";
import { templateContextMenu } from "../scene-tools/aoe-store";
import { ScnEditLayer } from "../scene-tools/layers/EditLayer";
import { ScnPropsLayer, ScnPropsOverLayer } from "../scene-tools/layers/PropsLayer";
import { ScnStructureLayer } from "../scene-tools/layers/StructureLayer";
import { ScnTemplateLabelsLayer } from "../scene-tools/layers/TemplateLabelsLayer";
import { ScnTemplatesLayer } from "../scene-tools/layers/TemplatesLayer";
import { VFX_LAYER_SWITCH, VfxOverLayer, VfxUnderLayer, vfxContextMenu } from "../spell-fx/layers";
import { MirrorsLayer } from "../token-mirrors/MirrorsLayer";
import { mirrorContextMenu } from "../token-mirrors/mirror-store";
import { MapWalksLayer } from "../walks/map-walk";
import { guardLayers } from "./LayerGuard";
import { LAYER_ORDER, type LayerDef, orderLayers } from "./layers";
import { GridLayer } from "./layers/GridLayer";
import { LabelsLayer } from "./layers/LabelsLayer";
import { MapLayer } from "./layers/MapLayer";
import { PointersLayer } from "./layers/PointersLayer";
import { TeleportPickLayer } from "./layers/TeleportPickLayer";
import { TokensLayer } from "./layers/TokensLayer";

const registered = orderLayers<object>([
  { id: "map", order: LAYER_ORDER.map, layer: "base", component: MapLayer },
  { id: "grid", order: LAYER_ORDER.grid, layer: "base", component: GridLayer },
  { id: "tokens", order: LAYER_ORDER.tokens, layer: "objects", component: TokensLayer },
  // `map-labels` (FR-MAP-42): the labels Group inside `objects`, above the tokens.
  { id: "labels", order: LAYER_ORDER.labels, layer: "objects", component: LabelsLayer },
  { id: "pointers", order: LAYER_ORDER.pointers, layer: "top", component: PointersLayer },
  // scene-tools (FR-SCN-02): props + structure share the `scn-objects` Group.
  {
    id: "scn-props",
    order: LAYER_ORDER.scnProps,
    layer: "base",
    component: ScnPropsLayer,
    group: "scn-objects",
    toggle: { key: "props", label: "Props", layer: "objects" },
  },
  {
    id: "scn-structure",
    order: LAYER_ORDER.scnStructure,
    layer: "base",
    component: ScnStructureLayer,
    group: "scn-objects",
    toggle: { key: "walls", label: "Walls & doors", layer: "objects" },
  },
  {
    id: "scn-templates",
    order: LAYER_ORDER.scnTemplates,
    layer: "objects",
    component: ScnTemplatesLayer,
    toggle: { key: "templates", label: "Templates", layer: "objects" },
    // FR-SCN-48 / -51: right-click menu on a kept template (FR-MAP-71 step 4).
    contextMenu: templateContextMenu,
  },
  // FR-SCN-59: the templates' label pills, over the tokens and their labels (no toggle: the
  // Templates switch unmounts the layer above, which removes its pills).
  {
    id: "scn-template-labels",
    order: LAYER_ORDER.scnTemplateLabels,
    layer: "top",
    component: ScnTemplateLabelsLayer,
  },
  {
    id: "scn-edit",
    order: LAYER_ORDER.scnEdit,
    layer: "top",
    component: ScnEditLayer,
    clients: ["dm"],
  },
  // scenes-map (FR-MAP-121): Teleport's target footprint while the DM picks a cell.
  {
    id: "teleport-pick",
    order: LAYER_ORDER.teleportPick,
    layer: "top",
    component: TeleportPickLayer,
    clients: ["dm"],
  },
  // fog-of-war (FR-FOG-20/21): translucent for the DM (+ Fog tool draft), opaque for players.
  // The DM sees it only with the Fog tool, or with the Layers "Fog" switch on (sprint 4).
  {
    id: "fog",
    order: LAYER_ORDER.fog,
    layer: "fog",
    component: FogLayer,
    toggle: FOG_LAYER_SWITCH,
  },
  // spell-fx (FR-VFX-13): aura under / over passes on `objects`, around the tokens; the players'
  // Show affected cells menu (FR-VFX-23, FR-MAP-71 step 4); the DM's Effects switch (FR-VFX-28).
  {
    id: "vfx-under",
    order: LAYER_ORDER.vfxUnder,
    layer: "objects",
    component: VfxUnderLayer,
    contextMenu: vfxContextMenu,
  },
  // token-mirrors (FR-MIR-15): display-only copies; the DM's right-click menu (FR-MIR-16).
  {
    id: "mirrors",
    order: LAYER_ORDER.mirrors,
    layer: "objects",
    component: MirrorsLayer,
    contextMenu: mirrorContextMenu,
  },
  {
    id: "vfx-over",
    order: LAYER_ORDER.vfxOver,
    layer: "objects",
    component: VfxOverLayer,
    toggle: VFX_LAYER_SWITCH,
  },
  // prop-tools (FR-PROPX-31, ADR-0083): over-token props above tokens and the vfx over pass, below
  // labels; reads the "Props" switch itself (FR-PROPX-33).
  { id: "scn-props-over", order: 44, layer: "objects", component: ScnPropsOverLayer },
  // map-notes (FR-MAPN-18, -20): pins above fog, tokens and their labels, below template labels,
  // drawing previews and pointers; their right-click menu goes first (as FR-SCN-58's).
  {
    id: "mapn-notes",
    order: 46,
    layer: "top",
    component: MapNotesLayer,
    contextMenu: mapNotesContextMenu,
  },
  // walks (FR-WALK-02, -09): the DM's paths and the pick's, under the tokens.
  { id: "walks", order: 36, layer: "objects", component: MapWalksLayer, clients: ["dm"] },
]);

/** Each layer in its own error boundary: one that throws shows "The map stopped" (#489). */
export const canvasLayers: readonly LayerDef<object>[] = guardLayers(registered);
