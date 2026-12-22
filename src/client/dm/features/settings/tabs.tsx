// This spec's two tabs: Campaign (FR-SET-06) and You (FR-SET-05), today's Preferences unchanged.
import { PreferencesWindow } from "@ui/features/play-shell/PreferencesWindow";
import { campaignSections } from "../../campaign-sections";
import { dmPrefSections } from "../../pref-sections";
import { CampaignTab } from "./CampaignTab";
import { CAMPAIGN_TAB, YOU_TAB } from "./tab-store";
import { defineSettingsTab } from "./types";

/** The single options of the DM's Preferences sections, for the search (FR-SET-14). */
export const YOU_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  "camp.color": ["color"],
  "theme.appearance": ["theme"],
  "dicex.dice": ["dice look", "3D dice"],
  "stats.prefs": ["kill feed", "fight summary"],
  "shell.keys": ["single-key shortcuts"],
  "shell.layout": ["reset layout"],
  "camp.account": ["log out"],
};

export const campaignTab = defineSettingsTab({
  id: CAMPAIGN_TAB,
  title: "Campaign",
  order: 10,
  Component: () => <CampaignTab sections={campaignSections} />,
  sections: campaignSections,
});

export const youTab = defineSettingsTab({
  id: YOU_TAB,
  title: "You",
  order: 20,
  Component: () => <PreferencesWindow sections={dmPrefSections} />,
  sections: dmPrefSections.map((s) => ({ ...s, keywords: YOU_KEYWORDS[s.id] })),
});
