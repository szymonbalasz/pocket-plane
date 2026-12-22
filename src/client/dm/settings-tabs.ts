// The Settings window's tabs (FR-SET-02). APPEND-ONLY (AGENTS §9.9): a feature adds one import and
// one line; nothing else changes here. Contract: `SettingsTab` in `./features/settings/types`; ids
// `<spec prefix>.<name>`; `sections` = what the search lists (absent → the tab itself, FR-SET-14).
import { newsTab } from "./features/product-updates/NewsTab";
import { campaignTab, youTab } from "./features/settings/tabs";
import type { SettingsTab } from "./features/settings/types";

export const settingsTabs: readonly SettingsTab[] = [
  campaignTab, // set.campaign "Campaign", 10 (settings, FR-SET-06)
  youTab, // set.you "You", 20 (settings, FR-SET-05)
  newsTab, // upd.news "What's new", 30 (product-updates, FR-UPD-11)
];
