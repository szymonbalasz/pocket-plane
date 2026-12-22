import type { CampaignRecord } from "@shared/campaign-management/schemas";
import { useSync } from "@ui/sync/store";

/** The DM store's campaign row (the DM holds only the active one). */
export function useCampaign(): CampaignRecord | undefined {
  return useSync((s) => {
    const byId = s.store.records.campaign as Record<string, CampaignRecord> | undefined;
    const id = s.store.you?.campaignId;
    return (id ? byId?.[id] : undefined) ?? (byId ? Object.values(byId)[0] : undefined);
  });
}
