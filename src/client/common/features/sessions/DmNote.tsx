// The DM note of a session (FR-SESS-18), the DM's client only: plain text, saved while
// it is typed (`dm-note.ts`). A player's page never mounts it (its load is refused for them).
import {
  type SaveDmNoteResult,
  SESSION_DM_NOTE_TYPE,
  SESSIONS_INTENTS,
  type SessionDmNoteView,
} from "@shared/sessions/schemas";
import { EyeOffIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useStore } from "zustand";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { useLazyRecords, useSync } from "../../sync/store";
import { copyMyText } from "../linked-notes/copy-text";
import { Textarea } from "../party-board/controls";
import { type DmNoteDraft, type DmNoteLink, dmNotes } from "./dm-note";

const STATE_TEXT: Record<DmNoteDraft["state"], string> = {
  typing: "Saving…",
  saving: "Saving…",
  waiting: "Offline",
  saved: "Saved",
  conflict: "Not saved",
  failed: "Not saved",
};

export function DmNote({ sessionId, live }: { sessionId: string; live: boolean }) {
  const ids = useMemo(() => [sessionId], [sessionId]);
  const { rows, state, retry } = useLazyRecords<SessionDmNoteView>(SESSION_DM_NOTE_TYPE, ids);
  const connection = useSync((s) => s.connection);
  const draft = useStore(dmNotes.store, (s) => s[sessionId]);
  const loaded = rows[0];
  // Kept while a snapshot loads it again, so the field never flickers away under the cursor.
  const kept = useRef<SessionDmNoteView | null>(null);
  if (loaded) kept.current = loaded;
  const note = kept.current?.id === sessionId ? kept.current : null;
  const now = useRef<SessionDmNoteView | null>(null);
  now.current = loaded ?? null;
  const link = useMemo<DmNoteLink>(
    () => ({
      send: (input) =>
        connection.sendIntent(SESSIONS_INTENTS.saveDmNote, input) as Promise<SaveDmNoteResult>,
      saved: () => now.current,
    }),
    [connection],
  );
  useEffect(() => {
    if (!loaded) return;
    dmNotes.settle(sessionId, loaded);
    if (live) dmNotes.resume(sessionId, link);
  }, [loaded, live, sessionId, link]);

  if (!note)
    return state === "error" ? (
      <div role="alert" className="flex items-center gap-2 px-3 pb-2 text-sm text-destructive">
        Couldn't load the DM note
        <Button size="sm" variant="outline" className="h-6 px-2" onClick={retry}>
          Retry
        </Button>
      </div>
    ) : (
      <Skeleton className="mx-3 mb-2 h-16" />
    );
  const text = draft?.text ?? note.text;
  return (
    <section
      className="flex flex-col gap-1 px-3 pb-2"
      aria-label="DM note"
      data-testid="sess-dm-note"
    >
      <h4 className="m-0 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <EyeOffIcon className="size-3.5" aria-label="DM only" />
        DM note
        <span
          className="ml-auto font-normal"
          aria-live="polite"
          data-testid="sess-dm-note-status"
          data-state={draft?.state ?? "saved"}
        >
          {draft ? STATE_TEXT[draft.state] : note.text === "" ? "" : "Saved"}
        </span>
      </h4>
      <Textarea
        aria-label="DM note"
        placeholder="Only you see this"
        data-testid="sess-dm-note-text"
        className="field-sizing-content min-h-16"
        value={text}
        onChange={(e) => dmNotes.type(sessionId, e.target.value, note, link)}
      />
      {draft && draft.message !== null && (
        <div
          role="alert"
          data-testid="sess-dm-note-error"
          className="flex flex-wrap items-center gap-2 text-xs text-destructive"
        >
          <span className="flex-1">{draft.message}</span>
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2"
            data-testid="sess-dm-note-copy"
            onClick={() => copyMyText(draft.text)}
          >
            Copy my text
          </Button>
          {draft.state === "conflict" && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2"
              data-testid="sess-dm-note-reload"
              onClick={() => dmNotes.discard(sessionId)}
            >
              Show the saved note
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
