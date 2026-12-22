import { activateCampaign } from "@server/features/campaign-management/commands";
import { setFeature } from "@server/features/campaign-management/features";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { GEMS_FEATURE } from "@shared/campaign-management/features";

/** SET §13: gems on in "Second Campaign" (inactive again after), off in the first. */
export default defineFixture({
  key: "settings-second-gems",
  kind: "setup",
  requires: ["campaign", "campaign-second"],
  ownerSpec: "settings",
  steps: [
    step(activateCampaign, (r) => ({ id: r.id("campaign-second", "campaign") })),
    step(setFeature, { feature: GEMS_FEATURE, on: true }),
    step(activateCampaign, (r) => ({ id: r.id("campaign", "campaign") })),
  ],
});
