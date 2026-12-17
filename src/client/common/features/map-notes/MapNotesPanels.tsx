// Map notes' DOM parts (MAPN §7), both clients, in their own lazy chunk: the note form (FR-MAPN-01,
// -03, -04, -09), the note card (FR-MAPN-19, Edit / Show-Hide / Delete per FR-MAPN-05, -07, -09),
// the hover peek and the right-click menu (FR-MAPN-20). Form, card and peek are one body portal at
// z 45: above the play page, below dialogs (z 50: From library, the lightbox), menus and tooltips.
// Disconnected: Save, the card's actions and the menu are off; an open form keeps its text.
import { MAP_NOTE_TYPE, MAPN_INTENTS, type MapNoteRecord } from "@shared/map-notes/schemas";
import { XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import {
  ToggleGroup as Segmented,
  ToggleGroupItem as SegmentedItem,
} from "../../components/ui/controls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Switch,
  ToggleGroup,
  ToggleGroupItem,
} from "../../components/ui/menus";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useSync } from "../../sync/store";
import { useColorOf } from "../campaign-management/colors";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import { ICON_GLYPHS, ICON_GRID, ICON_LABELS } from "./icons";
import { NoteText } from "./links";
import {
  authorLabel,
  canEdit,
  canSetHidden,
  draftError,
  FORM_SIZE,
  firstImage,
  fitFormSize,
  hiddenChange,
  keepInside,
  type NotesClient,
  PEEK_MAX_H,
  type Point,
  placeBeside,
  placePayload,
  updatePayload,
} from "./logic";
import { CardPictures, FormPictures, NoteLightbox, PeekPicture } from "./pictures";
import { NOTE_REMOVED, toastNoteReject } from "./send";
import { useTextRendered } from "./shown";
import {
  closeCard,
  closeForm,
  closeMenu,
  holdPeek,
  leavePeek,
  type NoteForm,
  openCard,
  openEditForm,
  setConfirmDelete,
  setDraft,
  setSending,
  useMapNotesUi,
} from "./store";

/** Below the dialogs (z-50), above the play page and its chrome. */
const PANEL_Z = 45;
const FORM_W = 320;
/** #480: the form's last size, per browser (any campaign). */
const FORM_SIZE_KEY = "pp.mapn.formSize";

function readFormSize(): ReturnType<typeof fitFormSize> {
  try {
    const raw = window.localStorage.getItem(FORM_SIZE_KEY);
    return raw ? fitFormSize(JSON.parse(raw), window.innerWidth, window.innerHeight) : null;
  } catch {
    return null;
  }
}

function saveFormSize(el: HTMLElement) {
  // A height only once the person has dragged it (the resize writes an inline height).
  const size = { w: el.offsetWidth, h: el.style.height ? el.offsetHeight : null };
  try {
    window.localStorage.setItem(FORM_SIZE_KEY, JSON.stringify(size));
  } catch {
    // Storage full or off: the size just isn't remembered.
  }
}
const CARD_W = 320;
/** FR-MAPN-29: the card widens to fit a table up to this; a wider one scrolls sideways. */
const CARD_MAX_W = 560;
/** The card's padding and the text's scrollbar, around a table's own width. */
const CARD_PAD = 32;
const PEEK_W = 260;
/** FR-MAPN-15: room for the first picture at 320 px. */
const PEEK_PICTURE_W = 340;

interface Me {
  client: NotesClient;
  myPlayerId: string | null;
}

function useMe(): Me {
  const you = useSync((s) => s.store.you);
  return {
    client: you?.role === "dm" ? "dm" : "player",
    myPlayerId: you?.role === "player" ? (you.playerId ?? null) : null,
  };
}

/**
 * Whether `sceneId`'s notes are held in full (MAPN §11): live, and for the DM the scene's window
 * loaded (a reconnect's snapshot holds only the shown scene's notes until `sync.loadScene`). An
 * absent note means deleted or hidden only then; before, a form keeps its text.
 */
function useNotesHeld(sceneId: string | null | undefined): boolean {
  return useSync(
    (s) =>
      s.state === "live" &&
      (s.store.you?.role !== "dm" || (sceneId != null && s.scenes.loaded.includes(sceneId))),
  );
}

function useNote(id: string | undefined): MapNoteRecord | undefined {
  return useSync((s) =>
    id === undefined
      ? undefined
      : (s.store.records[MAP_NOTE_TYPE]?.[id] as MapNoteRecord | undefined),
  );
}

/** A panel at page point `at`, measured once mounted and kept inside the viewport. */
function Floating({
  at,
  width,
  children,
  className,
  testId,
  recordId,
  interactive = true,
  resizable = false,
  onPointerEnter,
  onPointerLeave,
}: {
  at: Point;
  width: number;
  children: React.ReactNode;
  className?: string;
  testId: string;
  recordId?: string;
  interactive?: boolean;
  /** #480: a corner grip resizes it; it keeps its corner while resized, and the size is kept. */
  resizable?: boolean;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Point | null>(null);
  const [initial] = useState(() => (resizable ? readFormSize() : null));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let placed: Point | null = null;
    // #480: the grip writes the inline size; content growth doesn't. So a change there is the
    // person's, and is kept (debounced). Chrome sends no pointerup from the native grip.
    const setWidth = el.style.width;
    let save: ReturnType<typeof setTimeout> | null = null;
    const place = () => {
      if (resizable && (el.style.height !== "" || el.style.width !== setWidth)) {
        if (save) clearTimeout(save);
        save = setTimeout(() => saveFormSize(el), 200);
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Opened (or moved to a new point): beside the point. Resized after that: keep the corner,
      // so dragging the grip never flips the panel to the pin's other side.
      placed =
        resizable && placed
          ? keepInside(placed, el.offsetWidth, el.offsetHeight, vw, vh)
          : placeBeside(at, el.offsetWidth, el.offsetHeight, vw, vh);
      setPos(placed);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (save) {
        clearTimeout(save);
        saveFormSize(el);
      }
    };
  }, [at, resizable]);
  return (
    <div
      ref={ref}
      data-testid={testId}
      data-record-id={recordId}
      className={cn(
        "fixed rounded-md border bg-popover p-3 text-sm text-popover-foreground shadow-md",
        interactive ? "pointer-events-auto" : "pointer-events-none",
        className,
      )}
      style={{
        width: initial?.w ?? width,
        left: pos?.x ?? at.x,
        top: pos?.y ?? at.y,
        visibility: pos ? "visible" : "hidden",
        ...(resizable && {
          height: initial?.h ?? undefined,
          resize: "both",
          overflow: "auto",
          minWidth: FORM_SIZE.minW,
          maxWidth: `min(${FORM_SIZE.maxW}px, calc(100vw - 16px))`,
          minHeight: FORM_SIZE.minH,
          maxHeight: "calc(100vh - 16px)",
        }),
      }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {children}
    </div>
  );
}

export function IconGlyph({
  icon,
  color,
  className,
}: {
  icon: MapNoteRecord["icon"];
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${ICON_GRID} ${ICON_GRID}`}
      className={cn("size-4 shrink-0", className)}
      fill={icon === "pin" ? (color ?? "currentColor") : "none"}
      stroke={color ?? "currentColor"}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICON_GLYPHS[icon]} />
    </svg>
  );
}

// ---------- the form (FR-MAPN-01, -03, -04, -05, -09) ----------

function NoteFormPanel({ form, me }: { form: NoteForm; me: Me }) {
  const live = useLive();
  const send = useMapIntent();
  const editing = form.target.mode === "edit" ? form.target.noteId : undefined;
  const note = useNote(editing);
  const held = useNotesHeld(form.target.sceneId);
  const gone = editing !== undefined && note === undefined && held;
  const title = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [tried, setTried] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a moved or reopened form refocuses.
  useEffect(() => {
    title.current?.focus();
    setTried(false);
  }, [form.rev]);
  useEffect(() => {
    if (!gone) return;
    closeForm();
    toast.error(NOTE_REMOVED);
  }, [gone]);
  const { draft } = form;
  const error = draftError(draft);
  // DM: the Shown switch on a new note and on DM notes (FR-MAPN-09).
  const showsShown =
    me.client === "dm" && (form.target.mode === "place" || note?.authorPlayerId === null);

  const save = async () => {
    setTried(true);
    if (error || !live || form.sending) return;
    const held = setSending(form, true);
    if (!held) return;
    try {
      if (form.target.mode === "place") {
        await send(MAPN_INTENTS.place, placePayload(me.client, form.target, draft));
      } else if (note) {
        const upd = updatePayload(me.client, note, draft);
        if (upd) await send(MAPN_INTENTS.update, upd);
        const hidden = hiddenChange(me.client, note, draft);
        if (hidden !== null) await send(MAPN_INTENTS.setHidden, { noteId: note.id, hidden });
      }
      if (useMapNotesUi.getState().form === held) closeForm();
    } catch (err) {
      setSending(held, false);
      if (form.target.mode === "place") toastReject(err);
      else toastNoteReject(err);
    }
  };

  return (
    <Floating at={form.at} width={FORM_W} testId="mapn-form" recordId={editing} resizable>
      <form
        ref={formRef}
        aria-label={editing ? "Edit note" : "New note"}
        // #480: fills the resized panel; the text field takes the extra height.
        className="flex h-full min-h-0 flex-col gap-2"
        onKeyDown={(e) => {
          // Only the form's own fields: a dialog opened from it (From library) bubbles here
          // through its portal, and its Esc is its own.
          if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node)) return;
          e.stopPropagation();
          closeForm();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="text-sm font-medium">{editing ? "Edit note" : "New note"}</p>
        <Input
          ref={title}
          data-testid="mapn-form-title"
          aria-label="Title"
          placeholder="Title"
          value={draft.title}
          disabled={form.sending}
          onChange={(e) => setDraft({ title: e.target.value })}
        />
        <textarea
          data-testid="mapn-form-text"
          aria-label="Text"
          placeholder={
            // FR-MAPN-16 (#478): links on player notes only.
            me.client === "dm"
              ? "Text (optional). Markdown: # heading, - list, | table |."
              : "Text (optional). Markdown; [[Title]] links a note."
          }
          rows={5}
          value={draft.text}
          disabled={form.sending}
          onChange={(e) => setDraft({ text: e.target.value })}
          className="min-h-16 w-full flex-1 resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
        />
        <ToggleGroup
          type="single"
          aria-label="Icon"
          className="gap-1"
          value={draft.icon}
          onValueChange={(v) => {
            const icon = ICON_LABELS.find(([i]) => i === v)?.[0];
            if (icon) setDraft({ icon });
          }}
          disabled={form.sending}
        >
          {ICON_LABELS.map(([icon, label]) => (
            <Tip key={icon} content={label}>
              <ToggleGroupItem
                value={icon}
                aria-label={label}
                data-testid="mapn-form-icon"
                data-value={icon}
                className="size-8"
              >
                <IconGlyph icon={icon} />
              </ToggleGroupItem>
            </Tip>
          ))}
        </ToggleGroup>
        {showsShown && (
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="mapn-form-shown" className="text-xs">
              Shown to players
            </Label>
            <Switch
              id="mapn-form-shown"
              data-testid="mapn-form-shown"
              checked={draft.shown}
              disabled={form.sending}
              onCheckedChange={(shown) => setDraft({ shown })}
            />
          </div>
        )}
        {me.client === "dm" && (
          <FormPictures
            images={draft.images}
            disabled={form.sending}
            onChange={(images) => setDraft({ images })}
            target={formRef}
          />
        )}
        {tried && error && (
          <p data-testid="mapn-form-error" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="mapn-form-cancel"
            onClick={closeForm}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            data-testid="mapn-form-save"
            disabled={!live || form.sending || (tried && error !== null)}
          >
            Save
          </Button>
        </div>
      </form>
    </Floating>
  );
}

// ---------- the card (FR-MAPN-19) ----------

function NoteMeta({ n }: { n: MapNoteRecord }) {
  const players = useSync((s) => s.store.records.player);
  const me = useMe();
  const author = authorLabel(n, players);
  const state =
    n.authorPlayerId === null && me.client === "dm" ? (n.hidden ? " · Hidden" : " · Shown") : "";
  return (
    <span data-testid="mapn-author" className="text-xs text-muted-foreground">
      {author}
      {state}
    </span>
  );
}

/**
 * FR-MAPN-29: the card's width: 320 px, or wide enough for its widest table (tables render at
 * their natural width), up to 560 px. Measured after each render of `key`'s text.
 */
function useCardWidth(textRef: React.RefObject<HTMLDivElement | null>, key: string): number {
  const [w, setW] = useState(CARD_W);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` = the text and its mode.
  useLayoutEffect(() => {
    const tables = textRef.current?.querySelectorAll("table") ?? [];
    let widest = 0;
    for (const t of tables) widest = Math.max(widest, t.offsetWidth);
    setW(Math.min(CARD_MAX_W, Math.max(CARD_W, widest + CARD_PAD)));
  }, [key]);
  return w;
}

/** FR-MAPN-28: Rendered / Raw, one choice per browser per campaign for every note. */
function TextModeToggle({
  rendered,
  onRendered,
}: {
  rendered: boolean;
  onRendered: (on: boolean) => void;
}) {
  return (
    <Segmented
      type="single"
      value={rendered ? "rendered" : "raw"}
      onValueChange={(v) => {
        if (v === "rendered" || v === "raw") onRendered(v === "rendered");
      }}
      data-testid="mapn-text-mode"
      data-value={rendered ? "rendered" : "raw"}
      aria-label="Text view"
      className="self-end"
    >
      <SegmentedItem value="rendered" data-value="rendered" className="h-6">
        Rendered
      </SegmentedItem>
      <SegmentedItem value="raw" data-value="raw" className="h-6">
        Raw
      </SegmentedItem>
    </Segmented>
  );
}

function NoteCardPanel({ me }: { me: Me }) {
  const card = useMapNotesUi((s) => s.card);
  const lightbox = useMapNotesUi((s) => s.lightbox);
  const n = useNote(card?.noteId);
  const live = useLive();
  const send = useMapIntent();
  const colorOf = useColorOf();
  const held = useNotesHeld(card?.sceneId);
  const gone = card !== null && n === undefined && held;
  const [rendered, setRendered] = useTextRendered();
  const textRef = useRef<HTMLDivElement>(null);
  const cardW = useCardWidth(textRef, `${rendered}:${n?.text ?? ""}`);
  // MAPN §11: hidden or deleted meanwhile → the card closes.
  useEffect(() => {
    if (gone) closeCard();
  }, [gone]);
  // Esc closes it (a form's Esc is its own).
  useEffect(() => {
    if (!card) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useMapNotesUi.getState().lightbox) return;
      closeCard();
    };
    // Capture: ahead of the lightbox's own Esc, which would close it first.
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [card]);
  if (!card || !n || lightbox) return null;
  const editable = canEdit(n, me.client, me.myPlayerId);
  const color =
    colorOf(
      n.authorPlayerId === null ? { role: "dm" } : { role: "player", playerId: n.authorPlayerId },
    ) ?? undefined;
  const edited = new Date(n.updatedAt);
  return (
    <Floating at={card.at} width={cardW} testId="mapn-card" recordId={n.id}>
      <div className="flex flex-col gap-2">
        <div className="flex items-start gap-2">
          <IconGlyph icon={n.icon} color={color} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <p data-testid="mapn-card-title" className="break-words font-medium">
              {n.title}
            </p>
            <NoteMeta n={n} />
          </div>
          <Tip content="Close">
            <Button
              variant="ghost"
              size="icon"
              className="-mt-1 -mr-1 size-7"
              aria-label="Close"
              data-testid="mapn-card-close"
              onClick={closeCard}
            >
              <XIcon />
            </Button>
          </Tip>
        </div>
        {n.text !== "" && (
          <>
            <TextModeToggle rendered={rendered} onRendered={setRendered} />
            <div
              ref={textRef}
              data-testid="mapn-card-text"
              data-mode={rendered ? "rendered" : "raw"}
              className="max-h-80 overflow-y-auto"
            >
              <NoteText text={n.text} playerNote={n.authorPlayerId !== null} raw={!rendered} />
            </div>
          </>
        )}
        <CardPictures ids={n.imageAssetIds} title={n.title} />
        <p className="text-xs text-muted-foreground">
          Last edit{" "}
          <time dateTime={n.updatedAt}>
            {edited.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </time>
        </p>
        {card.confirmDelete ? (
          <div className="flex items-center justify-between gap-2 rounded-md border p-2">
            <span className="text-xs">Delete this note? This can't be undone.</span>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                data-testid="mapn-delete-cancel"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                data-testid="mapn-delete-confirm"
                disabled={!live}
                onClick={() => {
                  closeCard();
                  send(MAPN_INTENTS.delete, { noteId: n.id }).catch(toastNoteReject);
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        ) : (
          (editable || canSetHidden(n, me.client)) && (
            <div className="flex gap-2">
              {editable && (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="mapn-edit"
                  disabled={!live}
                  onClick={() => openEditForm(n, card.at)}
                >
                  Edit
                </Button>
              )}
              {canSetHidden(n, me.client) && (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="mapn-visibility"
                  data-state={n.hidden ? "hidden" : "shown"}
                  disabled={!live}
                  onClick={() =>
                    send(MAPN_INTENTS.setHidden, { noteId: n.id, hidden: !n.hidden }).catch(
                      toastNoteReject,
                    )
                  }
                >
                  {n.hidden ? "Show to players" : "Hide from players"}
                </Button>
              )}
              {editable && (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="mapn-delete"
                  disabled={!live}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </Button>
              )}
            </div>
          )
        )}
      </div>
    </Floating>
  );
}

// ---------- the peek (FR-MAPN-19) ----------

function NotePeek() {
  const peek = useMapNotesUi((s) => s.peek);
  const n = useNote(peek?.noteId);
  if (!peek || !n) return null;
  const picture = firstImage(n);
  // FR-MAPN-19 (#480): the whole note; the pointer may move onto it, and its text scrolls.
  return (
    <Floating
      at={peek.at}
      width={picture ? PEEK_PICTURE_W : PEEK_W}
      testId="mapn-peek"
      recordId={n.id}
      className="p-2"
      onPointerEnter={holdPeek}
      onPointerLeave={() => leavePeek(n.id)}
    >
      <p className="break-words font-medium">{n.title}</p>
      <NoteMeta n={n} />
      {picture && <PeekPicture id={picture} title={n.title} />}
      {n.text !== "" && (
        <div
          data-testid="mapn-peek-text"
          className="mt-1 overflow-auto overscroll-contain text-xs"
          style={{ maxHeight: PEEK_MAX_H }}
        >
          <NoteText text={n.text} playerNote={n.authorPlayerId !== null} still />
        </div>
      )}
    </Floating>
  );
}

// ---------- the menu (FR-MAPN-20) ----------

function NoteMenu({ me }: { me: Me }) {
  const menu = useMapNotesUi((s) => s.menu);
  const n = useNote(menu?.noteId);
  const live = useLive();
  const send = useMapIntent();
  const shownScene = useMapNotesUi((s) => s.sceneId);
  const held = useNotesHeld(shownScene);
  const gone = menu !== null && !n && held;
  useEffect(() => {
    if (gone) closeMenu();
  }, [gone]);
  const editable = n ? canEdit(n, me.client, me.myPlayerId) : false;
  const visibility = n ? canSetHidden(n, me.client) : false;
  return (
    <DropdownMenu
      open={menu !== null && n !== undefined}
      onOpenChange={(o) => !o && closeMenu()}
      modal={false}
    >
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed size-px"
          style={{ left: menu?.at.x ?? 0, top: menu?.at.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        data-testid="mapn-menu"
        data-record-id={n?.id}
        // Opened on the release: the browser's `contextmenu` that follows may land on it.
        onContextMenu={(e) => e.preventDefault()}
      >
        {n && menu && (
          <>
            <DropdownMenuItem
              data-testid="mapn-menu-open"
              onSelect={() => openCard(n.id, n.sceneId, menu.at)}
            >
              Open
            </DropdownMenuItem>
            {editable && (
              <DropdownMenuItem
                data-testid="mapn-menu-edit"
                disabled={!live}
                onSelect={() => openEditForm(n, menu.at)}
              >
                Edit
              </DropdownMenuItem>
            )}
            {visibility && (
              <DropdownMenuItem
                data-testid="mapn-menu-visibility"
                disabled={!live}
                onSelect={() =>
                  send(MAPN_INTENTS.setHidden, { noteId: n.id, hidden: !n.hidden }).catch(
                    toastNoteReject,
                  )
                }
              >
                {n.hidden ? "Show to players" : "Hide from players"}
              </DropdownMenuItem>
            )}
            {editable && (
              <DropdownMenuItem
                data-testid="mapn-menu-delete"
                variant="destructive"
                disabled={!live}
                onSelect={() => openCard(n.id, n.sceneId, menu.at, true)}
              >
                Delete…
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** FR-MAPN-19: a click on the map closes the card (a pin's own click reopens one). */
function useMapClickCloses(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('[data-testid="map-canvas"], [data-testid="ovw-canvas"]')) closeCard();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [on]);
}

export function MapNotesPanels() {
  const me = useMe();
  const form = useMapNotesUi((s) => s.form);
  const cardOpen = useMapNotesUi((s) => s.card !== null);
  useMapClickCloses(cardOpen);
  if (typeof document === "undefined") return null;
  return (
    <>
      {createPortal(
        <div
          data-testid="mapn-layer"
          className="pointer-events-none fixed inset-0"
          style={{ zIndex: PANEL_Z }}
        >
          <NotePeek />
          <NoteCardPanel me={me} />
          {form && <NoteFormPanel form={form} me={me} />}
        </div>,
        document.body,
      )}
      <NoteMenu me={me} />
      <NoteLightbox />
    </>
  );
}
