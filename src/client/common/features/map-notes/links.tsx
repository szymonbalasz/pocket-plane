// A note's text (FR-MAPN-27–30, #478): the compendium's markdown-lite, the one parser and renderer,
// dice through `DiceText` labelled "Map note" (never the note's title); or Raw, exactly as stored.
// FR-MAPN-16, player notes only: `[[Title]]` in the rendered text is a read-only link chip looking
// like linked notes' (FR-NOTES-07, -09); a click opens that note in the Notes window, a missing one
// shows dotted and does nothing. The notes list loads only when the text has a link (a lazy record
// type). In DM notes and in Raw, `[[…]]` stays as typed.
import { NOTE_TYPE, type NoteRecord } from "@shared/linked-notes/schemas";
import { titleFold } from "@shared/linked-notes/titles";
import { Fragment, type ReactNode, useMemo } from "react";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useLazyRecords } from "../../sync/store";
import { type InlineAs, MarkdownLite, type TextContext } from "../compendium/MarkdownLite";
import { NOTES_WINDOW_KIND } from "../linked-notes/kind";
import { notesUi } from "../linked-notes/ui";
import { useOpenWindow } from "../play-shell/ShellContext";
import { hasLinks, textParts } from "./logic";
import { closeCard } from "./store";

/** FR-MAPN-30: a roll from a map note is labelled "Map note". */
export const MAP_NOTE_ROLL_LABEL = "Map note";
const CONTEXT: TextContext = { kind: "plain", label: MAP_NOTE_ROLL_LABEL };

const chipClass = (missing: boolean) =>
  cn(
    "inline rounded border px-[3px] align-baseline",
    missing
      ? "cursor-default border-dotted border-muted-foreground bg-transparent text-muted-foreground italic"
      : "cursor-pointer border-border bg-accent text-accent-foreground",
  );

function Chip({
  target,
  label,
  id,
  still,
}: {
  target: string;
  label: string;
  id: string | null;
  still: boolean;
}) {
  const openWindow = useOpenWindow();
  // The peek: a look only, no buttons (it takes no pointer).
  if (still) return <span className={chipClass(id === null)}>{label}</span>;
  return (
    <Tip content={id === null ? "No note yet" : "Open note"}>
      <button
        type="button"
        data-testid="mapn-link"
        data-title={target}
        data-missing={id === null ? "true" : undefined}
        aria-disabled={id === null}
        onClick={() => {
          if (id === null) return;
          notesUi.getState().select(id);
          openWindow(NOTES_WINDOW_KIND);
          // The card sits above every window: it gives way to the note followed.
          closeCard();
        }}
        className={chipClass(id === null)}
      >
        {label}
      </button>
    </Tip>
  );
}

/** Rendered text whose runs carry `[[Title]]` chips. */
function LinkedMarkdown({ text, still }: { text: string; still: boolean }) {
  const { rows } = useLazyRecords<NoteRecord>(NOTE_TYPE);
  const byFold = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of rows) if (n.deletedAt === null) m.set(titleFold(n.title), n.id);
    return m;
  }, [rows]);
  const inline: InlineAs = (words, dice): ReactNode =>
    textParts(words).map((p) =>
      p.kind === "text" ? (
        <Fragment key={p.from}>{dice(p.text)}</Fragment>
      ) : (
        <Chip
          key={p.from}
          target={p.target}
          label={p.label ?? p.target}
          id={byFold.get(p.fold) ?? null}
          still={still}
        />
      ),
    );
  return <MarkdownLite text={text} context={CONTEXT} inline={inline} className={TEXT_CLASS} />;
}

/** Tables at their natural width (the card widens to 560 px, FR-MAPN-29), then scroll sideways. */
const TEXT_CLASS = "break-words [&_table]:w-max [&_table]:min-w-full";

/**
 * The note's text: rendered (markdown-lite, chips on player notes), or `raw` exactly as stored,
 * monospace, line breaks kept. `still` = the peek's: chips are a look only.
 */
export function NoteText({
  text,
  playerNote,
  raw = false,
  still = false,
}: {
  text: string;
  playerNote: boolean;
  raw?: boolean;
  still?: boolean;
}) {
  if (raw)
    return (
      <pre
        data-testid="mapn-text-raw"
        className="select-text whitespace-pre-wrap break-words font-mono text-xs"
      >
        {text}
      </pre>
    );
  if (playerNote && hasLinks(text)) return <LinkedMarkdown text={text} still={still} />;
  return <MarkdownLite text={text} context={CONTEXT} className={TEXT_CLASS} />;
}
