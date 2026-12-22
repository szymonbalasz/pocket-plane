// The campaign's "Diagonals" 5/10/5 · 5 ft → `scn.setDiagonalRule` (FR-SCN-29), in two places: the
// DM Ruler tool's panel (SCN §7) and Settings → Campaign (FR-SET-10). Shows the server's rule (the
// store's `map-settings` row, no row = 5/10/5); no optimistic value. Off while not live (FR-SCN-34).
import { SCN_INTENTS } from "@shared/scene-tools/schemas";
import { ToggleGroup, ToggleGroupItem } from "@ui/components/ui/menus";
import { DIAGONAL_OPTIONS, diagonalRuleIn } from "@ui/features/scene-tools/diagonal-rule";
import { toastReject, useLive, useMapIntent } from "@ui/features/scenes-map/intents";
import { useSync } from "@ui/sync/store";
import { defineCampaignSection, sectionHeadingId } from "../settings/types";

/** The choice alone; `testId` is the caller's own (FR-SET-11), an option's is `<testId>-<rule>`. */
export function DiagonalRuleToggle({ testId, labelledBy }: { testId: string; labelledBy: string }) {
  const rule = useSync((s) => diagonalRuleIn(s.store.records));
  const live = useLive();
  const send = useMapIntent();
  return (
    <ToggleGroup
      type="single"
      value={rule}
      onValueChange={(v) => {
        if (!v || v === rule) return;
        send(SCN_INTENTS.setDiagonalRule, { rule: v }).catch(toastReject);
      }}
      aria-labelledby={labelledBy}
      data-testid={testId}
      data-value={rule}
      disabled={!live}
    >
      {DIAGONAL_OPTIONS.map((o) => (
        <ToggleGroupItem
          key={o.rule}
          value={o.rule}
          aria-label={`${o.label}: ${o.hint}`}
          data-testid={`${testId}-${o.rule}`}
          className="w-auto px-2 text-xs"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function DiagonalRulePanel() {
  return (
    <div
      data-testid="scn-ruler-panel"
      className="flex items-center gap-2 rounded-md border bg-background/90 p-1 pl-2 shadow-sm backdrop-blur"
    >
      <span className="text-xs text-muted-foreground" id="scn-diagonal-rule-label">
        Diagonals
      </span>
      <DiagonalRuleToggle testId="scn-diagonal-rule" labelledBy="scn-diagonal-rule-label" />
    </div>
  );
}

export const diagonalsSection = defineCampaignSection({
  id: "scn.diagonals",
  title: "Diagonals",
  order: 40,
  inline: true,
  // What the chosen option means (FR-SET-07).
  line: (store) => {
    const rule = diagonalRuleIn(store.records);
    const hint = DIAGONAL_OPTIONS.find((o) => o.rule === rule)?.hint;
    return `${hint}. Used by the ruler, templates and sight.`;
  },
  keywords: [...DIAGONAL_OPTIONS.map((o) => o.label), "distance", "movement", "ruler"],
  Component: () => (
    <DiagonalRuleToggle testId="set-diagonals" labelledBy={sectionHeadingId("scn.diagonals")} />
  ),
});
