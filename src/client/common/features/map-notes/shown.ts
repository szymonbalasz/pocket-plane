// Per browser per campaign switches, never sent; a storage failure keeps them in memory.
// - FR-MAPN-21 Show map notes (`pp.mapn.shown.v1.<campaignId>`), on by default: off hides every
//   pin for this person only. The DM's Layers popover and the Note tool's panel set it; both
//   canvases and the battle map's right-click hit read it.
// - FR-MAPN-28 the card's Rendered / Raw text (`pp.mapn.rendered.v1.<campaignId>`), Rendered by
//   default, one choice for every note.
import { useCallback } from "react";
import { create } from "zustand";
import { useSync } from "../../sync/store";
import type { StorageBackend } from "../play-shell/storage";

export const shownKey = (campaignId: string) => `pp.mapn.shown.v1.${campaignId}`;
export const renderedKey = (campaignId: string) => `pp.mapn.rendered.v1.${campaignId}`;

export interface FlagMemory {
  read(campaignId: string): boolean;
  write(campaignId: string, on: boolean): void;
}

/** Reads "0" as off; anything else (missing, invalid) as on. Never throws. */
export function createFlagMemory(
  keyOf: (campaignId: string) => string,
  getBackend: () => StorageBackend,
): FlagMemory {
  const memory = new Map<string, boolean>();
  let failed = false;
  return {
    read(campaignId) {
      const kept = memory.get(campaignId);
      if (kept !== undefined || failed) return kept ?? true;
      try {
        return getBackend().getItem(keyOf(campaignId)) !== "0";
      } catch {
        failed = true;
        return true;
      }
    },
    write(campaignId, on) {
      memory.set(campaignId, on);
      if (failed) return;
      try {
        getBackend().setItem(keyOf(campaignId), on ? "1" : "0");
      } catch {
        failed = true;
      }
    },
  };
}

export const createShownMemory = (getBackend: () => StorageBackend) =>
  createFlagMemory(shownKey, getBackend);

/** One switch: a cached read per campaign and a hook that re-renders on change. */
function campaignFlag(keyOf: (campaignId: string) => string) {
  const memory = createFlagMemory(keyOf, () => window.localStorage);
  const cache = new Map<string, boolean>();
  const useRev = create<{ rev: number }>(() => ({ rev: 0 }));
  /** On with no campaign yet. */
  const read = (campaignId: string | null | undefined): boolean => {
    if (!campaignId) return true;
    let on = cache.get(campaignId);
    if (on === undefined) {
      on = memory.read(campaignId);
      cache.set(campaignId, on);
    }
    return on;
  };
  const write = (campaignId: string | null | undefined, on: boolean): void => {
    if (!campaignId) return;
    cache.set(campaignId, on);
    memory.write(campaignId, on);
    useRev.setState((s) => ({ rev: s.rev + 1 }));
  };
  /** The switch for this client's campaign, and its setter. */
  const use = (): [boolean, (on: boolean) => void] => {
    const campaignId = useSync((s) => s.store.you?.campaignId ?? null);
    useRev((s) => s.rev);
    const set = useCallback((on: boolean) => write(campaignId, on), [campaignId]);
    return [read(campaignId), set];
  };
  return { read, write, use };
}

const shown = campaignFlag(shownKey);
/** FR-MAPN-21 for a campaign (on with no campaign yet). */
export const notesShownFor = shown.read;
export const setNotesShown = shown.write;
export const useNotesShown = shown.use;

const rendered = campaignFlag(renderedKey);
/** FR-MAPN-28: true = Rendered (the default), false = Raw. */
export const useTextRendered = rendered.use;
