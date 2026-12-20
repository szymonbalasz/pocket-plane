// The Encounters list's view settings (FR-CBT-185, -188): Show ended, This scene and the folders
// the DM closed. Browser-local like the open encounter (`open-encounter.ts`): one `localStorage`
// entry per campaign, never sent to the server. Missing / bad / blocked storage → the defaults.
import { useSync } from "@ui/sync/store";
import { useCallback } from "react";
import { z } from "zod";
import { create } from "zustand";
import type { OpenEncounterBackend } from "./open-encounter";

export const listPrefsKey = (campaignId: string) => `pp.cbt.encounter-list.v1.${campaignId}.dm`;

const Prefs = z.object({
  showEnded: z.boolean().catch(false),
  thisScene: z.boolean().catch(false),
  closed: z.array(z.string().max(64)).max(500).catch([]),
});
export type ListPrefs = z.infer<typeof Prefs>;

export const DEFAULT_PREFS: ListPrefs = { showEnded: false, thisScene: false, closed: [] };

const browser = (): OpenEncounterBackend => window.localStorage;

/** Never throws. */
export function readListPrefs(
  campaignId: string | null,
  backend: () => OpenEncounterBackend = browser,
): ListPrefs {
  if (!campaignId) return DEFAULT_PREFS;
  try {
    const raw = backend().getItem(listPrefsKey(campaignId));
    if (raw === null) return DEFAULT_PREFS;
    const parsed = Prefs.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Never throws. */
export function writeListPrefs(
  campaignId: string | null,
  prefs: ListPrefs,
  backend: () => OpenEncounterBackend = browser,
): void {
  if (!campaignId) return;
  try {
    backend().setItem(listPrefsKey(campaignId), JSON.stringify(prefs));
  } catch {
    // Storage blocked or full: kept for this page only.
  }
}

const usePrefsStore = create<{ campaignId: string | null; prefs: ListPrefs | null }>(() => ({
  campaignId: null,
  prefs: null,
}));

/** `[prefs, update]` for the active campaign. */
export function useListPrefs(): [ListPrefs, (patch: Partial<ListPrefs>) => void] {
  const campaignId = useSync((s) => s.store.you?.campaignId ?? null);
  const state = usePrefsStore();
  const prefs =
    state.prefs && state.campaignId === campaignId ? state.prefs : readListPrefs(campaignId);
  const update = useCallback(
    (patch: Partial<ListPrefs>) => {
      const cur = usePrefsStore.getState();
      const base =
        cur.prefs && cur.campaignId === campaignId ? cur.prefs : readListPrefs(campaignId);
      const next = { ...base, ...patch };
      writeListPrefs(campaignId, next);
      usePrefsStore.setState({ campaignId, prefs: next });
    },
    [campaignId],
  );
  return [prefs, update];
}
