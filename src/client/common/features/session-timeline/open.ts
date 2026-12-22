// `openSession(day)` (FR-TLINE-19): a label's click opens Party Manager on the Sessions tab with
// that day's row open and in view. The target is page memory, read by the tab; `ask` grows with
// every click, so a second click on the same label scrolls there again.
import type { You } from "@shared/protocol/frames";
import { useCallback } from "react";
import { createStore } from "zustand";
import { useSync } from "../../sync/store";
import { type OpenWindowFn, openPartyTab, tabKeyOf } from "../party-board/open-tab";
import type { TabState } from "../party-board/seen";
import { useOpenWindow } from "../play-shell/ShellContext";

/** The Sessions tab's id in the Party Manager registry (FR-TLINE-05). */
export const SESSIONS_TAB = "sessions";

export interface SessionTarget {
  /** Campaign + viewer (`tabKeyOf`); another viewer's target is ignored. */
  key: string | null;
  day: string;
  ask: number;
}

export const createSessionTarget = () =>
  createStore<{ target: SessionTarget | null }>(() => ({ target: null }));
export type SessionTargetStore = ReturnType<typeof createSessionTarget>;

/** The page's target; null = no label was clicked since Party Manager closed. */
export const sessionTarget = createSessionTarget();

export function openSession(
  day: string,
  deps: { you: You | null; open: OpenWindowFn; tabs?: TabState; target?: SessionTargetStore },
) {
  const store = deps.target ?? sessionTarget;
  const ask = (store.getState().target?.ask ?? 0) + 1;
  store.setState({ target: { key: tabKeyOf(deps.you), day, ask } });
  openPartyTab(SESSIONS_TAB, deps);
}

/** `openSession` bound to this client's viewer and window manager. */
export function useOpenSession(): (day: string) => void {
  const you = useSync((s) => s.store.you);
  const open = useOpenWindow();
  return useCallback((day: string) => openSession(day, { you, open }), [you, open]);
}
