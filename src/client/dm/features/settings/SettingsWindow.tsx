// The DM's Settings window (SET §6, FR-SET-01–03): window type `shell.prefs` with a tab row over the
// tab's body. The row stays put, each body scrolls. A tab mounts on its first visit and then stays
// while the window is open or minimised, so a half-typed field survives a look at another tab.
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ui/components/ui/tabs";
import { prefsWindow } from "@ui/features/play-shell/PreferencesWindow";
import { defineWindow, type WindowDef } from "@ui/features/play-shell/registry";
import { useSync } from "@ui/sync/store";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SCROLL_ATTR, settingsCommands } from "./commands";
import { CAMPAIGN_TAB, settingsTab } from "./tab-store";
import type { SettingsTab } from "./types";

export const sortedTabs = (tabs: readonly SettingsTab[]) =>
  [...tabs].sort((a, b) => a.order - b.order);

const useCampaignId = () => useSync((s) => s.store.you?.campaignId ?? null);

function useTab(tabs: readonly SettingsTab[]): string {
  const campaignId = useCampaignId();
  const read = () => settingsTab.get(campaignId);
  // Not zustand's `useStore`: its server snapshot is the initial state (static render tests).
  const tab = useSyncExternalStore(settingsTab.state.subscribe, read, read);
  return tabs.some((t) => t.id === tab) ? tab : CAMPAIGN_TAB;
}

export function SettingsWindow({ tabs }: { tabs: readonly SettingsTab[] }) {
  const campaignId = useCampaignId();
  const tab = useTab(tabs);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set(visited).add(tab));
  const shown = sortedTabs(tabs);
  return (
    <div data-testid="set-window" data-value={tab} className="flex h-full flex-col">
      <Tabs
        value={tab}
        onValueChange={(t) => settingsTab.choose(campaignId, t)}
        className="flex min-h-0 flex-1 flex-col gap-2"
      >
        <TabsList className="w-full max-w-full shrink-0 justify-start overflow-x-auto overflow-y-hidden">
          {shown.map((t) => (
            <TabsTrigger
              key={t.id}
              value={t.id}
              data-testid="set-tab"
              data-value={t.id}
              className="shrink-0"
            >
              {t.title}
            </TabsTrigger>
          ))}
        </TabsList>
        {shown.map((t) => (
          <TabsContent
            key={t.id}
            value={t.id}
            forceMount
            hidden={tab !== t.id}
            {...{ [SCROLL_ATTR]: "" }}
            // Out to the window's edges, so the scroll bar and focus rings sit as in Preferences.
            className="-mx-3 -mb-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3"
          >
            {visited.has(t.id) ? <t.Component /> : null}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

/** Always mounted: a campaign switch puts the tab back (the switch closes the window itself). */
function SettingsCompanion() {
  const campaignId = useCampaignId();
  useEffect(() => {
    if (campaignId) settingsTab.bind(campaignId);
  }, [campaignId]);
  return null;
}

/** FR-SET-01: Preferences' window (kind, sizes, place, no launcher) as the DM's Settings. */
export function settingsWindow(tabs: readonly SettingsTab[]): WindowDef {
  return defineWindow({
    ...prefsWindow("dm", []),
    title: "Settings",
    component: () => <SettingsWindow tabs={tabs} />,
    companion: SettingsCompanion,
    onClose: settingsTab.reset,
    commands: settingsCommands(tabs),
  });
}
