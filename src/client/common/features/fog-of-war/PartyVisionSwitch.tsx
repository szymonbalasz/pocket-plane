// FR-FOG-17 / -49 (sprint 4, V10): the fog bar's **Party vision** Switch (`fog-party-vision`,
// `data-state` from the Switch), campaign-wide. Reads the campaign's `fog-settings` record and
// sends `fog.setPartyVision {on}` (the server re-derives the active scene and marks the rest
// stale, one `PartyVisionSet`); the Switch follows the record, so a reject leaves it as it was.
import { FOG_INTENTS, type FogSetPartyVisionInput } from "@shared/fog-of-war/schemas";
import { Switch } from "../../components/ui/menus";
import { Tooltip } from "../../components/ui/overlays";
import { useSync } from "../../sync/store";
import { toastReject, useMapIntent } from "../scenes-map/intents";
import { partyVisionOn } from "./party-view";

export const PARTY_VISION_LABEL = "Party vision";
export const PARTY_VISION_TIP = "Every player sees what any player sees — all scenes";

/**
 * The Switch alone, for every place that shows it (the fog bar, Settings; FR-SET-10, -11): one
 * record, one intent. `id` is its element id and test ID, the caller's own: two may be on screen.
 */
export function PartyVisionToggle({
  id,
  disabled,
  labelledBy,
}: {
  id: string;
  disabled: boolean;
  labelledBy?: string;
}) {
  const on = useSync((s) => partyVisionOn(s.store.records));
  const intent = useMapIntent();
  const set = (next: boolean) => {
    const input: FogSetPartyVisionInput = { on: next };
    intent(FOG_INTENTS.setPartyVision, input).catch(toastReject);
  };
  return (
    <Switch
      id={id}
      data-testid={id}
      aria-labelledby={labelledBy}
      checked={on}
      disabled={disabled}
      onCheckedChange={set}
    />
  );
}

/** The fog bar's: with its label and Tooltip. */
export function PartyVisionSwitch({ disabled }: { disabled: boolean }) {
  return (
    <Tooltip content={PARTY_VISION_TIP}>
      {/* The Tooltip trigger's `data-state` would overwrite the Switch's: it sits on a wrapper. */}
      <span className="flex items-center gap-1.5 px-1 text-xs">
        <PartyVisionToggle id="fog-party-vision" disabled={disabled} />
        <label htmlFor="fog-party-vision">{PARTY_VISION_LABEL}</label>
      </span>
    </Tooltip>
  );
}
