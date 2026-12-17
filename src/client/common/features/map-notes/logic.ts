// Map notes on the client (MAPN §6, §7): the pure rules both canvases and the DOM parts share.
// Which notes a client draws (FR-MAPN-11, -21), who may edit (FR-MAPN-05), positions in grid or
// overview units (FR-MAPN-02), the pin's screen-constant geometry and hit area (FR-MAPN-17, -20),
// the intent payloads per role (FR-MAPN-01, -05, -09, -14), and `[[Title]]` chips (FR-MAPN-16).
// DOM-free, so it runs under `bun test`. The server decides; these only shape what is sent.
import { parseLinks } from "@shared/linked-notes/links";
import {
  IMAGES_MAX,
  insideBattleMap,
  MAP_NOTE_ICON_DEFAULT,
  type MapNoteIcon,
  type MapNoteRecord,
  MapNoteText,
  MapNoteTitle,
  type NoteGrid,
  OVERVIEW_POSITION_MAX,
} from "@shared/map-notes/schemas";
// Types only: the trap's schemas and form stay out of the initial chunk (DICEX §12).
import type { PlaceTrapNoteInput, Trap, UpdateTrapNoteInput } from "@shared/traps/trap";
import type { TrapForm } from "../traps/logic";

export type NotesClient = "dm" | "player";

// ---------- which notes are drawn (FR-MAPN-11, -21; FR-SCN-05 "DM-only items") ----------

export interface NotesFilter {
  client: NotesClient;
  /** FR-MAPN-21: this person's Show map notes switch. */
  showNotes: boolean;
  /** The DM's "DM-only items" switch is off: hidden notes aren't drawn. */
  dmOnlyOff: boolean;
}

/** The notes of `sceneId` (a battle scene or an overview) this client draws, in drawing order. */
export function notesOn(
  byId: Readonly<Record<string, unknown>> | undefined,
  sceneId: string,
  f: NotesFilter,
): MapNoteRecord[] {
  if (!f.showNotes || !byId) return [];
  const dropHidden = f.client === "dm" && f.dmOnlyOff;
  return (Object.values(byId) as MapNoteRecord[])
    .filter((n) => n.sceneId === sceneId && !(dropHidden && n.hidden))
    .sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
}

/** FR-MAPN-05: the DM may edit any note; a player only their own. Move and delete follow. */
export function canEdit(
  n: Pick<MapNoteRecord, "authorPlayerId">,
  client: NotesClient,
  myPlayerId: string | null,
): boolean {
  if (client === "dm") return true;
  return myPlayerId !== null && n.authorPlayerId === myPlayerId;
}

/** FR-MAPN-09: Show / Hide is the DM's, on DM notes only. */
export const canSetHidden = (n: Pick<MapNoteRecord, "authorPlayerId">, client: NotesClient) =>
  client === "dm" && n.authorPlayerId === null;

/** #477: the live player name while the player exists, else the name kept at placement. */
export function authorLabel(
  n: Pick<MapNoteRecord, "authorPlayerId" | "authorName">,
  players: Readonly<Record<string, unknown>> | undefined,
): string {
  if (n.authorPlayerId === null) return n.authorName;
  const p = players?.[n.authorPlayerId] as { name?: unknown } | undefined;
  return typeof p?.name === "string" && p.name !== "" ? p.name : n.authorName;
}

// ---------- positions (FR-MAPN-02) ----------

export interface Point {
  x: number;
  y: number;
}

/** Units ↔ map px of one canvas: battle scene (grid units) or overview (units = px). */
export interface NoteSpace {
  toPx(x: number, y: number): Point;
  /** The note position for a map px point, ≤ 2 dp and inside the bounds; null if it can't be. */
  fromPx(px: number, py: number): Point | null;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
/** Clamps into [lo, hi] at 2 dp, rounding the bounds inwards so the result stays inside. */
function clamp2(v: number, lo: number, hi: number): number | null {
  const min = Math.ceil(lo * 100 - 1e-6) / 100;
  const max = Math.floor(hi * 100 + 1e-6) / 100;
  if (min > max) return null;
  // `+ 0`: never -0 on the wire.
  return Math.min(max, Math.max(min, round2(v))) + 0;
}

/** FR-MAPN-02 on a battle scene: grid units inside the map rectangle (grid offsets included). */
export function battleSpace(g: NoteGrid): NoteSpace {
  const cell = g.gridCellSize > 0 ? g.gridCellSize : 1;
  return {
    toPx: (x, y) => ({ x: g.gridOffsetX + x * cell, y: g.gridOffsetY + y * cell }),
    fromPx(px, py) {
      const x = clamp2(
        (px - g.gridOffsetX) / cell,
        -g.gridOffsetX / cell,
        (g.mapWidth - g.gridOffsetX) / cell,
      );
      const y = clamp2(
        (py - g.gridOffsetY) / cell,
        -g.gridOffsetY / cell,
        (g.mapHeight - g.gridOffsetY) / cell,
      );
      if (x === null || y === null || !insideBattleMap(g, x, y)) return null;
      return { x, y };
    },
  };
}

/** FR-MAPN-02 on an overview: units, ± 16384, as overview items. */
export const overviewSpace: NoteSpace = {
  toPx: (x, y) => ({ x, y }),
  fromPx(px, py) {
    const x = clamp2(px, -OVERVIEW_POSITION_MAX, OVERVIEW_POSITION_MAX);
    const y = clamp2(py, -OVERVIEW_POSITION_MAX, OVERVIEW_POSITION_MAX);
    return x === null || y === null ? null : { x, y };
  },
};

// ---------- the pin (FR-MAPN-17) ----------

/** FR-MAPN-17: the icon's size in screen px, the same at any zoom; its tip sits at the note's point. */
export const PIN_PX = 28;
/** FR-MAPN-17: the title beside the pin is cut at this many characters, with "…". */
export const TITLE_CUT = 24;
export const PIN_FONT_PX = 12;
export const PIN_FONT_FAMILY = "Arial";
/** Screen px: the title pill's padding, height, and gap from the icon. */
export const PILL_PAD = 5;
export const PILL_H = 18;
export const PILL_GAP = 2;
/** lucide's map-pin spans y 2…22 of its grid: drawn `PIN_PX` tall, this many px per grid unit. */
export const PIN_SCALE = PIN_PX / 20;
/** The icon's head centre above the tip, screen px (map-pin: head (12, 10), tip (12, 22)). */
export const HEAD_Y = -12 * PIN_SCALE;

/** FR-MAPN-17: the title as drawn beside the pin. */
export function cutTitle(title: string): string {
  const cps = [...title];
  return cps.length > TITLE_CUT ? `${cps.slice(0, TITLE_CUT).join("").trimEnd()}…` : title;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The pin's parts in screen px relative to its tip: the icon box (tip at its bottom centre) and the
 * title pill beside it (`titleW` = the drawn title's width).
 */
export function pinParts(titleW: number): { icon: Rect; pill: Rect } {
  const half = PIN_PX / 2;
  return {
    icon: { x: -half, y: -PIN_PX, w: PIN_PX, h: PIN_PX },
    pill: { x: half + PILL_GAP, y: HEAD_Y - PILL_H / 2 - 2, w: titleW + 2 * PILL_PAD, h: PILL_H },
  };
}

const inRect = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/**
 * FR-MAPN-20: the topmost note whose icon or title pill holds map point `p`, at camera `scale`
 * (screen px per map px). `measure` gives a drawn title's width in screen px.
 */
export function noteAt(
  p: Point,
  notes: readonly MapNoteRecord[],
  space: NoteSpace,
  scale: number,
  measure: (text: string) => number,
): MapNoteRecord | null {
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i] as MapNoteRecord;
    const tip = space.toPx(n.x, n.y);
    const local = { x: (p.x - tip.x) * scale, y: (p.y - tip.y) * scale };
    const { icon, pill } = pinParts(measure(cutTitle(n.title)));
    if (inRect(local, icon) || inRect(local, pill)) return n;
  }
  return null;
}

// ---------- the form and its payloads (FR-MAPN-01, -03, -05, -09, -14) ----------

export interface NoteDraft {
  title: string;
  text: string;
  icon: MapNoteIcon;
  /** DM only (FR-MAPN-09): the form's Shown to players switch; off by default. */
  shown: boolean;
  /** DM only (FR-MAPN-14). */
  images: string[];
  /**
   * *(Traps)* DM notes only (FR-TRAP-13): the Trap fold's state, set by the fold; absent = not
   * touched (the note's trap stays as it is). `value` null = no trap; `dirty` = differs from the
   * note's.
   */
  trap?: TrapDraft;
}

export interface TrapDraft {
  form: TrapForm;
  value: Trap | null;
  error: string | null;
  dirty: boolean;
}

export const EMPTY_DRAFT: NoteDraft = {
  title: "",
  text: "",
  icon: MAP_NOTE_ICON_DEFAULT,
  shown: false,
  images: [],
};

export const draftOf = (n: MapNoteRecord): NoteDraft => ({
  title: n.title,
  text: n.text,
  icon: n.icon,
  shown: !n.hidden,
  images: [...n.imageAssetIds],
});

/** FR-MAPN-03: why the draft can't be sent, or null when it can. */
export function draftError(
  d: Pick<NoteDraft, "title" | "text" | "images" | "trap">,
): string | null {
  const t = MapNoteTitle.safeParse(d.title);
  if (!t.success) return t.error.issues[0]?.message ?? "Invalid title";
  const x = MapNoteText.safeParse(d.text);
  if (!x.success) return x.error.issues[0]?.message ?? "Invalid text";
  if (d.images.length > IMAGES_MAX) return `At most ${IMAGES_MAX} pictures`;
  if (d.trap?.error) return d.trap.error;
  return null;
}

/**
 * FR-MAPN-01: `mapn.place`. A player's carries no `hidden` and no `imageAssetIds` key at all (the
 * server refuses either, even `false` / `[]`); the DM's sends `hidden` (= not Shown) and pictures.
 */
export function placePayload(
  client: NotesClient,
  at: { sceneId: string; x: number; y: number },
  d: NoteDraft,
): PlaceTrapNoteInput {
  const base = {
    sceneId: at.sceneId,
    x: at.x,
    y: at.y,
    title: d.title.trim(),
    text: d.text,
    icon: d.icon,
  };
  if (client === "player") return base;
  return {
    ...base,
    hidden: !d.shown,
    ...(d.images.length > 0 ? { imageAssetIds: [...d.images] } : {}),
    // FR-TRAP-13: a new DM note's trap (never a player's: no key at all).
    ...(d.trap?.value ? { trap: d.trap.value } : {}),
  };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * FR-MAPN-05: `mapn.update` with the changed fields only, or null when nothing changed. A player's
 * never carries `imageAssetIds` (FR-MAPN-14).
 */
export function updatePayload(
  client: NotesClient,
  n: MapNoteRecord,
  d: NoteDraft,
): UpdateTrapNoteInput | null {
  const out: UpdateTrapNoteInput = { noteId: n.id };
  let changed = false;
  const title = d.title.trim();
  if (title !== n.title) {
    out.title = title;
    changed = true;
  }
  if (d.text.replace(/\r\n?/g, "\n") !== n.text) {
    out.text = d.text;
    changed = true;
  }
  if (d.icon !== n.icon) {
    out.icon = d.icon;
    changed = true;
  }
  if (client === "dm" && !sameIds(d.images, n.imageAssetIds)) {
    out.imageAssetIds = [...d.images];
    changed = true;
  }
  // FR-TRAP-13: a DM note's changed trap (null clears); players never send the key.
  if (client === "dm" && n.authorPlayerId === null && d.trap?.dirty) {
    out.trap = d.trap.value;
    changed = true;
  }
  return changed ? out : null;
}

/** FR-MAPN-09: the DM's edit form's Shown switch moved on a DM note → `mapn.setHidden`. */
export function hiddenChange(client: NotesClient, n: MapNoteRecord, d: NoteDraft): boolean | null {
  if (!canSetHidden(n, client)) return null;
  const hidden = !d.shown;
  return hidden === n.hidden ? null : hidden;
}

/** FR-MAPN-14: a picture added in the form (none twice, at most 4). */
export function withImage(images: readonly string[], id: string): string[] {
  if (images.includes(id) || images.length >= IMAGES_MAX) return [...images];
  return [...images, id];
}

// ---------- text (FR-MAPN-16, -19) ----------

/** A run of the text; `from` = its offset (a stable key). */
export type TextPart =
  | { kind: "text"; from: number; text: string }
  | { kind: "link"; from: number; target: string; label: string | null; fold: string };

/** FR-MAPN-16: the note's text split into plain runs and `[[Title]]` / `[[Title|label]]` links. */
export function textParts(text: string): TextPart[] {
  const out: TextPart[] = [];
  let at = 0;
  for (const l of parseLinks(text)) {
    if (l.from > at) out.push({ kind: "text", from: at, text: text.slice(at, l.from) });
    out.push({ kind: "link", from: l.from, target: l.target, label: l.label, fold: l.fold });
    at = l.to;
  }
  if (at < text.length) out.push({ kind: "text", from: at, text: text.slice(at) });
  return out;
}

/** FR-MAPN-16: whether the text holds a `[[Title]]` link (the notes list loads only then). */
export const hasLinks = (text: string): boolean => parseLinks(text).length > 0;

/** FR-MAPN-19 (#480): the peek's text box: the whole note, scrolling past this height. */
export const PEEK_MAX_H = "min(60vh, 480px)";

/** FR-MAPN-19: the peek's first picture, or null. */
export const firstImage = (n: Pick<MapNoteRecord, "imageAssetIds">): string | null =>
  n.imageAssetIds[0] ?? null;

// ---------- DOM placement ----------

/**
 * Where a panel `w` × `h` opens beside page point `at`, kept inside the viewport `vw` × `vh`:
 * right and below by `gap`, flipped left / up when it would run off, clamped to `margin`.
 */
export function placeBeside(
  at: Point,
  w: number,
  h: number,
  vw: number,
  vh: number,
  gap = 14,
  margin = 8,
): Point {
  let x = at.x + gap;
  if (x + w > vw - margin) x = at.x - gap - w;
  let y = at.y + gap;
  if (y + h > vh - margin) y = at.y - gap - h;
  return {
    x: Math.max(margin, Math.min(x, vw - margin - w)),
    y: Math.max(margin, Math.min(y, vh - margin - h)),
  };
}

export interface SizeLimits {
  minW: number;
  maxW: number;
  minH: number;
}

/** The note form's size limits (resizable from its corner, #480): 320–800 wide, 240+ tall. */
export const FORM_SIZE: SizeLimits = { minW: 320, maxW: 800, minH: 240 };
/** The note card's (#481): 260–800 wide, 160+ tall. */
export const CARD_SIZE: SizeLimits = { minW: 260, maxW: 800, minH: 160 };

export interface Size {
  w: number;
  h: number | null;
}

/**
 * A remembered form size fitted to the viewport `vw` × `vh` (with `margin` each side): width
 * 320–800, height ≥ 240 or `null` (as tall as its fields). Anything unreadable → `null`.
 */
export function fitFormSize(
  raw: unknown,
  vw: number,
  vh: number,
  margin = 8,
  limits: SizeLimits = FORM_SIZE,
): Size | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { w, h } = raw as { w?: unknown; h?: unknown };
  if (typeof w !== "number" || !Number.isFinite(w)) return null;
  const maxW = Math.max(limits.minW, Math.min(limits.maxW, vw - 2 * margin));
  const maxH = Math.max(limits.minH, vh - 2 * margin);
  const fitH =
    typeof h === "number" && Number.isFinite(h)
      ? Math.round(Math.min(maxH, Math.max(limits.minH, h)))
      : null;
  return { w: Math.round(Math.min(maxW, Math.max(limits.minW, w))), h: fitH };
}

/**
 * #481: a panel at `topLeft` dragged by its corner to `w` × `h`: within `limits`, and never past
 * the viewport's right or bottom edge (`margin`), so the grip stays under the pointer's reach.
 */
export function resizeTo(
  topLeft: Point,
  w: number,
  h: number,
  vw: number,
  vh: number,
  limits: SizeLimits,
  margin = 8,
): Size {
  const maxW = Math.max(limits.minW, Math.min(limits.maxW, vw - margin - topLeft.x));
  const maxH = Math.max(limits.minH, vh - margin - topLeft.y);
  return {
    w: Math.round(Math.min(maxW, Math.max(limits.minW, w))),
    h: Math.round(Math.min(maxH, Math.max(limits.minH, h))),
  };
}

/** A placed panel's top-left kept inside the viewport as it is resized (it never jumps sides). */
export function keepInside(pos: Point, w: number, h: number, vw: number, vh: number, margin = 8) {
  return {
    x: Math.max(margin, Math.min(pos.x, vw - margin - w)),
    y: Math.max(margin, Math.min(pos.y, vh - margin - h)),
  };
}

/** FR-MAPN-15: where the floating preview sits: CSS `left` or `right`, `top`, and its fit box. */
export interface PreviewSpot {
  left?: number;
  right?: number;
  top: number;
  maxW: number;
  maxH: number;
}

/**
 * FR-MAPN-15: the floating preview beside the card (`card` = its page rect), fitted to 60 vw ×
 * 60 vh: right of the card when there is room (≥ 160 px) and more than on the left, else left of
 * it, else over the page's left edge.
 */
export function previewSpot(card: Rect, vw: number, vh: number, gap = 12, margin = 8): PreviewSpot {
  const maxW = Math.round(vw * 0.6);
  const maxH = Math.round(vh * 0.6);
  const top = Math.max(margin, Math.min(card.y, vh - maxH - margin));
  const right = vw - margin - (card.x + card.w + gap);
  const left = card.x - gap - margin;
  if (right >= 160 && right >= left)
    return { left: card.x + card.w + gap, top, maxW: Math.min(maxW, right), maxH };
  if (left >= 160) return { right: vw - (card.x - gap), top, maxW: Math.min(maxW, left), maxH };
  return { left: margin, top, maxW, maxH };
}
