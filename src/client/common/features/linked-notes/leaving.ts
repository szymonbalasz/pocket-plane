// FR-TLINE-09: the page's editors left with typing the server doesn't have yet. Each one's session
// lives on off screen, sends at once or at the next reconnect, then closes. Opening its note again
// on the page picks it up; text that can't be sent any more is offered once (Copy my text).
import type { NoteSession } from "./session";

export interface LeftNote {
  session: NoteSession;
  /** Stops routing signals and connection changes to it. */
  off(): void;
}

export class LeavingNotes {
  private readonly held = new Set<LeftNote>();

  constructor(private readonly lost: (noteId: string, text: string) => void) {}

  get size(): number {
    return this.held.size;
  }

  /** An editor's view goes: closed now, or once its typing is sent. */
  leave(session: NoteSession, off: () => void): void {
    if (!session.unsent) {
      session.close();
      off();
      return;
    }
    const note: LeftNote = { session, off };
    this.held.add(note);
    session.detach(() => this.check(note));
    session.flush();
  }

  /** The note's session still waiting here (the newest), now the caller's; else null. */
  take(noteId: string): LeftNote | null {
    const note = [...this.held].findLast((n) => n.session.noteId === noteId);
    if (!note) return null;
    this.held.delete(note);
    return note;
  }

  private check(note: LeftNote): void {
    const { session } = note;
    if (!this.held.has(note)) return;
    const { banner } = session;
    if (!banner && session.unsent) return;
    this.held.delete(note);
    session.close();
    note.off();
    if (banner) this.lost(session.noteId, banner.text);
  }
}
