// Contracts of the DM's Settings window (SET §6, protocol §219): one tab (`settings-tabs.ts`) and
// one campaign section (`campaign-sections.ts`). Client code only, never sent or stored.
import type { RecordStore } from "@shared/protocol/store";
import type { PrefSection } from "@ui/features/play-shell/PreferencesWindow";
import type { ComponentType } from "react";

/** A section the search can open (FR-SET-14): `keywords` = the names of its single options. */
export interface SettingsSection extends PrefSection {
  keywords?: readonly string[];
}

/** One section of the Campaign tab (FR-SET-06, -07). */
export interface CampaignSection extends SettingsSection {
  /**
   * What it does, one plain line of at most 120 characters. Absent only where each option brings
   * its own (Optional features: one per feature). A function when it depends on the current value
   * (Diagonals: what the chosen option means).
   */
  line?: string | ((store: RecordStore) => string);
  /** Its one control sits on the heading's row and is labelled by it (`sectionHeadingId`). */
  inline?: true;
}

/** The element id of a campaign section's heading. */
export const sectionHeadingId = (sectionId: string) => `set-heading-${sectionId}`;

/** One tab of the Settings window (FR-SET-02). */
export interface SettingsTab {
  /** `<prefix>.<name>`, e.g. `set.campaign`. */
  id: string;
  title: string;
  /** Ascending, left to right. */
  order: number;
  Component: ComponentType;
  /** Its sections for the search; absent → the search lists the tab itself. */
  sections?: readonly SettingsSection[];
}

/** Identity helpers: type checking without importing a registry list. */
export const defineCampaignSection = (section: CampaignSection): CampaignSection => section;
export const defineSettingsTab = (tab: SettingsTab): SettingsTab => tab;
