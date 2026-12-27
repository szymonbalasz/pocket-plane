// Walks on an overview (FR-WALK-01, -02, -09): the menu entry's start, the pick tool and the DM's paths.
import { type OverviewItemRecord, POSITION_MAX } from "@shared/overview-scenes/schemas";
import type { WalkPoint } from "@shared/walks/schemas";
import { FootprintsIcon } from "lucide-react";
import { Group } from "react-konva";
import type { OverviewItemView } from "../overview-scenes/item-layout";
import { MINIATURE_SIDE_DEFAULT } from "../overview-scenes/item-layout";
import {
  SELECT_TOOL_ID,
  useOverviewCanvas,
  useOverviewTool,
} from "../overview-scenes/overview-canvas-context";
import { useOverviewEditor } from "../overview-scenes/overview-editor";
import type { OverviewToolDef } from "../overview-scenes/overview-tools";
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

/** Who of `items` can walk: miniatures, not locked. */
export const walkersOf = (items: readonly OverviewItemView[]): OverviewItemView[] =>
  items.filter((i) => i.kind === "miniature" && !i.locked);

/** Walk to…: `lead` (the one right-clicked) goes to the point picked, the others keep their places. */
export function startOverviewWalk(
  lead: OverviewItemView,
  items: readonly OverviewItemView[],
): void {
  const all = [lead, ...walkersOf(items).filter((i) => i.id !== lead.id)];
  beginPick({
    kind: "overview",
    sceneId: lead.overviewId,
    memberIds: all.map((i) => i.id),
    label: groupLabel(all.map((i) => i.text ?? "")),
  });
  useOverviewTool.getState().setTool(WALK_TOOL_ID);
}

const endPick = () => {
  dropPick();
  const { tool, setTool } = useOverviewTool.getState();
  if (tool === WALK_TOOL_ID) setTool(SELECT_TOOL_ID);
};

type Placed = Pick<OverviewItemRecord, "x" | "y" | "w" | "h">;
const centre = (i: Placed): WalkPoint => {
  const side = i.w ?? MINIATURE_SIDE_DEFAULT;
  return { x: i.x + side / 2, y: i.y + (i.h ?? side) / 2 };
};
const round2 = (v: number) => Math.round(v * 100) / 100;

/** The point, if the whole group fits when the lead stands there. */
export function overviewTarget(members: readonly Placed[], x: number, y: number): WalkPoint | null {
  const lead = members[0];
  if (!lead) return null;
  const from = centre(lead);
  const fits = members.every(
    (m) =>
      Math.abs(m.x + x - from.x) < POSITION_MAX - 1 &&
      Math.abs(m.y + y - from.y) < POSITION_MAX - 1,
  );
  return fits ? { x: round2(x), y: round2(y) } : null;
}

const members = (): OverviewItemView[] => {
  const { items } = useOverviewEditor.getState();
  return useWalkPick.getState().memberIds.flatMap((id) => items.find((i) => i.id === id) ?? []);
};

function OverviewPickLayer() {
  const { colors } = useOverviewCanvas();
  const scale = useOverviewEditor((s) => s.view.scale);
  const items = useOverviewEditor((s) => s.items);
  const { memberIds, stops, hover } = useWalkPick();
  const lead = items.find((i) => i.id === memberIds[0]);
  if (!lead) return <Group listening={false} />;
  const points = [centre(lead), ...stops, ...(hover ? [hover] : [])];
  return <WalkPath name="walk-pick-path" points={points} scale={scale} color={colors.primary} />;
}

export const overviewWalkTool: OverviewToolDef = {
  id: WALK_TOOL_ID,
  label: "Walk",
  icon: FootprintsIcon,
  clients: ["dm"],
  order: 95,
  offRail: true,
  edits: true,
  panel: () => <WalkPanel done={endPick} />,
  layer: OverviewPickLayer,
  pointer: {
    down(e) {
      if (useWalkPick.getState().sceneId !== e.overviewId) return endPick();
      if (!e.live) return;
      const at = overviewTarget(members(), e.x, e.y);
      if (pressPick(at, e.ctrl || e.shift, e.intent)) endPick();
    },
    move(e) {
      hoverPick(overviewTarget(members(), e.x, e.y));
    },
    cancel() {
      const picking = useWalkPick.getState().sceneId !== null;
      endPick();
      return picking;
    },
  },
};

/** The paths of the walks on this overview, for the DM. */
export function OverviewWalksLayer() {
  const { colors } = useOverviewCanvas();
  const scale = useOverviewEditor((s) => s.view.scale);
  const walks = useWalksShown((s) => s.walks);
  return (
    <Group listening={false}>
      {walks.map((w) => (
        <WalkPath
          key={w.id}
          name="walk-path"
          id={w.id}
          points={[w.at, ...w.path]}
          scale={scale}
          color={colors.primary}
          faded={w.state === "paused"}
        />
      ))}
    </Group>
  );
}
