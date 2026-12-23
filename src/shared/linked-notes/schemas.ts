// Linked notes (NOTES §6, §8, §9): record `note`, the intents (create / rename / setCategory /
// delete / restore), limits and refusal texts. Every note is shared with the whole table of its campaign
// (FR-NOTES-01): there is no visibility input. Bodies never travel in the record (§8.2).
import { Day } from "@shared/session-timeline/days";
import { z } from "zod";
import { isNoteTitle, NOTE_TITLE_MAX } from "./titles";

export const NOTE_TYPE = "note";
/** FR-NOTES-23: a roll from a note's die button is labelled this, never the note's title. */
export const NOTE_ROLL_LABEL = "Note";

/** FR-NOTES-03: live notes per campaign. */
export const NOTE_LIVE_MAX = 1_000;
/** FR-NOTES-06: notes in a campaign's Recycle bin. */
export const NOTE_BIN_MAX = 1_000;
/** FR-NOTES-03: body size in UTF-8 bytes (32 KiB, ~5,000 words). */
export const NOTE_BODY_MAX_BYTES = 32 * 1024;

export const NOTE_NOT_FOUND = "Note not found";
/** FR-NOTES-02. */
export const NOTE_TITLE_CLASH = "A note with that title exists";
/** FR-NOTES-03, -05 (the spec gives no wording; picked to match the other caps). */
export const NOTE_LIMIT_MESSAGE = "Note limit reached (1,000 notes)";
/** FR-NOTES-06, the spec's wording. */
export const NOTE_BIN_FULL = "The Recycle bin is full (1,000 notes). Restore some first.";
/** FR-TLINE-13: only a Session note has a date. */
export const NOTE_DATE_SESSION_ONLY = "Only Session notes have a date";
/** FR-SESS-15, -16: a note that is a session's recap. */
export const NOTE_IS_RECAP = "This note is a session's recap";
export const DM_NAMES_SESSIONS = "The DM names sessions";
/** FR-NOTES-03. */
export const NOTE_BODY_TOO_BIG = "Note is full";

const Id = z.string().min(1).max(64);

/** FR-NOTES-25 (#454): a note's one category, in this order everywhere (Session first). */
export const NOTE_CATEGORIES = [
  "session",
  "npc",
  "quest",
  "location",
  "item",
  "faction",
  "player",
  "other",
] as const;
export const NoteCategory = z.enum(NOTE_CATEGORIES);
export type NoteCategory = z.infer<typeof NoteCategory>;
/** The categories' names as shown. */
export const NOTE_CATEGORY_LABEL: Record<NoteCategory, string> = {
  session: "Session",
  npc: "NPC",
  quest: "Quest",
  location: "Location",
  item: "Item",
  faction: "Faction",
  player: "Player",
  other: "Other",
};
/** FR-NOTES-25: notes from before categories (the column's default). */
export const NOTE_CATEGORY_DEFAULT: NoteCategory = "other";

/**
 * FR-NOTES-02: trimmed, 1–100 characters (code points), no `[[`, `]]`, `|` or line break. Folded
 * uniqueness is the commands' check.
 */
export const NoteTitle = z
  .string()
  .trim()
  .refine(isNoteTitle, {
    message: `Title: 1–${NOTE_TITLE_MAX} characters, no [[, ]], | or line break`,
  });

/** Who did something to a note: the DM (`playerId` null) or a player. */
export const NoteActor = z.strictObject({
  role: z.enum(["dm", "player"]),
  playerId: z.string().nullable(),
});
export type NoteActor = z.infer<typeof NoteActor>;

/** Record `note` (§8.2): campaign scope, lazy `"all"`, the same for the DM and every player. */
export const NoteRecord = z.strictObject({
  id: z.string(),
  campaignId: z.string(),
  title: z.string(),
  /** FR-NOTES-25 (#454). */
  category: NoteCategory,
  createdBy: NoteActor,
  updatedAt: z.string(),
  updatedBy: NoteActor,
  /** Set = in the Recycle bin (FR-NOTES-04). */
  deletedAt: z.string().nullable(),
  deletedBy: NoteActor.nullable(),
  /**
   * TLINE §8: the day this recap note is about, or null. Kept but meaningless while the category
   * isn't Session (`recapDay`).
   */
  playedOn: Day.nullable(),
});
export type NoteRecord = z.infer<typeof NoteRecord>;

/**
 * `notes.create` (FR-NOTES-02, -03, -10, -25): a category is required; `ifMissing` answers with
 * the live note of that title (its own category kept).
 */
export const CreateNoteIntent = z.strictObject({
  title: NoteTitle,
  category: NoteCategory,
  ifMissing: z.boolean().optional(),
});
export interface CreateNoteResult {
  noteId: string;
  /** False when `ifMissing` found a live note with that folded title. */
  created: boolean;
}

/** `notes.rename` (FR-NOTES-02; the link rewrite, FR-NOTES-11, comes with N6). */
export const RenameNoteIntent = z.strictObject({ noteId: Id, title: NoteTitle });

/** `notes.setCategory` (FR-NOTES-25, -30): a live note's category; binned → `not_found`. */
export const SetNoteCategoryIntent = z.strictObject({ noteId: Id, category: NoteCategory });

/** `notes.setPlayedOn` (FR-TLINE-13): a live Session note's date, or null to clear it. */
export const SetNotePlayedOnIntent = z.strictObject({ noteId: Id, playedOn: Day.nullable() });

/**
 * `notes.writeRecap`: the recap note of a session (FR-SESS-15), or of a day (FR-TLINE-12, -15, until
 * the Sessions tab has moved off it), made if there is none.
 */
export const WriteRecapIntent = z.union([
  z.strictObject({ sessionId: Id }),
  z.strictObject({ playedOn: Day }),
]);
export interface WriteRecapResult {
  noteId: string;
  /** False when the day had a recap note, or an undated Session note of that title took the date. */
  created: boolean;
}

/** The day a live note is a recap of (glossary: Recap note), else null. */
export const recapDay = (
  n: Pick<NoteRecord, "category" | "playedOn" | "deletedAt">,
): string | null => (n.category === "session" && n.deletedAt === null ? n.playedOn : null);

/** `notes.delete` (FR-NOTES-04, -06). */
export const DeleteNoteIntent = z.strictObject({ noteId: Id });

/** `notes.restore` (FR-NOTES-05). */
export const RestoreNoteIntent = z.strictObject({ noteId: Id });
export interface RestoreNoteResult {
  /** The title it came back with ("… (restored)" on a clash). */
  title: string;
}
