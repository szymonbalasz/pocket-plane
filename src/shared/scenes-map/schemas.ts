// scenes-map boundary schemas (MAP §6, §8, §9; protocol §12, §13, §15): wire records, WS intent
// payloads, REST bodies and signal data. One schema for server, fixtures and both clients.
import { TokenCreatureType, TokenShape } from "@shared/entities/schemas";
import { z } from "zod";

export { TokenCreatureType, TokenShape };

// ---------- record type names ----------

export const SCENE_TYPE = "scene";
export const SCENE_FOLDER_TYPE = "scene-folder";
export const TOKEN_TYPE = "token";

// ---------- intent + signal names (MAP §9, protocol §13, §15) ----------

export const MAP_INTENTS = {
  activateScene: "map.activateScene",
  setSceneMap: "map.setSceneMap",
  setGrid: "map.setGrid",
  setLocked: "map.setLocked",
  placeToken: "map.placeToken",
  moveToken: "map.moveToken",
  /** FR-MAP-121: DM only; the move plus a smoke cue at both ends. */
  teleportToken: "map.teleportToken",
  updateToken: "map.updateToken",
  setTokenHidden: "map.setTokenHidden",
  duplicateToken: "map.duplicateToken",
  deleteToken: "map.deleteToken",
  /** FR-SCN-38 (ADR-0042): read-only dry run of the move guards. */
  checkMove: "map.checkMove",
  /** FR-MVAR-03: DM only; whole replace of a scene's map variants. */
  putVariants: "map.putVariants",
  /** FR-MVAR-05: DM only; show one of a scene's variants. */
  showVariant: "map.showVariant",
  /** FR-MVAR-21: DM only; a scene's player switches. */
  setPlayerSwitches: "map.setPlayerSwitches",
} as const;

export const MAP_SIGNALS = {
  ping: "map.ping",
  laser: "map.laser",
  pull: "map.pull",
  drag: "map.drag",
} as const;

// ---------- names (FR-MAP-01, -02, -16) ----------

// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the rule (FR-MAP-01).
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export const SCENE_NAME_MAX = 60;
export const FOLDER_NAME_MAX = 40;
export const TOKEN_NAME_MAX = 40;

/** Code-point length (names are cut and counted by code point). */
export const nameLength = (s: string) => [...s].length;

/** Trimmed, 1–`max` code points, no control chars. */
function nameSchema(max: number) {
  return z
    .string()
    .refine((s) => !CONTROL.test(s), { message: "Name must not contain control characters" })
    .transform((s) => s.trim())
    .refine((s) => s.length >= 1, { message: "Name is required" })
    .refine((s) => nameLength(s) <= max, { message: `Name must be at most ${max} characters` });
}

export const SceneName = nameSchema(SCENE_NAME_MAX);
export const FolderName = nameSchema(FOLDER_NAME_MAX);
export const TokenName = nameSchema(TOKEN_NAME_MAX);

// ---------- grid (FR-MAP-10) ----------

export const CELL_MIN = 8;
export const CELL_MAX = 512;
export const OPACITY_MIN = 0.1;
export const OPACITY_MAX = 1;

/** FR-MAP-01 grid defaults *(proposed, OQ-MAP-20)*. */
export const GRID_DEFAULTS = {
  cellSize: 70,
  offsetX: 0,
  offsetY: 0,
  visible: true,
  color: "#000000",
  opacity: 0.5,
} as const;

const twoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6;

export const HexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, { message: "Colour must look like #rrggbb" })
  .transform((s) => s.toLowerCase());

const gridShape = {
  cellSize: z
    .number()
    .min(CELL_MIN)
    .max(CELL_MAX)
    .refine(twoDecimals, { message: "At most 2 decimals" }),
  offsetX: z.number().min(0),
  offsetY: z.number().min(0),
  visible: z.boolean(),
  color: HexColor,
  opacity: z.number().min(OPACITY_MIN).max(OPACITY_MAX),
};

/** 0 ≤ offset < cellSize (FR-MAP-10). */
function offsetsBelowCell(
  g: { cellSize: number; offsetX: number; offsetY: number },
  c: z.RefinementCtx,
) {
  for (const k of ["offsetX", "offsetY"] as const) {
    if (g[k] >= g.cellSize) {
      c.addIssue({ code: "custom", path: [k], message: "Offset must be less than the cell size" });
    }
  }
}

export const GridFields = z.strictObject(gridShape).superRefine(offsetsBelowCell);
export type GridFields = z.output<typeof GridFields>;

// ---------- tokens: sizes, positions, caps (FR-MAP-14) ----------

export const TOKEN_SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"] as const;
export const TokenSize = z.enum(TOKEN_SIZES);
export type TokenSize = z.infer<typeof TokenSize>;

/** Cells per side; `col`/`row` stay well inside JS integers and any sane map. */
export const CELL_INDEX_MAX = 100_000;
export const CellIndex = z.number().int().min(-CELL_INDEX_MAX).max(CELL_INDEX_MAX);

/**
 * FR-MAP-65 (sprint 5): a token's combat trail this turn, cells oldest first (the start cell,
 * then each move's end cell); beyond 20 segments the oldest cell drops. Cells only: its colour
 * is derived at draw time (seams S10).
 */
export const TRAIL_CELLS_MAX = 21;
export const TrailCell = z.tuple([CellIndex, CellIndex]);
export type TrailCell = z.infer<typeof TrailCell>;
export const TokenTrail = z.strictObject({
  cells: z.array(TrailCell).min(2).max(TRAIL_CELLS_MAX),
});
export type TokenTrail = z.infer<typeof TokenTrail>;

/** FR-MAP-14 *(proposed, OQ-MAP-20)*. */
export const TOKENS_PER_SCENE_MAX = 200;
export const TOKENS_PER_CAMPAIGN_MAX = 1000;

const Id = z.string().min(1).max(64);

// ---------- wire records (MAP §9, protocol §12) ----------

const gridRecord = {
  gridCellSize: z.number(),
  gridOffsetX: z.number(),
  gridOffsetY: z.number(),
  gridVisible: z.boolean(),
  gridColor: z.string(),
  gridOpacity: z.number(),
};

// ---------- map variants and player switches (MVAR §6, §8) ----------

/** FR-MVAR-01 (OQ-MVAR-02): at most 8 variants per scene; names 1–24, unique per scene. */
export const MAP_VARIANTS_MAX = 8;
export const MAP_VARIANT_NAME_MAX = 24;
export const MapVariantName = nameSchema(MAP_VARIANT_NAME_MAX);

/** One map variant as stored (`scene.map_variants` JSON leaf) and on the DM scene record. */
export const MapVariant = z.object({ id: z.string(), name: z.string(), assetId: z.string() });
export type MapVariant = z.infer<typeof MapVariant>;

/** FR-MVAR-20: the four player switches, keyed as `map.setPlayerSwitches` names them. */
export const PLAYER_SWITCHES = ["fog", "tokens", "props", "structure"] as const;
export type PlayerSwitch = (typeof PLAYER_SWITCHES)[number];

/** `scene` (scope scene, `sceneOf = id`), DM full view. */
export const SceneRecord = z.object({
  id: z.string(),
  campaignId: z.string(),
  folderId: z.string().nullable(),
  position: z.number().int(),
  seq: z.number().int(),
  name: z.string(),
  mapAssetId: z.string(),
  mapWidth: z.number().int(),
  mapHeight: z.number().int(),
  ...gridRecord,
  mapLocked: z.boolean(),
  active: z.boolean(),
  /** FR-MVAR-01, -06: DM only (never on `PlayerSceneRecord`). */
  mapVariants: z.array(MapVariant),
  /** FR-MVAR-02: one of `mapVariants`, or null (no variants). DM only. */
  shownVariantId: z.string().nullable(),
  /** FR-MVAR-20: player switches, on = today's behaviour. DM only. */
  playersFog: z.boolean(),
  playersTokens: z.boolean(),
  playersProps: z.boolean(),
  playersStructure: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SceneRecord = z.infer<typeof SceneRecord>;

/** What a player receives of the active scene: no name, folder, order, lock or `seq` (OQ-MAP-17). */
export const PlayerSceneRecord = z.object({
  id: z.string(),
  mapAssetId: z.string(),
  mapWidth: z.number().int(),
  mapHeight: z.number().int(),
  ...gridRecord,
  active: z.boolean(),
});
export type PlayerSceneRecord = z.infer<typeof PlayerSceneRecord>;

/** Fields both clients render a scene from. */
export type SceneView = PlayerSceneRecord & Partial<SceneRecord>;

/** `scene-folder` (campaign scope), DM only. */
export const SceneFolderRecord = z.object({
  id: z.string(),
  campaignId: z.string(),
  parentId: z.string().nullable(),
  position: z.number().int(),
  seq: z.number().int(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SceneFolderRecord = z.infer<typeof SceneFolderRecord>;

const tokenFields = {
  id: z.string(),
  campaignId: z.string(),
  sceneId: z.string(),
  seq: z.number().int(),
  name: z.string(),
  imageAssetId: z.string().nullable(),
  /** FR-ANIM-06: derived, the image asset is a video (animated token); on the wire only when true. */
  imageAnimated: z.literal(true).optional(),
  /**
   * FR-FORM-06 (ADR-0081): display copy of the character's shown form image; on the wire only
   * when set. Drawn art = `tokenImageOf` (this, else `imageAssetId`).
   */
  formImageAssetId: z.string().optional(),
  size: TokenSize,
  col: z.number().int(),
  row: z.number().int(),
  ownerPlayerId: z.string().nullable(),
  hidden: z.boolean(),
  /** Token-owned (FR-MAP-35). */
  shape: TokenShape,
  /**
   * Display copy of the monster's `statBlock.type` at placement, token-owned afterwards; null =
   * not known yet (FR-ENT-27, ADR-0050). Players get it on tokens they receive (FR-ENT-30).
   */
  creatureType: TokenCreatureType.nullable(),
  /** Display copy: `definitionId` on character tokens, else null; players get it (FR-MAP-50). */
  characterId: z.string().nullable(),
  /** Server copy: every footprint cell fogged (FR-FOG-10); on the wire only when true. */
  fogged: z.literal(true).optional(),
  /**
   * FR-MAP-151: marked dead (the DM's token menu; combat End on a monster at 0 HP): the red X
   * outside combat too. Everyone who receives the token gets it; on the wire only when true.
   */
  dead: z.literal(true).optional(),
  /**
   * FR-MAP-65, -66 (sprint 5): this turn's combat trail, written by combat through
   * `appendTrail` / `clearTrails`; null outside combat. Players get it on player tokens only
   * (absent on every other token they receive).
   */
  trail: TokenTrail.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
};

/** Display copy of `statBlock.speed` in ft; null = unknown (FR-MAP-36). */
const TokenSpeed = z.number().int().nullable();

/**
 * `token` (scope scene, `sceneOf = sceneId`), DM full view. Server records also carry `seenBy`
 * (FR-FOG-10, ADR-0042: player ids, null = pre-v2), which no wire ever carries (the record
 * type's `dmRedact` and player `redact` strip it).
 */
export const TokenRecord = z.object({
  ...tokenFields,
  definitionId: z.string(),
  speed: TokenSpeed,
  /** FR-FOG-45 (#210): DM wire only, only when true; players never get the key. */
  invisible: z.literal(true).optional(),
  /** Server only (never on a wire). */
  seenBy: z.array(z.string()).nullable().optional(),
  /** FR-MAP-150 (#429): `size` is the DM's, not the definition's. Server only, only when true. */
  sizeOverridden: z.literal(true).optional(),
  /** FR-MVAR-26 (ADR-0082): the scene's Tokens switch is off. Server only, only when true. */
  playersOff: z.literal(true).optional(),
});
export type TokenRecord = z.infer<typeof TokenRecord>;

/**
 * What a player receives of a visible token: every field but `definitionId` (FR-MAP-26), and
 * `speed` only on tokens the player owns (FR-MAP-36). `characterId` stays (FR-MAP-50).
 */
export const PlayerTokenRecord = z.object({ ...tokenFields, speed: TokenSpeed.optional() });
export type PlayerTokenRecord = z.infer<typeof PlayerTokenRecord>;

/** FR-FORM-08: a token's drawn art: its form copy, else its own image. */
export const tokenImageOf = (t: {
  imageAssetId: string | null;
  formImageAssetId?: string | null | undefined;
}): string | null => t.formImageAssetId ?? t.imageAssetId;

/** Fields both clients render a token from. */
export type TokenView = PlayerTokenRecord & { definitionId?: string };

// ---------- WS intent payloads (protocol §13) ----------

export const ActivateSceneInput = z.strictObject({ sceneId: Id });
export const SetSceneMapInput = z.strictObject({ sceneId: Id, mapAssetId: Id });
export const SetGridInput = z
  .strictObject({ sceneId: Id, ...gridShape })
  .superRefine(offsetsBelowCell);
export type SetGridInput = z.input<typeof SetGridInput>;
export const SetLockedInput = z.strictObject({ sceneId: Id, locked: z.boolean() });

/**
 * FR-MVAR-01, -03 `map.putVariants`: whole replace, 0–8 variants, names unique per scene
 * (case-insensitive, after trimming). A variant without `id` gets one from `ctx.ids`.
 */
export const PutVariantsInput = z.strictObject({
  sceneId: Id,
  variants: z
    .array(z.strictObject({ id: Id.optional(), name: MapVariantName, assetId: Id }))
    .max(MAP_VARIANTS_MAX, { message: `A scene holds at most ${MAP_VARIANTS_MAX} map variants` })
    .superRefine((vs, c) => {
      const names = new Set<string>();
      const ids = new Set<string>();
      for (const [i, v] of vs.entries()) {
        const key = v.name.toLowerCase();
        if (names.has(key)) {
          c.addIssue({ code: "custom", path: [i, "name"], message: "Variant names must differ" });
        }
        names.add(key);
        if (v.id !== undefined) {
          if (ids.has(v.id))
            c.addIssue({ code: "custom", path: [i, "id"], message: "Duplicate id" });
          ids.add(v.id);
        }
      }
    }),
});
export type PutVariantsInput = z.input<typeof PutVariantsInput>;

/** FR-MVAR-05 `map.showVariant`. */
export const ShowVariantInput = z.strictObject({ sceneId: Id, variantId: Id });

/** FR-MVAR-21 `map.setPlayerSwitches`: at least one switch. */
export const SetPlayerSwitchesInput = z
  .strictObject({
    sceneId: Id,
    fog: z.boolean().optional(),
    tokens: z.boolean().optional(),
    props: z.boolean().optional(),
    structure: z.boolean().optional(),
  })
  .refine((v) => PLAYER_SWITCHES.some((k) => v[k] !== undefined), {
    message: "Set at least one switch",
  });
export type SetPlayerSwitchesInput = z.input<typeof SetPlayerSwitchesInput>;

/**
 * Never `size`, `speed` (#120, FR-MAP-36) or `creatureType` (FR-ENT-27). Optional fields are for
 * fixtures and the DM menu.
 * `shape` absent → the definition's `tokenShape`, else `round` (FR-MAP-35).
 */
export const PlaceTokenInput = z.strictObject({
  sceneId: Id,
  definitionId: Id,
  col: CellIndex,
  row: CellIndex,
  name: TokenName.optional(),
  imageAssetId: Id.nullable().optional(),
  ownerPlayerId: Id.nullable().optional(),
  hidden: z.boolean().optional(),
  shape: TokenShape.optional(),
});
export type PlaceTokenInput = z.input<typeof PlaceTokenInput>;

export const MoveTokenInput = z.strictObject({ tokenId: Id, col: CellIndex, row: CellIndex });
export type MoveTokenInput = z.input<typeof MoveTokenInput>;

/** FR-MAP-121: `map.teleportToken` (same fields as `map.moveToken`). */
export const TeleportTokenInput = MoveTokenInput;
export type TeleportTokenInput = MoveTokenInput;

/** FR-SCN-38: `map.checkMove` (same fields as `map.moveToken`). */
export const CheckMoveInput = MoveTokenInput;
export type CheckMoveInput = z.input<typeof CheckMoveInput>;

/** FR-FOG-53: the `guard` of fog's sight hint (the hint phase, ADR-0047). */
export const FOG_SIGHT_HINT = "fog-sight";

/** A guard's hint (FR-SCN-38): segments `[x1, y1, x2, y2]` in grid units (wall: ≤ 1 piece). */
export const SegmentsHint = z.object({
  guard: z.string().refine((g) => g !== FOG_SIGHT_HINT),
  segments: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
});
export type SegmentsHint = z.infer<typeof SegmentsHint>;

/**
 * FR-FOG-53 (sprint 4): the hint phase's sight preview = the source's polygons (flat grid-unit
 * coordinates, rounded + simplified as FR-FOG-33) with the token at the checked cell.
 */
export const FogSightHint = z.object({
  guard: z.literal(FOG_SIGHT_HINT),
  tokenId: z.string(),
  see: z.array(z.array(z.number())),
  dark: z.array(z.array(z.number())),
});
export type FogSightHint = z.infer<typeof FogSightHint>;

/** A `map.checkMove` hint, tagged by `guard` (ADR-0047). */
export const MoveHint = z.union([FogSightHint, SegmentsHint]);
export type MoveHint = z.infer<typeof MoveHint>;

/** `map.checkMove` ack: `ok` = the move would pass; `hints` per guard, then the hint phase. */
export const CheckMoveResult = z.object({
  ok: z.boolean(),
  hints: z.array(MoveHint),
});
export type CheckMoveResult = z.infer<typeof CheckMoveResult>;

export const UpdateTokenInput = z.strictObject({
  tokenId: Id,
  name: TokenName.optional(),
  imageAssetId: Id.nullable().optional(),
  ownerPlayerId: Id.nullable().optional(),
  /** FR-MAP-35; never `speed`. */
  shape: TokenShape.optional(),
  /** FR-MAP-150 (#429): this token only; the definition's own size puts it back on the definition. */
  size: TokenSize.optional(),
  /** FR-ENT-27: a type or `"initials"`; null is never sent (it only means "not known yet"). */
  creatureType: TokenCreatureType.optional(),
  /** FR-MAP-151: the token menu's Mark dead / Mark alive. */
  dead: z.boolean().optional(),
});
export type UpdateTokenInput = z.input<typeof UpdateTokenInput>;

export const SetTokenHiddenInput = z.strictObject({ tokenId: Id, hidden: z.boolean() });
export const TokenIdInput = z.strictObject({ tokenId: Id });
export const DuplicateTokenResult = z.object({ tokenId: z.string() });
export type DuplicateTokenResult = z.infer<typeof DuplicateTokenResult>;

// ---------- REST bodies (MAP §9) ----------

/** POST /api/scenes. */
export const CreateSceneBody = z.strictObject({
  name: SceneName,
  mapAssetId: Id,
  folderId: Id.nullable().optional(),
});
export type CreateSceneBody = z.input<typeof CreateSceneBody>;

/** PATCH /api/scenes/:id: rename and/or move (`folderId: null` = root). */
export const PatchSceneBody = z
  .strictObject({ name: SceneName.optional(), folderId: Id.nullable().optional() })
  .refine((b) => b.name !== undefined || b.folderId !== undefined, {
    message: "Nothing to change",
  });
export type PatchSceneBody = z.input<typeof PatchSceneBody>;

/** PATCH /api/scene-folders/:id: rename. */
export const SceneFolderBody = z.strictObject({ name: FolderName });
export type SceneFolderBody = z.input<typeof SceneFolderBody>;

/** POST /api/scene-folders: `parentId` null or absent = root (FR-MAP-02). */
export const CreateFolderBody = z.strictObject({
  name: FolderName,
  parentId: Id.nullable().optional(),
});
export type CreateFolderBody = z.input<typeof CreateFolderBody>;

/** An entry of the Scenes list (FR-MAP-116). */
export const ListEntryKind = z.enum(["scene", "overview", "folder"]);
export type ListEntryKind = z.infer<typeof ListEntryKind>;

/** POST /api/scene-list/move: into `parentId` (null = root), before `beforeId` (null = last). */
export const MoveListEntryBody = z.strictObject({
  kind: ListEntryKind,
  id: Id,
  parentId: Id.nullable(),
  beforeId: Id.nullable(),
});
export type MoveListEntryBody = z.input<typeof MoveListEntryBody>;

export const SceneResponse = z.object({ scene: SceneRecord });
export type SceneResponse = z.infer<typeof SceneResponse>;
export const SceneFolderResponse = z.object({ sceneFolder: SceneFolderRecord });
export type SceneFolderResponse = z.infer<typeof SceneFolderResponse>;

// ---------- signals (FR-MAP-23–25, protocol §15) ----------

export const COORD_MAX = 16384;
export const LASER_POINTS_MAX = 32;
/** Client send budget for laser frames (FR-MAP-24). */
export const LASER_SENDS_PER_S = 20;

const Coord = z.number().min(-COORD_MAX).max(COORD_MAX);

export const PingData = z.strictObject({ sceneId: Id, x: Coord, y: Coord });
export type PingData = z.infer<typeof PingData>;
export const PullData = PingData;
export type PullData = PingData;
export const LaserData = z.strictObject({
  sceneId: Id,
  points: z.array(z.tuple([Coord, Coord])).max(LASER_POINTS_MAX),
  end: z.boolean().optional(),
});
export type LaserData = z.infer<typeof LaserData>;

// ---------- drag preview (FR-MAP-39–41, protocol §15) ----------

/** Sender: at most one frame per 50 ms while moving (decided #172, OQ-MAP-30). */
export const DRAG_INTERVAL_MS = 50;
/** Sender: repeat the last position every 1 s while the pointer rests. */
export const DRAG_REPEAT_MS = 1000;
/** Receiver: a preview without a frame for 3 s drops. */
export const DRAG_TIMEOUT_MS = 3000;

/** `map.drag`: T's top-left in map `display` px (unsnapped), or `end: true` on drop / cancel. */
export const DragData = z.union([
  z.strictObject({ sceneId: Id, tokenId: Id, x: Coord, y: Coord }),
  z.strictObject({ sceneId: Id, tokenId: Id, end: z.literal(true) }),
]);
export type DragData = z.infer<typeof DragData>;
