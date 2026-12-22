// Settings → Campaign sections (FR-SET-06). APPEND-ONLY (AGENTS §9.9): a feature with a
// campaign-wide option adds one import and one line; nothing else changes here. Contract:
// `CampaignSection` in `./features/settings/types`; sections stack in `order`, ids
// `<spec prefix>.<name>` (FR-SHELL-75), each with one `line` saying what it does (FR-SET-07).
import { alertSoundsSection } from "./features/campaign-management/AlertSoundsSection";
import { campaignNameSection } from "./features/campaign-management/CampaignNameSection";
import { featuresSection } from "./features/campaign-management/OptionalFeatures";
import { referenceFolderSection } from "./features/campaign-management/ReferenceFolderSection";
import type { CampaignSection } from "./features/settings/types";

export const campaignSections: readonly CampaignSection[] = [
  campaignNameSection, // camp.name "Campaign", 10 (settings, FR-SET-08)
  featuresSection, // camp.features "Optional features", 20 (campaign-management, FR-CAMP-42)
  alertSoundsSection, // camp.sounds "Alert sounds", 60 (campaign-management, FR-CAMP-49)
  referenceFolderSection, // camp.reference "Reference folder", 70 (campaign-management, FR-CAMP-55)
];
