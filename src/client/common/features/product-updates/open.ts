// What the What's new window shows (FR-UPD-17, -18): the updates of one Show, as its notification
// holds them. Page memory per viewer (campaign + DM / player), never sent or stored: a reload
// closes the window, and the notification opens it again.
import type { ShownUpdate } from "@shared/product-updates/schemas";
import type { You } from "@shared/protocol/frames";
import { useCallback } from "react";
import { createStore } from "zustand";
import { useSync } from "../../sync/store";
import { useOpenWindow } from "../play-shell/ShellContext";
import type { OpenWindowFn } from "../session-recap/open";
import { viewKey } from "../stats/view";

export const SHOWN_WINDOW_KIND = "upd.shown";

export interface Shown {
  updates: readonly ShownUpdate[];
  /** When the DM showed them (the notification's time). */
  at: string;
}

export function createShownViews() {
  const state = createStore<{ views: Readonly<Record<string, Shown>> }>(() => ({ views: {} }));
  return {
    state,
    get: (key: string | null): Shown | null =>
      (key ? state.getState().views[key] : undefined) ?? null,
    set(key: string | null, shown: Shown) {
      if (key) state.setState({ views: { ...state.getState().views, [key]: shown } });
    },
    /** FR-SHELL-200: the window closed. */
    reset: () => state.setState({ views: {} }),
  };
}
export type ShownViews = ReturnType<typeof createShownViews>;

/** The page's view state. */
export const shownViews = createShownViews();

/** Shows `shown` in the window as a feature open: placed clear of characters, or brought to front. */
export function openUpdates(
  shown: Shown,
  deps: { you: You | null; open: OpenWindowFn; views?: ShownViews },
) {
  (deps.views ?? shownViews).set(deps.you ? viewKey(deps.you) : null, shown);
  deps.open(SHOWN_WINDOW_KIND, "main", { by: "feature" });
}

/** `openUpdates` bound to this client's viewer and window manager. */
export function useOpenUpdates(): (shown: Shown) => void {
  const you = useSync((s) => s.store.you);
  const open = useOpenWindow();
  return useCallback((shown: Shown) => openUpdates(shown, { you, open }), [you, open]);
}
