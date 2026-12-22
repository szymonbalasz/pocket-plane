// The Sessions tab's page memory (FR-TLINE-08, -10): the one open row and its Stats fold, kept
// while Party Manager is open (another tab, minimised) and reset when it closes.
import { createStore } from "zustand";
import { sessionTarget } from "./open";
import type { OpenRow } from "./rows";

export interface TimelineView {
  open: OpenRow | null;
  /** The open row's Stats fold. */
  stats: boolean;
  /** The tab has been in view: the newest recap opens only the first time. */
  looked: boolean;
  /** The last label click taken over (`SessionTarget.ask`). */
  asked: number;
  /** Bumped when the open row should come into view; `revealed` = the last one done. */
  reveal: number;
  revealed: number;
  /** Note to put the cursor in once its editor opens (after Write recap). */
  focus: string | null;
}

const START: TimelineView = {
  open: null,
  stats: false,
  looked: false,
  asked: 0,
  reveal: 0,
  revealed: 0,
  focus: null,
};

export const createTimelineView = () => {
  const state = createStore<TimelineView>(() => START);
  return {
    state,
    /** One row at a time; another row's Stats start closed. Null closes. */
    open(open: OpenRow | null, opts: { reveal?: boolean; focus?: boolean } = {}) {
      state.setState((s) => ({
        open,
        stats: false,
        looked: true,
        reveal: s.reveal + (opts.reveal ? 1 : 0),
        focus: opts.focus && open && "note" in open ? open.note : null,
      }));
    },
    toggleStats: () => state.setState((s) => ({ stats: !s.stats })),
    /** A label's click, once. */
    take(target: { day: string; ask: number }) {
      if (state.getState().asked === target.ask) return;
      this.open({ day: target.day }, { reveal: true });
      state.setState({ asked: target.ask });
    },
    /** A row opened by its day shows this recap: it stays open when its date changes. */
    settle(note: string) {
      const { open } = state.getState();
      if (open && "day" in open) state.setState({ open: { note } });
    },
    revealed: () => state.setState((s) => ({ revealed: s.reveal })),
    looked: () => state.setState({ looked: true }),
    reset: () => state.setState(START),
  };
};

export const timelineView = createTimelineView();

/** Party Manager closed (FR-SHELL-200): the next open starts over. */
export function resetTimeline(): void {
  timelineView.reset();
  sessionTarget.setState({ target: null });
}
