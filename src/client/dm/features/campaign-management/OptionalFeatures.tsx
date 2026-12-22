// Settings → Campaign, "Optional features" (FR-CAMP-42, FR-SET-09): one row per registered feature
// (label, description, Switch). Turning a feature on sends `camp.setFeature` at once; turning it
// off asks once in the row (`offConfirm` replaces the description, "Turn off" / "Cancel"). DM only;
// disabled unless `live`. The server's resync after a switch keeps the window open (FR-CAMP-40).
import { FEATURES, type FeatureDef, hasFeature } from "@shared/campaign-management/features";
import { Button } from "@ui/components/ui/button";
import { Switch } from "@ui/components/ui/menus";
import { intentErrorText } from "@ui/features/character-sheet/routing";
import { useSync } from "@ui/sync/store";
import { useState } from "react";
import { defineCampaignSection } from "../settings/types";
import { useCampaign } from "./use-campaign";

export const SET_FEATURE_INTENT = "camp.setFeature";

/** A Switch flip: on sends at once; off asks first when the feature has an `offConfirm`. */
export const switchAction = (def: FeatureDef, next: boolean): "on" | "ask" | "off" =>
  next ? "on" : def.offConfirm ? "ask" : "off";

function FeatureRow({ def, on, live }: { def: FeatureDef; on: boolean; live: boolean }) {
  const connection = useSync((s) => s.connection);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = busy || !live;

  async function set(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await connection.sendIntent(SET_FEATURE_INTENT, { feature: def.key, on: next });
      setAsking(false);
    } catch (err) {
      setError(intentErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  const id = `camp-feature-${def.key}`;
  return (
    <div
      data-testid="camp-feature"
      data-value={def.key}
      data-state={on ? "on" : "off"}
      className="flex items-start gap-3"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label htmlFor={id} className="text-sm font-semibold">
          {def.label}
        </label>
        {asking ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm">{def.offConfirm}</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                className="h-7"
                data-testid="camp-feature-confirm"
                disabled={disabled}
                onClick={() => void set(false)}
              >
                Turn off
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                data-testid="camp-feature-cancel"
                onClick={() => setAsking(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{def.description}</p>
        )}
        {error && (
          <p data-testid="camp-feature-error" role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <Switch
        id={id}
        data-testid="camp-feature-switch"
        data-value={def.key}
        checked={on}
        disabled={disabled}
        onCheckedChange={(next) => {
          const act = switchAction(def, next);
          if (act === "ask") setAsking(true);
          else void set(act === "on");
        }}
      />
    </div>
  );
}

/** FR-CAMP-42: one row per registered feature, `on` from the campaign row. */
export function FeatureRows() {
  const campaign = useCampaign();
  const live = useSync((s) => s.state === "live");
  return (
    <div className="flex flex-col gap-3">
      {FEATURES.map((def) => (
        <FeatureRow
          key={def.key}
          def={def}
          on={hasFeature(campaign?.features, def.key)}
          live={live}
        />
      ))}
    </div>
  );
}

export const featuresSection = defineCampaignSection({
  id: "camp.features",
  title: "Optional features",
  order: 20,
  keywords: FEATURES.map((f) => f.label),
  Component: FeatureRows,
});
