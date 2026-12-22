// The Settings window's open tab (FR-SET-03): page memory only, never sent or stored. Kept while the
// window is open or minimised; a close (`onClose`) and a campaign switch put it back on Campaign.
// The switch closes the window without `onClose`, so the tab is held for one campaign and the
// window's companion binds the current one.
import type { You } from "@shared/protocol/frames";
import { PREFS_KIND } from "@ui/features/play-shell/PreferencesWindow";
import { createStore } from "zustand";

export const CAMPAIGN_TAB = "set.campaign";
export const YOU_TAB = "set.you";

export interface TabChoice {
  campaignId: string | null;
  tab: string;
}

export function createSettingsTabStore() {
  const state = createStore<TabChoice>(() => ({ campaignId: null, tab: CAMPAIGN_TAB }));
  return {
    state,
    /** The tab to show in `campaignId`. */
    get(campaignId: string | null): string {
      const s = state.getState();
      return s.campaignId === campaignId ? s.tab : CAMPAIGN_TAB;
    },
    choose: (campaignId: string | null, tab: string) => state.setState({ campaignId, tab }),
    /** The page shows `campaignId` now: a tab chosen in another campaign is forgotten. */
    bind(campaignId: string | null) {
      if (state.getState().campaignId !== campaignId) {
        state.setState({ campaignId, tab: CAMPAIGN_TAB });
      }
    },
    /** FR-SHELL-200: the window closed. */
    reset: () => state.setState({ tab: CAMPAIGN_TAB }),
  };
}

export type SettingsTabStore = ReturnType<typeof createSettingsTabStore>;

/** The page's tab memory. */
export const settingsTab = createSettingsTabStore();

/** Shows Settings on `tab`: opens the window, restores it or brings it to the front. */
export function openSettings(
  tab: string,
  deps: { you: You | null; open: (kind: string) => void; store?: SettingsTabStore },
) {
  (deps.store ?? settingsTab).choose(deps.you?.campaignId ?? null, tab);
  deps.open(PREFS_KIND);
}
