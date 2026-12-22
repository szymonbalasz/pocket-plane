// Party Manager's Sessions tab (TLINE §6, FR-TLINE-05 – -14), both clients: one column, newest day
// first: the dated recap notes, "No recap yet" for the days without one, then the undated Session
// notes. One row is open at a time, with the live editor at its text's height (the Notes pane, in
// its own lazy chunk) and the day's Stats fold. DM view = player view; the server filters Stats.
import type { NoteRecord, WriteRecapResult } from "@shared/linked-notes/schemas";
import { dayText } from "@shared/session-timeline/days";
import { ChevronRightIcon, ExternalLinkIcon, PencilIcon } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Tip } from "../../components/ui/tip";
import { lazyChunk } from "../../lib/lazy-chunk";
import { useSync } from "../../sync/store";
import { TitleDialog } from "../linked-notes/dialogs";
import { useIntent, useLive } from "../linked-notes/intent";
import { NOTES_WINDOW_KIND } from "../linked-notes/kind";
import { liveNotes } from "../linked-notes/logic";
import { notesUi } from "../linked-notes/ui";
import { useInView } from "../party-board/in-view";
import { tabKeyOf } from "../party-board/open-tab";
import { useOpenWindow } from "../play-shell/ShellContext";
import { DatePopover } from "./DatePopover";
import { DayStats } from "./DayStats";
import { useNoteRows } from "./labels";
import { sessionTarget } from "./open";
import {
  canWrite,
  newestRecap,
  openKey,
  rowTitle,
  type Timeline,
  type TimelineRow,
  timelineRows,
} from "./rows";
import { type SessionListView, useSessionList } from "./sessions";
import { type TimelineView, timelineView } from "./view";

const NotePane = lazyChunk(() => import("../linked-notes/NotePane"), "inline");

/** The note rows, kept while a snapshot loads them again: the open editor stays (FR-TLINE-09). */
function useNotes(inView: boolean, key: string | null) {
  const { rows, state, retry } = useNoteRows(inView);
  const kept = useRef<{ key: string | null; rows: readonly NoteRecord[] | null }>({
    key,
    rows: null,
  });
  if (kept.current.key !== key) kept.current = { key, rows: null };
  if (state === "ready") kept.current.rows = rows;
  return { notes: kept.current.rows, failed: state === "error", retry };
}

export default function SessionsTab() {
  const inView = useInView();
  const key = useSync((s) => tabKeyOf(s.store.you));
  const list = useSessionList({ inView, tab: true });
  const { notes, failed, retry } = useNotes(inView, key);
  const view = useStore(timelineView.state);
  const target = useStore(sessionTarget, (s) => s.target);
  // FR-TLINE-19: a label was clicked.
  useEffect(() => {
    if (target && target.key === key) timelineView.take(target);
  }, [target, key]);
  return (
    <TimelineList
      list={list}
      notes={notes}
      notesFailed={failed}
      retryNotes={retry}
      inView={inView}
      view={view}
    />
  );
}

/** The rows over loaded data (`SessionsTab` loads it). */
export function TimelineList({
  list,
  notes,
  notesFailed: failed,
  retryNotes: retry,
  inView,
  view,
}: {
  list: SessionListView;
  /** Null until they are loaded. */
  notes: readonly NoteRecord[] | null;
  notesFailed: boolean;
  retryNotes(): void;
  inView: boolean;
  view: TimelineView;
}) {
  const live = useLive();
  const timeline = useMemo(
    () => timelineRows({ sessions: list.sessions, notes: notes ?? [], open: view.open }),
    [list.sessions, notes, view.open],
  );
  const listFailed = list.sessions === null && list.status === "error";
  const ready = notes !== null && (list.sessions !== null || listFailed);

  // FR-TLINE-08: the newest recap opens the first time the tab is in view.
  useEffect(() => {
    if (!inView || !ready || view.looked) return;
    const newest = newestRecap(timeline);
    if (newest) timelineView.open(newest);
    else timelineView.looked();
  }, [inView, ready, view.looked, timeline]);

  const opened = openKey(timeline, view.open);
  const shownNote = [...timeline.dated, ...timeline.undated].find((r) => r.key === opened)?.note
    ?.id;
  useEffect(() => {
    if (shownNote) timelineView.settle(shownNote);
  }, [shownNote]);
  const thisYear = new Date().getFullYear();
  const rowOf = (row: TimelineRow) => (
    <Row
      key={row.key}
      row={row}
      open={row.key === opened}
      timeline={timeline}
      list={list}
      notes={notes ?? []}
      inView={inView}
      live={live}
      thisYear={thisYear}
      view={view}
    />
  );
  const { dated, undated } = timeline;
  return (
    <ScrollArea
      className="h-full [&_[data-slot=scroll-area-viewport]>div]:!block"
      data-testid="tline-tab"
    >
      {(listFailed || (failed && notes === null)) && live ? (
        <div role="alert" className="flex items-center gap-2 px-3 py-2 text-sm">
          <span className="flex-1 text-destructive">Couldn't load the sessions</span>
          <Button
            size="sm"
            variant="outline"
            data-testid="tline-retry"
            onClick={() => {
              if (listFailed) list.retry();
              if (failed) retry();
            }}
          >
            Retry
          </Button>
        </div>
      ) : !ready ? (
        <div className="flex flex-col gap-2 p-1" data-testid="tline-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : dated.length + undated.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground" data-testid="tline-empty">
          No sessions yet
        </p>
      ) : null}
      {/* One keyed list: a note that gets its date moves up with its editor open. */}
      {/* Room at the right for the scrollbar (`w-2.5`), which lies over the list, and at the left for
          the editor's focus ring, which the list would cut. */}
      <div className="flex flex-col pr-3 pl-1">
        {[
          ...dated.map(rowOf),
          ...(undated.length > 0
            ? [
                <h4
                  key="no-date"
                  data-slot="section-label"
                  className="m-0 px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  No date
                </h4>,
              ]
            : []),
          ...undated.map(rowOf),
        ]}
      </div>
    </ScrollArea>
  );
}

function Row({
  row,
  open,
  timeline,
  list,
  notes,
  inView,
  live,
  thisYear,
  view,
}: {
  row: TimelineRow;
  open: boolean;
  timeline: Timeline;
  list: SessionListView;
  notes: readonly NoteRecord[];
  inView: boolean;
  live: boolean;
  thisYear: number;
  view: TimelineView;
}) {
  const { day, note } = row;
  const openWindow = useOpenWindow();
  const box = useRef<HTMLElement | null>(null);
  const [head, setHead] = useState<HTMLDivElement | null>(null);
  const [banner, setBanner] = useState<HTMLDivElement | null>(null);
  const pinned = useRef<HTMLDivElement | null>(null);
  const coveredTop = useCallback(() => pinned.current?.offsetHeight ?? 0, []);
  const [renaming, setRenaming] = useState(false);
  const write = useIntent();
  const title = rowTitle(row);
  const writable = canWrite(row, open, timeline);

  const reveal = open && view.reveal !== view.revealed;
  useEffect(() => {
    if (!reveal) return;
    // Only the tab's own list scrolls, never the window around it.
    const list = box.current?.closest("[data-radix-scroll-area-viewport]");
    if (box.current && list)
      list.scrollTop += box.current.getBoundingClientRect().top - list.getBoundingClientRect().top;
    timelineView.revealed();
  }, [reveal]);

  const openInNotes = useCallback(
    (id: string) => {
      notesUi.getState().select(id);
      openWindow(NOTES_WINDOW_KIND);
    },
    [openWindow],
  );
  const toggle = () =>
    timelineView.open(open ? null : note ? { note: note.id } : { day: day as string });
  const live_ = useMemo(() => (open && note ? liveNotes(notes) : []), [open, note, notes]);
  return (
    <article
      ref={box}
      data-testid="tline-row"
      data-record-id={note?.id}
      data-day={day ?? undefined}
      data-state={open ? "open" : "closed"}
      className="flex flex-col border-b last:border-b-0"
    >
      {/* The open row's header stays in view while its text and stats scroll. */}
      <div
        ref={pinned}
        data-slot={open ? "pinned-header" : undefined}
        className={open ? "sticky top-0 z-10 -mx-1 bg-card px-1" : ""}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
          <button
            type="button"
            aria-expanded={open}
            data-testid="tline-row-toggle"
            className="flex h-8 min-w-48 flex-1 items-center gap-2 rounded-md px-1 text-left text-sm hover:bg-accent"
            onClick={toggle}
          >
            <ChevronRightIcon className={`size-4 shrink-0 ${open ? "rotate-90" : ""}`} />
            {day !== null && (
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {dayText(day, thisYear)}
              </span>
            )}
            <span className={`truncate ${title.grey ? "text-muted-foreground" : "font-medium"}`}>
              {title.text}
            </span>
          </button>
          {/* Together, so at 440 px they wrap under the title as one line (§7). */}
          <div className="ml-auto flex flex-wrap items-center gap-2 empty:hidden">
            {open && note && <div ref={setHead} className="flex flex-wrap items-center gap-2" />}
            {open && note && (
              <Tip content="Rename" off={!live}>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2"
                  aria-label="Rename"
                  data-testid="tline-rename"
                  disabled={!live || note.deletedAt !== null}
                  onClick={() => setRenaming(true)}
                >
                  <PencilIcon className="size-3.5" />
                </Button>
              </Tip>
            )}
            {note && (open || day === null) && (
              <DatePopover
                note={note}
                label={day === null ? "Set date" : "Date"}
                freeDays={timeline.freeDays}
                thisYear={thisYear}
                live={live}
              />
            )}
            {open && note && (
              <Tip content="Open in Notes">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2"
                  aria-label="Open in Notes"
                  data-testid="tline-open-notes"
                  onClick={() => openInNotes(note.id)}
                >
                  <ExternalLinkIcon className="size-3.5" />
                </Button>
              </Tip>
            )}
            {writable && (
              <Button
                size="sm"
                className="h-7"
                data-testid="tline-write"
                data-day={day}
                disabled={!live || write.busy}
                onClick={async () => {
                  const r = await write.send<WriteRecapResult>("notes.writeRecap", {
                    playedOn: day,
                  });
                  if (r)
                    timelineView.open({ note: r.result.noteId }, { reveal: true, focus: true });
                }}
              >
                Write recap
              </Button>
            )}
          </div>
        </div>
        {write.error && (
          <p role="alert" className="px-3 pb-1 text-xs text-destructive">
            {write.error}
          </p>
        )}
        {open && note && <div ref={setBanner} />}
      </div>
      {open && note && (
        <div className="pt-0.5 pb-2">
          <Suspense fallback={<Skeleton className="mx-3 h-24" />}>
            <NotePane
              noteId={note.id}
              note={note}
              gone={false}
              live={live_}
              fit="text"
              headSlot={head}
              bannerSlot={banner}
              coveredTop={coveredTop}
              autoFocus={view.focus === note.id}
              openNote={openInNotes}
            />
          </Suspense>
        </div>
      )}
      {open && day !== null && (
        <DayStats
          day={day}
          sessions={row.sessions}
          list={list}
          inView={inView}
          live={live}
          open={view.stats}
          onToggle={() => timelineView.toggleStats()}
        />
      )}
      {note && <TitleDialog open={renaming} onOpenChange={setRenaming} note={note} />}
    </article>
  );
}
