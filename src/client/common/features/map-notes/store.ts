// Map notes' client state (MAPN §8 "client only"): the note form (placing or editing), the open
// card (one at a time, FR-MAPN-19), the hover peek, the right-click menu (FR-MAPN-20), the
// lightbox (FR-MAPN-15) and the canvas shown now. The pins (Konva), the Note tool and the DOM
// panels (shell overlay) all read and write it; nothing here is sent. An open form keeps its text
// while not live (MAPN §11); a scene switch drops it with a toast.

import type { MapNoteRecord } from "@shared/map-notes/schemas";
import { create } from "zustand";
import { draftOf, EMPTY_DRAFT, type NoteDraft, type Point } from "./logic";

/** Where the form sends to: a new note at a point, or an existing note. */
export type FormTarget =
  | { mode: "place"; sceneId: string; x: number; y: number }
  | { mode: "edit"; sceneId: string; noteId: string };

export interface NoteForm {
  target: FormTarget;
  /** Page px the form opens beside. */
  at: Point;
  draft: NoteDraft;
  sending: boolean;
  /** Bumped when the form moves or reopens: the title field takes focus again. */
  rev: number;
}

export interface NoteCard {
  noteId: string;
  sceneId: string;
  at: Point;
  /** FR-MAPN-07: Delete asks first. */
  confirmDelete: boolean;
  /** #481: moved or resized by the person: a click on the map no longer closes it. */
  held?: boolean;
}

export interface MapNotesUi {
  form: NoteForm | null;
  card: NoteCard | null;
  peek: { noteId: string; at: Point } | null;
  menu: { noteId: string; at: Point } | null;
  /** FR-MAPN-15: the lightbox over the card (the card hides meanwhile). */
  lightbox: { ids: string[]; index: number; name: string } | null;
  /** The scene or overview the mounted canvas shows (pins publish it). */
  sceneId: string | null;
}

const EMPTY: MapNotesUi = {
  form: null,
  card: null,
  peek: null,
  menu: null,
  lightbox: null,
  sceneId: null,
};

export const useMapNotesUi = create<MapNotesUi>(() => ({ ...EMPTY }));

const set = (p: Partial<MapNotesUi>) => useMapNotesUi.setState(p);
const get = () => useMapNotesUi.getState();

/**
 * FR-MAPN-01: the Note tool's click. A form already placing a note moves to the new point and keeps
 * its text; otherwise a fresh form opens (an open card or menu closes).
 */
export function openPlaceForm(sceneId: string, x: number, y: number, at: Point): void {
  const f = get().form;
  const keep = f?.target.mode === "place" && !f.sending ? f.draft : EMPTY_DRAFT;
  set({
    form: {
      target: { mode: "place", sceneId, x, y },
      at,
      draft: keep,
      sending: false,
      rev: (f?.rev ?? 0) + 1,
    },
    card: null,
    menu: null,
    peek: null,
  });
}

/** FR-MAPN-05: the card's or menu's Edit: the same form, filled in. */
export function openEditForm(n: MapNoteRecord, at: Point): void {
  const f = get().form;
  set({
    form: {
      target: { mode: "edit", sceneId: n.sceneId, noteId: n.id },
      at,
      draft: draftOf(n),
      sending: false,
      rev: (f?.rev ?? 0) + 1,
    },
    card: null,
    menu: null,
    peek: null,
  });
}

export function setDraft(p: Partial<NoteDraft>): void {
  const f = get().form;
  if (f && !f.sending) set({ form: { ...f, draft: { ...f.draft, ...p } } });
}

export function setSending(form: NoteForm, sending: boolean): NoteForm | null {
  const f = get().form;
  if (f !== form) return null;
  const next = { ...f, sending };
  set({ form: next });
  return next;
}

export const closeForm = (): void => {
  if (get().form) set({ form: null });
};

/** FR-MAPN-19: click → the card (one at a time). */
export function openCard(noteId: string, sceneId: string, at: Point, confirmDelete = false): void {
  set({ card: { noteId, sceneId, at, confirmDelete }, peek: null, menu: null, lightbox: null });
}

export function setConfirmDelete(on: boolean): void {
  const c = get().card;
  if (c) set({ card: { ...c, confirmDelete: on } });
}

/** #481: the person moved or resized the card. */
export function holdCard(): void {
  const c = get().card;
  if (c && !c.held) set({ card: { ...c, held: true } });
}

export const closeCard = (): void => {
  if (get().card || get().lightbox) set({ card: null, lightbox: null });
};

export function showPeek(noteId: string, at: Point): void {
  cancelPeekLeave();
  set({ peek: { noteId, at } });
}

let peekLeave: ReturnType<typeof setTimeout> | null = null;
/** The pointer is on the peek. The canvas may report leaving the pin after this is set. */
let onPeek = false;

const cancelPeekLeave = () => {
  if (peekLeave) clearTimeout(peekLeave);
  peekLeave = null;
};

export function hidePeek(noteId?: string): void {
  cancelPeekLeave();
  onPeek = false;
  const p = get().peek;
  if (p && (noteId === undefined || p.noteId === noteId)) set({ peek: null });
}

/** FR-MAPN-19 (#480): the pointer may cross from the pin into the peek (to scroll it) this fast. */
export const PEEK_LEAVE_MS = 250;

/** The pointer left the pin or the peek: hide it soon, unless it enters the peek meanwhile. */
export function hidePeekSoon(noteId?: string): void {
  cancelPeekLeave();
  peekLeave = setTimeout(() => {
    peekLeave = null;
    if (!onPeek) hidePeek(noteId);
  }, PEEK_LEAVE_MS);
}

/** The pointer is on the peek: keep it open. */
export function holdPeek(): void {
  onPeek = true;
  cancelPeekLeave();
}

/** The pointer left the peek: hide it soon (it may go back to the pin). */
export function leavePeek(noteId?: string): void {
  onPeek = false;
  hidePeekSoon(noteId);
}

/** FR-MAPN-20: right-click (or long-press) on a pin. */
export function openMenu(noteId: string, at: Point): void {
  set({ menu: { noteId, at }, peek: null });
}

export const closeMenu = (): void => {
  if (get().menu) set({ menu: null });
};

export function openLightbox(ids: readonly string[], index: number, name: string): void {
  set({ lightbox: { ids: [...ids], index, name }, peek: null });
}

export function setLightboxIndex(index: number): void {
  const l = get().lightbox;
  if (l) set({ lightbox: { ...l, index } });
}

export const closeLightbox = (): void => {
  if (get().lightbox) set({ lightbox: null });
};

/**
 * The canvas now shows `sceneId` (null: none). MAPN §11 scene switch: the card, peek and menu of
 * another scene close; an unsent form for another scene is dropped (`dropped` → the caller's toast).
 */
export function sceneShown(sceneId: string | null): { dropped: boolean } {
  const s = get();
  if (s.sceneId === sceneId) return { dropped: false };
  const other = (id: string | undefined) => id !== undefined && id !== sceneId;
  const dropped = s.form !== null && other(s.form.target.sceneId);
  set({
    sceneId,
    form: dropped ? null : s.form,
    card: other(s.card?.sceneId) ? null : s.card,
    lightbox: other(s.card?.sceneId) ? null : s.lightbox,
    peek: null,
    menu: null,
  });
  return { dropped };
}

/** Tests: back to nothing open. */
export const resetMapNotesUi = (): void => useMapNotesUi.setState({ ...EMPTY });
