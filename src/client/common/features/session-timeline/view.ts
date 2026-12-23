// The Sessions tab's page memory (FR-TLINE-08, -10): the one open row and its Stats fold, kept
// while Party Manager is open (another tab, minimised) and reset when it closes.
import { createStore } from "zustand";
import { openTarget } from "../sessions/open";
import { LIST_STEP, type OpenRow } from "./rows";

export interface TimelineView {
  open: OpenRow | null;
  /** The open row's Stats fold. */
  stats: boolean;
  /** The tab has been in view: the newest recap opens only the first time. */
  looked: boolean;
  /** The last name's click taken over (`OpenTarget.ask`). */
  asked: number;
  /** Bumped when the open row should come into view; `revealed` = the last one done. */
  reveal: number;
  revealed: number;
  /** Put the cursor in the open row's recap once its editor opens (after Write recap). */
  focus: string | null;
  /** The note the open row last showed: binned meanwhile, it stays, with Restore. */
  shown: string | null;
  /** Played sessions listed (FR-SESS-01). */
  limit: number;
}

const START: TimelineView = {
  open: null,
  stats: false,
  looked: false,
  asked: 0,
  reveal: 0,
  revealed: 0,
  focus: null,
  shown: null,
  limit: LIST_STEP,
};

export const createTimelineView = () => {
  const state = createStore<TimelineView>(() => START);
  return {
    state,
    /** One row at a time; another row's Stats start closed. Null closes. */
    open(open: OpenRow | null, opts: { reveal?: boolean; focus?: string } = {}) {
      state.setState((s) => ({
        open,
        stats: false,
        looked: true,
        reveal: s.reveal + (opts.reveal ? 1 : 0),
        focus: opts.focus ?? null,
        shown: null,
      }));
    },
    toggleStats: () => state.setState((s) => ({ stats: !s.stats })),
    /** A name's click, once. */
    take(target: { sessionId: string; ask: number }) {
      if (state.getState().asked === target.ask) return;
      this.open({ session: target.sessionId }, { reveal: true });
      state.setState({ asked: target.ask });
    },
    shows: (note: string) => state.setState({ shown: note }),
    showOlder: () => state.setState((s) => ({ limit: s.limit + LIST_STEP })),
    revealed: () => state.setState((s) => ({ revealed: s.reveal })),
    looked: () => state.setState({ looked: true }),
    reset: () => state.setState(START),
  };
};

export const timelineView = createTimelineView();

/** Party Manager closed (FR-SHELL-200): the next open starts over. */
export function resetTimeline(): void {
  timelineView.reset();
  openTarget.setState({ target: null });
}
