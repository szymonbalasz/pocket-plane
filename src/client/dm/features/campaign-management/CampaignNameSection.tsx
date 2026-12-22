// Settings → Campaign, "Campaign" (FR-SET-08, table row 10): the active campaign's name and
// Rename…, the same Dialog and route as the campaign menu's. REST, so it works while not `live`.
import { CampaignName } from "@shared/campaign-management/schemas";
import { Button } from "@ui/components/ui/button";
import { loadChunk } from "@ui/lib/lazy-chunk";
import { defineCampaignSection } from "../settings/types";
import { NameDialog } from "./NameDialog";
import { useCampaign } from "./use-campaign";

function CampaignNameRow() {
  const campaign = useCampaign();
  const name = campaign?.name ?? "";
  return (
    <div className="flex items-center justify-between gap-3">
      <span data-testid="set-campaign-name" className="min-w-0 truncate text-sm" title={name}>
        {name}
      </span>
      <NameDialog
        title="Rename campaign"
        label="Name"
        schema={CampaignName}
        initial={name}
        testId="set-campaign-rename"
        submitLabel="Rename"
        disabled={!campaign}
        trigger={
          <Button size="sm" variant="outline">
            Rename…
          </Button>
        }
        onSubmit={async (next) => {
          if (!campaign) return;
          // Loaded on use: the session store reads browser storage when its module loads.
          const { api, dmCall, useDmSession } = await loadChunk(() => import("./session"), {
            notice: true,
          });
          await dmCall(
            api.api.campaigns[":id"].$patch({ param: { id: campaign.id }, json: { name: next } }),
          );
          await useDmSession.getState().loadCampaigns();
        }}
      />
    </div>
  );
}

export const campaignNameSection = defineCampaignSection({
  id: "camp.name",
  title: "Campaign",
  order: 10,
  line: "The name everyone sees at the top.",
  keywords: ["name", "rename", "campaign options"],
  Component: CampaignNameRow,
});
