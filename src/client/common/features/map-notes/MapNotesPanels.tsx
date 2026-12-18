// Map notes' DOM parts (MAPN §7), both clients, in their own lazy chunk: the note form (FR-MAPN-01,
// -03, -04, -09), the note card (FR-MAPN-19, Edit / Show-Hide / Delete per FR-MAPN-05, -07, -09),
// the hover peek and the right-click menu (FR-MAPN-20). Form, card and peek are one body portal at
// z 45: above the play page, below dialogs (z 50: From library, the lightbox), menus and tooltips.
// Disconnected: Save, the card's actions and the menu are off; an open form keeps its text.
import { MAP_NOTE_TYPE, MAPN_INTENTS, type MapNoteRecord } from "@shared/map-notes/schemas";
import { XIcon } from "lucide-react";
import {
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
import { SyncContext, useSync } from "../../sync/store";
import { useColorOf } from "../campaign-management/colors";
import { SELECT_TOOL_ID, useOverviewTool } from "../overview-scenes/overview-canvas-context";
import { useOpenWindow } from "../play-shell/ShellContext";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import { useMapTool } from "../scenes-map/tool-store";
import { ICON_GLYPHS, ICON_GRID, ICON_LABELS } from "./icons";
import { NoteText } from "./links";
import {
  authorLabel,
  CARD_SIZE,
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
  resizeTo,
  type Size,
  type SizeLimits,
  updatePayload,
} from "./logic";
import { CardPictures, FormPictures, NoteLightbox, PeekPicture } from "./pictures";
import { NOTE_REMOVED, toastNoteReject } from "./send";
import { useTextRendered } from "./shown";
import {
  closeCard,
  closeForm,
  closeMenu,
  holdCard,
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
import { MAPN_TOOL_ID } from "./tool-id";

type NoteTrapModule = typeof import("../traps/NoteTrap");

/**
 * Traps (FR-TRAP-13–15): the DM's trap parts, a further lazy chunk players never load. Handed in
 * by `MapNotesOverlay` (no static edge from here, so this chunk's graph stays as it was).
 */
export interface TrapParts {
  Fold: (p: Parameters<NoteTrapModule["TrapFold"]>[0]) => ReactNode;
  CardRow: (p: Parameters<NoteTrapModule["TrapCardRow"]>[0]) => ReactNode;
  load: () => Promise<Pick<NoteTrapModule, "springAndOpen">>;
}

/** Below the dialogs (z-50), above the play page and its chrome. */
const PANEL_Z = 45;
const FORM_W = 320;
/** #480, #481: the last size, per browser (any campaign): the form's width and height, the card's width. */
const FORM_SIZE_KEY = "pp.mapn.formSize";
const CARD_SIZE_KEY = "pp.mapn.cardSize";

function readSize(key: string, limits: SizeLimits): Size | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw
      ? fitFormSize(JSON.parse(raw), window.innerWidth, window.innerHeight, 8, limits)
      : null;
  } catch {
    return null;
  }
}

function saveSize(key: string, size: Size) {
  try {
    window.localStorage.setItem(key, JSON.stringify(size));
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

/** Buttons and fields inside a drag handle keep their own press. */
const NOT_A_HANDLE = 'button, input, textarea, select, a, [role="button"], [role="radio"]';

/**
 * A panel at page point `at`, measured once mounted and kept inside the viewport.
 * #481: `movable` — dragged by any `[data-mapn-drag]` part (its header); `sized` — a corner grip
 * resizes it within `sized.limits`, and the size is kept under `sized.key` (the height only with
 * `sized.height`). Once moved or resized it keeps its corner (only nudged to stay on screen), and
 * a new `at` doesn't move it any more; `onLayout` hears each such change with its top-left.
 * `bar` — a title bar like a shell window's (title, ×) over a padded body that scrolls; without
 * one (the peek) it is a plain popover box.
 */
function Floating({
  at,
  width,
  children,
  className,
  testId,
  recordId,
  interactive = true,
  movable = false,
  sized,
  bar,
  onKeyDown,
  onLayout,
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
  movable?: boolean;
  sized?: { key: string; limits: SizeLimits; height: boolean };
  bar?: PanelBar;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onLayout?: (topLeft: Point) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Point | null>(null);
  const placed = useRef<Point | null>(null);
  /** Moved or resized by the person: keep the corner from now on. */
  const held = useRef(false);
  const [size, setSize] = useState<Size | null>(() => {
    if (!sized) return null;
    const s = readSize(sized.key, sized.limits);
    return s && !sized.height ? { w: s.w, h: null } : s;
  });
  const drag = useRef<{
    mode: "move" | "resize";
    x: number;
    y: number;
    from: Point;
    w: number;
    h: number;
  } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      placed.current =
        held.current && placed.current
          ? keepInside(placed.current, el.offsetWidth, el.offsetHeight, vw, vh)
          : placeBeside(at, el.offsetWidth, el.offsetHeight, vw, vh);
      setPos(placed.current);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [at]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const t = e.target as Element;
    if (e.button !== 0 || !el || !placed.current) return;
    let mode: "move" | "resize";
    if (sized && t.closest("[data-mapn-grip]")) mode = "resize";
    // The header, or the panel's own padding around its content (not the body's scrollbar).
    else if (
      movable &&
      (t === el ||
        (t === bodyRef.current && onPadding(e.nativeEvent, bodyRef.current)) ||
        (t.closest("[data-mapn-drag]") && !t.closest(NOT_A_HANDLE)))
    )
      mode = "move";
    else return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    drag.current = {
      mode,
      x: e.clientX,
      y: e.clientY,
      from: placed.current,
      w: el.offsetWidth,
      h: el.offsetHeight,
    };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    held.current = true;
    if (d.mode === "move") {
      placed.current = keepInside({ x: d.from.x + dx, y: d.from.y + dy }, d.w, d.h, vw, vh);
      setPos(placed.current);
    } else if (sized) {
      const next = resizeTo(d.from, d.w + dx, d.h + dy, vw, vh, sized.limits);
      setSize(next);
    }
    onLayout?.(placed.current ?? d.from);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (ref.current?.hasPointerCapture(e.pointerId)) ref.current.releasePointerCapture(e.pointerId);
    if (d?.mode === "resize" && sized && ref.current) {
      saveSize(sized.key, {
        w: ref.current.offsetWidth,
        h: sized.height ? ref.current.offsetHeight : null,
      });
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys bubble up from the panel's own fields and its × (Esc closes the form).
    <div
      ref={ref}
      data-testid={testId}
      data-record-id={recordId}
      data-sized={size?.h ? "true" : undefined}
      data-moved={held.current ? "true" : undefined}
      className={cn(
        "group/note fixed flex flex-col text-sm",
        bar
          ? "overflow-hidden rounded-lg border bg-card text-card-foreground shadow-lg"
          : "rounded-md border bg-popover p-3 text-popover-foreground shadow-md",
        interactive ? "pointer-events-auto" : "pointer-events-none",
        className,
      )}
      style={{
        width: size?.w ?? width,
        height: size?.h ?? undefined,
        maxHeight: "calc(100vh - 16px)",
        left: pos?.x ?? at.x,
        top: pos?.y ?? at.y,
        visibility: pos ? "visible" : "hidden",
      }}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {bar ? (
        <>
          {/* Like a shell window's title bar (ShellWindow): title left, × right, a rule under. */}
          <div
            data-mapn-drag
            data-testid={bar.dragTestId}
            className={cn(
              "flex min-h-8 shrink-0 select-none items-center gap-2 border-b bg-muted/40 py-1 pr-1 pl-3 font-medium",
              movable && "cursor-move",
            )}
          >
            {bar.icon}
            <span data-testid={bar.titleTestId} className="min-w-0 flex-1 break-words">
              {bar.title}
            </span>
            <Tip content="Close">
              <button
                type="button"
                aria-label="Close"
                data-testid={bar.closeTestId}
                className="shrink-0 rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={bar.onClose}
              >
                <XIcon className="size-3.5" />
              </button>
            </Tip>
          </div>
          <div
            ref={bodyRef}
            data-testid={`${testId}-body`}
            className="min-h-0 flex-1 overflow-auto p-3"
          >
            {children}
          </div>
        </>
      ) : (
        children
      )}
      {sized && (
        // The shell window's corner grip.
        <div
          data-mapn-grip
          data-testid={`${testId}-resize`}
          aria-hidden
          className="absolute right-0 bottom-0 size-3 cursor-nwse-resize touch-none rounded-br-md border-r-2 border-b-2 border-muted-foreground/50"
        />
      )}
    </div>
  );
}

/** A panel's title bar (`Floating`'s `bar`). */
interface PanelBar {
  title: React.ReactNode;
  icon?: React.ReactNode;
  onClose: () => void;
  dragTestId: string;
  titleTestId?: string;
  closeTestId: string;
}

/** True when a press on `el` itself is on its padding, not on its scrollbars. */
function onPadding(e: PointerEvent, el: HTMLElement): boolean {
  return e.offsetX < el.clientWidth && e.offsetY < el.clientHeight;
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

/** FR-MAPN-01 (#481): a note placed, the Note tool hands back to Select (battle or overview). */
function backToSelect() {
  if (useMapTool.getState().tool === MAPN_TOOL_ID) useMapTool.getState().setTool("select");
  if (useOverviewTool.getState().tool === MAPN_TOOL_ID) {
    useOverviewTool.getState().setTool(SELECT_TOOL_ID);
  }
}

function NoteFormPanel({ form, me, trap }: { form: NoteForm; me: Me; trap: TrapParts }) {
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
        backToSelect();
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
    <Floating
      at={form.at}
      width={FORM_W}
      testId="mapn-form"
      recordId={editing}
      movable
      sized={{ key: FORM_SIZE_KEY, limits: FORM_SIZE, height: true }}
      bar={{
        title: editing ? "Edit map note" : "New map note",
        onClose: closeForm,
        dragTestId: "mapn-form-drag",
        closeTestId: "mapn-form-close",
      }}
      onKeyDown={(e) => {
        // Only the panel's own fields and its ×: a dialog opened from it (From library) bubbles
        // here through its portal, and its Esc is its own.
        if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node)) return;
        e.stopPropagation();
        closeForm();
      }}
    >
      <form
        ref={formRef}
        aria-label={editing ? "Edit map note" : "New map note"}
        // #480: fills the resized panel; the text field takes the extra height.
        className="flex h-full min-h-0 flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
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
        {showsShown && (
          <Suspense fallback={null}>
            <trap.Fold
              note={note}
              draft={draft.trap}
              disabled={form.sending}
              onChange={(trap) => setDraft({ trap })}
            />
          </Suspense>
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
      className="ml-auto"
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

function NoteCardPanel({ me, trap }: { me: Me; trap: TrapParts }) {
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
  /** #481: where the person moved the card (Edit opens the form there). */
  const cardPos = useRef<Point | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new note's card starts afresh.
  useEffect(() => {
    cardPos.current = null;
  }, [card?.noteId]);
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
    <Floating
      key={n.id}
      at={card.at}
      width={cardW}
      testId="mapn-card"
      recordId={n.id}
      movable
      sized={{ key: CARD_SIZE_KEY, limits: CARD_SIZE, height: false }}
      bar={{
        title: n.title,
        icon: <IconGlyph icon={n.icon} color={color} />,
        onClose: closeCard,
        dragTestId: "mapn-card-drag",
        titleTestId: "mapn-card-title",
        closeTestId: "mapn-card-close",
      }}
      onLayout={(p) => {
        cardPos.current = p;
        holdCard();
      }}
    >
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <NoteMeta n={n} />
          {n.text !== "" && <TextModeToggle rendered={rendered} onRendered={setRendered} />}
        </div>
        {n.text !== "" && (
          <div
            ref={textRef}
            data-testid="mapn-card-text"
            data-mode={rendered ? "rendered" : "raw"}
            className="max-h-80 min-h-0 flex-1 overflow-y-auto group-data-[sized=true]/note:max-h-none"
          >
            <NoteText text={n.text} playerNote={n.authorPlayerId !== null} raw={!rendered} />
          </div>
        )}
        <CardPictures ids={n.imageAssetIds} title={n.title} />
        {me.client === "dm" && n.trap && (
          <Suspense fallback={null}>
            <trap.CardRow n={n} />
          </Suspense>
        )}
        <p className="text-xs text-muted-foreground">
          Last edit{" "}
          <time dateTime={n.updatedAt}>
            {edited.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </time>
        </p>
        {card.confirmDelete ? (
          <div className="flex items-center justify-between gap-2 rounded-md border p-2">
            <span className="text-xs">Delete this map note? This can't be undone.</span>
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
            <div className="flex flex-wrap gap-2">
              {editable && (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="mapn-edit"
                  disabled={!live}
                  onClick={() => {
                    // #481: a moved card's form opens where the card is (placeBeside's 14 px gap).
                    const p = cardPos.current;
                    openEditForm(n, p ? { x: p.x - 14, y: p.y - 14 } : card.at);
                  }}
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

function NoteMenu({ me, trap }: { me: Me; trap: TrapParts }) {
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
  const sync = useContext(SyncContext);
  const openWindow = useOpenWindow();
  /** FR-TRAP-15: fill the Requests composer from the note's trap, then open the window. */
  const spring = (noteId: string) =>
    trap.load().then((m) => {
      const store = sync?.getState().store;
      const note = store?.records[MAP_NOTE_TYPE]?.[noteId] as MapNoteRecord | undefined;
      if (store && note) m.springAndOpen(note, store, openWindow);
    });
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
            {me.client === "dm" && n.trap && (
              <DropdownMenuItem
                data-testid="trap-menu-spring"
                disabled={!live}
                onSelect={() => void spring(n.id).catch(() => {})}
              >
                Spring trap
              </DropdownMenuItem>
            )}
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
      // #481: a card the person moved or resized stays open while they work on the map.
      if (useMapNotesUi.getState().card?.held) return;
      if (t?.closest?.('[data-testid="map-canvas"], [data-testid="ovw-canvas"]')) closeCard();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [on]);
}

export function MapNotesPanels({ trap }: { trap: TrapParts }) {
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
          <NoteCardPanel me={me} trap={trap} />
          {form && <NoteFormPanel form={form} me={me} trap={trap} />}
        </div>,
        document.body,
      )}
      <NoteMenu me={me} trap={trap} />
      <NoteLightbox />
    </>
  );
}
