// FR-MVAR-09: the DM tool rail's Map tool, beside Grid. A popover listing the viewed scene's map
// variants (thumbnail, name, Show, remove, drag to reorder) and Add variant; with no variants it
// offers Change map… (one `map.setSceneMap`) and Add variant. Every change sends one intent: the
// whole list (`map.putVariants`, a name commits on blur / Enter) or `map.showVariant`. FR-MVAR-04:
// an added image whose display size differs from the shown map's gets a Toast; it is still saved.
// Other features add popover sections and a rail mark via `map-tool-sections.ts`.
import type { AssetRecord } from "@shared/assets-pipeline/schemas";
import { MAP_INTENTS, MAP_VARIANT_NAME_MAX, type SceneRecord } from "@shared/scenes-map/schemas";
import { Button } from "@ui/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui/components/ui/menus";
import { Tooltip } from "@ui/components/ui/overlays";
import { Input } from "@ui/components/ui/primitives";
import { Tip } from "@ui/components/ui/tip";
import { AssetImg } from "@ui/features/assets-pipeline/AssetImg";
import { AssetPickerDialog } from "@ui/features/assets-pipeline/AssetPicker";
import {
  addPlan,
  canAdd,
  inputsOf,
  moveItem,
  renamed,
  type VariantInput,
} from "@ui/features/map-variants/logic";
import { toastReject, useLive, useMapIntent } from "@ui/features/scenes-map/intents";
import { RAIL_TOOL } from "@ui/features/scenes-map/ToolRail";
import { cn } from "@ui/lib/utils";
import { useRecords } from "@ui/sync/store";
import { CheckIcon, GripVerticalIcon, ImagesIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  MAP_TOOL_SECTIONS,
  type MapToolSection,
  mapToolSections,
  railMarks,
} from "./map-tool-sections";

export const EMPTY_TEXT = "One map for now. Add a variant to switch, e.g. Day and Night.";

type Picking = "add" | "change" | null;

export function MapTool({ scene }: { scene: SceneRecord }) {
  const live = useLive();
  const send = useMapIntent();
  const assets = useRecords<AssetRecord>("asset");
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState<Picking>(null);
  const put = (variants: VariantInput[]) =>
    send(MAP_INTENTS.putVariants, { sceneId: scene.id, variants }).catch(toastReject);
  const show = (variantId: string) =>
    send(MAP_INTENTS.showVariant, { sceneId: scene.id, variantId }).catch(toastReject);

  const add = (assetId: string) => {
    const plan = addPlan(
      scene,
      assetId,
      assets.find((x) => x.id === assetId),
    );
    if (plan.warning) toast.warning(plan.warning);
    put(plan.variants);
  };
  const marks = railMarks(scene);

  return (
    <>
      <Popover open={open && live} onOpenChange={setOpen}>
        <Tooltip content={["Map", ...marks].join(" · ")}>
          <PopoverTrigger asChild disabled={!live}>
            <Button
              size="icon"
              variant="ghost"
              className={cn("relative", RAIL_TOOL, open && "bg-accent")}
              aria-label="Map"
              data-testid="mvar-tool"
              data-marked={marks.length > 0 ? "true" : "false"}
              disabled={!live}
            >
              <ImagesIcon />
              {marks.length > 0 && (
                <span
                  aria-hidden
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
                />
              )}
            </Button>
          </PopoverTrigger>
        </Tooltip>
        <PopoverContent side="right" align="start" className="flex w-80 flex-col gap-2">
          <MapToolBody scene={scene} live={live} onPut={put} onShow={show} onPick={setPicking} />
        </PopoverContent>
      </Popover>
      <AssetPickerDialog
        open={picking !== null}
        onOpenChange={(o) => {
          if (o) return;
          setPicking(null);
          // Back from the picker (picked or cancelled): the popover it was opened from comes back.
          setOpen(true);
        }}
        title={picking === "change" ? "Change map" : "Add map variant"}
        context="map"
        selectLabel={picking === "change" ? "Use as map" : "Add variant"}
        initialSelectedId={picking === "change" ? scene.mapAssetId : null}
        onSelect={(id) => {
          if (!id) return;
          if (picking === "change") {
            send(MAP_INTENTS.setSceneMap, { sceneId: scene.id, mapAssetId: id }).catch(toastReject);
          } else add(id);
        }}
      />
    </>
  );
}

/** The popover's content (exported for the static-render tests). */
export function MapToolBody({
  scene,
  live,
  onPut: put,
  onShow: show,
  onPick: setPicking,
  sections = MAP_TOOL_SECTIONS,
}: {
  scene: SceneRecord;
  live: boolean;
  onPut(variants: VariantInput[]): void;
  onShow(variantId: string): void;
  onPick(p: "add" | "change"): void;
  /** Sections below the variants (default: the registry). */
  sections?: readonly MapToolSection[];
}) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const list = scene.mapVariants;
  return (
    <>
      <p className="text-sm font-medium">Map</p>
      {list.length === 0 ? (
        <>
          <p className="text-xs text-muted-foreground" data-testid="mvar-empty">
            {EMPTY_TEXT}
          </p>
          <Tip content="The map is locked" off={!scene.mapLocked}>
            <Button
              size="sm"
              variant="outline"
              data-testid="mvar-change-map"
              disabled={!live || scene.mapLocked}
              onClick={() => setPicking("change")}
            >
              Change map…
            </Button>
          </Tip>
        </>
      ) : (
        <ul data-testid="mvar-list" className="flex flex-col gap-1">
          {list.map((v, i) => {
            const shown = v.id === scene.shownVariantId;
            return (
              <li
                key={v.id}
                data-testid="mvar-item"
                data-record-id={v.id}
                data-shown={shown}
                draggable={live}
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (dragFrom !== null) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null && dragFrom !== i) {
                    put(moveItem(inputsOf(list), dragFrom, i));
                  }
                  setDragFrom(null);
                }}
                onDragEnd={() => setDragFrom(null)}
                className={cn("flex items-center gap-1.5 rounded", dragFrom === i && "opacity-50")}
              >
                <GripVerticalIcon
                  aria-hidden
                  className="size-4 shrink-0 cursor-grab text-muted-foreground"
                />
                <AssetImg
                  id={v.assetId}
                  file="thumb"
                  alt={v.name}
                  className="size-10 shrink-0 rounded"
                />
                <Input
                  key={`${v.id}-${v.name}`}
                  data-testid="mvar-name"
                  data-record-id={v.id}
                  aria-label="Variant name"
                  className="h-7 min-w-0 flex-1"
                  maxLength={MAP_VARIANT_NAME_MAX}
                  defaultValue={v.name}
                  disabled={!live}
                  onBlur={(e) => {
                    const next = renamed(list, v.id, e.currentTarget.value);
                    if (next) put(next);
                    else e.currentTarget.value = v.name;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                <Tip content={shown ? "Shown now" : `Show ${v.name}`}>
                  <span className="inline-flex">
                    <Button
                      size="sm"
                      variant={shown ? "secondary" : "outline"}
                      className="h-7 w-16 px-2"
                      data-testid="mvar-show"
                      data-record-id={v.id}
                      data-state={shown ? "shown" : "hidden"}
                      aria-pressed={shown}
                      disabled={!live || shown}
                      onClick={() => show(v.id)}
                    >
                      {shown ? <CheckIcon aria-label="Shown" /> : "Show"}
                    </Button>
                  </span>
                </Tip>
                <Tip content={shown ? "Show another variant first" : `Remove ${v.name}`}>
                  <span className="inline-flex">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      data-testid="mvar-remove"
                      data-record-id={v.id}
                      aria-label={`Remove ${v.name}`}
                      disabled={!live || shown}
                      onClick={() => put(inputsOf(list).filter((x) => x.id !== v.id))}
                    >
                      <XIcon />
                    </Button>
                  </span>
                </Tip>
              </li>
            );
          })}
        </ul>
      )}
      <Button
        size="sm"
        variant="outline"
        data-testid="mvar-add"
        disabled={!live || !canAdd(list)}
        onClick={() => setPicking("add")}
      >
        Add variant
      </Button>
      {mapToolSections(sections).map(({ id, Section }) => (
        <section
          key={id}
          data-testid="mvar-section"
          data-record-id={id}
          className="flex flex-col gap-2 border-t pt-2"
        >
          <Section scene={scene} live={live} />
        </section>
      ))}
    </>
  );
}
