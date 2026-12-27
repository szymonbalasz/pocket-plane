// Canvas tool registry (FR-SCN-06, FR-FOG-17). APPEND-ONLY (AGENTS §9.9): a feature adds one import
// and one line. Entry shape and dispatch rules: `tools.ts`. Rail buttons follow the base tools by
// `order`; the active tool's `panel` shows beside the rail; MapCanvas sends stage pointer events
// to its `pointer` handlers (Space + drag pans, Esc goes to the tool first, tokens ignore
// left-press). SCN adds Structure, Props (DM) and AoE (both); FOG adds its tool.
import { fogTool } from "../fog-of-war/tool";
import { mapNoteTool } from "../map-notes/tool";
import { aoeTool } from "../scene-tools/aoe-tool";
import { propsTool } from "../scene-tools/PropsTool";
import { structureToolDef } from "../scene-tools/structure-tool";
import { mapWalkTool } from "../walks/map-walk";
import { teleportTool } from "./teleport-tool";
import { type CanvasToolDef, orderTools } from "./tools";

export const canvasTools: readonly CanvasToolDef[] = orderTools([
  structureToolDef, // scene-tools: Structure (DM; Wall · Door · Erase, Undo; FR-SCN-08, -15)
  propsTool, // scene-tools Props (DM, FR-SCN-16–18)
  aoeTool, // scene-tools: AoE templates (FR-SCN-22), both clients
  fogTool, // fog-of-war: Fog (DM; shapes × Reveal / Fog / Explored / Darkness, all, Undo; FR-FOG-17)
  teleportTool, // scenes-map: Teleport's cell pick (DM, off the rail; FR-MAP-121)
  mapNoteTool, // map-notes: Note (both clients; FR-MAPN-01)
  mapWalkTool, // walks: Walk to…'s pick (DM, off the rail; FR-WALK-01)
]);
