// The DM note's typing (FR-SESS-18), pure (sender and timers injected), in page memory: a draft is
// saved 1 s after typing stops, every 3 s while it goes on and at once when the page is left, outlives
// the tab and a lost connection, and is never overwritten. A save on an older version → `conflict`: saving stops and the DM decides.
import type { SaveDmNoteInput, SaveDmNoteResult } from "@shared/sessions/schemas";
import { createStore } from "zustand";
import type { Timers } from "../stats/refresh";

export const DM_NOTE_SAVE_MS = 1000;
/** The longest that typing without a pause stays unsaved. */
export const DM_NOTE_MAX_MS = 3000;

export interface DmNoteDraft {
  text: string;
  /** The version the text was typed on; after a save, the one it made. */
  base: number;
  /** `waiting`: the connection went; `saved`: until the record says so too. */
  state: "typing" | "saving" | "waiting" | "saved" | "conflict" | "failed";
  /** The refusal's text (`conflict`, `failed`). */
  message: string | null;
  /** Texts of saves whose answer was lost: the server may hold one of them, as ours. */
  unsure?: readonly string[];
}

/** The saved note as this page holds it. */
export interface SavedNote {
  text: string;
  version: number;
}

export interface DmNoteLink {
  send(input: SaveDmNoteInput): Promise<SaveDmNoteResult>;
  /** The record now; null while it loads. */
  saved(): SavedNote | null;
}

const browserTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as number),
};

export function createDmNotes(timers: Timers = browserTimers) {
  const store = createStore<Record<string, DmNoteDraft>>(() => ({}));
  /** Per session with something to save: the pause's timer and the latest moment's. */
  const pending = new Map<string, { pause: unknown; latest: unknown }>();
  const links = new Map<string, DmNoteLink>();
  /** The page was left during a save: what was typed since goes out with its answer. */
  const hurry = new Set<string>();
  const get = (id: string): DmNoteDraft | undefined => store.getState()[id];
  const set = (id: string, d: DmNoteDraft) => store.setState({ [id]: d });
  const drop = (id: string) => {
    const { [id]: _gone, ...rest } = store.getState();
    store.setState(rest, true);
  };
  const cancel = (id: string) => {
    const t = pending.get(id);
    if (!t) return;
    timers.clearTimeout(t.pause);
    timers.clearTimeout(t.latest);
    pending.delete(id);
  };
  const later = (id: string, link: DmNoteLink) => {
    const go = () => void save(id, link);
    const had = pending.get(id);
    if (had) timers.clearTimeout(had.pause);
    pending.set(id, {
      pause: timers.setTimeout(go, DM_NOTE_SAVE_MS),
      latest: had ? had.latest : timers.setTimeout(go, DM_NOTE_MAX_MS),
    });
  };

  /** `text` is saved as `version`; what was typed since goes next. */
  const landed = (id: string, text: string, version: number, link: DmNoteLink) => {
    const now = get(id);
    if (!now) return;
    if (now.text === text) set(id, { text, base: version, state: "saved", message: null });
    else {
      set(id, { text: now.text, base: version, state: "typing", message: null });
      if (hurry.has(id)) void save(id, link);
      else later(id, link);
    }
  };

  async function save(id: string, link: DmNoteLink): Promise<void> {
    cancel(id);
    const d = get(id);
    if (!d || d.state === "saving" || d.state === "saved" || d.state === "conflict") return;
    hurry.delete(id);
    const { text, base: version } = d;
    set(id, { ...d, state: "saving", message: null });
    try {
      const r = await link.send({ id, version, text });
      landed(id, text, r.version, link);
    } catch (err) {
      const { code, message } = err as { code?: unknown; message?: unknown };
      // A save whose answer was lost comes back as a conflict with our own text.
      const saved = link.saved();
      if (code === "conflict" && saved?.text === text) {
        landed(id, text, saved.version, link);
        return;
      }
      // Typed on since that save: the note is still only ours, so this text goes on top of it.
      if (code === "conflict" && saved && d.unsure?.includes(saved.text)) {
        hurry.add(id);
        landed(id, saved.text, saved.version, link);
        return;
      }
      const now = get(id);
      if (!now) return;
      const offline = code === "disconnected" || code === "offline";
      set(id, {
        ...now,
        state: offline ? "waiting" : code === "conflict" ? "conflict" : "failed",
        message: offline ? null : typeof message === "string" ? message : "Something went wrong",
        // `offline`: it never left this page.
        ...(code === "disconnected" ? { unsure: [...(d.unsure ?? []), text] } : {}),
      });
    }
  }

  return {
    store,
    /** A keystroke, on top of `saved` when there is no draft yet. */
    type(id: string, text: string, saved: SavedNote, link: DmNoteLink) {
      const d = get(id);
      links.set(id, link);
      if (d?.state === "conflict" || d?.state === "saving") {
        set(id, { ...d, text });
        return;
      }
      set(id, { ...d, text, base: d?.base ?? saved.version, state: "typing", message: null });
      later(id, link);
    },
    save,
    /**
     * The page is being left, or out of sight: what waits for its pause goes out now. During a save
     * nothing can go on top of it before its answer says it wasn't refused; then it goes at once.
     */
    leave() {
      for (const [id, d] of Object.entries(store.getState())) {
        const link = links.get(id);
        if (d.state === "typing" && link) void save(id, link);
        else if (d.state === "saving") hurry.add(id);
      }
    },
    /** The connection is back and the record is here: what was left unsent goes out. */
    resume(id: string, link: DmNoteLink) {
      if (get(id)?.state === "waiting") void save(id, link);
    },
    /** The record arrived: a saved draft has done its work. */
    settle(id: string, saved: SavedNote) {
      const d = get(id);
      if (d?.state === "saved" && saved.version >= d.base) drop(id);
    },
    /** Shows the saved text again; the draft is gone. */
    discard(id: string) {
      cancel(id);
      drop(id);
    },
  };
}

export const dmNotes = createDmNotes();

// A reload or a closed tab fires `pagehide`; a phone or another tab in front only hides the page.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => dmNotes.leave());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") dmNotes.leave();
  });
}
