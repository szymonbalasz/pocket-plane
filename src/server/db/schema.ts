// Drizzle schema. Shared file (AGENTS §9.9). Entities and rules: docs/data-model/ (section index: README.md).
// Timestamps are ISO-8601 UTC strings from ctx.clock.

import { ASSET_KINDS } from "@shared/assets-pipeline/audio";
import type { CalendarMonth } from "@shared/calendar/dates";
import type { AlertSounds, CampaignPause } from "@shared/campaign-management/table-state";
import { CONDITIONS } from "@shared/combat-extras/conditions";
import {
  type DeathCounters,
  EFFECT_ENDED_REASONS,
  EFFECT_KINDS,
} from "@shared/combat-extras/schemas";
import {
  type CardSaveTarget,
  type HitRulingTarget,
  HP_MODES,
  type HpDamagePart,
  type HpTriggerPart,
  type MoveStep,
  SIDES,
} from "@shared/combat-tracker/schemas";
import { COMPENDIUM_KINDS, HOMEBREW_ORIGINS } from "@shared/compendium/schemas";
import { DICE_MATERIALS, DICE_STYLES } from "@shared/dice-extras/looks";
import {
  REQUEST_RESULTS,
  REQUEST_STATES,
  type RequestRoll,
  type RequestTarget,
} from "@shared/dice-extras/requests";
import type { Modifier } from "@shared/effect-modifiers/schemas";
import { TRIGGER_USE_STATES } from "@shared/effect-modifiers/trigger-records";
import { TRIGGER_CHARGES } from "@shared/effect-modifiers/trigger-state";
import { TRIGGER_EVENTS, type TriggerRule } from "@shared/effect-modifiers/triggers";
import {
  type CompanionCard,
  TOKEN_CREATURE_TYPES,
  TOKEN_SHAPES,
  TURN_MODES,
} from "@shared/entities/schemas";
import { DAMAGE_MULTIPLIERS, HP_SAVE_STEPS } from "@shared/events/combat-tracker";
import { ROLL_CATEGORIES, ROLL_MODES } from "@shared/events/dice-roll-log";
import { ENDPOINT_KINDS, LOOT_ENTRY_KINDS } from "@shared/events/party-loot";
import type { ExploredShape } from "@shared/fog-of-war/schemas";
import {
  type DoorSeen,
  FOG_EDIT_KINDS,
  FOG_FILLS,
  type FogBaseState,
} from "@shared/fog-of-war/schemas";
import type { DarknessRow, FogLayerShape } from "@shared/fog-of-war/shapes";
import { NOTE_CATEGORIES } from "@shared/linked-notes/schemas";
import { MAP_NOTE_ICONS } from "@shared/map-notes/schemas";
import type { ItemKind, ItemStyle, MiniatureShape } from "@shared/overview-scenes/schemas";
import type { SharedWith } from "@shared/party-board/schemas";
import type { ReminderRoll } from "@shared/reminders/schemas";
import {
  DIAGONAL_RULES,
  type Door,
  TEMPLATE_LOOKS,
  TEMPLATE_SHAPES,
  type Wall,
} from "@shared/scene-tools/schemas";
import type { MapVariant, TokenTrail } from "@shared/scenes-map/schemas";
import type { FxRecord } from "@shared/spell-fx/fx";
import type { Defence } from "@shared/strongholds/defences";
import type { IncomeBonus } from "@shared/strongholds/details";
import type { PlanCost, ReportLine } from "@shared/strongholds/reports";
import type { Facility, Staff } from "@shared/strongholds/schemas";
import type { TokenForm } from "@shared/token-forms/schemas";
import { MIRROR_MODES } from "@shared/token-mirrors/schemas";
import type { RequestApplied, RequestOutcome } from "@shared/traps/outcome";
import type { Trap } from "@shared/traps/trap";
import type { WalkKind, WalkPoint, WalkState } from "@shared/walks/schemas";
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const campaign = sqliteTable(
  "campaign",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-CAMP-24, -30: the DM colour, a lowercase `#rrggbb`. The `'amber'` default only made the
     * push-time add safe; every insert writes a hex and the boot migration converts old keys.
     */
    dmColor: text("dm_color").notNull().default("amber"),
    /**
     * FR-CAMP-38 (ADR-0058, sprint 7): enabled feature keys (registered, FR-CAMP-41), JSON leaf;
     * `[]` = every optional feature off (the default for old and new campaigns).
     */
    features: text("features", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** FR-CAMP-46 (sprint 8): the pause card, JSON leaf; null = running. */
    pause: text("pause", { mode: "json" }).$type<CampaignPause>(),
    /** FR-CAMP-48 (sprint 8): alert-sound picks, JSON leaf; `{}` = every alert at its default. */
    alertSounds: text("alert_sounds", { mode: "json" }).$type<AlertSounds>().notNull().default({}),
    /**
     * FR-CAMP-52: the DM's reference folder, an absolute path on the server's machine; null = none.
     * DM REST only: never on the `campaign` record (players get it in full) nor in an event payload.
     */
    referenceDir: text("reference_dir"),
    /**
     * FR-SESS-19: when this campaign's sessions were made from its recap notes and play days; null =
     * not yet. Server only: never on the `campaign` record (players get it in full).
     */
    sessionsMadeAt: text("sessions_made_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    // FR-CAMP-06: unique case-insensitive (ASCII in SQLite; commands also compare Unicode-folded).
    uniqueIndex("campaign_name_ci").on(sql`lower(${t.name})`),
    // FR-CAMP-08: at most one active campaign.
    uniqueIndex("campaign_one_active").on(t.active).where(sql`active = 1`),
  ],
);

export const player = sqliteTable(
  "player",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    name: text("name").notNull(),
    /** Never in a sync record, event or log entry (FR-CAMP-13). */
    linkToken: text("link_token").notNull(),
    /**
     * FR-CAMP-23, -30: a lowercase `#rrggbb`. Nullable only so drizzle push can add it to a
     * populated table; the boot migration fills it before any snapshot (the wire record is
     * non-null). Not unique: defaults may repeat once no palette colour is far enough (FR-CAMP-32).
     */
    color: text("color"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("player_campaign_name_ci").on(t.campaignId, sql`lower(${t.name})`),
    uniqueIndex("player_link_token").on(t.linkToken),
  ],
);

/** Append-only. `seq` = insertion order, the time-order tiebreak (ADR-0022, CON-04). */
export const eventLog = sqliteTable(
  "event_log",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    id: text("id").notNull(),
    /** Null for global events (imported definitions, ADR-0018). */
    campaignId: text("campaign_id").references((): AnySQLiteColumn => campaign.id),
    type: text("type").notNull(),
    at: text("at").notNull(),
    /** JSON leaf: the domain event payload, zod-validated on write. */
    payload: text("payload", { mode: "json" }).notNull(),
    actorRole: text("actor_role", { enum: ["dm", "player", "system"] }).notNull(),
    actorPlayerId: text("actor_player_id").references((): AnySQLiteColumn => player.id),
    intentId: text("intent_id"),
  },
  (t) => [uniqueIndex("event_log_id").on(t.id), index("event_log_campaign").on(t.campaignId)],
);

/**
 * Facts about this DB file, not campaign data (#163). `db-id` = random UUID created on first
 * read; the asset dir carries it as a marker so a sweep never runs against another DB's files.
 */
export const dbMeta = sqliteTable("db_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * When this server first ran each product update (FR-UPD-06): one table for the whole server, not
 * per campaign. `update_id` = the file's name without `.json`; the files are the source, so an id
 * with no file stays and is ignored.
 */
export const productUpdateRun = sqliteTable("product_update_run", {
  updateId: text("update_id").primaryKey(),
  firstRunAt: text("first_run_at").notNull(),
});

/** Test mode only (FR-SYNC-27). */
export const syncProbe = sqliteTable(
  "sync_probe",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    text: text("text").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull(),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
  },
  (t) => [index("sync_probe_campaign").on(t.campaignId)],
);

/**
 * Asset (assets-pipeline, data model §10). `id` = 128-bit capability from ctx.tokens (CON-19).
 * `seq` = insertion order, assigned by the DB at insert (CON-20: `assetSeqNext`). `hash` is
 * server-only. Files live on disk under PP_ASSET_DIR/<hash>/ (FR-ASSET-04).
 */
export const asset = sqliteTable(
  "asset",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    hash: text("hash").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    displayWidth: integer("display_width").notNull(),
    displayHeight: integer("display_height").notNull(),
    createdAt: text("created_at").notNull(),
    /**
     * FR-ASSET-24 (S5): false = an **attachment** (upload / paste through the attach control):
     * outside the library and every snapshot (the `asset` provider reads listed rows only).
     * Server-only, not on the wire. Existing rows: true.
     */
    listed: integer("listed", { mode: "boolean" }).notNull().default(true),
    /**
     * FR-ASSET-39 (S6): 0–8 tags (JSON leaf), fold-unique. Null only on rows written before
     * IM-1 (the push adds the column as null); backfilled once at start (FR-ASSET-49). Every
     * ingest since writes an array (`[]` when none sent, FR-ASSET-41). DM only (FR-ASSET-50).
     */
    tags: text("tags", { mode: "json" }).$type<string[]>(),
    /**
     * FR-ASSET-54 (sprint 8): `audio` rows are alert sounds: never in `asset` (lazy DM-only type
     * `audio-asset`), image sizes 0, `listed` true, tags `[]`. Existing rows: `image`.
     */
    kind: text("kind", { enum: ASSET_KINDS }).notNull().default("image"),
    /** FR-ASSET-54: audio length (probe, ≤ 5,000 ms); null for images. */
    durationMs: integer("duration_ms"),
  },
  (t) => [
    // FR-ASSET-03: dedupe per campaign.
    uniqueIndex("asset_campaign_hash").on(t.campaignId, t.hash),
    uniqueIndex("asset_seq").on(t.seq),
    index("asset_campaign").on(t.campaignId),
  ],
);

/** CON-20: `seq` value for an asset insert, computed by the DB inside the insert's transaction. */
export const assetSeqNext = sql<number>`(select coalesce(max(${asset.seq}), 0) + 1 from ${asset})`;

/**
 * Entity (entities, data model §11): one table for imported, custom and character definitions
 * (ADR-0009 storage A). `campaignId` null iff imported (ADR-0018); provenance inline (CON-18).
 * `statBlock` is a JSON leaf, validated per kind by `@shared/entities` on write and read.
 */
export const entity = sqliteTable(
  "entity",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["character", "monster"] }).notNull(),
    campaignId: text("campaign_id").references((): AnySQLiteColumn => campaign.id),
    name: text("name").notNull(),
    portraitAssetId: text("portrait_asset_id").references((): AnySQLiteColumn => asset.id),
    statBlock: text("stat_block", { mode: "json" }).notNull(),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    hpCurrent: integer("hp_current"),
    /** Character play state (combat-extras, FR-CBTX-14/19), like `hpCurrent`; monsters keep 0. */
    tempHp: integer("temp_hp").notNull().default(0),
    deathSuccesses: integer("death_successes").notNull().default(0),
    deathFailures: integer("death_failures").notNull().default(0),
    /** Default shape for new tokens; null = round (FR-ENT-22). Values checked by zod. */
    tokenShape: text("token_shape", { enum: TOKEN_SHAPES }),
    /** Plain id, no FK (informational). */
    derivedFromId: text("derived_from_id"),
    /**
     * FR-ENT-31 (sprint 6, #252): a pet's owner PC (a character of the campaign, checked by the
     * commands); null = not a pet. Plain id, no FK: characters are never deleted (FR-ENT-14), and
     * a column added to an existing table can't carry one (drizzle-kit's push would rebuild it).
     */
    companionOf: text("companion_of"),
    /** FR-ENT-31: a pet's default turn mode (copied to its combatant at join); null = not a pet. */
    turnMode: text("turn_mode", { enum: TURN_MODES }),
    /**
     * FR-ENT-37 (ADR-0056): server-written, DM-only: the pet has an active companion combatant or
     * an unhidden token on the active scene; other players receive the pet only while true.
     */
    petPresent: integer("pet_present", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-FORM-01 (ADR-0081): JSON leaf `{id, name, imageAssetId}[]` 0–6, characters only (other
     * kinds `[]`). Each image an asset reference (`assets.require`, no FK).
     */
    tokenForms: text("token_forms", { mode: "json" }).$type<TokenForm[]>().notNull().default([]),
    /** FR-FORM-03: the hand-picked form (soft id into `tokenForms`); null = Base. No FK. */
    formId: text("form_id"),
    /**
     * FR-ENT-45: DM-only tags, JSON leaf of 0–8 strings (rules `@shared/entities/tags`), custom
     * creatures only (characters and imported rows `[]`: their tag is implicit). No index.
     */
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    source: text("source"),
    sourceKey: text("source_key"),
    licence: text("licence"),
    attribution: text("attribution"),
    importedAt: text("imported_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    // FR-ENT-08: unique ci per (campaign, kind); imported names don't count.
    uniqueIndex("entity_campaign_kind_name_ci")
      .on(t.campaignId, t.kind, sql`lower(${t.name})`)
      .where(sql`campaign_id is not null`),
    // FR-ENT-05, FR-FIX-20: provenance unique globally (nulls for customs).
    uniqueIndex("entity_source_key").on(t.source, t.sourceKey),
    index("entity_campaign").on(t.campaignId),
    // No `companion_of` index (≤ 60 pets per campaign, read through `entity_campaign`): a new
    // index on `entity` makes drizzle-kit's push re-create its expression index broken.
  ],
);

/**
 * Creature sheet (character-sheet-full, `creature-sheet`, data model §20): the sheet data that is
 * not rules numbers, 1:1 with a campaign entity (character or custom monster; never imported).
 * A missing row = defaults (ready, unlocked, empty). JSON leaves validated by CHARX's zod on
 * write and read; ≤ 48 KB per row (FR-CHARX-03). `ownerPlayerId` copies the entity's, written
 * only with it (FR-CHARX-13).
 */
export const creatureSheet = sqliteTable(
  "creature_sheet",
  {
    entityId: text("entity_id")
      .primaryKey()
      .references((): AnySQLiteColumn => entity.id),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    status: text("status", { enum: ["draft", "ready"] }).notNull(),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    background: text("background").notNull().default(""),
    alignment: text("alignment").notNull().default(""),
    /** `{armor, weapons, tools, languages}` */
    proficiencyNotes: text("proficiency_notes", { mode: "json" }).notNull(),
    spells: text("spells", { mode: "json" }).notNull(),
    features: text("features", { mode: "json" }).notNull(),
    items: text("items", { mode: "json" }).notNull(),
    notes: text("notes").notNull().default(""),
    /** `{"1"…"9": int}` */
    slotsUsed: text("slots_used", { mode: "json" }).notNull(),
    /** `{d6…d12: int}` */
    hitDiceUsed: text("hit_dice_used", { mode: "json" }).notNull(),
    /** FR-CRES-02 (class-resources): pact slots used. Added column, default 0. */
    pactUsed: integer("pact_used").notNull().default(0),
    /** FR-CRES-08 (class-resources): created slots per level `{"1"…"5": int}`. Added column. */
    slotsCreated: text("slots_created", { mode: "json" }).notNull().default({}),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("creature_sheet_campaign").on(t.campaignId)],
);

// ---------------------------------------------------------------------------------------------
// Scenes (scenes-map, data model §12–§13). `seq` = insertion order, DB-assigned (CON-20).
// ---------------------------------------------------------------------------------------------

/** Scene folder: nests up to `FOLDER_DEPTH_MAX` levels (FR-MAP-02). */
export const sceneFolder = sqliteTable(
  "scene_folder",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /**
     * Null = root. A folder delete moves its contents up to this parent first. Checked by the
     * commands, no FK: push can't add one to an existing table (ALTER), and would rebuild it on
     * every boot trying.
     */
    parentId: text("parent_id"),
    /** Order among its siblings (FR-MAP-116): 0 = never arranged, by name. */
    position: integer("position").notNull().default(0),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("scene_folder_seq").on(t.seq),
    index("scene_folder_campaign").on(t.campaignId),
  ],
);

/** Scene: map + grid (FR-MAP-01, -09–11); ≤ 1 active per campaign (FR-MAP-06, OQ-MAP-18). */
export const scene = sqliteTable(
  "scene",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** Null = root. Folder delete moves its scenes up a level first (same transaction). */
    folderId: text("folder_id").references((): AnySQLiteColumn => sceneFolder.id),
    /** Order among its siblings (FR-MAP-116): 0 = never arranged, by name. */
    position: integer("position").notNull().default(0),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    mapAssetId: text("map_asset_id")
      .notNull()
      .references((): AnySQLiteColumn => asset.id),
    mapWidth: integer("map_width").notNull(),
    mapHeight: integer("map_height").notNull(),
    gridCellSize: real("grid_cell_size").notNull(),
    gridOffsetX: real("grid_offset_x").notNull(),
    gridOffsetY: real("grid_offset_y").notNull(),
    gridVisible: integer("grid_visible", { mode: "boolean" }).notNull(),
    gridColor: text("grid_color").notNull(),
    gridOpacity: real("grid_opacity").notNull(),
    mapLocked: integer("map_locked", { mode: "boolean" }).notNull().default(false),
    active: integer("active", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-MVAR-01 (map-variants): JSON leaf `{id, name, assetId}[]` 0–8; asset references, no FK.
     * DM only. While non-empty, `shown_variant_id` names one and `map_asset_id` is its asset.
     */
    mapVariants: text("map_variants", { mode: "json" }).$type<MapVariant[]>().notNull().default([]),
    /** FR-MVAR-02: soft id into `map_variants`; null = no variants. DM only. */
    shownVariantId: text("shown_variant_id"),
    /** FR-MVAR-20: player switches, default on. DM only; copies below enforce them (ADR-0082). */
    playersFog: integer("players_fog", { mode: "boolean" }).notNull().default(true),
    playersTokens: integer("players_tokens", { mode: "boolean" }).notNull().default(true),
    playersProps: integer("players_props", { mode: "boolean" }).notNull().default(true),
    playersStructure: integer("players_structure", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("scene_seq").on(t.seq),
    uniqueIndex("scene_one_active").on(t.campaignId).where(sql`active = 1`),
    index("scene_campaign").on(t.campaignId),
  ],
);

/** Overview: a second kind of scene (ADR-0075); ≤ 1 shown per campaign, ≤ 50 per campaign (OVW §8). */
export const overview = sqliteTable(
  "overview",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** Null = root. A folder delete moves its overviews up a level (same transaction). */
    folderId: text("folder_id").references((): AnySQLiteColumn => sceneFolder.id),
    /** Order among its siblings (FR-MAP-116): 0 = never arranged, by name. */
    position: integer("position").notNull().default(0),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("overview_seq").on(t.seq),
    uniqueIndex("overview_one_active").on(t.campaignId).where(sql`active = 1`),
    index("overview_campaign").on(t.campaignId),
  ],
);

/** Image, place label or miniature on an overview (OVW §8); ≤ 300 per overview, 3,000 per campaign. */
export const overviewItem = sqliteTable(
  "overview_item",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    overviewId: text("overview_id")
      .notNull()
      .references((): AnySQLiteColumn => overview.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    z: integer("z").notNull().default(0),
    /** `image` | `label` | `miniature`. */
    kind: text("kind").$type<ItemKind>().notNull(),
    x: real("x").notNull(),
    y: real("y").notNull(),
    /** Null on labels. */
    w: real("w"),
    h: real("h"),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** DM only (FR-OVW-39). */
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    /** Asset reference; required on images (FR-OVW-45: blocks the asset's delete). */
    assetId: text("asset_id").references((): AnySQLiteColumn => asset.id),
    /** Label text or miniature name. */
    text: text("text"),
    /** **JSON leaf** FR-OVW-27; a miniature's has no `dot`. */
    style: text("style", { mode: "json" }).$type<ItemStyle>(),
    /** Miniature link (FR-OVW-33). */
    characterId: text("character_id").references((): AnySQLiteColumn => entity.id),
    /** Miniature only (FR-OVW-35). */
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    /** Miniature only. */
    shape: text("shape").$type<MiniatureShape>(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("overview_item_seq").on(t.seq),
    index("overview_item_overview").on(t.overviewId),
    index("overview_item_campaign").on(t.campaignId),
    index("overview_item_asset").on(t.assetId),
  ],
);

/** Token: instance of a creature definition on a scene (FR-MAP-13–21, ADR-0024). */
export const token = sqliteTable(
  "token",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    definitionId: text("definition_id")
      .notNull()
      .references((): AnySQLiteColumn => entity.id),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    imageAssetId: text("image_asset_id").references((): AnySQLiteColumn => asset.id),
    size: text("size", {
      enum: ["tiny", "small", "medium", "large", "huge", "gargantuan"],
    }).notNull(),
    col: integer("col").notNull(),
    row: integer("row").notNull(),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** Token-owned; from the definition's `tokenShape` at place (FR-MAP-35). */
    shape: text("shape", { enum: TOKEN_SHAPES }).notNull().default("round"),
    /** Display copy of `statBlock.type` at place, token-owned after; null = not known (FR-ENT-27). */
    creatureType: text("creature_type", { enum: TOKEN_CREATURE_TYPES }),
    /** Display copy of `statBlock.speed`; players: own tokens only (FR-MAP-36). */
    speed: integer("speed"),
    /** Display copy: `definitionId` on character tokens, else null; players see it (FR-MAP-50). */
    characterId: text("character_id"),
    /**
     * Server copy (FR-FOG-10): owned = statically hidden; unowned = seen by no player (statically
     * hidden while the campaign has no players). DM wire (and the owner) only when true.
     */
    fogged: integer("fogged", { mode: "boolean" }).notNull().default(false),
    /** Server copy (FR-FOG-10, ADR-0042): player ids who see it; null = pre-v2 (backfill). Never on a wire. */
    seenBy: text("seen_by", { mode: "json" }).$type<string[]>(),
    /** FR-FOG-45 (#210): DM-only token state; DM wire only when true, never to players. */
    invisible: integer("invisible", { mode: "boolean" }).notNull().default(false),
    /** FR-MAP-150 (#429): the DM set this token's size; the definition's no longer follows. Never on a wire. */
    sizeOverridden: integer("size_overridden", { mode: "boolean" }).notNull().default(false),
    /** FR-MAP-151: the DM marked it dead (combat End marks monsters at 0 HP); the red X stays. */
    dead: integer("dead", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-MAP-65 (sprint 5): JSON leaf `{cells}` (2–21) | null: this turn's combat trail, written
     * only by scenes-map's `appendTrail` / `clearTrails` (combat calls them). Players: player
     * tokens only (FR-MAP-66).
     */
    trail: text("trail", { mode: "json" }).$type<TokenTrail | null>(),
    /**
     * FR-FORM-06 (ADR-0081): display copy of the character's shown form image; null = Base.
     * Written only by token-forms' writer and placement; drawn art = this ?? `imageAssetId`.
     * Asset reference, no FK (an added column can't carry one under push).
     */
    formImageAssetId: text("form_image_asset_id"),
    /** Server copy (FR-MVAR-26, ADR-0082): the scene's Tokens switch is off. Never on a wire. */
    playersOff: integer("players_off", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("token_seq").on(t.seq),
    index("token_scene").on(t.sceneId),
    index("token_campaign").on(t.campaignId),
    index("token_definition").on(t.definitionId),
  ],
);

/** CON-20: `seq` values for scene inserts, computed by the DB inside the insert's transaction. */
export const overviewSeqNext = sql<number>`(select coalesce(max(${overview.seq}), 0) + 1 from ${overview})`;
export const overviewItemSeqNext = sql<number>`(select coalesce(max(${overviewItem.seq}), 0) + 1 from ${overviewItem})`;
export const sceneFolderSeqNext = sql<number>`(select coalesce(max(${sceneFolder.seq}), 0) + 1 from ${sceneFolder})`;
export const sceneSeqNext = sql<number>`(select coalesce(max(${scene.seq}), 0) + 1 from ${scene})`;
export const tokenSeqNext = sql<number>`(select coalesce(max(${token.seq}), 0) + 1 from ${token})`;

// ---------------------------------------------------------------------------------------------
// Combat (data model §14–§18). Shared definitions only (fix/combat-core); the owning features
// write the rows. `seq` columns = insertion order, assigned by the DB at insert (CON-20): use the
// `*SeqNext` expressions. `n` on game-log entries is the command's own per-campaign counter.
// `encounter.sceneId` and `combatant.tokenId` → scene / token, `ON DELETE SET NULL`.
// ---------------------------------------------------------------------------------------------

const ROLE = ["dm", "player"] as const;

/** Roll (dice-roll-log, data model §15): server table, not a record type. Immutable. */
export const roll = sqliteTable(
  "roll",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    at: text("at").notNull(),
    rollerRole: text("roller_role", { enum: ROLE }).notNull(),
    rollerPlayerId: text("roller_player_id").references((): AnySQLiteColumn => player.id),
    actorKind: text("actor_kind", { enum: ["dm", "player", "entity", "token"] }).notNull(),
    /** Plain id, no FK: the name is copied (DICE §8). */
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    targetEntityId: text("target_entity_id"),
    targetTokenId: text("target_token_id"),
    targetName: text("target_name"),
    category: text("category", { enum: ROLL_CATEGORIES }).notNull(),
    label: text("label"),
    source: text("source", { enum: ["dice", "char", "cbt"] }).notNull(),
    expression: text("expression").notNull(),
    mode: text("mode", { enum: ROLL_MODES }).notNull(),
    manual: integer("manual", { mode: "boolean" }).notNull(),
    /** JSON leaf `{faces, value: int | null, kept}[]`, every die incl. dropped (#140). */
    dice: text("dice", { mode: "json" }).notNull(),
    constant: integer("constant").notNull(),
    total: integer("total").notNull(),
    natural: integer("natural"),
    /** Reserved for gems (#140); null in MVP. */
    replacesRollId: text("replaces_roll_id"),
  },
  (t) => [index("roll_campaign").on(t.campaignId)],
);

/** Game log entry (dice-roll-log, `game-log-entry`, data model §15). Window orderBy `n`. */
export const gameLogEntry = sqliteTable(
  "game_log_entry",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** Per-campaign counter, max + 1 in the transaction (FR-DICE-17). */
    n: integer("n").notNull(),
    at: text("at").notNull(),
    kind: text("kind").notNull(),
    category: text("category", { enum: ROLL_CATEGORIES }).notNull(),
    /** Stamped at creation (FR-DICE-13); the DM's hide / reveal overrides it (FR-DICE-99). */
    public: integer("public", { mode: "boolean" }).notNull(),
    undone: integer("undone", { mode: "boolean" }).notNull().default(false),
    rollerRole: text("roller_role", { enum: ROLE }).notNull(),
    rollerPlayerId: text("roller_player_id").references((): AnySQLiteColumn => player.id),
    actorName: text("actor_name").notNull(),
    /** JSON leaf per kind, player-safe. */
    payload: text("payload", { mode: "json" }).notNull(),
    /** JSON leaf, DM only (stripped for players). */
    dmPayload: text("dm_payload", { mode: "json" }),
    /** JSON leaf ID[]; no FK (gate I24). */
    rollIds: text("roll_ids", { mode: "json" }).notNull(),
    encounterId: text("encounter_id").references((): AnySQLiteColumn => encounter.id),
    /**
     * Sprint 6 (FR-CBT-114, FR-CHARX-69, ADR-0056): a non-public entry also reaches this player
     * (a companion's owner); null = DM only. Ignored on public entries. Plain id, no FK (an added
     * column can't carry one; players are never deleted).
     */
    audiencePlayerId: text("audience_player_id"),
    /** Reserved for gems (#140); null in MVP. */
    supersededBy: text("superseded_by"),
    /** FR-DICE-100: JSON leaf `{public, audiencePlayerId}`, the stamp a hide replaced; DM only. */
    hiddenFrom: text("hidden_from", { mode: "json" }),
  },
  (t) => [uniqueIndex("game_log_entry_campaign_n").on(t.campaignId, t.n)],
);

/** Public log settings (dice-roll-log, `game-log-settings`): one row per campaign, id = campaignId. */
export const gameLogSettings = sqliteTable("game_log_settings", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .unique()
    .references((): AnySQLiteColumn => campaign.id),
  attack: integer("attack", { mode: "boolean" }).notNull().default(false),
  damage: integer("damage", { mode: "boolean" }).notNull().default(false),
  savingThrow: integer("saving_throw", { mode: "boolean" }).notNull().default(false),
  abilityCheck: integer("ability_check", { mode: "boolean" }).notNull().default(false),
  skillCheck: integer("skill_check", { mode: "boolean" }).notNull().default(false),
  contested: integer("contested", { mode: "boolean" }).notNull().default(false),
  initiative: integer("initiative", { mode: "boolean" }).notNull().default(false),
  healing: integer("healing", { mode: "boolean" }).notNull().default(false),
  other: integer("other", { mode: "boolean" }).notNull().default(false),
});

/** Notification (notifications, data model §16). Window orderBy `seq`, pin pending. */
export const notification = sqliteTable(
  "notification",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    kind: text("kind").notNull(),
    audience: text("audience", { enum: ["dm", "player", "all"] }).notNull(),
    audiencePlayerId: text("audience_player_id").references((): AnySQLiteColumn => player.id),
    text: text("text").notNull(),
    /** JSON leaf, per-kind zod; ≤ the kind's `payloadMaxBytes` (default 1 KB, FR-NOTE-03). */
    payload: text("payload", { mode: "json" }).notNull(),
    actionLabel: text("action_label"),
    actionRole: text("action_role", { enum: ROLE }),
    actionPlayerId: text("action_player_id").references((): AnySQLiteColumn => player.id),
    state: text("state", { enum: ["info", "pending", "resolved", "dismissed"] }).notNull(),
    /** JSON leaf, per-kind zod; ≤ the kind's `resolutionMaxBytes` (default 256 B, FR-NOTE-03). */
    resolution: text("resolution", { mode: "json" }),
    closedAt: text("closed_at"),
    closedByRole: text("closed_by_role", { enum: ROLE }),
    closedByPlayerId: text("closed_by_player_id").references((): AnySQLiteColumn => player.id),
    /**
     * FR-NOTE-38: who caused it, from `env.actor` at `notify`; immutable; null = system / old row.
     * No FK on `by_player_id`: drizzle push adds it to an existing table only by a second-boot
     * table rebuild; the value is server-written (a player of the row's campaign).
     */
    byRole: text("by_role", { enum: ROLE }),
    byPlayerId: text("by_player_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("notification_seq").on(t.seq),
    index("notification_campaign_seq").on(t.campaignId, t.seq),
    index("notification_campaign_state").on(t.campaignId, t.state),
  ],
);

/** Encounter (combat-tracker, data model §17). Window orderBy `seq`, pin status ≠ ended. */
export const encounter = sqliteTable(
  "encounter",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    status: text("status", { enum: ["planned", "started", "ended"] }).notNull(),
    sceneId: text("scene_id").references((): AnySQLiteColumn => scene.id, {
      onDelete: "set null",
    }),
    /** JSON leaf ID[] | null (null = every character of the campaign at read time). */
    partyCharacterIds: text("party_character_ids", { mode: "json" }),
    round: integer("round").notNull().default(0),
    turnCombatantId: text("turn_combatant_id"),
    playerTurnCombatantId: text("player_turn_combatant_id"),
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
    /** Builder options (FR-CBT-62): Start creates missing monster tokens, hidden. */
    createTokens: integer("create_tokens", { mode: "boolean" }).notNull().default(true),
    addHidden: integer("add_hidden", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    /**
     * FR-CBT-183: the Encounters list folder (`encounter_folder`), null = root. Checked by the
     * commands, no FK (push can't add one to an existing table).
     */
    folderId: text("folder_id"),
    /** Order among its siblings (FR-CBT-184): 0 = never arranged. */
    position: integer("position").notNull().default(0),
    /** FR-SESS-13: the `session` the DM moved this fight to; null = by date. No FK, as `folder_id`. */
    sessionId: text("session_id"),
  },
  (t) => [
    uniqueIndex("encounter_seq").on(t.seq),
    // FR-CBT-07: at most one started encounter per campaign.
    uniqueIndex("encounter_one_started").on(t.campaignId).where(sql`status = 'started'`),
    index("encounter_campaign").on(t.campaignId),
  ],
);

/** Encounters list folder (FR-CBT-183, `encounter-folder`): DM only, nests 5 levels. */
export const encounterFolder = sqliteTable(
  "encounter_folder",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** Null = root. Checked by the commands, no FK (as `scene_folder.parent_id`). */
    parentId: text("parent_id"),
    /** Order among its siblings (FR-CBT-184): 0 = never arranged, by name. */
    position: integer("position").notNull().default(0),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("encounter_folder_seq").on(t.seq),
    index("encounter_folder_campaign").on(t.campaignId),
  ],
);

/** Encounter entry (combat-tracker, `encounter-entry`): whole replace on update. */
export const encounterEntry = sqliteTable(
  "encounter_entry",
  {
    id: text("id").primaryKey(),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    definitionId: text("definition_id")
      .notNull()
      .references((): AnySQLiteColumn => entity.id),
    quantity: integer("quantity").notNull(),
    /** FR-CBT-62: `average` = stat block `hpMax`; `rolled` = the `hpFormula` at Start. */
    hpMode: text("hp_mode", { enum: HP_MODES }).notNull().default("average"),
    /** FR-CBT-98 (#252): the builder's "Friendly" = `ally`; Start copies it onto each instance. */
    side: text("side", { enum: SIDES }).notNull().default("enemy"),
  },
  (t) => [
    uniqueIndex("encounter_entry_seq").on(t.seq),
    index("encounter_entry_encounter").on(t.encounterId),
  ],
);

/** Combatant (combat-tracker, `combatant`): created only by `cbt.start`. */
export const combatant = sqliteTable(
  "combatant",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: ["pc", "monster"] }).notNull(),
    entityId: text("entity_id")
      .notNull()
      .references((): AnySQLiteColumn => entity.id),
    tokenId: text("token_id").references((): AnySQLiteColumn => token.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    imageAssetId: text("image_asset_id").references((): AnySQLiteColumn => asset.id),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    removed: integer("removed", { mode: "boolean" }).notNull().default(false),
    initiative: integer("initiative"),
    initRollId: text("init_roll_id"),
    /**
     * Server-written ranks (FR-CBT-13), 1…n. Sprint 6 (FR-CBT-107): `0` = no rank, an
     * `in-owner-turn` companion acting inside its owner's turn; the record reads it as null.
     * (Not a nullable column: drizzle-kit's push rebuilds a table for that and empties it.)
     */
    position: integer("position").notNull(),
    playerPosition: integer("player_position"),
    /** Monsters only (PC HP lives on the character, #92). */
    hpCurrent: integer("hp_current"),
    hpMax: integer("hp_max"),
    /** Movement used this turn, 0–9,999 (FR-CBT-39); reset on Next for the new turn combatant. */
    movedFt: integer("moved_ft").notNull().default(0),
    /** Monsters only, 0–999 (FR-CBTX-14); PCs' lives on the character. Never sent to players. */
    tempHp: integer("temp_hp").notNull().default(0),
    /**
     * FR-CBT-98 (#252): the true side and the side players were last openly shown (written only
     * by non-secret changes); null = the kind's default (PC ally, monster enemy). DM only.
     */
    side: text("side", { enum: SIDES }),
    publicSide: text("public_side", { enum: SIDES }),
    /**
     * FR-CBT-105 (sprint 6, #252): a companion's owner PC and that PC's player (a copy written
     * with it); both null = not a companion. Plain ids, no FK: columns added to an existing table
     * can't carry one (drizzle-kit's push would rebuild and empty it); the commands check them.
     */
    ownerCharacterId: text("owner_character_id"),
    ownerPlayerId: text("owner_player_id"),
    /** FR-CBT-106: null iff not a companion. */
    turnMode: text("turn_mode", { enum: TURN_MODES }),
    /** FR-CBT-105: the entity is a pet (HP written back at End / Dismiss). */
    pet: integer("pet", { mode: "boolean" }).notNull().default(false),
    /** FR-CBT-116: copy of the owner combatant's `hidden`, written with it. DM only. */
    ownerHidden: integer("owner_hidden", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-CBT-110 / -120: the owner's concentration this summon is linked to. DM only. Plain id,
     * no FK: effects are never deleted (they end), and an added column can't carry one.
     */
    concentrationEffectId: text("concentration_effect_id"),
    /** FR-CBT-117: JSON leaf `companionCard(statBlock)` with stable row ids; companions only. */
    card: text("card", { mode: "json" }).$type<CompanionCard>(),
    /**
     * FR-CBT-110 / -112 / -113 (#295): made by `cbt.summon`, so its bound token is the summon's
     * and goes at Dismiss / End; a companion made with `cbt.setCompanion` keeps its token. DM only.
     */
    summoned: integer("summoned", { mode: "boolean" }).notNull().default(false),
    /**
     * FR-CBTX-66 (sprint 8): the DM's order inside a group of equal initiative, 1…k; null = none
     * (default rules). Written by `cbtx.moveCombatant`, cleared per row by FR-CBT-163 (c). DM only.
     * Nullable, no default: push-safe on old dev DBs.
     */
    tieOrder: integer("tie_order"),
    /**
     * FR-CBT-179 (#457): JSON leaf, the undoable counted moves, oldest first (≤ 20); null = none.
     * Cleared with `movedFt`'s reset and by a teleport. DM only. Nullable, no default: push-safe.
     */
    moveSteps: text("move_steps", { mode: "json" }).$type<MoveStep[]>(),
  },
  (t) => [uniqueIndex("combatant_seq").on(t.seq), index("combatant_encounter").on(t.encounterId)],
);

/** Combat log entry (combat-tracker, `hp_change` / record type `hp-change`): undo + stats unit. */
export const hpChange = sqliteTable(
  "hp_change",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id),
    seq: integer("seq").notNull(),
    at: text("at").notNull(),
    kind: text("kind", { enum: ["damage", "heal"] }).notNull(),
    source: text("source", { enum: ["card", "direct"] }).notNull(),
    cardId: text("card_id").references((): AnySQLiteColumn => notification.id),
    /** JSON leaf ID[]. */
    rollIds: text("roll_ids", { mode: "json" }).notNull(),
    attackerId: text("attacker_id").references((): AnySQLiteColumn => combatant.id),
    attackerName: text("attacker_name"),
    attackName: text("attack_name"),
    damageType: text("damage_type"),
    targetId: text("target_id")
      .notNull()
      .references((): AnySQLiteColumn => combatant.id),
    targetEntityId: text("target_entity_id")
      .notNull()
      .references((): AnySQLiteColumn => entity.id),
    targetName: text("target_name").notNull(),
    targetAc: integer("target_ac").notNull(),
    toHitRolled: integer("to_hit_rolled"),
    toHitTotal: integer("to_hit_total"),
    natural: integer("natural"),
    hitComputed: integer("hit_computed", { mode: "boolean" }),
    hit: integer("hit", { mode: "boolean" }),
    damageRolled: integer("damage_rolled"),
    damageTotal: integer("damage_total").notNull(),
    multiplier: text("multiplier", { enum: DAMAGE_MULTIPLIERS }),
    raw: integer("raw").notNull(),
    applied: integer("applied").notNull(),
    overkill: integer("overkill").notNull(),
    hpBefore: integer("hp_before").notNull(),
    hpAfter: integer("hp_after").notNull(),
    /** combat-extras (FR-CBTX-21): temp HP around this change; undo restores the difference. */
    tempBefore: integer("temp_before").notNull().default(0),
    tempAfter: integer("temp_after").notNull().default(0),
    /** JSON leaf `{successes, failures}` | null when this change left the counters unchanged. */
    deathBefore: text("death_before", { mode: "json" }).$type<DeathCounters | null>(),
    deathAfter: text("death_after", { mode: "json" }).$type<DeathCounters | null>(),
    /** JSON leaf ID[]: the concentration cards this change created (undo closes pending ones). */
    noteIds: text("note_ids", { mode: "json" }).$type<string[]>().notNull().default([]),
    /**
     * effect-modifiers (FR-MOD-38, -48): JSON leaf ≤ 4 rule-trigger parts this apply landed on
     * the target (`[]` = none); DM only, like the row.
     */
    triggerParts: text("trigger_parts", { mode: "json" })
      .$type<HpTriggerPart[]>()
      .notNull()
      .default([]),
    /**
     * combat-tracker (FR-CBT-84, sprint 4): JSON leaf ≤ 2 extra weapon damage parts
     * `{type, rolled, total, multiplier, raw}` (the base part keeps `damageType`, `damageRolled`,
     * `damageTotal`, `multiplier`; `raw` above stays the whole amount); null = none. DM only.
     */
    damageParts: text("damage_parts", { mode: "json" }).$type<HpDamagePart[] | null>(),
    /** FR-AREA-19: a save card's step, before `multiplier`; null = not a save card. */
    saveStep: text("save_step", { enum: HP_SAVE_STEPS }),
    entryId: text("entry_id")
      .notNull()
      .references((): AnySQLiteColumn => gameLogEntry.id),
    /** Undo marker (FR-CBT-25, ADR-0016); the event log stays as is (CON-34). */
    undone: integer("undone", { mode: "boolean" }).notNull().default(false),
    undoneAt: text("undone_at"),
  },
  // (encounter, seq): the snapshot window reads the newest 50 without a sort (#163).
  (t) => [
    uniqueIndex("hp_change_seq").on(t.seq),
    index("hp_change_encounter").on(t.encounterId, t.seq),
  ],
);

/**
 * Hit ruling (combat-tracker, record type `hit-ruling`, sprint 5, ADR-0053): one per damage
 * card, written by `cbt.applyHit`, never edited. DM only. The row outlives its card's
 * resolution (undo reopens into the damage step) and goes with its encounter.
 */
export const hitRuling = sqliteTable(
  "hit_ruling",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id, { onDelete: "cascade" }),
    cardId: text("card_id")
      .notNull()
      .references((): AnySQLiteColumn => notification.id),
    /** The DM's to-hit at Apply hit; `toHitSet` = it differs from the rolled total. */
    toHitTotal: integer("to_hit_total").notNull(),
    toHitSet: integer("to_hit_set", { mode: "boolean" }).notNull(),
    /** JSON leaf 1–20 × `{targetId, hit, multiplier}`, ruling order. */
    targets: text("targets", { mode: "json" }).$type<HitRulingTarget[]>().notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("hit_ruling_card").on(t.cardId),
    index("hit_ruling_encounter").on(t.encounterId),
  ],
);

/**
 * A save card's rolled saves (combat-tracker, record type `card-saves`, FR-AREA-13): one per
 * card, written by `cbt.rollSaves`. DM only. Like `hit_ruling`, the row outlives its card's
 * resolution (undo reopens the card with its saves) and goes with its encounter.
 */
export const cardSaves = sqliteTable(
  "card_saves",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id, { onDelete: "cascade" }),
    cardId: text("card_id")
      .notNull()
      .references((): AnySQLiteColumn => notification.id),
    /** JSON leaf 1–40 × `{targetId, rollId, asked, mode, total, success}`, oldest first. */
    targets: text("targets", { mode: "json" }).$type<CardSaveTarget[]>().notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("card_saves_card").on(t.cardId),
    index("card_saves_encounter").on(t.encounterId),
  ],
);

/**
 * Loot entry (party-loot, `loot-entry`): DM loot / spend (`world → party`), a coin move, or an
 * item move (`item`, party-board FR-PARTY-25: `text` = item name, `qty` set, coins 0). Window
 * orderBy `seq` (CON-20). Pot and wallets are derived sums, never stored (FR-LOOT-09).
 * *(S9)* Ends may be a stronghold's Stores (`stores` + `*_stronghold_id`, no FK: a deleted
 * stronghold's rows stay, FR-LOOT-30); copies `stores_hidden` (FR-LOOT-32) and `item_hidden`
 * (FR-LOOT-36, and a row made while its Stores was DM only, once that is shown, data model §167);
 * `created_at` strictly increasing per campaign for new rows.
 */
export const lootEntry = sqliteTable(
  "loot_entry",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: LOOT_ENTRY_KINDS }).notNull(),
    fromKind: text("from_kind", { enum: ENDPOINT_KINDS }).notNull(),
    /** Plain id, no FK (entities has no delete, FR-ENT-14). */
    fromCharacterId: text("from_character_id"),
    /** *(S9)* `stores` ends: the stronghold (plain id, FR-LOOT-30). */
    fromStrongholdId: text("from_stronghold_id"),
    toKind: text("to_kind", { enum: ENDPOINT_KINDS }).notNull(),
    toCharacterId: text("to_character_id"),
    toStrongholdId: text("to_stronghold_id"),
    text: text("text").notNull(),
    /** Columns, not JSON: summed per coin (LOOT §8). */
    cp: integer("cp").notNull(),
    sp: integer("sp").notNull(),
    ep: integer("ep").notNull(),
    gp: integer("gp").notNull(),
    pp: integer("pp").notNull(),
    /** Item rows only (1–9 999, FR-PARTY-25); null on `loot` / `move`. */
    qty: integer("qty"),
    /** *(S9)* Copy: some `stores` end belongs to a DM-only stronghold (FR-LOOT-32). */
    storesHidden: integer("stores_hidden", { mode: "boolean" }).notNull().default(false),
    /** *(S9)* Copy: adds / removes a DM-only Stores item (`world ↔ stores`, FR-LOOT-36). */
    itemHidden: integer("item_hidden", { mode: "boolean" }).notNull().default(false),
    /**
     * Players could read the row when its stronghold was made DM only, so it comes back with it
     * (data model §167). Null = they couldn't, or it was never hidden.
     */
    seenBeforeHide: integer("seen_before_hide", { mode: "boolean" }),
    /** FR-SESS-13: the `session` the DM moved this entry to; null = by date. No FK (added column). */
    sessionId: text("session_id"),
    createdAt: text("created_at").notNull(),
    editedAt: text("edited_at"),
  },
  (t) => [
    uniqueIndex("loot_entry_seq").on(t.seq),
    index("loot_entry_campaign_seq").on(t.campaignId, t.seq),
    index("loot_entry_from_stores").on(t.campaignId, t.fromStrongholdId),
    index("loot_entry_to_stores").on(t.campaignId, t.toStrongholdId),
  ],
);

/**
 * Handout (party-board, data model §28): DM-authored title + plain-text body + 0–10 image asset
 * IDs (no FK; assets have no delete). Two lazy record types read it (FR-PARTY-01): `handout`
 * (header, no body) and `handout-body`. `sharedWith` is the only visibility input (FR-PARTY-07).
 * `seq` = DB order (CON-20); ≤ 200 per campaign (command check).
 */
export const handout = sqliteTable(
  "handout",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    imageAssetIds: text("image_asset_ids", { mode: "json" }).$type<string[]>().notNull(),
    sharedWith: text("shared_with", { mode: "json" }).$type<SharedWith>().notNull(),
    /** +1 per content update (FR-PARTY-04). */
    rev: integer("rev").notNull(),
    /**
     * `handout-body.rev`: the `rev` at which the body last changed, so an update that keeps the
     * body sends no body change (FR-PARTY-04) and a fresh load still equals the store.
     */
    bodyRev: integer("body_rev").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    sharedAt: text("shared_at"),
  },
  (t) => [
    uniqueIndex("handout_seq").on(t.seq),
    index("handout_campaign_seq").on(t.campaignId, t.seq),
  ],
);

/**
 * Party item (party-board, `party-item`, data model §28): the party inventory, ≤ 60 rows per
 * campaign; merge key (name ci, notes) checked by the commands (FR-PARTY-18). *(S9)* A row with
 * `stronghold_id` is in that stronghold's Stores (≤ 60 per holder, key per holder, FR-LOOT-36);
 * copy `stores_hidden` (FR-LOOT-32) and `dm_only` (Stores rows only, OQ-HOLD-12 A).
 */
export const partyItem = sqliteTable(
  "party_item",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    qty: integer("qty").notNull(),
    notes: text("notes").notNull(),
    /** *(S9)* null = party inventory; else that stronghold's Stores (plain id). */
    strongholdId: text("stronghold_id"),
    storesHidden: integer("stores_hidden", { mode: "boolean" }).notNull().default(false),
    dmOnly: integer("dm_only", { mode: "boolean" }).notNull().default(false),
    /**
     * When its units were awarded, newest first (data model §167, FR-TLINE-22): at most 10 and never
     * more than `qty`. Null = not awarded yet (a DM-only Stores or item); on a row players see: from
     * before the column.
     */
    awardedAt: text("awarded_at", { mode: "json" }).$type<string[]>(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("party_item_seq").on(t.seq),
    index("party_item_campaign_seq").on(t.campaignId, t.seq),
    index("party_item_stores").on(t.campaignId, t.strongholdId),
  ],
);

/**
 * Handout present (party-board, `handout-present`, data model §65; S5 P0): a shared handout open
 * on one player's screen until closed (FR-PARTY-31). At most one row per player (unique
 * `(campaignId, playerId)`); a row exists only for a player who can see its handout
 * (FR-PARTY-35, kept by the commands; the cascade is the backstop for a handout delete).
 */
export const handoutPresent = sqliteTable(
  "handout_present",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    handoutId: text("handout_id")
      .notNull()
      .references((): AnySQLiteColumn => handout.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references((): AnySQLiteColumn => player.id),
    presentedAt: text("presented_at").notNull(),
  },
  (t) => [
    uniqueIndex("handout_present_campaign_player").on(t.campaignId, t.playerId),
    index("handout_present_handout").on(t.handoutId),
  ],
);

/**
 * Effect (combat-extras, `effect`, data model §21): a condition, custom effect or concentration
 * on a monster's combatant or a PC's character. Soft end (`endedAt` + reason) so Prev and undo
 * restore. Partial unique indexes: one active concentration per target, one active condition per
 * (target, key) (CBTX §8). Exactly one target is checked by zod and the commands: a CHECK
 * constraint makes drizzle-kit push rebuild every table. `sourceCombatantId`, `anchorCombatantId`, `endedTurnId` and
 * `endedByHpChangeId` are plain ids (copies at the time).
 */
export const effect = sqliteTable(
  "effect",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: EFFECT_KINDS }).notNull(),
    condition: text("condition", { enum: CONDITIONS }),
    level: integer("level"),
    label: text("label"),
    targetCombatantId: text("target_combatant_id").references((): AnySQLiteColumn => combatant.id, {
      onDelete: "set null",
    }),
    targetCharacterId: text("target_character_id").references((): AnySQLiteColumn => entity.id),
    encounterId: text("encounter_id").references((): AnySQLiteColumn => encounter.id),
    sourceCombatantId: text("source_combatant_id"),
    sourceName: text("source_name"),
    concentrationId: text("concentration_id").references((): AnySQLiteColumn => effect.id, {
      onDelete: "set null",
    }),
    durationRounds: integer("duration_rounds"),
    endsRound: integer("ends_round"),
    anchorCombatantId: text("anchor_combatant_id"),
    secret: integer("secret", { mode: "boolean" }).notNull().default(false),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    endedAt: text("ended_at"),
    endedReason: text("ended_reason", { enum: EFFECT_ENDED_REASONS }),
    endedRound: integer("ended_round"),
    endedTurnId: text("ended_turn_id"),
    endedByHpChangeId: text("ended_by_hp_change_id"),
    /** effect-modifiers (FR-MOD-03): JSON leaf Modifier[] 0–6, `custom` effects only (zod). */
    modifiers: text("modifiers", { mode: "json" }).$type<Modifier[]>().notNull().default([]),
    /** Built-in preset key or preset id it was applied from (soft, no FK; FR-MOD-09). */
    presetKey: text("preset_key"),
    /** spell-fx (FR-VFX-03, ADR-0071): JSON leaf map effect ≤ 200 B, or null (zod `FxRecord`). */
    fx: text("fx", { mode: "json" }).$type<FxRecord>(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("effect_seq").on(t.seq),
    index("effect_campaign").on(t.campaignId),
    index("effect_encounter").on(t.encounterId),
    index("effect_target_combatant").on(t.targetCombatantId),
    index("effect_target_character").on(t.targetCharacterId),
    index("effect_concentration").on(t.concentrationId),
    // FR-CBTX-09: one active concentration per target. Nulls are distinct, so one index per side.
    uniqueIndex("effect_one_concentration_combatant")
      .on(t.targetCombatantId)
      .where(sql`kind = 'concentration' and ended_at is null`),
    uniqueIndex("effect_one_concentration_character")
      .on(t.targetCharacterId)
      .where(sql`kind = 'concentration' and ended_at is null`),
    // FR-CBTX-04: one active condition per (target, key).
    uniqueIndex("effect_one_condition_combatant")
      .on(t.targetCombatantId, t.condition)
      .where(sql`kind = 'condition' and ended_at is null`),
    uniqueIndex("effect_one_condition_character")
      .on(t.targetCharacterId, t.condition)
      .where(sql`kind = 'condition' and ended_at is null`),
  ],
);

/**
 * Effect preset (effect-modifiers, `effect-preset`, data model §23): a campaign preset
 * (`characterId` null; `key` set = customises that built-in, unique per campaign) or a
 * character preset (toggle; `ownerPlayerId` copies the character's owner, FR-MOD-07).
 * `modifiers` is a JSON leaf (Modifier[] 1–6, zod). Caps (40 campaign, 6 per character) are
 * checked by the commands. `usesFeatureId` is a soft id of a sheet `features` row (tier 3).
 */
export const effectPreset = sqliteTable(
  "effect_preset",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    key: text("key"),
    characterId: text("character_id").references((): AnySQLiteColumn => entity.id, {
      onDelete: "cascade",
    }),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    name: text("name").notNull(),
    modifiers: text("modifiers", { mode: "json" }).$type<Modifier[]>().notNull(),
    durationRounds: integer("duration_rounds"),
    concentration: integer("concentration", { mode: "boolean" }).notNull().default(false),
    /** Character presets: the effect the last toggle-on made (toggle state, FR-MOD-11). */
    activeEffectId: text("active_effect_id").references((): AnySQLiteColumn => effect.id, {
      onDelete: "set null",
    }),
    usesFeatureId: text("uses_feature_id"),
    /** FR-MOD-36 (R5): the built-in key "Start from" copied (soft), else null. */
    originKey: text("origin_key"),
    /** FR-FORM-04: character presets only, a soft id into the character's `tokenForms`. */
    formId: text("form_id"),
    note: text("note").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("effect_preset_seq").on(t.seq),
    index("effect_preset_campaign").on(t.campaignId),
    index("effect_preset_character").on(t.characterId),
    // MOD §8.3: one customisation per built-in key per campaign.
    uniqueIndex("effect_preset_campaign_key").on(t.campaignId, t.key).where(sql`key is not null`),
  ],
);

/**
 * Rule trigger (effect-modifiers, `rule-trigger`, lazy record type; data model §27, ADR-0043):
 * owned by a character (`characterId`) or a monster definition (`definitionId`); exactly one is
 * set, checked by zod and the commands (a CHECK constraint makes drizzle-kit push rebuild the
 * table, as `effect`). `rule` is a JSON leaf (`TriggerRule`, MOD §8.4). Caps (6 per character,
 * 4 per definition, 40 per campaign) are command checks. `ownerPlayerId` copies the
 * character's owner (FR-MOD-47). No `createdAt` (MOD §12).
 */
export const ruleTrigger = sqliteTable(
  "rule_trigger",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    characterId: text("character_id").references((): AnySQLiteColumn => entity.id, {
      onDelete: "cascade",
    }),
    definitionId: text("definition_id").references((): AnySQLiteColumn => entity.id, {
      onDelete: "cascade",
    }),
    ownerPlayerId: text("owner_player_id").references((): AnySQLiteColumn => player.id),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    public: integer("public", { mode: "boolean" }).notNull(),
    rule: text("rule", { mode: "json" }).$type<TriggerRule>().notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("rule_trigger_seq").on(t.seq),
    index("rule_trigger_character").on(t.campaignId, t.characterId),
    index("rule_trigger_definition").on(t.campaignId, t.definitionId),
  ],
);

/**
 * Trigger use (effect-modifiers, `trigger_use`; **server-only**, never a record type, never sent;
 * FR-MOD-42, ADR-0043 D3): one offered or used part of a rule trigger in an encounter. A charge
 * is free iff no `used` row has the same (trigger, owner combatant, encounter, window). `cardId`,
 * `rollId`, `targetId`, `hpChangeId`, `featureId` are soft ids.
 */
export const triggerUse = sqliteTable(
  "trigger_use",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id),
    seq: integer("seq").notNull(),
    triggerId: text("trigger_id")
      .notNull()
      .references((): AnySQLiteColumn => ruleTrigger.id, { onDelete: "cascade" }),
    ownerCombatantId: text("owner_combatant_id")
      .notNull()
      .references((): AnySQLiteColumn => combatant.id),
    /** `t:<round>:<turnCombatantId>` | `r:<round>` | `e` | `f` (feature), ≤ 48. */
    window: text("window").notNull(),
    state: text("state", { enum: TRIGGER_USE_STATES }).notNull(),
    cardId: text("card_id"),
    rollId: text("roll_id"),
    /** Offer: index in the card's `damage.triggers`. */
    part: integer("part"),
    targetId: text("target_id"),
    hpChangeId: text("hp_change_id"),
    value: integer("value"),
    multiplier: text("multiplier"),
    forced: integer("forced", { mode: "boolean" }).notNull().default(false),
    featureId: text("feature_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("trigger_use_seq").on(t.seq),
    index("trigger_use_charge").on(
      t.triggerId,
      t.ownerCombatantId,
      t.encounterId,
      t.window,
      t.state,
    ),
    index("trigger_use_card").on(t.cardId),
    index("trigger_use_hp_change").on(t.hpChangeId),
  ],
);

/**
 * Trigger state (effect-modifiers, `trigger-state`, in the snapshot; FR-MOD-53–55, ADR-0049,
 * data model §27): a derived display copy, one row per (enabled trigger, owner combatant) while
 * the encounter is `started` (deleted at End), rewritten in the causing transaction.
 * `characterId` / `ownerPlayerId` are visibility copies (null / null for monsters); `featureId`
 * is soft. `trigger_use` stays the truth for charges.
 */
export const triggerState = sqliteTable(
  "trigger_state",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    encounterId: text("encounter_id")
      .notNull()
      .references((): AnySQLiteColumn => encounter.id),
    combatantId: text("combatant_id")
      .notNull()
      .references((): AnySQLiteColumn => combatant.id),
    triggerId: text("trigger_id")
      .notNull()
      .references((): AnySQLiteColumn => ruleTrigger.id, { onDelete: "cascade" }),
    characterId: text("character_id"),
    ownerPlayerId: text("owner_player_id"),
    name: text("name").notNull(),
    on: text("on", { enum: TRIGGER_EVENTS }).notNull(),
    armed: integer("armed", { mode: "boolean" }).notNull(),
    charge: text("charge", { enum: TRIGGER_CHARGES }).notNull(),
    featureId: text("feature_id"),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("trigger_state_owner").on(t.encounterId, t.combatantId, t.triggerId),
    index("trigger_state_campaign").on(t.campaignId),
  ],
);

/** CON-20: `seq` values for Combat inserts, computed by the DB inside the insert's transaction. */
export const notificationSeqNext = sql<number>`(select coalesce(max(${notification.seq}), 0) + 1 from ${notification})`;
export const encounterSeqNext = sql<number>`(select coalesce(max(${encounter.seq}), 0) + 1 from ${encounter})`;
export const encounterFolderSeqNext = sql<number>`(select coalesce(max(${encounterFolder.seq}), 0) + 1 from ${encounterFolder})`;
export const encounterEntrySeqNext = sql<number>`(select coalesce(max(${encounterEntry.seq}), 0) + 1 from ${encounterEntry})`;
export const combatantSeqNext = sql<number>`(select coalesce(max(${combatant.seq}), 0) + 1 from ${combatant})`;
export const hpChangeSeqNext = sql<number>`(select coalesce(max(${hpChange.seq}), 0) + 1 from ${hpChange})`;
export const effectSeqNext = sql<number>`(select coalesce(max(${effect.seq}), 0) + 1 from ${effect})`;
export const effectPresetSeqNext = sql<number>`(select coalesce(max(${effectPreset.seq}), 0) + 1 from ${effectPreset})`;
export const lootEntrySeqNext = sql<number>`(select coalesce(max(${lootEntry.seq}), 0) + 1 from ${lootEntry})`;
export const handoutSeqNext = sql<number>`(select coalesce(max(${handout.seq}), 0) + 1 from ${handout})`;
export const partyItemSeqNext = sql<number>`(select coalesce(max(${partyItem.seq}), 0) + 1 from ${partyItem})`;
export const ruleTriggerSeqNext = sql<number>`(select coalesce(max(${ruleTrigger.seq}), 0) + 1 from ${ruleTrigger})`;
export const triggerUseSeqNext = sql<number>`(select coalesce(max(${triggerUse.seq}), 0) + 1 from ${triggerUse})`;

// ---------------------------------------------------------------------------------------------
// Fog of war (FOG §8, data model §24; fix/fog-core). fog-of-war writes the rows. Both cascade
// with their scene (FR-FOG-23). `token.fogged` above is the subject copy (ADR-0039).
// ---------------------------------------------------------------------------------------------

/** Fog mask of a scene (FR-FOG-01–04): no row = every cell clear. Wire `id` = `sceneId`. */
export const sceneFog = sqliteTable(
  "scene_fog",
  {
    sceneId: text("scene_id")
      .primaryKey()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    fill: text("fill", { enum: FOG_FILLS }).notNull(),
    col0: integer("col0").notNull(),
    row0: integer("row0").notNull(),
    cols: integer("cols").notNull(),
    rows: integer("rows").notNull(),
    /** Run-length mask over the box (FR-FOG-04), ≤ 2,000 runs. */
    runs: text("runs").notNull(),
    /** FR-FOG-26 / -27: fog shapes painted over the base mask, ≤ 100 (JSON leaf). */
    shapes: text("shapes", { mode: "json" }).$type<FogLayerShape[]>().notNull().default([]),
    /** FR-FOG-28 / -44: magical darkness, ≤ 20, each with its server-only `seenBy` (JSON leaf). */
    darkness: text("darkness", { mode: "json" }).$type<DarknessRow[]>().notNull().default([]),
    /** FR-FOG-29: explored memory on / off. */
    explored: integer("explored", { mode: "boolean" }).notNull().default(false),
    /** FR-FOG-38: + 1 per write (vision cache key). Server only. */
    rev: integer("rev").notNull().default(0),
    /** FR-FOG-35: re-derive on activation (senses edit / player added elsewhere). Server only. */
    visionStale: integer("vision_stale", { mode: "boolean" }).notNull().default(false),
    /**
     * Server copy (FR-MVAR-26, ADR-0082): the scene's Fog switch is off; `vision` and
     * `fog-explored` follow it. Never on a wire.
     */
    playersOff: integer("players_off", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("scene_fog_campaign").on(t.campaignId)],
);

/** Fog undo stack (FR-FOG-07): ≤ 20 per scene, LIFO by `seq`; `prev*` = the mask before. */
export const sceneFogEdit = sqliteTable(
  "scene_fog_edit",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: FOG_EDIT_KINDS }).notNull(),
    prevFill: text("prev_fill", { enum: FOG_FILLS }).notNull(),
    prevCol0: integer("prev_col0").notNull(),
    prevRow0: integer("prev_row0").notNull(),
    prevCols: integer("prev_cols").notNull(),
    prevRows: integer("prev_rows").notNull(),
    prevRuns: text("prev_runs").notNull(),
    /** FR-FOG-07: shapes / darkness before the edit; null on pre-v2 rows. */
    prevShapes: text("prev_shapes", { mode: "json" }).$type<FogLayerShape[]>(),
    prevDarkness: text("prev_darkness", { mode: "json" }).$type<DarknessRow[]>(),
    /**
     * FR-FOG-56 (sprint 4): set when undone (the entry joins the redo list); `next*` = the state
     * the undo replaced (base mask, shapes, darkness), re-applied by `fog.redo`. Null otherwise.
     */
    undoneAt: text("undone_at"),
    nextBase: text("next_base", { mode: "json" }).$type<FogBaseState>(),
    nextShapes: text("next_shapes", { mode: "json" }).$type<FogLayerShape[]>(),
    nextDarkness: text("next_darkness", { mode: "json" }).$type<DarknessRow[]>(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("scene_fog_edit_seq").on(t.seq),
    index("scene_fog_edit_scene").on(t.sceneId, t.seq),
    index("scene_fog_edit_campaign").on(t.campaignId),
  ],
);

/** CON-20: `seq` for undo entries, computed by the DB inside the insert's transaction. */
export const sceneFogEditSeqNext = sql<number>`(select coalesce(max(${sceneFogEdit.seq}), 0) + 1 from ${sceneFogEdit})`;

/**
 * Explored memory (FR-FOG-37, ADR-0076): one row per (scene, player), one exact shape in grid
 * units, never shrinks. Wire id `sceneId:playerId`. Cascades with its scene and its player.
 */
export const fogExplored = sqliteTable(
  "fog_explored_shape",
  {
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references((): AnySQLiteColumn => player.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    shape: text("shape", { mode: "json" }).$type<ExploredShape>().notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sceneId, t.playerId] }),
    index("fog_explored_shape_campaign").on(t.campaignId),
    index("fog_explored_shape_player").on(t.playerId),
  ],
);

/**
 * The per-cell explored memory before ADR-0076 (box + runs, FR-FOG-04 codec): rows are converted
 * into `fogExplored` and deleted at start (`explored-shape-upgrade.ts`). Nothing else reads it;
 * the table goes away at the first release migration.
 */
export const legacyFogExplored = sqliteTable(
  "fog_explored",
  {
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references((): AnySQLiteColumn => player.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    col0: integer("col0").notNull(),
    row0: integer("row0").notNull(),
    cols: integer("cols").notNull(),
    rows: integer("rows").notNull(),
    runs: text("runs").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sceneId, t.playerId] }),
    index("fog_explored_campaign").on(t.campaignId),
    index("fog_explored_player").on(t.playerId),
  ],
);

/**
 * FR-FOG-49 (sprint 4, ADR party vision): the campaign's fog settings; no row = party vision off.
 * Wire record `fog-settings` `{id = campaignId, partyVision}`.
 */
export const fogSettings = sqliteTable("fog_settings", {
  campaignId: text("campaign_id")
    .primaryKey()
    .references((): AnySQLiteColumn => campaign.id),
  partyVision: integer("party_vision", { mode: "boolean" }).notNull().default(false),
  updatedAt: text("updated_at").notNull(),
});

// ---------------------------------------------------------------------------------------------
// Scene tools (SCN §8, data model §25; fix/scn-core). scene-tools writes the rows. Every scene
// table cascades with its scene. `fogged` on prop / template is fog's server copy (ADR-0039),
// written through `deriveSceneObject`; never in an intent.
// ---------------------------------------------------------------------------------------------

/** Walls and doors of a scene (FR-SCN-07): one row per scene, created on the first edit. */
export const sceneStructure = sqliteTable(
  "scene_structure",
  {
    sceneId: text("scene_id")
      .primaryKey()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** +1 per edit (concurrent DM tabs, SCN §11). */
    rev: integer("rev").notNull(),
    /** Next segment `n`; unique per scene. */
    nextN: integer("next_n").notNull(),
    /** JSON leaf `[n, x1, y1, x2, y2][]`. */
    walls: text("walls", { mode: "json" }).$type<Wall[]>().notNull(),
    /** JSON leaf `[n, x1, y1, x2, y2, state, f][]`. */
    doors: text("doors", { mode: "json" }).$type<Door[]>().notNull(),
    /** FR-SCN-36 (sprint 3): `{<n>: playerId[]}`, FOG-written; null = pre-v2. Never on a wire. */
    doorSeen: text("door_seen", { mode: "json" }).$type<DoorSeen>(),
    /** Server copy (FR-MVAR-26, ADR-0082): the scene's Structure switch is off. Never on a wire. */
    doorsOff: integer("doors_off", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("scene_structure_campaign").on(t.campaignId)],
);

/** DM-placed image on the objects layer (FR-SCN-16–19); ≤ 200 per scene, 2,000 per campaign. */
export const prop = sqliteTable(
  "prop",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    /** Asset reference (FR-ASSET-15). */
    assetId: text("asset_id")
      .notNull()
      .references((): AnySQLiteColumn => asset.id),
    col: integer("col").notNull(),
    row: integer("row").notNull(),
    w: integer("w").notNull(),
    h: integer("h").notNull(),
    rotation: integer("rotation").notNull().default(0),
    z: integer("z").notNull().default(0),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    /** Server copy: seen by no player (FR-FOG-10, FR-SCN-35); wire only when true. */
    fogged: integer("fogged", { mode: "boolean" }).notNull().default(false),
    /** Server copy (FR-FOG-10): player ids who see it; null = pre-v2. Never on a wire. */
    seenBy: text("seen_by", { mode: "json" }).$type<string[]>(),
    /** Server copy (FR-MVAR-26, ADR-0082): the scene's Props switch is off. Never on a wire. */
    playersOff: integer("players_off", { mode: "boolean" }).notNull().default(false),
    /** FR-PROPX-10 / -12: Me off (not drawn on the DM canvas). DM only, never to players. */
    dmHidden: integer("dm_hidden", { mode: "boolean" }).notNull().default(false),
    /** FR-PROPX-30 (ADR-0083): drawn above tokens. */
    overhead: integer("overhead", { mode: "boolean" }).notNull().default(false),
    /** FR-PROPX-02: covers the map rectangle; footprint follows the map (FR-PROPX-04). */
    coversMap: integer("covers_map", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("prop_seq").on(t.seq),
    index("prop_scene").on(t.sceneId),
    index("prop_campaign").on(t.campaignId),
  ],
);

/**
 * Token mirror (MIR §8, ADR-0077): a display-only copy of a token at another place on its map.
 * ≤ 200 per scene, ≤ 2,000 per campaign. Goes with its token and its scene.
 */
export const tokenMirror = sqliteTable(
  "token_mirror",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    tokenId: text("token_id")
      .notNull()
      .references((): AnySQLiteColumn => token.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    col: integer("col").notNull(),
    row: integer("row").notNull(),
    mode: text("mode", { enum: MIRROR_MODES }).notNull(),
    /** Copies of the source token (FR-MIR-08). */
    name: text("name").notNull(),
    imageAssetId: text("image_asset_id"),
    creatureType: text("creature_type", { enum: TOKEN_CREATURE_TYPES }),
    size: text("size", {
      enum: ["tiny", "small", "medium", "large", "huge", "gargantuan"],
    }).notNull(),
    shape: text("shape", { enum: TOKEN_SHAPES }).notNull(),
    /** FR-MIR-09: source hidden or Invisible, or off the map. */
    suppressed: integer("suppressed", { mode: "boolean" }).notNull().default(false),
    fogged: integer("fogged", { mode: "boolean" }).notNull().default(false),
    /** Server copy (FR-FOG-10): player ids who see it; null = none yet. Never on a wire. */
    seenBy: text("seen_by", { mode: "json" }).$type<string[]>(),
    /** Server copy (FR-MVAR-26, ADR-0082): the scene's Tokens switch is off. Never on a wire. */
    playersOff: integer("players_off", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("token_mirror_seq").on(t.seq),
    index("token_mirror_scene").on(t.sceneId),
    index("token_mirror_token").on(t.tokenId),
    index("token_mirror_campaign").on(t.campaignId),
  ],
);

/**
 * A walk in progress (WALK §8): members of one overview or battle scene on their way along a path.
 * Gone when it ends. `scene_id` names either kind, so no FK: the walk ends with its scene.
 */
export const walk = sqliteTable(
  "walk",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id").notNull(),
    kind: text("kind").$type<WalkKind>().notNull(),
    memberIds: text("member_ids", { mode: "json" }).$type<string[]>().notNull(),
    at: text("at", { mode: "json" }).$type<WalkPoint>().notNull(),
    path: text("path", { mode: "json" }).$type<WalkPoint[]>().notNull(),
    speed: real("speed").notNull(),
    side: real("side").notNull(),
    state: text("state").$type<WalkState>().notNull(),
  },
  (t) => [index("walk_campaign").on(t.campaignId)],
);

/** Kept AoE template (FR-SCN-20–27); ≤ 20 per scene. Ephemeral ones are signals only. */
export const aoeTemplate = sqliteTable(
  "aoe_template",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id")
      .notNull()
      .references((): AnySQLiteColumn => scene.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    shape: text("shape", { enum: TEMPLATE_SHAPES }).notNull(),
    /** Origin point, ≤ 2 decimals (sprint 4, FR-SCN-20); old integer rows stay valid. */
    x: real("x").notNull(),
    y: real("y").notNull(),
    size: integer("size").notNull(),
    /** Line only, else null. */
    width: integer("width"),
    /** 0 ≤ angle < 360, ≤ 1 decimal (sprint 4, FR-SCN-20). */
    angle: real("angle").notNull(),
    /** DM #377: a snapped sphere / cylinder's origin block (1–4 cells per side); null = exact rule. */
    footprint: integer("footprint"),
    label: text("label").notNull().default(""),
    /** FR-SCN-64 (#466): template look; null = none. Added columns (ADR-0076: add, never rename). */
    look: text("look", { enum: TEMPLATE_LOOKS }),
    /** FR-SCN-64: `#rrggbb`; null = the look's own colour. */
    tint: text("tint"),
    /** FR-SCN-64: 0–50 (%); null = the default (22, or 10 with a look). */
    cellOpacity: integer("cell_opacity"),
    /** Null = DM-placed (fog subject); else the placing player (FR-SCN-25, -27). */
    placedByPlayerId: text("placed_by_player_id").references((): AnySQLiteColumn => player.id),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    fogged: integer("fogged", { mode: "boolean" }).notNull().default(false),
    /** Server copy (FR-FOG-10): player ids who see it; null = pre-v2. Never on a wire. */
    seenBy: text("seen_by", { mode: "json" }).$type<string[]>(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("aoe_template_seq").on(t.seq),
    index("aoe_template_scene").on(t.sceneId),
    index("aoe_template_campaign").on(t.campaignId),
  ],
);

/** Campaign map settings (FR-SCN-29): no row = `5-10-5`. */
export const mapSettings = sqliteTable("map_settings", {
  campaignId: text("campaign_id")
    .primaryKey()
    .references((): AnySQLiteColumn => campaign.id),
  diagonalRule: text("diagonal_rule", { enum: DIAGONAL_RULES }).notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Compendium source (compendium §8, FR-CMP-04; global, ADR-0046): one row per imported source.
 * Attribution is stored once here; entries carry the source key. `counts` = the last import's
 * entries per kind.
 */
export const compendiumSource = sqliteTable("compendium_source", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  licence: text("licence").notNull(),
  attribution: text("attribution").notNull(),
  url: text("url"),
  /** SHA-256 of the bundled files + `ADAPTER_VERSION` (fixtures may use a label, e.g. `mini`). */
  version: text("version").notNull(),
  importedAt: text("imported_at").notNull(),
  counts: text("counts", { mode: "json" }).$type<Record<string, number>>().notNull(),
});

/**
 * Compendium entry (compendium §8, FR-CMP-01–03): imported (global: `campaign_id` null, source +
 * source key set, read-only) or homebrew (campaign, no source, never `monster`). `facets` /
 * `body` are JSON leaves validated by `@shared/compendium` per kind; not a record type (no WS).
 */
export const compendiumEntry = sqliteTable(
  "compendium_entry",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").references((): AnySQLiteColumn => campaign.id),
    kind: text("kind", { enum: COMPENDIUM_KINDS }).notNull(),
    source: text("source").references((): AnySQLiteColumn => compendiumSource.key),
    sourceKey: text("source_key"),
    name: text("name").notNull(),
    /** Lower-case NFC name: homebrew uniqueness (FR-CMP-02) and search ranking. */
    nameKey: text("name_key").notNull(),
    line: text("line").notNull(),
    facets: text("facets", { mode: "json" }).notNull(),
    body: text("body", { mode: "json" }).notNull(),
    /** Lower-case plain text for search's text match (FR-CMP-10). */
    searchText: text("search_text").notNull(),
    /** Upsert change detection (FR-CMP-07). */
    dataHash: text("data_hash").notNull(),
    /** Monster entries: the imported creature definition (FR-CMP-03). */
    definitionId: text("definition_id").references((): AnySQLiteColumn => entity.id),
    shared: integer("shared", { mode: "boolean" }).notNull().default(false),
    /** Plain id, no FK (informational). */
    derivedFromId: text("derived_from_id"),
    /** FR-CMP-45 (S5): 0–4 asset IDs, slot order, first = main; homebrew only (imported `[]`). */
    imageAssetIds: text("image_asset_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    /** FR-CMPX-13: `<source>:<sourceKey>` refs this imported entry replaces; no FK. */
    replaces: text("replaces", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** FR-CMPX-23: imported monsters' folder-relative token file; never sent. */
    artPath: text("art_path"),
    /** FR-CMP-86: homebrew only, a pack's import script (`HomebrewOrigin`); null = the DM's own. */
    origin: text("origin", { enum: HOMEBREW_ORIGINS }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    importedAt: text("imported_at"),
  },
  (t) => [
    // FR-CMP-02: imported provenance unique (nulls for homebrew).
    uniqueIndex("compendium_entry_source_key").on(t.source, t.sourceKey),
    // FR-CMP-02: homebrew names unique ci per (campaign, kind); imported names don't count.
    uniqueIndex("compendium_entry_campaign_kind_name")
      .on(t.campaignId, t.kind, t.nameKey)
      .where(sql`campaign_id is not null`),
    index("compendium_entry_kind_name").on(t.kind, t.nameKey),
    index("compendium_entry_campaign").on(t.campaignId),
  ],
);

/**
 * Entry present (compendium, `entry-present`, FR-CMP-78; DM #458): a compendium entry open on one
 * player's screen until closed, like `handout_present`. At most one row per player (unique
 * `(campaignId, playerId)`); a row exists only while its player may read the entry (FR-CMP-82,
 * kept by the commands; the cascade is the backstop for a homebrew delete).
 */
export const entryPresent = sqliteTable(
  "entry_present",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    entryId: text("entry_id")
      .notNull()
      .references((): AnySQLiteColumn => compendiumEntry.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references((): AnySQLiteColumn => player.id),
    presentedAt: text("presented_at").notNull(),
  },
  (t) => [
    uniqueIndex("entry_present_campaign_player").on(t.campaignId, t.playerId),
    index("entry_present_entry").on(t.entryId),
  ],
);

/**
 * Imported art (compendium-expansion §8, FR-CMPX-24; per campaign, server-only, not a record
 * type): the asset holding a monster's token file in this campaign. A deleted asset takes its
 * row with it, so the next placement ingests again.
 */
export const importedArt = sqliteTable(
  "imported_art",
  {
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    source: text("source").notNull(),
    sourceKey: text("source_key").notNull(),
    assetId: text("asset_id")
      .notNull()
      .references((): AnySQLiteColumn => asset.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.source, t.sourceKey] })],
);

/**
 * Dice look (dice-extras, `dice-look`, data model §36; FR-DICEX-24–26): one per owner (the DM,
 * each player) per campaign. `ownerKey` = `"dm"` or the player id; no row = the derived default.
 * Player id is a plain id (no FK, as DICE §8).
 */
export const diceLook = sqliteTable(
  "dice_look",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    ownerKey: text("owner_key").notNull(),
    /** null = the DM. */
    ownerPlayerId: text("owner_player_id"),
    style: text("style", { enum: DICE_STYLES }).notNull(),
    body: text("body").notNull(),
    pips: text("pips").notNull(),
    material: text("material", { enum: DICE_MATERIALS }).notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [uniqueIndex("dice_look_campaign_owner").on(t.campaignId, t.ownerKey)],
);

/**
 * Gem counts (gems, record type `character-gems`, sprint 7): one row per character, created on the
 * first award; `id` = the character's entity id. Counts 0–99 (checked by the commands). Kept while
 * the campaign's `gems` feature is off (FR-GEM-04). No owner copy (OQ-GEM-01 A).
 */
export const characterGems = sqliteTable(
  "character_gems",
  {
    id: text("id")
      .primaryKey()
      .references((): AnySQLiteColumn => entity.id),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    inspiration: integer("inspiration").notNull().default(0),
    fortune: integer("fortune").notNull().default(0),
    combat: integer("combat").notNull().default(0),
    divine: integer("divine").notNull().default(0),
    action: integer("action").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("character_gems_campaign").on(t.campaignId)],
);

/**
 * Roll macros (dice-extras sprint 8, record type `roll-macro`, FR-DICEX-64): a saved `dice.roll`.
 * `playerId` = who uses it (null = the DM only); `creatureId` = roll as (null = "Me" / "DM"; no
 * FK: a gone creature's macros stay, under "General"); `createdBy` = the player who made it, null
 * = the DM (read-only for players). `order` 0-based per (`playerId`, `creatureId`) list. Caps
 * (24 per list, 200 per campaign) are the commands'.
 */
export const rollMacro = sqliteTable(
  "roll_macro",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    playerId: text("player_id").references((): AnySQLiteColumn => player.id),
    creatureId: text("creature_id"),
    name: text("name").notNull(),
    expression: text("expression").notNull(),
    category: text("category", { enum: ROLL_CATEGORIES }).notNull(),
    order: integer("sort_order").notNull(),
    createdBy: text("created_by").references((): AnySQLiteColumn => player.id),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("roll_macro_list").on(t.campaignId, t.playerId, t.creatureId, t.order)],
);

/**
 * DM roll requests (dice-extras sprint 8, record type `roll-request`, DM only, FR-DICEX-73,
 * ADR-0061). `roll` and `targets` (1–12) are JSON leaves validated by `@shared/dice-extras/
 * requests`; target `name` is copied at send. Window: open pinned + newest 10 closed by `seq`.
 * Prompts are `notification` rows; answers `roll` + `game-log-entry` rows (ids in `targets`).
 * *(Traps, data model §165)* `outcome` and `applied`: nullable JSON leaves added later (#483).
 */
export const rollRequest = sqliteTable(
  "roll_request",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    roll: text("roll", { mode: "json" }).$type<RequestRoll>().notNull(),
    label: text("label").notNull(),
    dc: integer("dc"),
    dcShown: integer("dc_shown", { mode: "boolean" }).notNull(),
    mode: text("mode", { enum: ROLL_MODES }).notNull(),
    results: text("results", { enum: REQUEST_RESULTS }).notNull(),
    state: text("state", { enum: REQUEST_STATES }).notNull(),
    targets: text("targets", { mode: "json" }).$type<RequestTarget[]>().notNull(),
    createdAt: text("created_at").notNull(),
    closedAt: text("closed_at"),
    /** **JSON leaf** (FR-TRAP-01): the outcome; null = none (older rows too). */
    outcome: text("outcome", { mode: "json" }).$type<RequestOutcome>(),
    /** **JSON leaf** (TRAP §8): the Apply stamp, set once by `dicex.applyOutcome`; null = not applied. */
    applied: text("applied", { mode: "json" }).$type<RequestApplied>(),
  },
  (t) => [
    uniqueIndex("roll_request_seq").on(t.seq),
    index("roll_request_campaign_state").on(t.campaignId, t.state, t.seq),
  ],
);

/**
 * Reminder (reminders, `reminder`, lazy `"all"`, REM §8): a text note with 0–4 rolls (JSON leaf)
 * for the party (`character_id` null) or one character (no FK: entities has no delete). Copies
 * `owner_player_id` (FR-REM-05) and `link_hidden` (FR-REM-06) feed the pure visibility fn.
 * `stronghold_id` / `facility_id` plain ids (deleted with their source, FR-REM-11). `created_at`
 * strictly increasing per campaign (players' order). Caps (200 / 30 per target) are the commands'.
 */
export const reminder = sqliteTable(
  "reminder",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    characterId: text("character_id"),
    text: text("text").notNull(),
    source: text("source").notNull(),
    rolls: text("rolls", { mode: "json" }).$type<ReminderRoll[]>().notNull(),
    strongholdId: text("stronghold_id"),
    facilityId: text("facility_id"),
    dmOnly: integer("dm_only", { mode: "boolean" }).notNull(),
    ownerPlayerId: text("owner_player_id"),
    linkHidden: integer("link_hidden", { mode: "boolean" }).notNull(),
    createdByPlayerId: text("created_by_player_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("reminder_seq").on(t.seq),
    index("reminder_campaign_seq").on(t.campaignId, t.seq),
    index("reminder_campaign_character").on(t.campaignId, t.characterId),
    index("reminder_stronghold").on(t.strongholdId),
  ],
);

/**
 * Stronghold (strongholds, `stronghold`, lazy `"all"`, HOLD §8): one row per stronghold, ≤ 8 per
 * campaign; facilities (≤ 24) and staff (≤ 40) are JSON leaves in the DM's order, element ids from
 * `ctx.ids`. Each row / field has its own DM-only flag (FR-HOLD-07). Name unique per campaign,
 * case-insensitive. `created_at` strictly increasing per campaign (players' order).
 */
export const stronghold = sqliteTable(
  "stronghold",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    seq: integer("seq").notNull(),
    name: text("name").notNull(),
    dmOnly: integer("dm_only", { mode: "boolean" }).notNull(),
    defenders: integer("defenders").notNull(),
    defendersDmOnly: integer("defenders_dm_only", { mode: "boolean" }).notNull(),
    notes: text("notes").notNull(),
    notesDmOnly: integer("notes_dm_only", { mode: "boolean" }).notNull(),
    facilities: text("facilities", { mode: "json" }).$type<Facility[]>().notNull(),
    staff: text("staff", { mode: "json" }).$type<Staff[]>().notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("stronghold_seq").on(t.seq),
    index("stronghold_campaign_seq").on(t.campaignId, t.seq),
    uniqueIndex("stronghold_campaign_name_ci").on(t.campaignId, sql`lower(${t.name})`),
  ],
);

/**
 * Details of a stronghold's facility or staff member (strongholds, record type `stronghold-detail`,
 * HREP §8, data model §172): id = theirs, no row = the defaults. `hidden` and `bonus_hidden` are
 * copies of the DM-only flags, rewritten by every HOLD command. New table only (#416).
 */
export const strongholdDetail = sqliteTable(
  "stronghold_detail",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    strongholdId: text("stronghold_id")
      .notNull()
      .references((): AnySQLiteColumn => stronghold.id),
    kind: text("kind", { enum: ["facility", "staff", "hold"] }).notNull(),
    description: text("description").notNull(),
    rules: text("rules").notNull(),
    requirements: text("requirements").notNull(),
    staffing: text("staffing").notNull(),
    about: text("about").notNull(),
    imageAssetId: text("image_asset_id"),
    creatureId: text("creature_id"),
    /** FR-HREP-44: how many people the staff row stands for; null = 1. Added later: nullable. */
    count: integer("head_count"),
    /** FR-HREP-49: they can fight; null = no. Added later: nullable. */
    fights: integer("fights", { mode: "boolean" }),
    /** FR-HREP-48: the stronghold's own row (`kind` hold); null = none. Added later: nullable. */
    defences: text("defences", { mode: "json" }).$type<Defence[] | null>(),
    incomeTimes: integer("income_times").notNull(),
    incomeDays: integer("income_days").notNull(),
    bonus: text("bonus", { mode: "json" }).$type<IncomeBonus | null>(),
    /** FR-HREP-10: days of building work done; null = 0 while building. Added later: nullable. */
    daysDone: integer("days_done"),
    hidden: integer("hidden", { mode: "boolean" }).notNull(),
    bonusHidden: integer("bonus_hidden", { mode: "boolean" }).notNull(),
  },
  (t) => [
    index("stronghold_detail_stronghold").on(t.strongholdId),
    index("stronghold_detail_image").on(t.imageAssetId),
    index("stronghold_detail_creature").on(t.creatureId),
  ],
);

/** HREP §8: a stronghold's report settings (DM only); no row = none. `id` = the stronghold's. */
export const strongholdPlan = sqliteTable("stronghold_plan", {
  id: text("id")
    .primaryKey()
    .references((): AnySQLiteColumn => stronghold.id),
  campaignId: text("campaign_id")
    .notNull()
    .references((): AnySQLiteColumn => campaign.id),
  stewardId: text("steward_id"),
  sharePercent: integer("share_percent").notNull(),
  rollerId: text("roller_id"),
  costs: text("costs", { mode: "json" }).$type<PlanCost[]>().notNull(),
});

/** HREP §8: a stronghold's reports. The totals are written at approval. */
export const strongholdReport = sqliteTable(
  "stronghold_report",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    strongholdId: text("stronghold_id")
      .notNull()
      .references((): AnySQLiteColumn => stronghold.id),
    number: integer("number").notNull(),
    state: text("state", { enum: ["draft", "rolling", "approved"] }).notNull(),
    days: integer("days").notNull(),
    when: text("when_text").notNull(),
    rollerId: text("roller_id"),
    sharePercent: integer("share_percent").notNull(),
    stewardId: text("steward_id"),
    /** The name at that time; "" = nobody named. */
    steward: text("steward").notNull(),
    lines: text("lines", { mode: "json" }).$type<ReportLine[]>().notNull(),
    text: text("text").notNull(),
    income: integer("income"),
    costs: integer("costs"),
    share: integer("share"),
    /** A copy of the stronghold's `dmOnly` (FR-HREP-35). */
    hidden: integer("hidden", { mode: "boolean" }).notNull(),
  },
  (t) => [uniqueIndex("stronghold_report_number").on(t.strongholdId, t.number)],
);

/**
 * Note (linked-notes, record type `note`, NOTES §8.1, data model §154): one shared note of a
 * campaign. `deletedAt` set = in the Recycle bin (FR-NOTES-04). Live-title uniqueness on
 * `titleFold` (the shared matcher's `fold`) and both caps are kept by the commands (FR-NOTES-02,
 * -03, -06). `body` holds the changes up to `bodyVersion`; `version` = the latest accepted change
 * (ADR-0078). New table only (#416).
 */
export const note = sqliteTable(
  "note",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    title: text("title").notNull(),
    titleFold: text("title_fold").notNull(),
    /** FR-NOTES-25 (#454): added later, so earlier notes are `other`. */
    category: text("category", { enum: NOTE_CATEGORIES }).notNull().default("other"),
    createdByRole: text("created_by_role", { enum: ["dm", "player"] }).notNull(),
    createdByPlayerId: text("created_by_player_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    updatedByRole: text("updated_by_role", { enum: ["dm", "player"] }).notNull(),
    updatedByPlayerId: text("updated_by_player_id"),
    deletedAt: text("deleted_at"),
    deletedByRole: text("deleted_by_role", { enum: ["dm", "player"] }),
    deletedByPlayerId: text("deleted_by_player_id"),
    body: text("body").notNull().default(""),
    bodyFold: text("body_fold").notNull().default(""),
    bodyVersion: integer("body_version").notNull().default(0),
    version: integer("version").notNull().default(0),
    /** `YYYY-MM-DD`, a recap note's date from before stored sessions: only the upgrade reads it (FR-SESS-19). */
    playedOn: text("played_on"),
  },
  (t) => [index("note_campaign_title").on(t.campaignId, t.titleFold)],
);

/** One accepted co-writing push (ADR-0078): kept for the last 1,000 rows or 1 MiB per note. */
export const noteChange = sqliteTable(
  "note_change",
  {
    noteId: text("note_id")
      .notNull()
      .references((): AnySQLiteColumn => note.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    clientId: text("client_id").notNull(),
    /** `ChangeSet.toJSON()` per update of the push. */
    changes: text("changes", { mode: "json" }).$type<unknown>().notNull(),
    at: text("at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.version] })],
);

/** One row per distinct folded link target of a note (FR-NOTES-07, -12); rewritten with its links. */
export const noteLink = sqliteTable(
  "note_link",
  {
    noteId: text("note_id")
      .notNull()
      .references((): AnySQLiteColumn => note.id, { onDelete: "cascade" }),
    targetFold: text("target_fold").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.noteId, t.targetFold] }),
    index("note_link_target").on(t.targetFold),
  ],
);

/**
 * Map note (map-notes, record type `map-note`, MAPN §8, data model §164): a pin on a battle scene
 * or an overview. `scene_id` is either kind's ID, so no FK: scene and overview delete remove the
 * notes in their own transaction (FR-MAPN-23). `author_player_id` null = the DM; no FK, so a
 * removed player's notes stay with their `author_name` (FR-MAPN-25, as `note.created_by_player_id`).
 * Caps kept by the commands (FR-MAPN-08). New table only (#416). *(Traps, data model §165)*
 * `trap`: nullable JSON leaf added later (#483), DM notes only, never sent to players.
 */
export const mapNote = sqliteTable(
  "map_note",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    sceneId: text("scene_id").notNull(),
    seq: integer("seq").notNull(),
    /** FR-MAPN-02: grid units (battle scene) or overview units, ≤ 2 decimals. */
    x: real("x").notNull(),
    y: real("y").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull().default(""),
    icon: text("icon", { enum: MAP_NOTE_ICONS }).notNull().default("pin"),
    authorPlayerId: text("author_player_id"),
    authorName: text("author_name").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** **JSON leaf**: 0–4 asset IDs (FR-MAPN-14: blocks the asset's delete, use kind `map note`). */
    imageAssetIds: text("image_asset_ids", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    /** **JSON leaf** (FR-TRAP-12): a DM note's trap; null = none (always on a player's note). */
    trap: text("trap", { mode: "json" }).$type<Trap>(),
  },
  (t) => [
    uniqueIndex("map_note_seq").on(t.seq),
    index("map_note_scene").on(t.sceneId),
    index("map_note_campaign").on(t.campaignId),
  ],
);

/**
 * In-game calendar (calendar, `calendar`, lazy `"all"`, CAL §8): one row per campaign, `id` = the
 * campaign's, made by the first save. `today` and `calendar_event.day` are day numbers (0 = the
 * first day of year 0, `@shared/calendar/dates`); `rev` +1 per saved change of the calendar itself.
 */
export const calendar = sqliteTable("calendar", {
  id: text("id")
    .primaryKey()
    .references((): AnySQLiteColumn => campaign.id),
  rev: integer("rev").notNull(),
  /** **JSON leaf**: 1–24 months in order, IDs from `ctx.ids`, kept through renames. */
  months: text("months", { mode: "json" }).$type<CalendarMonth[]>().notNull(),
  /** **JSON leaf**: 1–10 names. */
  weekdays: text("weekdays", { mode: "json" }).$type<string[]>().notNull(),
  suffix: text("suffix").notNull(),
  /** The weekday (index) of day 0. */
  weekOffset: integer("week_offset").notNull(),
  today: integer("today").notNull(),
});

/**
 * Calendar event (calendar, `calendar-event`, lazy `"all"`, CAL §8). No creation time or counter
 * (FR-CAL-12): the order is by day, then title. `dm_only` rows never reach a player. Cap 300 per
 * campaign (the commands').
 */
export const calendarEvent = sqliteTable(
  "calendar_event",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** Day number; a yearly event's first one. */
    day: integer("day").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    yearly: integer("yearly", { mode: "boolean" }).notNull(),
    dmOnly: integer("dm_only", { mode: "boolean" }).notNull(),
  },
  (t) => [index("calendar_event_campaign_day").on(t.campaignId, t.day)],
);

/**
 * Session (sessions, record type `session`, lazy `"all"`, SESS §8, ADR-0084): a name and a date the
 * DM manages. Its play, its loot and whether it is upcoming are derived, never stored. The DM note is
 * its own DM-only record type (`session-dm-note`) and never on this one.
 */
export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    name: text("name").notNull(),
    /** The name's key (`titleFold`): unique in the campaign ignoring case (FR-SESS-02). */
    nameFold: text("name_fold").notNull(),
    /** `YYYY-MM-DD`, server-local. */
    date: text("date").notNull(),
    /** A live or binned Session note (FR-SESS-15); null = no recap. */
    recapNoteId: text("recap_note_id"),
    /** FR-SESS-18: DM only. */
    dmNote: text("dm_note").notNull().default(""),
    dmNoteVersion: integer("dm_note_version").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("session_campaign_name").on(t.campaignId, t.nameFold),
    uniqueIndex("session_campaign_date").on(t.campaignId, t.date),
  ],
);

/** A day the DM linked to a session, or set aside so detection leaves it alone (SESS §8). */
export const sessionDay = sqliteTable(
  "session_day",
  {
    campaignId: text("campaign_id")
      .notNull()
      .references((): AnySQLiteColumn => campaign.id),
    /** `YYYY-MM-DD`; never a session's own date. */
    day: text("day").notNull(),
    /** The session it is linked to; null = set aside (FR-SESS-12). */
    sessionId: text("session_id"),
    /** It was the date of a session players saw (merged since), so it counts without a public line. */
    known: integer("known", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.day] })],
);

/** CON-20: `seq` for map notes. */
export const mapNoteSeqNext = sql<number>`(select coalesce(max(${mapNote.seq}), 0) + 1 from ${mapNote})`;

/** CON-20: `seq` for reminders and strongholds (REM / HOLD §8). */
export const reminderSeqNext = sql<number>`(select coalesce(max(${reminder.seq}), 0) + 1 from ${reminder})`;
export const strongholdSeqNext = sql<number>`(select coalesce(max(${stronghold.seq}), 0) + 1 from ${stronghold})`;

/** CON-20: `seq` for props and templates, computed by the DB inside the insert's transaction. */
export const propSeqNext = sql<number>`(select coalesce(max(${prop.seq}), 0) + 1 from ${prop})`;
export const tokenMirrorSeqNext = sql<number>`(select coalesce(max(${tokenMirror.seq}), 0) + 1 from ${tokenMirror})`;
export const aoeTemplateSeqNext = sql<number>`(select coalesce(max(${aoeTemplate.seq}), 0) + 1 from ${aoeTemplate})`;
/** CON-20: `seq` for roll requests (FR-DICEX-73 window order). */
export const rollRequestSeqNext = sql<number>`(select coalesce(max(${rollRequest.seq}), 0) + 1 from ${rollRequest})`;

export const schema = {
  dbMeta,
  campaign,
  player,
  eventLog,
  syncProbe,
  asset,
  entity,
  sceneFolder,
  scene,
  token,
  roll,
  gameLogEntry,
  gameLogSettings,
  notification,
  encounter,
  encounterFolder,
  encounterEntry,
  combatant,
  hpChange,
  hitRuling,
  cardSaves,
  lootEntry,
  handout,
  partyItem,
  handoutPresent,
  creatureSheet,
  effect,
  effectPreset,
  ruleTrigger,
  triggerUse,
  triggerState,
  sceneFog,
  sceneFogEdit,
  fogExplored,
  legacyFogExplored,
  fogSettings,
  sceneStructure,
  prop,
  tokenMirror,
  aoeTemplate,
  mapSettings,
  compendiumSource,
  compendiumEntry,
  entryPresent,
  importedArt,
  diceLook,
  characterGems,
  rollMacro,
  rollRequest,
  reminder,
  stronghold,
  strongholdDetail,
  strongholdPlan,
  strongholdReport,
  overview,
  overviewItem,
  note,
  noteChange,
  noteLink,
  mapNote,
  productUpdateRun,
  calendar,
  calendarEvent,
  session,
  sessionDay,
  walk,
};
