// FR-MAPN-21: the Show map notes switch: per browser per campaign, on by default; off hides every
// pin for this person only (never sent). Kept in browser storage (`pp.mapn.shown.v1.<campaignId>`);
// a storage failure keeps it in memory. The DM's Layers popover and the Note tool's panel set it;
// both canvases and the battle map's right-click hit read it.
import { useCallback } from "react";
import { create } from "zustand";
import { useSync } from "../../sync/store";
import type { StorageBackend } from "../play-shell/storage";

export const shownKey = (campaignId: string) => `pp.mapn.shown.v1.${campaignId}`;

export interface ShownMemory {
  read(campaignId: string): boolean;
  write(campaignId: string, on: boolean): void;
}

/** Reads "0" as off; anything else (missing, invalid) as on. Never throws. */
export function createShownMemory(getBackend: () => StorageBackend): ShownMemory {
  const memory = new Map<string, boolean>();
  let failed = false;
  return {
    read(campaignId) {
      const kept = memory.get(campaignId);
      if (kept !== undefined || failed) return kept ?? true;
      try {
        return getBackend().getItem(shownKey(campaignId)) !== "0";
      } catch {
        failed = true;
        return true;
      }
    },
    write(campaignId, on) {
      memory.set(campaignId, on);
      if (failed) return;
      try {
        getBackend().setItem(shownKey(campaignId), on ? "1" : "0");
      } catch {
        failed = true;
      }
    },
  };
}

const memory = createShownMemory(() => window.localStorage);
const cache = new Map<string, boolean>();

/** Bumped on each change, so components reading the switch re-render. */
export const useShownRev = create<{ rev: number }>(() => ({ rev: 0 }));

/** The switch for a campaign (on with no campaign yet). */
export function notesShownFor(campaignId: string | null | undefined): boolean {
  if (!campaignId) return true;
  let on = cache.get(campaignId);
  if (on === undefined) {
    on = memory.read(campaignId);
    cache.set(campaignId, on);
  }
  return on;
}

export function setNotesShown(campaignId: string | null | undefined, on: boolean): void {
  if (!campaignId) return;
  cache.set(campaignId, on);
  memory.write(campaignId, on);
  useShownRev.setState((s) => ({ rev: s.rev + 1 }));
}

/** The switch for this client's campaign, and its setter. */
export function useNotesShown(): [boolean, (on: boolean) => void] {
  const campaignId = useSync((s) => s.store.you?.campaignId ?? null);
  useShownRev((s) => s.rev);
  const set = useCallback((on: boolean) => setNotesShown(campaignId, on), [campaignId]);
  return [notesShownFor(campaignId), set];
}
