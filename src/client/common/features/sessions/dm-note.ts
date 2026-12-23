// The DM note's typing (FR-SESS-18), pure (sender and timers injected), in page memory: a draft is
// saved 1 s after typing stops, outlives the tab and a lost connection, and is never overwritten. A
// save on an older version → `conflict`: saving stops and the DM decides.
import type { SaveDmNoteInput, SaveDmNoteResult } from "@shared/sessions/schemas";
import { createStore } from "zustand";
import type { Timers } from "../stats/refresh";

export const DM_NOTE_SAVE_MS = 1000;

export interface DmNoteDraft {
  text: string;
  /** The version the text was typed on; after a save, the one it made. */
  base: number;
  /** `waiting`: the connection went; `saved`: until the record says so too. */
  state: "typing" | "saving" | "waiting" | "saved" | "conflict" | "failed";
  /** The refusal's text (`conflict`, `failed`). */
  message: string | null;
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
  const pending = new Map<string, unknown>();
  const get = (id: string): DmNoteDraft | undefined => store.getState()[id];
  const set = (id: string, d: DmNoteDraft) => store.setState({ [id]: d });
  const drop = (id: string) => {
    const { [id]: _gone, ...rest } = store.getState();
    store.setState(rest, true);
  };
  const cancel = (id: string) => {
    if (pending.has(id)) timers.clearTimeout(pending.get(id));
    pending.delete(id);
  };
  const later = (id: string, link: DmNoteLink) => {
    cancel(id);
    pending.set(
      id,
      timers.setTimeout(() => void save(id, link), DM_NOTE_SAVE_MS),
    );
  };

  /** `text` is saved as `version`; what was typed since goes next. */
  const landed = (id: string, text: string, version: number, link: DmNoteLink) => {
    const now = get(id);
    if (!now) return;
    if (now.text === text) set(id, { text, base: version, state: "saved", message: null });
    else {
      set(id, { text: now.text, base: version, state: "typing", message: null });
      later(id, link);
    }
  };

  async function save(id: string, link: DmNoteLink): Promise<void> {
    cancel(id);
    const d = get(id);
    if (!d || d.state === "saving" || d.state === "saved" || d.state === "conflict") return;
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
      const now = get(id);
      if (!now) return;
      const offline = code === "disconnected" || code === "offline";
      set(id, {
        ...now,
        state: offline ? "waiting" : code === "conflict" ? "conflict" : "failed",
        message: offline ? null : typeof message === "string" ? message : "Something went wrong",
      });
    }
  }

  return {
    store,
    /** A keystroke, on top of `saved` when there is no draft yet. */
    type(id: string, text: string, saved: SavedNote, link: DmNoteLink) {
      const d = get(id);
      if (d?.state === "conflict") {
        set(id, { ...d, text });
        return;
      }
      if (d?.state === "saving") {
        set(id, { ...d, text });
        return;
      }
      set(id, { text, base: d?.base ?? saved.version, state: "typing", message: null });
      later(id, link);
    },
    save,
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
