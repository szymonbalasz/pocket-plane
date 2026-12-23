// `openSession(id)` (FR-SESS-20): a session's name opens Party Manager on the Sessions tab with that
// row open and in view. The target is page memory, read by the tab; `ask` grows with every click, so a
// second click on the same name scrolls there again.
import type { You } from "@shared/protocol/frames";
import { useCallback } from "react";
import { createStore } from "zustand";
import { useSync } from "../../sync/store";
import { type OpenWindowFn, openPartyTab, tabKeyOf } from "../party-board/open-tab";
import type { TabState } from "../party-board/seen";
import { useOpenWindow } from "../play-shell/ShellContext";
import { SESSIONS_TAB } from "../session-timeline/open";

export interface OpenTarget {
  /** Campaign + viewer (`tabKeyOf`); another viewer's target is ignored. */
  key: string | null;
  sessionId: string;
  ask: number;
}

export const createOpenTarget = () =>
  createStore<{ target: OpenTarget | null }>(() => ({ target: null }));

/** The page's target; null = no name was clicked since Party Manager closed. */
export const openTarget = createOpenTarget();

export function openSession(
  sessionId: string,
  deps: {
    you: You | null;
    open: OpenWindowFn;
    tabs?: TabState;
    target?: ReturnType<typeof createOpenTarget>;
  },
) {
  const store = deps.target ?? openTarget;
  const ask = (store.getState().target?.ask ?? 0) + 1;
  store.setState({ target: { key: tabKeyOf(deps.you), sessionId, ask } });
  openPartyTab(SESSIONS_TAB, deps);
}

/** `openSession` bound to this client's viewer and window manager. */
export function useOpenSession(): (sessionId: string) => void {
  const you = useSync((s) => s.store.you);
  const open = useOpenWindow();
  return useCallback((id: string) => openSession(id, { you, open }), [you, open]);
}
