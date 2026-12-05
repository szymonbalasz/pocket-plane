// FR-MVAR-10: the DM top bar's Map select, beside View as, for the viewed scene with ≥ 2 variants.
// An icon button like View as (40 px: the bar's items have fixed widths); picking a variant sends
// `map.showVariant`. Nothing on the player client, and nothing under 2 variants.
import { MAP_INTENTS, type SceneRecord } from "@shared/scenes-map/schemas";
import { MapIcon } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from "../../components/ui/overlays";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import { shownName, switchable, useViewedSceneBridge } from "./logic";

/** The top-bar item's width, px (FR-SHELL-112 (3): fixed). */
export const MAP_SELECT_TOP_W = 40;

export function MapTopBarItem() {
  const scene = useViewedSceneBridge((s) => s.scene);
  const live = useLive();
  const send = useMapIntent();
  return (
    <MapSelectView
      scene={scene}
      live={live}
      onShow={(sceneId, variantId) =>
        send(MAP_INTENTS.showVariant, { sceneId, variantId }).catch(toastReject)
      }
    />
  );
}

/** The Select itself (exported for the static-render tests); nothing under 2 variants. */
export function MapSelectView({
  scene,
  live,
  onShow,
}: {
  scene: SceneRecord | null;
  live: boolean;
  onShow(sceneId: string, variantId: string): void;
}) {
  if (!switchable(scene)) return null;
  return (
    <Select
      value={scene.shownVariantId ?? undefined}
      onValueChange={(variantId) => {
        if (variantId !== scene.shownVariantId) onShow(scene.id, variantId);
      }}
    >
      {/* The Tooltip sits on a wrapper: its `data-state` would overwrite the Select's. */}
      <Tooltip content={`Map: ${shownName(scene)}`}>
        <span className="inline-flex min-w-0">
          <SelectTrigger
            aria-label="Map"
            data-testid="mvar-topbar-select"
            data-value={scene.shownVariantId ?? undefined}
            disabled={!live}
            className="h-8 w-10 min-w-0 justify-center gap-0 border-0 px-0 hover:bg-accent [&>svg:last-child]:hidden"
          >
            <MapIcon className="size-4" />
            <span className="sr-only">
              <SelectValue />
            </span>
          </SelectTrigger>
        </span>
      </Tooltip>
      <SelectContent>
        {scene.mapVariants.map((v) => (
          <SelectItem
            key={v.id}
            value={v.id}
            data-testid="mvar-topbar-option"
            data-record-id={v.id}
          >
            {v.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
