// The page's note sessions and their connection (FR-NOTES-18, FR-TLINE-09). A session is wired to
// the page's sync store, not to the component that shows it: signals, reconnects and snapshots
// keep reaching it after its view went, until its typing is sent. In the editor's lazy chunk.
import {
  NOTES_BACKLINKS_SIGNAL,
  NOTES_CLOSED_SIGNAL,
  NOTES_CURSOR_SIGNAL,
  NOTES_HERE_SIGNAL,
  NOTES_UPDATES_SIGNAL,
  type NoteBacklinksSignal,
  type NoteClosedSignal,
  type NoteCursorSignal,
  type NoteHereSignal,
  type NoteUpdatesSignal,
} from "@shared/linked-notes/collab";
import { NOTE_TYPE, type NoteRecord } from "@shared/linked-notes/schemas";
import { toast } from "sonner";
import type { SyncStore } from "../../sync/store";
import { copyMyText } from "./copy-text";
import { LeavingNotes } from "./leaving";
import { NoteSession, type NoteSessionOptions, type NoteTransport } from "./session";

/** What a view gives a session. */
export type NoteView = Pick<NoteSessionOptions, "host" | "extensions" | "onChange">;

const pages = new WeakMap<SyncStore, LeavingNotes>();

function pageOf(store: SyncStore): LeavingNotes {
  let page = pages.get(store);
  if (!page) {
    page = new LeavingNotes((noteId, text, left) => {
      const notes = store.getState().store.records[NOTE_TYPE] as
        | Record<string, NoteRecord>
        | undefined;
      const title = notes?.[noteId]?.title ?? left;
      toast.error(
        title ? `Your changes to "${title}" couldn't be saved` : "Your note couldn't be saved",
        // Stays until answered: this toast is the only place the text is left.
        {
          duration: Number.POSITIVE_INFINITY,
          action: { label: "Copy my text", onClick: () => copyMyText(text) },
        },
      );
    });
    pages.set(store, page);
  }
  return page;
}

function transportOf(store: SyncStore): NoteTransport {
  const { connection } = store.getState();
  return {
    live: () => connection.snapshot.state === "live",
    send: (name, payload) => connection.sendIntent(name, payload),
    signal: (name, data) => connection.sendSignal(name, data),
    now: () => Date.now(),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h as number),
  };
}

/** Routes the connection to a session; returns the unsubscribe. */
function wire(store: SyncStore, session: NoteSession): () => void {
  const start = store.getState();
  const offSignal = start.connection.onSignal((f) => {
    switch (f.name) {
      case NOTES_UPDATES_SIGNAL:
        return session.onUpdates(f.data as NoteUpdatesSignal);
      case NOTES_HERE_SIGNAL:
        return session.onHere(f.data as NoteHereSignal);
      case NOTES_CLOSED_SIGNAL:
        return session.onClosed(f.data as NoteClosedSignal);
      case NOTES_BACKLINKS_SIGNAL:
        return session.onBacklinks(f.data as NoteBacklinksSignal);
      case NOTES_CURSOR_SIGNAL:
        return session.onCursor(f.data as NoteCursorSignal, f.from);
    }
  });
  // FR-NOTES-18: every snapshot (reconnect, resync, server restart) re-opens from our version.
  let { generation } = start.lazy;
  let live = start.state === "live";
  const offState = store.subscribe((s) => {
    const now = s.state === "live";
    const snapshot = now && s.lazy.generation !== generation;
    if (!snapshot && now === live) return;
    live = now;
    if (snapshot) generation = s.lazy.generation;
    // After the connection finished taking the frame in.
    queueMicrotask(() => (snapshot ? session.resynced() : session.connectionChanged()));
  });
  return () => {
    offSignal();
    offState();
  };
}

export interface ShownNote {
  session: NoteSession;
  /** What the view mounts with. */
  state: ReturnType<NoteSession["freshState"]>;
  /** The view goes: closes the editor, once its typing is sent. `title` names it in the toast. */
  leave(title: string): void;
}

/** A view on a note: the session left here with unsent typing, else a new editor. */
export function showNote(store: SyncStore, noteId: string, view: NoteView): ShownNote {
  const page = pageOf(store);
  const left = page.take(noteId);
  if (left) {
    const { session, off } = left;
    return {
      session,
      state: session.attach(view),
      leave: (title) => page.leave(session, off, title),
    };
  }
  const session = new NoteSession({
    noteId,
    clientId: crypto.randomUUID(),
    transport: transportOf(store),
    ...view,
  });
  const off = wire(store, session);
  return {
    session,
    state: session.freshState("", 0),
    leave: (title) => page.leave(session, off, title),
  };
}
