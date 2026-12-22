// Which kinds of the DM's rolls players see (FR-DICE-23): one checkbox per category, each change
// sends `dice.setCategoryPublic`. In two places: the Game log's gear and Settings → Campaign,
// "Rolls players see" (FR-SET-10). Both read the campaign's `game-log-settings` row.
import {
  CATEGORY_LABEL,
  categoryPublic,
  GAME_LOG_SETTINGS_TYPE,
  type GameLogSettingsRecord,
  ROLL_CATEGORIES,
} from "@shared/dice-roll-log/schemas";
import { Checkbox } from "@ui/components/ui/controls";
import { useRecords, useSync } from "@ui/sync/store";
import { toast } from "sonner";
import { defineCampaignSection } from "../settings/types";

export function PublicCategories({
  testId,
  idPrefix,
  className,
}: {
  /** The caller's own IDs (FR-SET-11): the checkboxes' test ID and their element ids' prefix. */
  testId: string;
  idPrefix: string;
  className: string;
}) {
  const settings = useRecords<GameLogSettingsRecord>(GAME_LOG_SETTINGS_TYPE)[0];
  const live = useSync((s) => s.state === "live");
  const connection = useSync((s) => s.connection);
  return (
    <ul className={className}>
      {ROLL_CATEGORIES.map((c) => {
        const id = `${idPrefix}-${c}`;
        return (
          <li key={c} className="flex items-center gap-2">
            <Checkbox
              id={id}
              data-testid={testId}
              data-value={c}
              disabled={!live || !settings}
              checked={settings ? categoryPublic(settings, c) : false}
              onCheckedChange={(v) => {
                connection
                  .sendIntent("dice.setCategoryPublic", { category: c, public: v === true })
                  .catch((e: Error) => toast.error(e.message));
              }}
            />
            <label htmlFor={id} className="text-sm">
              {CATEGORY_LABEL[c]}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export const publicRollsSection = defineCampaignSection({
  id: "dice.public",
  title: "Rolls players see",
  order: 50,
  line: "Ticked kinds show in the players' Game log. New rolls only.",
  keywords: [...ROLL_CATEGORIES.map((c) => CATEGORY_LABEL[c]), "public rolls", "hide rolls"],
  Component: () => (
    <PublicCategories
      testId="set-log-category"
      idPrefix="set-log"
      className="grid grid-cols-2 gap-x-3 gap-y-2"
    />
  ),
});
