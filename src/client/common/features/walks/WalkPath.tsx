// A walk's path (FR-WALK-02, -09), DM only: dots to each point still ahead, a ring on every stop and a filled
// one at the end. Screen-sized, takes no hits. `name` = test ID.
import type Konva from "konva";
import { Circle, Group, Line } from "react-konva";
import { casingOf } from "../scenes-map/mark-colors";

export function WalkPath({
  name,
  id,
  points,
  scale,
  color,
  faded = false,
}: {
  name: string;
  id?: string;
  /** Canvas px, where they stand first. */
  points: readonly { x: number; y: number }[];
  scale: number;
  color: string;
  faded?: boolean;
}) {
  const px = 1 / scale;
  const flat = points.flatMap((p) => [p.x, p.y]);
  const line: Konva.LineConfig = {
    points: flat,
    dash: [0.01, 10 * px],
    lineCap: "round",
    lineJoin: "round",
  };
  return (
    <Group
      name={name}
      id={id}
      stops={points.length - 1}
      listening={false}
      opacity={faded ? 0.5 : 1}
    >
      <Line {...line} stroke={casingOf(color)} strokeWidth={7 * px} />
      <Line {...line} stroke={color} strokeWidth={4 * px} />
      {points.slice(1).map((p, i) => (
        <Circle
          // biome-ignore lint/suspicious/noArrayIndexKey: a path may cross a point twice; it has no other key.
          key={i}
          x={p.x}
          y={p.y}
          radius={(i === points.length - 2 ? 7 : 5) * px}
          fill={i === points.length - 2 ? color : casingOf(color)}
          stroke={i === points.length - 2 ? casingOf(color) : color}
          strokeWidth={2 * px}
        />
      ))}
    </Group>
  );
}
