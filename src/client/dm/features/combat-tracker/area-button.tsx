// "Targets in area" in the attack popup (area-spells FR-AREA-01, -02, -04): replaces the map
// selection with the tokens under the spell's template; a list when more than one could be it.
// The rules are in `area-targets.ts`; the rows follow the selection as always (FR-CBT-33).
import type { CombatantView, DamageCardPayload } from "@shared/combat-tracker/schemas";
import { AOE_TEMPLATE_TYPE, type TemplateRecordView } from "@shared/scene-tools/schemas";
import { SCENE_TYPE, type SceneRecord, TOKEN_TYPE } from "@shared/scenes-map/schemas";
import { Button } from "@ui/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@ui/components/ui/controls";
import { Tip } from "@ui/components/ui/tip";
import { useAoe } from "@ui/features/scene-tools/aoe-store";
import { diagonalRuleIn } from "@ui/features/scene-tools/diagonal-rule";
import { templateMeasures } from "@ui/features/scene-tools/templates";
import { personName } from "@ui/features/scenes-map/mark-colors";
import { useLayerToggles } from "@ui/features/scenes-map/tool-store";
import { useRecords, useSync } from "@ui/sync/store";
import { useState } from "react";
import { useActiveEffects } from "../effect-modifiers/popup-facts";
import { setMapSelection, useMapSelection } from "../scenes-map/selection";
import {
  type AreaTemplate,
  type AreaToken,
  drawnTemplates,
  pickTemplate,
  type TakenTemplate,
  takenText,
  tokensInArea,
} from "./area-targets";

const shapeName = (t: AreaTemplate["template"]) =>
  t.label || `${t.shape.charAt(0).toUpperCase()}${t.shape.slice(1)}`;

export function TargetsInArea({
  card,
  rollerPlayerId,
  combatants,
  disabled,
}: {
  card: DamageCardPayload;
  /** The player who rolled the card; null = the DM. */
  rollerPlayerId: string | null;
  combatants: readonly CombatantView[];
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [taken, setTaken] = useState<TakenTemplate | null>(null);
  const { sceneId, tokenIds } = useMapSelection();
  const store = useSync((s) => s.store);
  const scene = useRecords<SceneRecord>(SCENE_TYPE).find((s) => s.id === sceneId);
  const kept = useRecords<TemplateRecordView>(AOE_TEMPLATE_TYPE);
  const tokens = useRecords<AreaToken>(TOKEN_TYPE);
  const own = useAoe((s) => s.own);
  const others = useAoe((s) => s.others);
  const layerOff = useLayerToggles((s) => s.off.templates === true);
  const dmOnlyOff = useLayerToggles((s) => s.off["dm-only"] === true);
  const effects = useActiveEffects();
  const templates =
    scene && !layerOff ? drawnTemplates({ sceneId: scene.id, kept, others, own, dmOnlyOff }) : [];
  const picked = pickTemplate({
    templates,
    card,
    rollerPlayerId,
    attacker: combatants.find((c) => c.id === card.attackerId),
    effects,
  });
  const inside = (t: AreaTemplate): string[] =>
    scene
      ? tokensInArea({
          template: t.template,
          scene,
          rule: diagonalRuleIn(store.records),
          tokens,
          combatants,
          attackerId: card.attackerId,
        })
      : [];
  const take = (t: AreaTemplate) => {
    const ids = inside(t);
    setMapSelection(ids);
    setTaken({ text: `${shapeName(t.template)}, by ${personName(store, t.who)}`, tokenIds: ids });
    setOpen(false);
  };
  const reason = layerOff
    ? "Templates layer is off"
    : templates.length === 0
      ? "No template on this scene"
      : null;
  const button = (
    <Button
      size="sm"
      variant="outline"
      className="h-7 px-2 text-xs"
      data-testid="area-targets"
      data-value={picked?.id ?? ""}
      disabled={disabled || reason !== null}
      onClick={() => (picked ? take(picked) : setOpen(true))}
    >
      Targets in area
    </Button>
  );
  const text = takenText(taken, tokenIds);
  const line = text !== null && (
    <p
      data-testid="area-taken"
      className="order-last basis-full truncate text-xs text-muted-foreground"
    >
      {text}
    </p>
  );
  if (reason !== null) {
    return (
      <>
        <Tip content={reason} off>
          {button}
        </Tip>
        {line}
      </>
    );
  }
  return (
    <>
      <Popover open={open && picked === null && !disabled} onOpenChange={setOpen}>
        <PopoverAnchor asChild>{button}</PopoverAnchor>
        <PopoverContent
          align="start"
          className="max-h-56 w-72 overflow-auto p-1"
          // Esc closes the list, not the popup under it (its own Esc bubbles through the portal).
          onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
        >
          <ul aria-label="Templates on this scene">
            {open &&
              templates.map((t) => {
                const n = inside(t).length;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      data-testid="area-template-option"
                      data-record-id={t.id}
                      className="flex w-full flex-col rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent"
                      onClick={() => take(t)}
                    >
                      <span className="w-full truncate">{shapeName(t.template)}</span>
                      <span className="text-xs text-muted-foreground">
                        {templateMeasures(t.template)} · by {personName(store, t.who)} · {n}{" "}
                        {n === 1 ? "creature" : "creatures"}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </PopoverContent>
      </Popover>
      {line}
    </>
  );
}
