import {
  NOTE_CATEGORIES,
  NOTE_CATEGORY_LABEL,
  NOTE_TYPE,
  type NoteCategory,
  type NoteRecord,
  type RestoreNoteResult,
} from "@shared/linked-notes/schemas";
import { ChevronRightIcon, ClockIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "../../components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../components/ui/menus";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Skeleton } from "../../components/ui/primitives";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Tip } from "../../components/ui/tip";
import { useLazyRecords } from "../../sync/store";
import { relativeTime } from "../notifications/logic";
import { Count } from "./Count";
import { DeleteDialog, TitleDialog } from "./dialogs";
import { useIntent, useLive, usePlayers } from "./intent";
import { binnedNotes, deletedParts, groupNotes, liveNotes, nameOf, recentNotes } from "./logic";
import NotePane from "./NotePane";
import {
  NarrowNoteSearch,
  NoteSearchBox,
  NoteSearchResults,
  SearchingLine,
  showsResults,
  useNotesApi,
} from "./NotesSearch";
import {
  groupOpen,
  parseGroups,
  readGroupsRaw,
  useGroupsOpen,
  useNotesSort,
  writeGroupOpen,
} from "./prefs";
import { useNoteSearch } from "./search";
import { notesUi } from "./ui";

function NoteRow({
  note,
  selected,
  now,
  showCategory,
}: {
  note: NoteRecord;
  selected: boolean;
  now: number;
  /** FR-NOTES-27: Recent rows name the category too. */
  showCategory?: boolean;
}) {
  const players = usePlayers();
  // r1: the open note's row comes into view (a regroup, a pick from the dropdown or a link).
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);
  return (
    <button
      ref={ref}
      type="button"
      data-testid="notes-list-item"
      data-record-id={note.id}
      data-category={note.category}
      aria-current={selected ? "true" : undefined}
      onClick={() => notesUi.getState().select(note.id)}
      className={`flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-accent ${
        selected ? "bg-accent text-accent-foreground shadow-[inset_3px_0_0_var(--primary)]" : ""
      }`}
    >
      <span className="w-full truncate text-sm font-medium">{note.title}</span>
      <span className="text-xs text-muted-foreground">
        {showCategory && `${NOTE_CATEGORY_LABEL[note.category]} · `}
        {nameOf(note.updatedBy, players)} · {relativeTime(note.updatedAt, now)}
      </span>
    </button>
  );
}

/**
 * FR-NOTES-26: one category's fold-out, like the Recycle bin's: its name and count; open as this
 * browser last left it (Session open at first).
 */
function CategoryGroup({
  category,
  notes,
  selected,
  now,
  open,
  onOpenChange,
}: {
  category: NoteCategory;
  notes: readonly NoteRecord[];
  selected: string | null;
  now: number;
  open: boolean;
  onOpenChange(o: boolean): void;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group h-7 w-full justify-start gap-1 px-1.5 font-semibold"
          data-testid="notes-group"
          data-category={category}
          data-count={notes.length}
        >
          <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
          {NOTE_CATEGORY_LABEL[category]} <Count n={notes.length} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-0.5 pl-2">
        {notes.map((n) => (
          <NoteRow key={n.id} note={n} selected={n.id === selected} now={now} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** FR-NOTES-04 – -06: the bin's rows, newest first: title, "Deleted by <name> · <when>", Restore. */
function BinRows({
  rows,
  now,
  onRestored,
}: {
  rows: NoteRecord[];
  now: number;
  onRestored?(): void;
}) {
  const players = usePlayers();
  const live = useLive();
  const intent = useIntent();
  return (
    <div className="flex flex-col gap-1">
      {rows.length === 0 && <p className="px-2 text-xs text-muted-foreground">Empty</p>}
      {rows.map((n) => (
        <div
          key={n.id}
          className="flex items-center gap-2 rounded-md px-2 py-1"
          data-testid="notes-bin-item"
          data-record-id={n.id}
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{n.title}</div>
            {/* Who deleted it is never cut: the time moves to a second line when the name and
                the time don't fit together (any theme's type), and never wraps itself. */}
            <div
              className="flex min-w-0 flex-wrap text-xs text-muted-foreground"
              data-testid="notes-bin-deleted"
            >
              <span className="break-words" data-testid="notes-bin-who">
                {deletedParts(n, players, now).who}
              </span>
              <span className="whitespace-nowrap">
                &nbsp;· {deletedParts(n, players, now).when}
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 shrink-0"
            data-testid="notes-restore"
            data-record-id={n.id}
            disabled={!live || intent.busy}
            onClick={async () => {
              const r = await intent.send<RestoreNoteResult>("notes.restore", { noteId: n.id });
              if (r) {
                notesUi.getState().select(n.id);
                onRestored?.();
              }
            }}
          >
            Restore
          </Button>
        </div>
      ))}
      {intent.error && (
        <p role="alert" className="px-2 text-xs text-destructive" data-testid="notes-restore-error">
          {intent.error}
        </p>
      )}
    </div>
  );
}

/** The wide layout's fold-out at the list's foot (NOTES §7). */
function RecycleBin({ rows, now }: { rows: NoteRecord[]; now: number }) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group w-full justify-start gap-1 text-muted-foreground"
          data-testid="notes-bin"
          data-count={rows.length}
        >
          <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
          Recycle bin <Count n={rows.length} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-1">
        <BinRows rows={rows} now={now} />
      </CollapsibleContent>
    </Collapsible>
  );
}

/** r1: the narrow layout's way to the bin: a button beside the dropdown, the rows in a dialog. */
function NarrowBin({ rows, now }: { rows: NoteRecord[]; now: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* r2: a text label (not a bare trash can that reads as "delete"), last in the header,
          away from the note's Delete. */}
      <Button
        size="sm"
        variant="ghost"
        className="ml-1 h-8 shrink-0 gap-1 px-2 text-muted-foreground"
        data-testid="notes-bin-narrow"
        data-count={rows.length}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon className="size-3.5" />
        Recycle bin <Count n={rows.length} />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm" data-testid="notes-bin-dialog">
          <DialogTitle>
            Recycle bin <Count n={rows.length} />
          </DialogTitle>
          <BinRows rows={rows} now={now} onRestored={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The open note's category, Rename and Delete (FR-NOTES-02, -04, -25). */
function NoteActions({ note }: { note: NoteRecord | null }) {
  const live = useLive();
  const recategorize = useIntent();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      {/* FR-NOTES-25: anyone changes the category here; it reaches everyone (FR-NOTES-30). */}
      <Select
        value={note?.category ?? ""}
        disabled={!live || !note || note.deletedAt !== null || recategorize.busy}
        onValueChange={(v) => {
          if (note && v !== note.category)
            void recategorize.send("notes.setCategory", { noteId: note.id, category: v });
        }}
      >
        <SelectTrigger
          className="h-7 w-auto min-w-24 gap-1 text-xs"
          aria-label="Category"
          data-testid="notes-category"
          data-category={note?.category ?? ""}
        >
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          {NOTE_CATEGORIES.map((c) => (
            <SelectItem key={c} value={c} data-testid="notes-category-option" data-category={c}>
              {NOTE_CATEGORY_LABEL[c]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        data-testid="notes-rename"
        disabled={!live || !note || note.deletedAt !== null}
        onClick={() => setRenaming(true)}
      >
        Rename
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        data-testid="notes-delete"
        disabled={!live || !note || note.deletedAt !== null}
        onClick={() => setDeleting(true)}
      >
        Delete
      </Button>
      {recategorize.error && (
        <span role="alert" className="text-xs text-destructive" data-testid="notes-category-error">
          {recategorize.error}
        </span>
      )}
      {note && <TitleDialog open={renaming} onOpenChange={setRenaming} note={note} />}
      {note && <DeleteDialog note={note} open={deleting} onOpenChange={setDeleting} />}
    </>
  );
}

export default function NotesWindow() {
  const { rows, state, retry } = useLazyRecords<NoteRecord>(NOTE_TYPE);
  const selected = useStore(notesUi, (s) => s.selected);
  const newRequest = useStore(notesUi, (s) => s.newRequest);
  const live = useLive();
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  // The palette's "New note" (NOTES §7).
  const seenRequest = useRef(newRequest);
  useEffect(() => {
    if (newRequest !== seenRequest.current) {
      seenRequest.current = newRequest;
      setCreating(true);
    }
  }, [newRequest]);
  const live_ = useMemo(() => liveNotes(rows), [rows]);
  const [sort, setSort] = useNotesSort();
  const [isOpen, setOpen] = useGroupsOpen();
  const groups = useMemo(() => groupNotes(rows), [rows]);
  const recent = useMemo(() => recentNotes(rows), [rows]);
  const recentOn = sort === "recent";
  const current_ = selected ? rows.find((n) => n.id === selected) : undefined;
  const openCategory = current_ && current_.deletedAt === null ? current_.category : null;
  // r1: the open note's fold-out opens (picked elsewhere, or its category changed), so its row
  // shows as selected; folding it again by hand afterwards is kept.
  useEffect(() => {
    if (sort !== "category" || openCategory === null || selected === null) return;
    if (!groupOpen(parseGroups(readGroupsRaw()), openCategory)) writeGroupOpen(openCategory, true);
  }, [sort, openCategory, selected]);
  const notesApi = useNotesApi();
  const search = useNoteSearch(notesApi, q, live_);
  const results = showsResults(q, search);
  const bin = useMemo(() => binnedNotes(rows), [rows]);
  const current = selected ? (rows.find((n) => n.id === selected) ?? null) : null;
  const loaded = state === "ready";

  const list = (
    <div className="flex min-h-0 flex-col gap-1">
      <div className="flex items-center gap-1">
        <NoteSearchBox q={q} onChange={setQ} />
        <Button
          size="sm"
          className="h-8 shrink-0"
          data-testid="notes-new"
          disabled={!live}
          onClick={() => setCreating(true)}
        >
          <PlusIcon className="size-3.5" /> New
        </Button>
      </div>
      {/* FR-NOTES-27: category fold-outs, or one list last edited first; per browser. */}
      <div className="flex items-center" hidden={results}>
        <Button
          size="sm"
          variant="ghost"
          className={`h-7 gap-1 px-2 text-xs ${recentOn ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
          aria-pressed={recentOn}
          data-testid="notes-sort"
          data-sort={sort}
          onClick={() => setSort(recentOn ? "category" : "recent")}
        >
          <ClockIcon className="size-3.5" /> Recent
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <SearchingLine q={q} search={search} />
        <div className="flex flex-col gap-0.5 py-1" hidden={results} data-testid="notes-list">
          {state === "loading" && [0, 1, 2].map((i) => <Skeleton key={i} className="h-9 w-full" />)}
          {loaded && live_.length === 0 && (
            <p className="px-2 py-1 text-sm text-muted-foreground" data-testid="notes-empty">
              No notes yet
            </p>
          )}
          {recentOn
            ? recent.map((n) => (
                <NoteRow key={n.id} note={n} selected={n.id === selected} now={now} showCategory />
              ))
            : groups.map((g) => (
                <CategoryGroup
                  key={g.category}
                  category={g.category}
                  notes={g.notes}
                  selected={selected}
                  now={now}
                  open={isOpen(g.category)}
                  onOpenChange={(o) => setOpen(g.category, o)}
                />
              ))}
        </div>
        {results && (
          <div className="py-1">
            <NoteSearchResults search={search} onPick={(id) => notesUi.getState().select(id)} />
          </div>
        )}
      </ScrollArea>
      {loaded && <RecycleBin rows={bin} now={now} />}
    </div>
  );

  return (
    <div className="@container/notes flex h-full min-h-0 flex-col" data-testid="notes-window">
      {state === "error" && (
        <div className="flex items-center gap-2 px-3 py-2 text-sm" role="alert">
          <span className="flex-1 text-destructive">Couldn't load the notes</span>
          <Button size="sm" variant="outline" onClick={retry} data-testid="notes-retry">
            Retry
          </Button>
        </div>
      )}
      {/* Narrow (< 520 px): the list is a dropdown above the note. */}
      <div className="flex items-center gap-1 border-b p-2 @[520px]/notes:hidden">
        <Select value={selected ?? ""} onValueChange={(v) => notesUi.getState().select(v)}>
          <SelectTrigger className="h-8 min-w-0 flex-1" data-testid="notes-picker-narrow">
            <SelectValue placeholder={live_.length === 0 ? "No notes yet" : "Pick a note"} />
          </SelectTrigger>
          <SelectContent>
            {/* The wide list's order: Recent, or every category's notes under its name. */}
            {recentOn
              ? recent.map((n) => (
                  <SelectItem
                    key={n.id}
                    value={n.id}
                    data-testid="notes-list-item"
                    data-record-id={n.id}
                    data-category={n.category}
                  >
                    {n.title}
                  </SelectItem>
                ))
              : groups.map((g) => (
                  <SelectGroup
                    key={g.category}
                    data-testid="notes-group-narrow"
                    data-category={g.category}
                  >
                    <SelectLabel>
                      {NOTE_CATEGORY_LABEL[g.category]} <Count n={g.notes.length} />
                    </SelectLabel>
                    {g.notes.map((n) => (
                      <SelectItem
                        key={n.id}
                        value={n.id}
                        data-testid="notes-list-item"
                        data-record-id={n.id}
                        data-category={n.category}
                      >
                        {n.title}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
          </SelectContent>
        </Select>
        <Tip content={recentOn ? "Group by category" : "Recent first"}>
          <Button
            size="sm"
            variant="ghost"
            className={`h-8 shrink-0 px-2 ${recentOn ? "bg-accent text-accent-foreground" : ""}`}
            aria-label="Recent"
            aria-pressed={recentOn}
            data-testid="notes-sort-narrow"
            data-sort={sort}
            onClick={() => setSort(recentOn ? "category" : "recent")}
          >
            <ClockIcon className="size-3.5" />
          </Button>
        </Tip>
        <Tip content="New note" off={!live}>
          <Button
            size="sm"
            className="h-8"
            aria-label="New note"
            disabled={!live}
            onClick={() => setCreating(true)}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </Tip>
        <NarrowNoteSearch refresh={live_} />
        {loaded && <NarrowBin rows={bin} now={now} />}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 flex-col border-r p-2 @[520px]/notes:flex">
          {list}
        </aside>
        {selected ? (
          <NotePane
            noteId={selected}
            note={current}
            gone={loaded && current === null}
            live={live_}
            fit="window"
            backlinks
            openNote={(id) => notesUi.getState().select(id)}
            heading={
              <h3 className="min-w-0 flex-1 truncate font-semibold" data-testid="notes-title">
                {current?.title ?? ""}
              </h3>
            }
            actions={<NoteActions note={current} />}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground">
            {loaded && live_.length === 0 ? "No notes yet" : "Pick a note, or make a new one"}
          </div>
        )}
      </div>
      <TitleDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
