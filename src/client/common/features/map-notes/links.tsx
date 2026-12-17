// FR-MAPN-16: `[[Title]]` in a note's text as read-only link chips, looking like linked notes'
// (FR-NOTES-07, -09): a click opens that note in the Notes window; a missing one shows dotted and
// does nothing. The notes list loads only when the text has a link (a lazy record type).
import { NOTE_TYPE, type NoteRecord } from "@shared/linked-notes/schemas";
import { titleFold } from "@shared/linked-notes/titles";
import { useMemo } from "react";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useLazyRecords } from "../../sync/store";
import { NOTES_WINDOW_KIND } from "../linked-notes/kind";
import { notesUi } from "../linked-notes/ui";
import { useOpenWindow } from "../play-shell/ShellContext";
import { type TextPart, textParts } from "./logic";
import { closeCard } from "./store";

function Chips({ parts }: { parts: TextPart[] }) {
  const { rows } = useLazyRecords<NoteRecord>(NOTE_TYPE);
  const openWindow = useOpenWindow();
  const byFold = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of rows) if (n.deletedAt === null) m.set(titleFold(n.title), n.id);
    return m;
  }, [rows]);
  return (
    <>
      {parts.map((p) => {
        if (p.kind === "text") return <span key={p.from}>{p.text}</span>;
        const id = byFold.get(p.fold) ?? null;
        return (
          <Tip key={p.from} content={id === null ? "No note yet" : "Open note"}>
            <button
              type="button"
              data-testid="mapn-link"
              data-title={p.target}
              data-missing={id === null ? "true" : undefined}
              aria-disabled={id === null}
              onClick={() => {
                if (id === null) return;
                notesUi.getState().select(id);
                openWindow(NOTES_WINDOW_KIND);
                // The card sits above every window: it gives way to the note followed.
                closeCard();
              }}
              className={cn(
                "inline rounded border px-[3px] align-baseline",
                id === null
                  ? "cursor-default border-dotted border-muted-foreground bg-transparent text-muted-foreground italic"
                  : "cursor-pointer border-border bg-accent text-accent-foreground",
              )}
            >
              {p.label ?? p.target}
            </button>
          </Tip>
        );
      })}
    </>
  );
}

/** The note's text, line breaks kept, links as chips. */
export function NoteText({ text }: { text: string }) {
  const parts = useMemo(() => textParts(text), [text]);
  const linked = parts.some((p) => p.kind === "link");
  return (
    <p className="whitespace-pre-wrap break-words">{linked ? <Chips parts={parts} /> : text}</p>
  );
}
