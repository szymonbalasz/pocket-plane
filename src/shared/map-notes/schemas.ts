// Map notes wire shapes (MAPN §8, §9; protocol §213): the record type, intent payloads and limits.
// A note sits on a battle scene (grid units) or an overview (overview units); `sceneId` is either.
import { z } from "zod";
import { isDec2 } from "../scene-tools/schemas";
import { nameLength } from "../scenes-map/schemas";
import type { Trap } from "../traps/trap";

export const MAP_NOTE_TYPE = "map-note";

export const MAPN_INTENTS = {
  place: "mapn.place",
  update: "mapn.update",
  move: "mapn.move",
  setHidden: "mapn.setHidden",
  delete: "mapn.delete",
} as const;

// ---------- limits (FR-MAPN-02, -03, -08, -14) ----------

/** FR-MAPN-08: per scene or overview, DM notes and player notes counted apart. */
export const NOTES_PER_SCENE_MAX = 100;
/** FR-MAPN-08: per campaign, DM notes and player notes counted apart. */
export const NOTES_PER_CAMPAIGN_MAX = 2000;
/** FR-MAPN-03. */
export const TITLE_MAX = 60;
/** FR-MAPN-03: 4,000 (#478; was 1,000). */
export const TEXT_MAX = 4000;
/** FR-MAPN-14. */
export const IMAGES_MAX = 4;
/** FR-MAPN-02: an overview's ± units (as overview items, FR-OVW-15); also the wire's outer bound. */
export const OVERVIEW_POSITION_MAX = 16384;

/** FR-MAPN-08: the refusal, the same for every cap (never says how many hidden notes exist). */
export const capMessage = (max: number) =>
  max === NOTES_PER_SCENE_MAX
    ? `This map has ${NOTES_PER_SCENE_MAX} notes`
    : `This campaign has ${NOTES_PER_CAMPAIGN_MAX.toLocaleString("en-US")} notes`;

// ---------- fields ----------

const Id = z.string().min(1).max(64);

/** FR-MAPN-04. */
export const MAP_NOTE_ICONS = ["pin", "star", "danger", "question", "flag", "eye"] as const;
export const MapNoteIcon = z.enum(MAP_NOTE_ICONS);
export type MapNoteIcon = z.infer<typeof MapNoteIcon>;
export const MAP_NOTE_ICON_DEFAULT: MapNoteIcon = "pin";

// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the rule (FR-MAPN-03).
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: as above, line breaks allowed in the text.
const CONTROL_BUT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;

/** FR-MAPN-03: one line, trimmed, 1–60 code points. */
export const MapNoteTitle = z
  .string()
  .refine((s) => !CONTROL.test(s), { message: "Title must be one line of text" })
  .transform((s) => s.trim())
  .refine((s) => s.length >= 1, { message: "Title is required" })
  .refine((s) => nameLength(s) <= TITLE_MAX, {
    message: `Title must be at most ${TITLE_MAX} characters`,
  });

/** FR-MAPN-03: Markdown as typed (FR-MAPN-27), 0–4,000 code points, line breaks kept (CR LF / CR → LF). */
export const MapNoteText = z
  .string()
  .transform((s) => s.replace(/\r\n?/g, "\n"))
  .refine((s) => !CONTROL_BUT_NEWLINE.test(s), { message: "Text must be plain text" })
  .refine((s) => nameLength(s) <= TEXT_MAX, {
    message: `Text must be at most ${TEXT_MAX} characters`,
  });

/** FR-MAPN-02: ≤ 2 decimals, within the overview bound; a battle scene's map bound is the server's. */
export const MapNoteCoord = z
  .number()
  .min(-OVERVIEW_POSITION_MAX)
  .max(OVERVIEW_POSITION_MAX)
  .refine(isDec2, { message: "At most 2 decimals" });

/** FR-MAPN-14: 0–4 image asset IDs, none twice. */
export const MapNoteImages = z
  .array(Id)
  .max(IMAGES_MAX, { message: `At most ${IMAGES_MAX} pictures` })
  .refine((ids) => new Set(ids).size === ids.length, { message: "A picture is listed twice" });

// ---------- record (MAPN §8) ----------

export const MapNoteRecord = z.object({
  id: z.string(),
  campaignId: z.string(),
  /** A battle scene's or an overview's ID. */
  sceneId: z.string(),
  seq: z.number().int(),
  x: z.number(),
  y: z.number(),
  title: z.string(),
  text: z.string(),
  icon: MapNoteIcon,
  /** Null = the DM (FR-MAPN-09, -10). */
  authorPlayerId: z.string().nullable(),
  /** The author's name when placed (FR-MAPN-25); "DM" for the DM. */
  authorName: z.string(),
  /** Always false on a player's note. */
  hidden: z.boolean(),
  imageAssetIds: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  /**
   * FR-TRAP-12, -14: a DM note's trap (null = none). DM only: a player's record has no `trap` key
   * at all, even on a shown note. Typed only here (checked on write by `@shared/traps/trap`).
   */
  trap: z.custom<Trap>().nullable().optional(),
});
export type MapNoteRecord = z.infer<typeof MapNoteRecord>;

/** FR-MAPN-25: a DM note's author name. */
export const DM_AUTHOR_NAME = "DM";

// ---------- intents (MAPN §9) ----------

export const PlaceMapNoteInput = z.strictObject({
  sceneId: Id,
  x: MapNoteCoord,
  y: MapNoteCoord,
  title: MapNoteTitle,
  text: MapNoteText.default(""),
  icon: MapNoteIcon.default(MAP_NOTE_ICON_DEFAULT),
  /** DM only; absent = hidden (FR-MAPN-09). A player sending it → `forbidden`. */
  hidden: z.boolean().optional(),
  /** DM only (FR-MAPN-14). A player sending it → `forbidden`. */
  imageAssetIds: MapNoteImages.optional(),
});
export type PlaceMapNoteInput = z.input<typeof PlaceMapNoteInput>;

export interface PlaceMapNoteResult {
  noteId: string;
}

export const UpdateMapNoteInput = z.strictObject({
  noteId: Id,
  title: MapNoteTitle.optional(),
  text: MapNoteText.optional(),
  icon: MapNoteIcon.optional(),
  /** DM only (FR-MAPN-14). */
  imageAssetIds: MapNoteImages.optional(),
});
export type UpdateMapNoteInput = z.input<typeof UpdateMapNoteInput>;

export const MoveMapNoteInput = z.strictObject({
  noteId: Id,
  x: MapNoteCoord,
  y: MapNoteCoord,
});
export type MoveMapNoteInput = z.input<typeof MoveMapNoteInput>;

export const SetMapNoteHiddenInput = z.strictObject({ noteId: Id, hidden: z.boolean() });
export type SetMapNoteHiddenInput = z.input<typeof SetMapNoteHiddenInput>;

export const MapNoteIdInput = z.strictObject({ noteId: Id });
export type MapNoteIdInput = z.input<typeof MapNoteIdInput>;

// ---------- bounds (FR-MAPN-02) ----------

/** The grid fields a battle scene's bound reads (`SceneRecord`'s). */
export interface NoteGrid {
  mapWidth: number;
  mapHeight: number;
  gridCellSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
}

/**
 * FR-MAPN-02 on a battle scene: the point (grid units, px = offset + x × cell, as `cellToPx`) lies
 * inside the map rectangle, edges included. With no grid offset that is 0 ≤ x ≤ columns.
 */
export function insideBattleMap(g: NoteGrid, x: number, y: number): boolean {
  const px = g.gridOffsetX + x * g.gridCellSize;
  const py = g.gridOffsetY + y * g.gridCellSize;
  const eps = 1e-6;
  return px >= -eps && py >= -eps && px <= g.mapWidth + eps && py <= g.mapHeight + eps;
}
