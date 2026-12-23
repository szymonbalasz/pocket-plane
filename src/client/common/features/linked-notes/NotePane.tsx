// The open note, for the Notes window and the Sessions tab (NOTES §7, FR-NOTES-13 – -21, -28;
// FR-TLINE-08, -09): who-is-here chips, status, banners, the editor and, in Notes, the Linked from
// box. Its host gives the heading, the buttons and the height. Holds CodeMirror: outside the Notes
// window's chunk it is loaded lazily.
import { NOTE_ROLL_LABEL, type NoteCategory, type NoteRecord } from "@shared/linked-notes/schemas";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { onlineDot } from "../../sync/presence";
import { usePresence, useSync } from "../../sync/store";
import { useColorOf } from "../campaign-management/colors";
import { toastIntentError } from "../combat-tracker/store";
import { notationRequest } from "../dice-extras/DiceText";
import { stageTray } from "../dice-extras/store";
import { usePhysicalDice } from "../dice-roll-log/physical";
import { intentFailure } from "../party-board/logic";
import { Count } from "./Count";
import { copyMyText } from "./copy-text";
import { LOST, useIntent, useLive, usePlayers } from "./intent";
import { type PickTitle, titlesByFold } from "./link-state";
import type { LinkHost } from "./link-view";
import { bannerText, hereChips, nameOf, renamedAliases, STATUS_TEXT, withAliases } from "./logic";
import { type EditorHandle, NoteEditor } from "./NoteEditor";

/**
 * N5: what the editor's links, picker and die buttons call. Follow opens the note with that
 * folded title; a missing one is made with the category the chip asked for (FR-NOTES-10, -25:
 * `ifMissing`, so a note someone created meanwhile opens); a die click rolls labelled "Note" (FR-NOTES-23), or goes to the dice
 * tray on Alt+click or in physical-dice mode (FR-DICE-07, FR-DICEX-06).
 */
function useLinkHost(
  live: readonly NoteRecord[],
  openNote: (id: string) => void,
): { host: LinkHost; titlesKey: string } {
  const connection = useSync((s) => s.connection);
  const [physical] = usePhysicalDice();
  const titles = useMemo(() => live.map((n) => ({ id: n.id, title: n.title })), [live]);
  // N6: a renamed note's record can land a moment before its links' rewrite: its old title keeps
  // resolving for a few seconds, so those chips stay solid.
  const aliases = useRef(new Map<string, { note: PickTitle; until: number }>());
  const previous = useRef(new Map<string, string>());
  const byFold = useMemo(() => {
    const now = Date.now();
    renamedAliases(previous.current, titles, now, aliases.current);
    previous.current = new Map(titles.map((t) => [t.id, t.title]));
    return withAliases(titlesByFold(titles), aliases.current, now);
  }, [titles]);
  const titlesKey = titles.map((t) => `${t.id}:${t.title}`).join("|");
  const create = async (title: string, category: NoteCategory): Promise<string | null> => {
    try {
      const r = (await connection.sendIntent("notes.create", {
        title,
        category,
        ifMissing: true,
      })) as { noteId: string };
      return r.noteId;
    } catch (err) {
      toast.error(intentFailure(err, LOST).message);
      return null;
    }
  };
  const host: LinkHost = {
    titles: () => titles,
    byFold: () => byFold,
    follow: (link) => {
      const hit = byFold.get(link.fold);
      if (hit) openNote(hit.id);
      return hit !== undefined;
    },
    create: async (title, category) => (await create(title, category)) !== null,
    createAndOpen: (title, category) => {
      void create(title, category).then((id) => {
        if (id) openNote(id);
      });
    },
    roll: (expression, e) => {
      const request = notationRequest(expression, { label: NOTE_ROLL_LABEL }, e, undefined);
      if (physical || e.altKey) {
        stageTray(request);
        return;
      }
      connection
        .sendIntent("dice.roll", {
          expression,
          mode: request.mode,
          category: "other",
          label: NOTE_ROLL_LABEL,
        })
        .catch(toastIntentError);
    },
  };
  return { host, titlesKey };
}

export interface NotePaneProps {
  noteId: string;
  /** Its record; null while the notes load, or when this campaign doesn't have it (`gone`). */
  note: NoteRecord | null;
  gone: boolean;
  /** The campaign's live notes: links and the picker. */
  live: readonly NoteRecord[];
  /** `window`: the editor fills the pane. `text`: as tall as its text (FR-TLINE-08). */
  fit: "window" | "text";
  /** Left of the who-is-here chips and the status. */
  heading?: ReactNode;
  /** The note's own buttons. */
  actions?: ReactNode;
  /** The chips and the status go into this element of the host's own header instead. */
  headSlot?: HTMLElement | null;
  /** The banner goes into this element instead of above the text. */
  bannerSlot?: HTMLElement | null;
  /** Pixels of the scrolling view the host's pinned header covers. */
  coveredTop?: () => number;
  /** Puts the cursor in the text once the note opens (after Write recap, FR-TLINE-12). */
  autoFocus?: boolean;
  /** The Linked from box (FR-NOTES-12). */
  backlinks?: boolean;
  /** A link, a new linked note or a backlink was followed. */
  openNote(id: string): void;
}

/** The open note: heading, chips, status, banner, editor (a fresh session per note). */
export default function NotePane({
  noteId,
  note,
  gone,
  live: liveRows,
  fit,
  heading,
  actions,
  headSlot,
  bannerSlot,
  coveredTop,
  autoFocus = false,
  backlinks = false,
  openNote,
}: NotePaneProps) {
  const links = useLinkHost(liveRows, openNote);
  const you = useSync((s) => s.store.you);
  const live = useLive();
  const waiting = useSync((s) => s.state === "waiting");
  const players = usePlayers();
  const colorOf = useColorOf();
  const presence = usePresence();
  // FR-NOTES-16: a player live-sync shows offline has no chip and no caret. Presence reaches the
  // DM only (FR-SYNC-23); a player's client relies on the server's `notes.here` pruning.
  const visible = (c: { role: "dm" | "player"; playerId: string | null }) =>
    me.role !== "dm" || c.role === "dm" || onlineDot(presence, c.playerId ?? "") !== "offline";
  const presenceKey = presence.known ? [...presence.online].sort().join(",") : "?";
  const editor = useRef<EditorHandle | null>(null);
  const [, setTick] = useState(0);
  const restore = useIntent();
  const me = { role: (you?.role ?? "player") as "dm" | "player", playerId: you?.playerId ?? null };
  const person = (c: { role: "dm" | "player"; playerId: string | null }) => {
    const mine = c.role === me.role && (c.role === "dm" || c.playerId === me.playerId);
    return {
      color: colorOf(c) ?? "var(--foreground)",
      label: mine ? "You" : nameOf(c, players),
    };
  };
  const session = editor.current?.session ?? null;
  const chips = hereChips(session?.here ?? [], me).filter((c) => c.you || visible(c));
  const sessionBanner = session?.banner ?? null;
  // A campaign switch (players wait, FR-SYNC-07) or a note this campaign doesn't have.
  const banner =
    sessionBanner ??
    (waiting || (gone && note === null) ? ({ kind: "gone", text: "" } as const) : null);
  const deleted =
    banner?.kind === "deleted" || (banner?.kind === "gone" && note?.deletedAt != null);
  const text = banner?.text ?? "";
  // FR-NOTES-05: restored (here or by someone else) while we show it binned → open it again.
  const binned = note?.deletedAt != null;
  useEffect(() => {
    const s = editor.current?.session;
    if (!binned && (s?.banner?.kind === "deleted" || s?.banner?.kind === "gone")) s.resynced();
  }, [binned]);
  const head = (
    <>
      <fieldset className="m-0 flex items-center gap-1 border-0 p-0" aria-label="Who is here">
        {chips.map((c) => {
          const p = person(c);
          return (
            <button
              type="button"
              key={c.key}
              data-testid="notes-here"
              data-player-id={c.key}
              aria-label={c.you ? "You" : `Go to ${p.label}'s cursor`}
              onClick={() => editor.current?.jumpTo(c.key)}
              className="rounded-full border px-2 py-0.5 text-xs font-medium"
              style={{ borderColor: p.color, color: p.color }}
            >
              {p.label}
            </button>
          );
        })}
      </fieldset>
      <span
        className={`text-xs ${session?.status === "full" ? "font-medium text-destructive" : "text-muted-foreground"}`}
        data-testid="notes-status"
        data-state={session?.status ?? "loading"}
        aria-live="polite"
      >
        {STATUS_TEXT[session?.status ?? "loading"]}
      </span>
    </>
  );
  const alertBox = banner && (
    <div
      role="alert"
      data-testid="notes-banner"
      data-kind={deleted ? "deleted" : banner.kind}
      className="mx-3 mb-1 flex flex-wrap items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm"
    >
      <span className="flex-1">{bannerText(deleted ? { kind: "deleted", text } : banner)}</span>
      {text !== "" && (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="notes-copy-text"
          onClick={() => copyMyText(text)}
        >
          Copy my text
        </Button>
      )}
      {/* FR-TLINE-26: a refused open says why and is asked again by hand. */}
      {banner.kind === "refused" && (
        <Button
          size="sm"
          className="h-7"
          data-testid="notes-open-retry"
          disabled={!live}
          onClick={() => void session?.open()}
        >
          Retry
        </Button>
      )}
      {deleted && note && (
        <Button
          size="sm"
          className="h-7"
          data-testid="notes-restore"
          data-record-id={note.id}
          disabled={!live || restore.busy}
          onClick={async () => {
            if (await restore.send("notes.restore", { noteId: note.id }))
              editor.current?.session?.resynced();
          }}
        >
          Restore
        </Button>
      )}
    </div>
  );
  return (
    <div
      className={`flex min-w-0 flex-col ${fit === "window" ? "min-h-0 flex-1" : ""}`}
      data-testid="notes-pane"
      data-record-id={noteId}
    >
      {headSlot === undefined ? (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2">
            {heading}
            {head}
          </div>
          <div className="flex flex-wrap items-center gap-1 px-3 py-2">{actions}</div>
        </>
      ) : (
        headSlot && createPortal(head, headSlot)
      )}
      {bannerSlot === undefined ? alertBox : bannerSlot && createPortal(alertBox, bannerSlot)}
      {/* r1: the editor keeps about three lines; the Linked from box gives way first. In the window
          it lines up with the heading and that box, with a gap between the two. */}
      <div
        className={fit === "window" ? "mx-3 mb-2 min-h-[4.75rem] flex-1" : ""}
        data-testid="notes-editor-box"
      >
        <NoteEditor
          key={noteId}
          ref={editor}
          noteId={noteId}
          title={note?.title ?? ""}
          visible={visible}
          presenceKey={presenceKey}
          links={links.host}
          titlesKey={links.titlesKey}
          person={person}
          fit={fit}
          autoFocus={autoFocus}
          coveredTop={coveredTop}
          onSession={() => setTick((n) => n + 1)}
        />
      </div>
      {/* FR-NOTES-12, -28: the live notes linking here, refreshed live, in a titled box four rows
          tall (the same when empty), scrolling past that. r1: in a short window it shrinks to its
          title and one row (scrolling) before the editor gives up its last three lines. */}
      {backlinks && (
        <section
          className="mx-3 mb-2 flex min-h-[3.25rem] shrink flex-col overflow-hidden rounded-md border"
          aria-label="Linked from"
          data-testid="notes-backlinks"
          data-count={session?.backlinks.length ?? 0}
        >
          {/* r1: the kit's section heading (`section-label`). */}
          <h4
            data-slot="section-label"
            className="m-0 flex shrink-0 items-center gap-1 border-b px-2 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
            data-testid="notes-backlinks-title"
          >
            Linked from <Count n={session?.backlinks.length ?? 0} />
          </h4>
          <ul
            className="m-0 h-24 min-h-6 shrink list-none overflow-y-auto p-0"
            data-testid="notes-backlinks-list"
          >
            {(session?.backlinks ?? []).length === 0 && (
              <li className="flex h-6 items-center px-2 text-xs text-muted-foreground">
                No links here yet
              </li>
            )}
            {(session?.backlinks ?? []).map((b) => (
              <li key={b.id} className="h-6">
                <button
                  type="button"
                  className="flex h-6 w-full items-center truncate px-2 text-left text-xs hover:bg-accent hover:underline"
                  data-testid="notes-backlink"
                  data-record-id={b.id}
                  onClick={() => openNote(b.id)}
                >
                  <span className="truncate">{b.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
