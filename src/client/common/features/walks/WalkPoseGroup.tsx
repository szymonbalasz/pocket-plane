// The waddle of one miniature or token (FR-WALK-15): its art tips from side to side on its foot and
// hops a little. Always there, so starting to walk doesn't remount the art.
import type { ReactNode } from "react";
import { Group } from "react-konva";
import type { WalkPose } from "../scenes-map/drag-preview";

export function WalkPoseGroup({
  pose,
  side,
  children,
}: {
  pose: WalkPose | undefined;
  side: number;
  children: ReactNode;
}) {
  return (
    <Group
      name="walk-pose"
      x={side / 2}
      y={side - (pose?.lift ?? 0) * side}
      offsetX={side / 2}
      offsetY={side}
      rotation={pose?.tilt ?? 0}
    >
      {children}
    </Group>
  );
}
