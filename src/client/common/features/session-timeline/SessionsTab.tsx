// Party Manager's Sessions tab (SESS §7), both clients, one column: the DM's upcoming sessions, the
// played ones newest first, then what is in no session. One row is open at a time, with the recap's
// live editor at its text's height (the Notes pane, in its own lazy chunk), the DM note and the
// session's Stats fold. Players get no upcoming row, DM note, day or managing button: the server
// sends them none, and those parts aren't mounted for them.
import { NOTE_TYPE, type NoteRecord, type WriteRecapResult } from "@shared/linked-notes/schemas";
import { dayText } from "@shared/session-timeline/days";
import {
  type RelinkSessionInput,
  SESSIONS_INTENTS,
  type SessionView,
  type SetSessionRecapInput,
} from "@shared/sessions/schemas";
import {
  ChevronRightIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/menus";
import { Skeleton } from "../../components/ui/primitives";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Tip } from "../../components/ui/tip";
import { lazyChunk } from "../../lib/lazy-chunk";
import { useLazyRecords, useSync } from "../../sync/store";
import { TitleDialog } from "../linked-notes/dialogs";
import { useIntent, useLive } from "../linked-notes/intent";
import { NOTES_WINDOW_KIND } from "../linked-notes/kind";
import { liveNotes } from "../linked-notes/logic";
import { notesUi } from "../linked-notes/ui";
import { useInView } from "../party-board/in-view";
import { tabKeyOf } from "../party-board/open-tab";
import { useOpenWindow } from "../play-shell/ShellContext";
import { DmNote } from "../sessions/DmNote";
import { DeleteSessionDialog, MergeDialog, MoveDialog, SessionDialog } from "../sessions/dialogs";
import { dateOf } from "../sessions/labels";
import { type LooseDays, stillLoose, useLooseDays } from "../sessions/loose-days";
import { openTarget } from "../sessions/open";
import { type SessionList, sessionList, useSessions } from "../sessions/store";
import { DaysFold, UpgradeNotice } from "./NoSession";
import {
  canWrite,
  isLive,
  newestRecap,
  type OpenRow,
  openKey,
  type SessionRow,
  type TabRows,
  tabRows,
} from "./rows";
import { SessionStats } from "./SessionStats";
import { type TimelineView, timelineView } from "./view";

const NotePane = lazyChunk(() => import("../linked-notes/NotePane"), "inline");

const NONE: readonly string[] = [];

/** The last loaded value of `now` while a snapshot loads it again: the open editor stays (FR-TLINE-09). */
function useKept<T>(key: string | null, ready: boolean, now: T): T | null {
  const kept = useRef<{ key: string | null; value: T | null }>({ key, value: null });
  if (kept.current.key !== key) kept.current = { key, value: null };
  if (ready) kept.current.value = now;
  return kept.current.value;
}

export default function SessionsTab() {
  const inView = useInView();
  const key = useSync((s) => tabKeyOf(s.store.you));
  const isDm = useSync((s) => s.store.you?.role === "dm");
  // Titles load from the first time the tab is in view.
  const [seen, setSeen] = useState(inView);
  if (inView && !seen) setSeen(true);
  const noteRows = useLazyRecords<NoteRecord>(NOTE_TYPE, seen ? undefined : NONE);
  const list = useSessions();
  const notes = useKept(key, seen && noteRows.state === "ready", noteRows.rows);
  const sessions = useKept(key, list.status === "ready", list.sessions);
  const view = useStore(timelineView.state);
  const target = useStore(openTarget, (s) => s.target);
  // FR-SESS-20: a name was clicked.
  useEffect(() => {
    if (target && target.key === key) timelineView.take(target);
  }, [target, key]);
  const common = {
    sessions,
    notes,
    failed:
      (sessions === null && list.status === "error") ||
      (notes === null && noteRows.state === "error"),
    retry: () => {
      if (list.status === "error") list.retry();
      if (noteRows.state === "error") noteRows.retry();
    },
    inView,
    view,
  };
  return isDm ? <DmList {...common} /> : <TimelineList {...common} dm={null} />;
}

interface ListProps {
  /** Newest first; null until they are loaded. */
  sessions: readonly SessionView[] | null;
  notes: readonly NoteRecord[] | null;
  failed: boolean;
  retry(): void;
  inView: boolean;
  view: TimelineView;
}
/** What only the DM's tab has. */
interface DmParts {
  days: LooseDays;
  daysOpen: boolean;
  toggleDays(): void;
}

function DmList(props: ListProps) {
  const [daysOpen, setDaysOpen] = useState(false);
  const days = useLooseDays({ inView: props.inView, foldOpen: daysOpen });
  return (
    <TimelineList {...props} dm={{ days, daysOpen, toggleDays: () => setDaysOpen((o) => !o) }} />
  );
}

/** What every row reads. */
interface RowContext {
  rows: TabRows;
  sessions: readonly SessionView[];
  notes: readonly NoteRecord[];
  list: SessionList;
  isDm: boolean;
  inView: boolean;
  live: boolean;
  thisYear: number;
  view: TimelineView;
}

/** The rows over loaded data (`SessionsTab` loads it). */
export function TimelineList({
  sessions,
  notes,
  failed,
  retry,
  inView,
  view,
  dm,
}: ListProps & { dm: DmParts | null }) {
  const live = useLive();
  const [creating, setCreating] = useState(false);
  const rows = useMemo(
    () =>
      tabRows({
        sessions: sessions ?? [],
        notes: notes ?? [],
        open: view.open,
        shown: view.shown,
        limit: view.limit,
      }),
    [sessions, notes, view.open, view.shown, view.limit],
  );
  const list = useMemo(() => sessionList(sessions ?? []), [sessions]);
  const ready = sessions !== null && notes !== null;

  // FR-TLINE-08: the newest recap opens the first time the tab is in view.
  useEffect(() => {
    if (!inView || !ready || view.looked) return;
    const newest = newestRecap(rows);
    if (newest) timelineView.open(newest);
    else timelineView.looked();
  }, [inView, ready, view.looked, rows]);

  const opened = openKey(rows, view.open);
  const openRow = [...rows.upcoming, ...rows.played].find((r) => r.key === opened);
  const openNote = openRow ? openRow.recap : rows.notes.find((r) => r.key === opened)?.note;
  const shownNote = isLive(openNote) ? openNote.id : null;
  useEffect(() => {
    if (shownNote && view.shown !== shownNote) timelineView.shows(shownNote);
  }, [shownNote, view.shown]);

  const ctx: RowContext = {
    rows,
    sessions: sessions ?? [],
    notes: notes ?? [],
    list,
    isDm: dm !== null,
    inView,
    live,
    thisYear: new Date().getFullYear(),
    view,
  };
  const rowOf = (row: SessionRow) => sessionRow(row, row.key === opened, ctx);
  const answer = dm?.days.result ?? null;
  const loose = useMemo(() => answer && stillLoose(answer, sessions ?? []), [answer, sessions]);
  const days: LooseDays | null = dm && { ...dm.days, result: loose };
  const looseDays = loose?.days.length ?? 0;
  const nothing = rows.upcoming.length + rows.played.length + rows.notes.length + looseDays === 0;
  return (
    <ScrollArea
      className="h-full [&_[data-slot=scroll-area-viewport]>div]:!block"
      data-testid="tline-tab"
    >
      {dm && (
        <div className="px-1 pb-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            data-testid="sess-new"
            disabled={!live || sessions === null}
            onClick={() => setCreating(true)}
          >
            <PlusIcon className="size-3.5" />
            New session
          </Button>
          <SessionDialog
            open={creating}
            onOpenChange={setCreating}
            sessions={sessions ?? []}
            onSaved={(id) => timelineView.open({ session: id }, { reveal: true })}
          />
        </div>
      )}
      {dm?.days.result?.upgradeFailed && <UpgradeNotice />}
      {failed && live ? (
        <div role="alert" className="flex items-center gap-2 px-3 py-2 text-sm">
          <span className="flex-1 text-destructive">Couldn't load the sessions</span>
          <Button size="sm" variant="outline" data-testid="tline-retry" onClick={retry}>
            Retry
          </Button>
        </div>
      ) : !ready ? (
        <div className="flex flex-col gap-2 p-1" data-testid="tline-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : nothing ? (
        <p className="px-3 py-2 text-sm text-muted-foreground" data-testid="tline-empty">
          No sessions yet
        </p>
      ) : null}
      {/* One keyed list: a note that becomes a session's recap moves up with its editor open.
          Room at the right for the scrollbar (`w-2.5`), which lies over the list, and at the left
          for the editor's focus ring, which the list would cut. */}
      <div className="flex flex-col pr-3 pl-1">
        {[
          ...(rows.upcoming.length > 0
            ? [<Heading key="h-upcoming">Upcoming (DM only)</Heading>]
            : []),
          ...rows.upcoming.map(rowOf),
          // Players see played sessions only: no heading needed.
          ...(dm && rows.played.length > 0 ? [<Heading key="h-played">Played</Heading>] : []),
          ...rows.played.map(rowOf),
          ...(rows.older > 0
            ? [
                <Button
                  key="older"
                  size="sm"
                  variant="ghost"
                  className="my-1"
                  data-testid="sess-older"
                  onClick={() => timelineView.showOlder()}
                >
                  Show older
                </Button>,
              ]
            : []),
          ...(rows.notes.length + looseDays > 0
            ? [<Heading key="h-none">No session</Heading>]
            : []),
          ...rows.notes.map((r) => noteRow(r.note, r.key === opened, ctx)),
          ...(dm && days
            ? [
                <DaysFold
                  key="days"
                  days={days}
                  open={dm.daysOpen}
                  onToggle={dm.toggleDays}
                  live={live}
                  openSession={(id) => timelineView.open({ session: id }, { reveal: true })}
                />,
              ]
            : []),
        ]}
      </div>
    </ScrollArea>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h4
    data-slot="section-label"
    className="m-0 px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
  >
    {children}
  </h4>
);

function useOpenInNotes() {
  const openWindow = useOpenWindow();
  return useCallback(
    (id: string) => {
      notesUi.getState().select(id);
      openWindow(NOTES_WINDOW_KIND);
    },
    [openWindow],
  );
}

/** A row's frame: its header stays in view while the text and stats of the open one scroll. */
function RowFrame({
  id,
  day,
  note,
  open,
  toggleTo,
  title,
  buttons,
  ctx,
  children,
}: {
  /** `data-record-id`: the session's, or the note's in No session. */
  id: string;
  day?: string;
  /** The note whose editor shows while the row is open. */
  note: NoteRecord | null;
  open: boolean;
  toggleTo: OpenRow;
  title: ReactNode;
  buttons: ReactNode;
  ctx: RowContext;
  /** Below the text while open. */
  children?: ReactNode;
}) {
  const { view, notes } = ctx;
  const box = useRef<HTMLElement | null>(null);
  const [head, setHead] = useState<HTMLDivElement | null>(null);
  const [banner, setBanner] = useState<HTMLDivElement | null>(null);
  const pinned = useRef<HTMLDivElement | null>(null);
  const coveredTop = useCallback(() => pinned.current?.offsetHeight ?? 0, []);
  const openInNotes = useOpenInNotes();
  const reveal = open && view.reveal !== view.revealed;
  useEffect(() => {
    if (!reveal) return;
    // Only the tab's own list scrolls, never the window around it.
    const list = box.current?.closest("[data-radix-scroll-area-viewport]");
    if (box.current && list)
      list.scrollTop += box.current.getBoundingClientRect().top - list.getBoundingClientRect().top;
    timelineView.revealed();
  }, [reveal]);
  const links = useMemo(() => (open && note ? liveNotes(notes) : []), [open, note, notes]);
  return (
    <article
      ref={box}
      data-testid="tline-row"
      data-record-id={id}
      data-note-id={note?.id}
      data-day={day}
      data-state={open ? "open" : "closed"}
      className="flex flex-col border-b last:border-b-0"
    >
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
            onClick={() => timelineView.open(open ? null : toggleTo)}
          >
            <ChevronRightIcon className={`size-4 shrink-0 ${open ? "rotate-90" : ""}`} />
            {title}
          </button>
          {/* Together, so at 440 px they wrap under the title as one line (§7). */}
          <div className="ml-auto flex flex-wrap items-center gap-2 empty:hidden">
            {open && note && <div ref={setHead} className="flex flex-wrap items-center gap-2" />}
            {buttons}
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
          </div>
        </div>
        {open && note && <div ref={setBanner} />}
      </div>
      {open && note && (
        <div className="pt-0.5 pb-2">
          <Suspense fallback={<Skeleton className="mx-3 h-24" />}>
            <NotePane
              noteId={note.id}
              note={note}
              gone={false}
              live={links}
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
      {open && children}
    </article>
  );
}

const Refused = ({ text }: { text: string | null }) =>
  text === null ? null : (
    <p role="alert" className="basis-full px-3 pb-1 text-xs text-destructive">
      {text}
    </p>
  );

/**
 * Both kinds of row are the same `RowFrame` with their own parts in it, so a note that becomes a
 * session's recap keeps its open editor (one key, one component).
 */
function sessionRow(row: SessionRow, open: boolean, ctx: RowContext) {
  const { session, recap } = row;
  const date = dateOf(session, ctx.thisYear);
  return (
    <RowFrame
      key={row.key}
      id={session.id}
      day={session.date}
      note={recap}
      open={open}
      toggleTo={{ session: session.id }}
      ctx={ctx}
      title={
        <>
          <span className="truncate font-medium">{session.name}</span>
          {date !== null && (
            <span className="shrink-0 text-muted-foreground tabular-nums">{date}</span>
          )}
          {!session.upcoming && !isLive(recap) && (
            <span className="truncate text-muted-foreground">No recap yet</span>
          )}
        </>
      }
      buttons={<SessionButtons key={session.id} row={row} open={open} ctx={ctx} />}
    >
      <SessionBody key={session.id} session={session} ctx={ctx} />
    </RowFrame>
  );
}

/** A Session note without a session (FR-SESS-17). */
const noteRow = (note: NoteRecord, open: boolean, ctx: RowContext) => (
  <RowFrame
    key={note.id}
    id={note.id}
    note={note}
    open={open}
    toggleTo={{ note: note.id }}
    ctx={ctx}
    title={<span className="truncate font-medium">{note.title}</span>}
    buttons={<NoteButtons note={note} open={open} ctx={ctx} />}
  />
);

function SessionButtons({ row, open, ctx }: { row: SessionRow; open: boolean; ctx: RowContext }) {
  const { session, recap } = row;
  const { isDm, live } = ctx;
  const write = useIntent();
  const change = useIntent();
  const [dialog, setDialog] = useState<"set" | "merge" | "delete" | null>(null);
  const dialogProps = (kind: NonNullable<typeof dialog>) => ({
    open: dialog === kind,
    onOpenChange: (o: boolean) => setDialog(o ? kind : null),
  });
  const upcoming = session.upcoming === true;
  const hasRecap = (s: SessionView) =>
    ctx.notes.some((n) => n.id === s.recapNoteId && n.deletedAt === null);
  return (
    <>
      {isDm && (open || upcoming) && (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="sess-set"
          disabled={!live}
          onClick={() => setDialog("set")}
        >
          Set session
        </Button>
      )}
      {isDm && open && (
        <DropdownMenu>
          <Tip content="More" off={!live}>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2"
                aria-label="More"
                data-testid="sess-more"
                disabled={!live}
              >
                <EllipsisIcon className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            {!upcoming && (
              <DropdownMenuItem data-testid="sess-merge" onSelect={() => setDialog("merge")}>
                Merge into…
              </DropdownMenuItem>
            )}
            {isLive(recap) && (
              <DropdownMenuItem
                data-testid="sess-take-off"
                onSelect={() => {
                  const input: SetSessionRecapInput = { id: session.id, noteId: null };
                  void change.send(SESSIONS_INTENTS.setRecap, input);
                }}
              >
                Take off session
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              data-testid="sess-delete"
              onSelect={() => setDialog("delete")}
            >
              Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {canWrite(row, open, ctx.rows) && (
        <Button
          size="sm"
          className="h-7"
          data-testid="tline-write"
          data-record-id={session.id}
          data-day={session.date}
          disabled={!live || write.busy}
          onClick={async () => {
            const r = await write.send<WriteRecapResult>("notes.writeRecap", {
              sessionId: session.id,
            });
            if (r)
              timelineView.open({ session: session.id }, { reveal: true, focus: r.result.noteId });
          }}
        >
          Write recap
        </Button>
      )}
      <Refused text={write.error ?? change.error} />
      {isDm && (
        <>
          <SessionDialog {...dialogProps("set")} session={session} sessions={ctx.sessions} />
          <MergeDialog
            {...dialogProps("merge")}
            session={session}
            sessions={ctx.sessions}
            hasRecap={hasRecap}
            onMerged={(id) => timelineView.open({ session: id }, { reveal: true })}
          />
          <DeleteSessionDialog
            {...dialogProps("delete")}
            session={session}
            recap={hasRecap(session)}
          />
        </>
      )}
    </>
  );
}

/** Below the text of an open session: the DM's note and linked days, then the Stats. */
function SessionBody({ session, ctx }: { session: SessionView; ctx: RowContext }) {
  const { isDm, live } = ctx;
  return (
    <>
      {isDm && <DmNote sessionId={session.id} live={live} />}
      {isDm && session.days.length > 1 && (
        <LinkedDays session={session} live={live} thisYear={ctx.thisYear} />
      )}
      {!session.upcoming && (
        <SessionStats
          session={session}
          inView={ctx.inView}
          live={live}
          open={ctx.view.stats}
          onToggle={() => timelineView.toggleStats()}
        />
      )}
    </>
  );
}

/** FR-SESS-11, -13: the days linked to this session; taken out, a day is in no session. */
function LinkedDays({
  session,
  live,
  thisYear,
}: {
  session: SessionView;
  live: boolean;
  thisYear: number;
}) {
  const unlink = useIntent();
  return (
    <div className="flex flex-wrap items-center gap-1 px-3 pb-2 text-xs text-muted-foreground">
      Also holds
      {session.days
        .filter((d) => d.day !== session.date)
        .map(({ day }) => (
          <span
            key={day}
            data-testid="sess-linked-day"
            data-day={day}
            className="flex items-center gap-1 rounded-md border pl-2 tabular-nums"
          >
            {dayText(day, thisYear)}
            <Tip content="Take this day out" off={!live}>
              <Button
                size="icon"
                variant="ghost"
                className="size-6"
                aria-label={`Take ${dayText(day, thisYear)} out`}
                data-testid="sess-unlink-day"
                disabled={!live || unlink.busy}
                onClick={() => {
                  const input: RelinkSessionInput = { day, sessionId: null };
                  void unlink.send(SESSIONS_INTENTS.relink, input);
                }}
              >
                <XIcon className="size-3" />
              </Button>
            </Tip>
          </span>
        ))}
      <Refused text={unlink.error} />
    </div>
  );
}

function NoteButtons({ note, open, ctx }: { note: NoteRecord; open: boolean; ctx: RowContext }) {
  const { isDm, live, notes } = ctx;
  const [renaming, setRenaming] = useState(false);
  const [setting, setSetting] = useState(false);
  const binned = note.deletedAt !== null;
  const liveIds = useMemo(
    () => new Set(notes.flatMap((n) => (n.deletedAt === null ? [n.id] : []))),
    [notes],
  );
  return (
    <>
      {open && (
        <Tip content="Rename" off={!live}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2"
            aria-label="Rename"
            data-testid="tline-rename"
            disabled={!live || binned}
            onClick={() => setRenaming(true)}
          >
            <PencilIcon className="size-3.5" />
          </Button>
        </Tip>
      )}
      {isDm && (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="sess-set-note"
          disabled={!live || binned}
          onClick={() => setSetting(true)}
        >
          Set session
        </Button>
      )}
      <TitleDialog open={renaming} onOpenChange={setRenaming} note={note} />
      {isDm && (
        <MoveDialog
          open={setting}
          onOpenChange={setSetting}
          target={{ note: note.id }}
          // Only a session that reads "No recap yet".
          allowed={(s) => s.recapNoteId === null || !liveIds.has(s.recapNoteId)}
        />
      )}
    </>
  );
}
