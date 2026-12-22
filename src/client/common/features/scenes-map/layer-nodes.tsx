// The Konva layers of the canvas from its registry entries (FR-MAP-29). A function, not a component:
// what it returns sits directly in the Stage, and every registry entry brings its own `LayerGuard`.
import type * as React from "react";
import { Group, Layer } from "react-konva";
import type { stageLayers } from "./layers";

export function layerNodes(layers: ReturnType<typeof stageLayers<object>>) {
  return layers.map((layer) => (
    // The fog layer never takes pointer events: no hit canvas for it.
    <Layer key={layer.key} name={layer.name} listening={layer.key !== "fog"}>
      {layer.slots.map((slot) => {
        // FR-MAP-29: each registry entry is a Group named by its id.
        const entries = slot.layers.map((l) => {
          const C = l.component as React.ComponentType;
          return (
            <Group key={l.id} name={l.id}>
              <C />
            </Group>
          );
        });
        // FR-SCN-03: same-group neighbours share one more Group (`scn-objects`).
        return slot.group === null ? (
          entries
        ) : (
          <Group key={slot.key} name={slot.group}>
            {entries}
          </Group>
        );
      })}
    </Layer>
  ));
}
