// DM session: secret in localStorage (FR-CAMP-04), REST client, campaign list.

import type { CampaignListItem } from "@shared/campaign-management/reference";
import { type Api, ApiError, call, createApi } from "@ui/api";
import { readDmSecret, writeDmSecret } from "@ui/session";
import { create } from "zustand";

interface DmSession {
  secret: string | null;
  /** FR-CAMP-54: list rows carry the reference folder, if set. */
  campaigns: CampaignListItem[] | null;
  setSecret(s: string | null): void;
  loadCampaigns(): Promise<void>;
}

export const useDmSession = create<DmSession>((set) => ({
  secret: readDmSecret(),
  campaigns: null,
  setSecret(s) {
    writeDmSecret(s);
    set({ secret: s, campaigns: null });
  },
  async loadCampaigns() {
    const r = await dmCall<{ campaigns: CampaignListItem[] }>(api.api.campaigns.$get());
    if (r) set({ campaigns: r.campaigns });
  },
}));

export const api: Api = createApi(() => useDmSession.getState().secret);

/** Like `call`, but a 401 logs the DM out (changed secret → login screen, FR-CAMP-04). */
export async function dmCall<T>(
  p: Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>,
): Promise<T | null> {
  try {
    return await call<T>(p);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      useDmSession.getState().setSecret(null);
      return null;
    }
    throw err;
  }
}
