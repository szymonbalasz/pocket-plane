// Walks on a battle map (FR-WALK-01, -02, -09): the token menu's start, the pick tool (off the rail, as
// Teleport's) and the DM's paths, under the tokens.
import { cellToPx, footprint, overlapsMap } from "@shared/scenes-map/geometry";
import type { TokenRecord, TokenView } from "@shared/scenes-map/schemas";
import type { WalkPoint } from "@shared/walks/schemas";
import { FootprintsIcon } from "lucide-react";
import { Group } from "react-konva";
import { useCanvas } from "../scenes-map/canvas-context";
import { useMapTool } from "../scenes-map/tool-store";
import type { CanvasToolDef, ToolPointer } from "../scenes-map/tools";
import {
  beginPick,
  dropPick,
  groupLabel,
  hoverPick,
  pressPick,
  useWalkPick,
  WALK_TOOL_ID,
} from "./pick";
import { useWalksShown } from "./use-walk-glides";
import { WalkPanel } from "./WalkPanel";
import { WalkPath } from "./WalkPath";

type Walker = Pick<TokenRecord | TokenView, "id" | "name" | "size" | "col" | "row">;

/** The group as the canvas last drew it, the lead first. */
let walkers: readonly Walker[] = [];

/** Walk to…: `lead` (the token right-clicked) goes to the cell picked, the others keep their places. */
export function startMapWalk(lead: TokenRecord, acted: readonly TokenRecord[]): void {
  const all = [lead, ...acted.filter((t) => t.id !== lead.id)];
  walkers = all;
  beginPick({
    kind: "map",
    sceneId: lead.sceneId,
    memberIds: all.map((t) => t.id),
    label: groupLabel(all.map((t) => t.name)),
  });
  useMapTool.getState().setTool(WALK_TOOL_ID);
}

const endPick = () => {
  dropPick();
  walkers = [];
  const { tool, setTool } = useMapTool.getState();
  if (tool === WALK_TOOL_ID) setTool("select");
};

/** The cell, if the whole group still overlaps the map when the lead stands there. */
export function mapTarget(
  group: readonly Walker[],
  e: Pick<ToolPointer, "cell" | "scene" | "grid">,
): WalkPoint | null {
  const lead = group[0];
  if (!lead) return null;
  const { col, row } = e.cell;
  const map = { ...e.grid, mapWidth: e.scene.mapWidth, mapHeight: e.scene.mapHeight };
  const fits = group.every((t) =>
    overlapsMap(map, t.col + col - lead.col, t.row + row - lead.row, t.size),
  );
  return fits ? { x: col, y: row } : null;
}

export const mapWalkTool: CanvasToolDef = {
  id: WALK_TOOL_ID,
  label: "Walk",
  icon: FootprintsIcon,
  clients: ["dm"],
  order: 95,
  offRail: true,
  panel: () => <WalkPanel done={endPick} />,
  pointer: {
    down(e) {
      if (useWalkPick.getState().sceneId !== e.scene.id) return endPick();
      // Their own cell is no way to go, as Teleport's; coming back to it over a stop is.
      const [lead] = walkers;
      const here = e.cell.col === lead?.col && e.cell.row === lead.row;
      if (here && useWalkPick.getState().stops.length === 0) return;
      if (pressPick(mapTarget(walkers, e), e.ctrl || e.shift, e.intent)) endPick();
    },
    move(e) {
      hoverPick(mapTarget(walkers, e));
    },
    cancel() {
      const picking = useWalkPick.getState().sceneId !== null;
      endPick();
      return picking;
    },
  },
};

export function MapWalksLayer() {
  const { grid, cam, colors, tokens, activeTool, scene } = useCanvas();
  const walks = useWalksShown((s) => s.walks);
  const pick = useWalkPick();
  const middle = (p: WalkPoint, cells: number) => {
    const at = cellToPx(grid, p.x, p.y);
    const half = (cells * grid.gridCellSize) / 2;
    return { x: at.x + half, y: at.y + half };
  };
  const picking = activeTool?.id === WALK_TOOL_ID && pick.sceneId === scene.id;
  const lead = picking ? tokens.find((t) => t.id === pick.memberIds[0]) : undefined;
  return (
    <Group listening={false}>
      {walks.map((w) => (
        <WalkPath
          key={w.id}
          name="walk-path"
          id={w.id}
          points={[w.at, ...w.path].map((p) => middle(p, w.side))}
          scale={cam.scale}
          color={colors.primary}
          faded={w.state === "paused"}
        />
      ))}
      {lead && (
        <WalkPath
          name="walk-pick-path"
          points={[
            { x: lead.col, y: lead.row },
            ...pick.stops,
            ...(pick.hover ? [pick.hover] : []),
          ].map((p) => middle(p, footprint(lead.size)))}
          scale={cam.scale}
          color={colors.primary}
        />
      )}
    </Group>
  );
}
