// Settings → Campaign, "Party vision" (FR-SET-10, -12): the fog bar's Switch in a second place, with
// or without a scene open. Same record, same intent.
import { PARTY_VISION_LABEL, PartyVisionToggle } from "@ui/features/fog-of-war/PartyVisionSwitch";
import { useLive } from "@ui/features/scenes-map/intents";
import { defineCampaignSection, sectionHeadingId } from "../settings/types";

const ID = "fog.party-vision";

function PartyVisionRow() {
  return (
    <PartyVisionToggle
      id="set-party-vision"
      disabled={!useLive()}
      labelledBy={sectionHeadingId(ID)}
    />
  );
}

export const partyVisionSection = defineCampaignSection({
  id: ID,
  title: PARTY_VISION_LABEL,
  order: 40,
  inline: true,
  line: "Every player sees what any player sees, on every scene.",
  keywords: ["shared vision", "fog"],
  Component: PartyVisionRow,
});
