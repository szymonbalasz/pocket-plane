# Data model: scenes: asset, entity, scene, token

Part of the [data model](README.md): the section index and how to add one are there.

## 9. Scenes: ER diagram

Consolidated 2026-10-12 from the `complete` specs [assets-pipeline](../specs/assets-pipeline.md) (ASSET), [entities](../specs/entities.md) (ENT), [play-shell](../specs/play-shell.md) (SHELL), [scenes-map](../specs/scenes-map.md) (MAP). Foundation sections above amended per CON-18 (fix/scenes-core); phase table flips at merge. Protocol side: [protocol §12–§19](../protocol/012-scenes.md#12-scenes-record-types).

```mermaid
erDiagram
  CAMPAIGN ||--o{ ASSET : has
  CAMPAIGN |o--o{ ENTITY : "customs + characters (null = imported)"
  PLAYER |o--o{ ENTITY : "ownerPlayerId (character)"
  ASSET |o--o{ ENTITY : "portraitAssetId"
  CAMPAIGN ||--o{ SCENE_FOLDER : has
  CAMPAIGN ||--o{ SCENE : has
  SCENE_FOLDER |o--o{ SCENE : "folderId (null = root)"
  ASSET ||--o{ SCENE : "mapAssetId"
  SCENE ||--o{ TOKEN : "sceneId (cascade)"
  ENTITY ||--o{ TOKEN : "definitionId"
  PLAYER |o--o{ TOKEN : "ownerPlayerId"
  ASSET |o--o{ TOKEN : "imageAssetId"
  ASSET {
    ID id PK "128-bit, ctx.tokens"
    ID campaignId FK
    int seq "insertion order"
    text name "1-80, not unique"
    text hash "SHA-256; UK with campaignId; server-only"
    text mime
    int bytes
    int width
    int height
    int displayWidth
    int displayHeight
    timestamp createdAt
  }
  ENTITY {
    ID id PK
    string kind "character | monster, immutable"
    ID campaignId FK "null iff imported"
    text name "1-60"
    ID portraitAssetId FK "nullable; null if imported"
    string tokenShape "nullable"
    json statBlock "JSON leaf, per-kind zod"
    ID ownerPlayerId FK "character only"
    int hpCurrent "character only"
    ID derivedFromId "no FK, informational"
    text source "provenance; UK with sourceKey"
    text sourceKey
    text licence
    text attribution
    timestamp importedAt "null for customs"
    timestamp createdAt
    timestamp updatedAt
  }
  SCENE_FOLDER {
    ID id PK
    ID campaignId FK
    int seq
    text name "1-40"
    timestamp createdAt
    timestamp updatedAt
  }
  SCENE {
    ID id PK
    ID campaignId FK
    ID folderId FK "nullable"
    int seq
    text name "1-60, not unique"
    ID mapAssetId FK
    int mapWidth "display px copy"
    int mapHeight "display px copy"
    real gridCellSize
    real gridOffsetX
    real gridOffsetY
    boolean gridVisible
    string gridColor "#rrggbb"
    real gridOpacity
    boolean mapLocked
    boolean active "at most one per campaign"
    timestamp createdAt
    timestamp updatedAt
  }
  TOKEN {
    ID id PK
    ID campaignId FK
    ID sceneId FK "cascade"
    ID definitionId FK "global or same campaign"
    int seq
    text name "1-40, token-owned"
    ID imageAssetId FK "nullable; display copy"
    string size "display copy"
    int col
    int row
    ID ownerPlayerId FK "nullable"
    boolean hidden
    string shape "round | square | none"
    int speed "nullable, display copy"
    timestamp createdAt
    timestamp updatedAt
  }
```

- Play-shell adds **no** table, record type or migration: the layout lives in browser `localStorage` ([SHELL §8](../specs/play-shell.md#8-data-model), [ADR-0025](../architecture/adr/0025-play-shell-windows.md), #121).
- `seq` columns: insertion order, tiebreak for time-ordered and name-ordered views ([ADR-0022](../architecture/adr/0022-deterministic-seams.md)); source: [CON-20](001-foundation.md#8-conflicts-log).

## 10. Scenes: asset

### Asset — owner [assets-pipeline](../specs/assets-pipeline.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | 128 bits from **`ctx.tokens`**, base64url; it is the capability | [FR-ASSET-08](../specs/assets-pipeline.md#6-functional-requirements), [ADR-0023](../architecture/adr/0023-asset-access-by-capability-id.md), [CON-19](001-foundation.md#8-conflicts-log) |
| campaignId | ID → Campaign | `ctx.campaignId` at request authentication | [FR-ASSET-09](../specs/assets-pipeline.md#6-functional-requirements) |
| seq | int | Insertion order; picker tiebreak (`createdAt` desc, then `seq` desc). Assigned by the DB inside the insert: `(select coalesce(max(seq), 0) + 1 from asset)` (`assetSeqNext` in `schema.ts`); unique index `asset_seq`. Text `id` PK, so no autoincrement | FR-ASSET-08, [FR-ASSET-10](../specs/assets-pipeline.md#6-functional-requirements), [CON-20](001-foundation.md#8-conflicts-log) |
| name | text | Given `name` or filename minus extension; trimmed, control chars removed, 1–80; not unique; second upload's name ignored | FR-ASSET-08, [FR-ASSET-03](../specs/assets-pipeline.md#6-functional-requirements) |
| hash | text | SHA-256 hex of the stored original. Unique `(campaignId, hash)`. **Server-only**: not in the `asset` record | FR-ASSET-03, ASSET §8 |
| mime, bytes, width, height | text, int ×3 | Stored original (SVG stored as PNG) | [FR-ASSET-02](../specs/assets-pipeline.md#6-functional-requirements), ASSET §8 |
| displayWidth, displayHeight | int ×2 | `display` derivative size; grid calibration space | [FR-ASSET-05](../specs/assets-pipeline.md#6-functional-requirements), [OQ-ASSET-07](../specs/assets-pipeline.md#15-open-questions) |
| createdAt | timestamp | `ctx.clock` | FR-ASSET-08 |
| listed *(S5)* | bool, default true | false = **attachment** (attach-control upload / paste): not in the `asset` record type (snapshot and changes); **server-only**, not on the wire. Existing rows true. See [§65](031-party-board.md#65-sprint-5-party-core-p0) | [FR-ASSET-24](../specs/assets-pipeline.md#61-sprint-5-image-attach-control-and-attachments) |
| tags *(S6)* | **JSON leaf**, null or 0–8 strings (1–24 chars) | Fold-unique per asset, campaign spelling; null only on pre-IM-1 rows (backfilled once at start). On the wire as `tags` (null → `[]`), listed assets only, DM only. See [§86](068-images-and-assets.md#86-sprint-6-image-tags-core-im-1) | [FR-ASSET-39](../specs/assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im), FR-ASSET-49 |

- **Files (disk, not records):** `PP_ASSET_DIR/<hash>/{original, display.webp, thumb.webp}`, one set per hash, shared by every campaign's row with that hash. Temp dir + rename; existing hash dir reused ([FR-ASSET-04](../specs/assets-pipeline.md#6-functional-requirements); layout *proposed*). `thumb` ≤ 512 px, `display` ≤ 4096 px, WebP, never upscaled (FR-ASSET-05).
- **Write order:** image processing (sniff, rasterise, derivatives) runs async with no disk writes; then the synchronous `assets.ingest` command writes the files (`PP_ASSET_DIR/.tmp/<hash>` → rename to `<hash>`, retried on transient Windows locks) and the row + event-log entry in one transaction ([FR-ASSET-06](../specs/assets-pipeline.md#6-functional-requirements)). Server start (`r.onStart`, [protocol §19](../protocol/018-scenes-client.md#19-scenes-build-notes)): delete `.tmp` and every 64-hex dir no row references (other files untouched); missing files → error log (hash, never the ID), 404 ([FR-ASSET-07](../specs/assets-pipeline.md#6-functional-requirements)). **Durability (#163):** each file is fsynced, then the hash dir and the asset dir, before the row insert (SQLite runs `synchronous = FULL`). The asset dir holds `.pocket-plane-db` = the DB's `db_meta.db-id` (written at the first sweep); a different id → the sweep is skipped with an error (two DBs sharing one `PP_ASSET_DIR` never delete each other's files). A re-upload whose hash dir is incomplete rewrites the files and answers `existing`.
- **Indexes:** unique `asset_campaign_hash (campaign_id, hash)`, unique `asset_seq (seq)`, `asset_campaign (campaign_id)`.
- No delete, rename, replace or revoke in MVP ([OQ-ASSET-05](../specs/assets-pipeline.md#15-open-questions)). No JSON leaves *(S6: except `tags`, [§86](068-images-and-assets.md#86-sprint-6-image-tags-core-im-1))*.
- **Asset references** (fields holding an asset ID): `Scene.mapAssetId`, `Token.imageAssetId`, `Entity.portraitAssetId`. Set only via `assets.require(ctx, id)` → same campaign or `not_found`, including propagated copies in the same transaction ([FR-ASSET-15](../specs/assets-pipeline.md#6-functional-requirements)). Imported definitions carry no asset in MVP.

## 11. Scenes: entity

### Entity — owner [entities](../specs/entities.md#8-data-model)

One table for imported, custom and character definitions ([ADR-0009](../architecture/adr/0009-entity-content-model.md) storage A, #124). Supersedes the Foundation "Imported definition" block ([CON-18](001-foundation.md#8-conflicts-log)).

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | `ctx.ids` | [FR-ENT-17](../specs/entities.md#6-functional-requirements) |
| kind | `character` \| `monster` | Immutable; kind registry in `@shared/entities` | [FR-ENT-01](../specs/entities.md#6-functional-requirements), [FR-ENT-11](../specs/entities.md#6-functional-requirements) |
| campaignId | ID → Campaign \| null | **Null iff imported** (global); customs + characters = `ctx.campaignId`; no request field sets it | [FR-ENT-04](../specs/entities.md#6-functional-requirements), [ADR-0018](../architecture/adr/0018-global-imported-content.md) |
| name | text 1–60 | Trimmed, no control chars; unique ci per (campaign, kind) for non-null campaign; may equal an imported name | [FR-ENT-08](../specs/entities.md#6-functional-requirements) |
| portraitAssetId | ID → Asset \| null | Asset reference via `assets.require`; null for imported | FR-ENT-08, [FR-ASSET-15](../specs/assets-pipeline.md#6-functional-requirements) |
| tokenShape *(feedback pass, built)* | `round` \| `square` \| `none` \| null | Column `token_shape` text, nullable (zod checks values); default shape for **new** tokens only; null = round; imported rows null. Whole-replace `PUT` without it → null | [FR-ENT-22](../specs/entities.md#6-functional-requirements), OQ-ENT-17 |
| statBlock | **JSON leaf** | Strict per-kind zod: shared creature core `size, ac, hpMax, initBonus, attacks[0..1]` + monster `cr` / character `level, className`. New fields only optional. *(feedback pass, built)*: optional `speed` (int 0–200, multiple of 5), `abilities {str, dex, con, int, wis, cha}` (int 1–30, all six or none), `saveProficiencies` (unique subset; needs `abilities`), both kinds; zod only, no column, no backfill ([FR-ENT-21](../specs/entities.md#6-functional-requirements), [FR-ENT-23](../specs/entities.md#6-functional-requirements)). *(sprint 1, built, fix/charx-core)*: `attacks` 0–**20** rows, each with an optional unique `id`; optional `skills` (18 SRD skills → `proficient` \| `expertise`), `overrides` (fixed key list → `{value −20…40, note? ≤ 60}`), `spellcasting {ability, slots {1…9: 0–9}}` (both kinds; `skills` / `spellcasting` need `abilities`); character `classes` (1–4 × `{name, level, hitDie, subclass?}`, Σ levels ≤ 20, names joined "/" ≤ 40; every entities write sets `level` / `className` from them) and `species` (≤ 40); whole block ≤ 12 KB, else "Sheet is full" ([CHARX §8.1](../specs/character-sheet-full.md#81-stat-block-additions-entities-json-leaf-zod-only-no-column), [FR-CHARX-01/03/04](../specs/character-sheet-full.md#6-functional-requirements)). *(sprint 2, built, fix/combat2-core)*: optional `hpFormula` (`NdM±K`: N 1–50, M ∈ 4/6/8/10/12/20, K 0–999; stored normalised, e.g. `2d8+2`), both kinds; zod only, no column, no backfill; Average HP stays `hpMax` ([FR-ENT-25](../specs/entities.md#6-functional-requirements)). *(sprint 4, built, fix/cmp-art-core)*: monster-only optional `type` (one of the 14 SRD creature types, `CREATURE_TYPES`; characters `invalid`), zod only ([§59](059-tokens-and-creatures.md#59-sprint-4-token-creature-type-c-art-core), [FR-ENT-26](../specs/entities.md#6-functional-requirements)) | [FR-ENT-02](../specs/entities.md#6-functional-requirements), ENT §8, [ADR-0006](../architecture/adr/0006-persistence.md) |
| ownerPlayerId | ID → Player \| null | Required for character (player of `ctx.campaignId`, else `invalid`); null for monster | [FR-ENT-10](../specs/entities.md#6-functional-requirements) |
| hpCurrent | int \| null | Character only; `= hpMax` at create; clamped on update. PC HP lives on the character. Written only by entities' create / update and `characters.adjustHp` ([FR-CHAR-13](../specs/character-sheet.md#6-functional-requirements), CON-37) | FR-ENT-10, FR-ENT-11, [ADR-0009](../architecture/adr/0009-entity-content-model.md), [OQ-ENT-08](../specs/entities.md#15-open-questions) |
| tempHp, deathSuccesses, deathFailures *(sprint 1, built, fix/cbtx-core)* | int 0–999, int 0–3 ×2 | Columns `temp_hp`, `death_successes`, `death_failures` int not null default 0 (push-safe on old DBs). Character play state, like `hpCurrent`: DM + owner only (the monster / imported records omit them; their rows keep 0); never in `statBlock`; `PUT /api/entities` never writes them. Writers: CBTX's `hpRules` and `cbtx.*` commands (built, build/combat-extras) | [FR-CBTX-14/19](../specs/combat-extras.md#6-functional-requirements), [CBTX §8](../specs/combat-extras.md#8-data-model) |
| tags *(fix/creature-tags)* | **JSON leaf** `string[]` | Column `tags` text JSON, not null, default `[]` (additive). 0–8, image-tag rules (FR-ASSET-39), built-ins Player / Named NPC / Generic NPC / Monster. Custom creatures only (characters, imported `[]`); written by create and `entities.setTags`, never by `entities.update`. **DM only** (stripped from a pet owner's row). Derived `creatureTagsOf` not stored | [FR-ENT-45](../specs/entities.md#6-functional-requirements) |
| derivedFromId | ID \| null | Plain id, **no FK**; immutable; informational only | [FR-ENT-09](../specs/entities.md#6-functional-requirements) |
| source, sourceKey, licence, attribution | text \| null | Provenance **inline** (OQ-FIX-15 pick); unique `(source, sourceKey)`; all null for customs; only `entities.import` writes them | [FR-ENT-05](../specs/entities.md#6-functional-requirements), [FR-ENT-06](../specs/entities.md#6-functional-requirements), [FR-FIX-20/21](../specs/fixtures-adapters.md#6-functional-requirements) |
| importedAt, createdAt, updatedAt | timestamp | `ctx.clock`; `importedAt` null for customs | FR-ENT-05, ENT §8 |

- Imported rows are read-only (update → `forbidden`) ([FR-ENT-07](../specs/entities.md#6-functional-requirements)). No delete in MVP ([FR-ENT-14](../specs/entities.md#6-functional-requirements), *proposed* OQ-ENT-07).
- References into `entity` (token, combatant, encounter entry) resolve via `resolveDefinition(env, id)` (campaign = `env.actor.campaignId`, CON-35): global or same campaign, else `not_found` ([FR-ENT-12](../specs/entities.md#6-functional-requirements), [ADR-0018](../architecture/adr/0018-global-imported-content.md)).
- Reads re-validate the JSON leaf: invalid stored row omitted from the snapshot + error log; a command on it → `internal` ([FR-ENT-01](../specs/entities.md#6-functional-requirements)).
- *(feedback pass, built)* Character speed, scores and saves come from fixtures / `PUT /api/entities/:id` in MVP; no character edit UI (#154). Redacted characters carry a derived `down` (= `hpCurrent = 0`), computed in the visibility fn, not stored ([FR-ENT-15](../specs/entities.md#6-functional-requirements), #154).
- *(sprint 1, built, fix/charx-core)* Other players get a character redacted to **one whitelist** (`RedactedCharacter` / `REDACTED_CHARACTER_KEYS` in `@shared/entities`, built by `redactCharacter`): `id, kind, name, portraitAssetId, ownerPlayerId, down, level, className, species` (null when unset) + `deathState` (*built, fix/cbtx-core*: `deathStateOf(hpCurrent, deathSuccesses, deathFailures)` in `@shared/combat-extras/rules`: `dead` at 3 failures, else `stable` at 0 HP with 3 successes, else `dying` at 0 HP, else null; never the counters, [FR-CBTX-19/32](../specs/combat-extras.md#6-functional-requirements)) + *(sprint 8, built, build/cb-party)* `hpCurrent`, `hpMax` (`statBlock.hpMax`), `tempHp`, `ac` (the stored `statBlock.ac`) for party status ([ADR-0063](../architecture/adr/0063-party-hp-visibility.md), [FR-PARTY-52](../specs/party-board.md#6-functional-requirements); a PC hidden from players still shows them, OQ-PARTY-31 A) ([ADR-0036](../architecture/adr/0036-full-sheet-derivation.md), [FR-CHARX-35](../specs/character-sheet-full.md#6-functional-requirements)).
- *(sprint 1, built)* Internal `createIn` / `updateIn` (entities' `POST` / `PUT` path minus HTTP and event) let CHARX write the row; `updateIn` takes an optional `hpCurrent` (FR-CHARX-15, `followHpMax`), still clamped. `PUT` keeps FR-ENT-11's clamp ([protocol §31](../protocol/031-character-sheet.md#31-sprint-1-character-sheet-full)).

## 12. Scenes: scene, scene folder, token

All rows per campaign; no JSON leaves; timestamps `ctx.clock` ([MAP §8](../specs/scenes-map.md#8-data-model)).

### Scene — owner [scenes-map](../specs/scenes-map.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId | ID, ID → Campaign | `ctx.ids`; `ctx.campaignId` at authentication | [FR-MAP-27](../specs/scenes-map.md#6-functional-requirements), MAP §9 |
| folderId | ID → SceneFolder \| null | Null = root; folder delete → its parent in the same transaction | [FR-MAP-02](../specs/scenes-map.md#6-functional-requirements), [FR-MAP-03](../specs/scenes-map.md#6-functional-requirements) |
| position | int, default 0 | Order in its level; 0 = never arranged; never sent to players | [FR-MAP-116](../specs/scenes-map.md#6-functional-requirements) |
| seq | int | Insertion order; list tiebreak | FR-MAP-02, [CON-20](001-foundation.md#8-conflicts-log) |
| name | text 1–60 | Trimmed, no control chars, **not** unique | [FR-MAP-01](../specs/scenes-map.md#6-functional-requirements) |
| mapAssetId | ID → Asset | Asset reference (`assets.require`) | FR-MAP-01, [FR-MAP-09](../specs/scenes-map.md#6-functional-requirements) |
| mapWidth, mapHeight | int | Copy of the asset's `display` size, written when the map is set | FR-MAP-01, FR-MAP-09 |
| gridCellSize, gridOffsetX, gridOffsetY | real | Display px; cell 8–512 (2 dp), 0 ≤ offset < cell; default 70, 0, 0 *(proposed)* | [FR-MAP-10](../specs/scenes-map.md#6-functional-requirements), FR-MAP-01 |
| gridVisible, gridColor, gridOpacity | bool, `#rrggbb`, real | Opacity 0.1–1; default visible, `#000000`, 0.5 *(proposed)* | FR-MAP-10, FR-MAP-01 |
| mapLocked | bool | Locked → map + grid commands `conflict` | [FR-MAP-11](../specs/scenes-map.md#6-functional-requirements) |
| active | bool | ≤ 1 per campaign, partial unique index *(proposed, OQ-MAP-18)*; new scenes inactive | [FR-MAP-06](../specs/scenes-map.md#6-functional-requirements), [FR-MAP-07](../specs/scenes-map.md#6-functional-requirements) |
| createdAt, updatedAt | timestamp | `ctx.clock` | MAP §8 |

- Duplicate copies the scene (inactive, "‹name› (copy)") and every token with new IDs and `seq` ([FR-MAP-04](../specs/scenes-map.md#6-functional-requirements)). Delete only when not active; tokens cascade ([FR-MAP-05](../specs/scenes-map.md#6-functional-requirements), *proposed*).

### Scene folder — owner [scenes-map](../specs/scenes-map.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | | [FR-MAP-02](../specs/scenes-map.md#6-functional-requirements) *(proposed, OQ-MAP-19)* |
| parentId | ID → SceneFolder \| null | Null = root; up to 5 levels, never into itself or a descendant | FR-MAP-02 |
| position | int, default 0 | As Scene | [FR-MAP-116](../specs/scenes-map.md#6-functional-requirements) |
| name | text 1–40 | | FR-MAP-02 |
| createdAt, updatedAt | timestamp | | MAP §8 |

### Token — owner [scenes-map](../specs/scenes-map.md#8-data-model)

An instance of a creature definition: own name, read-only display copies, play state ([ADR-0024](../architecture/adr/0024-definition-visibility.md), #120, #126).

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | | [FR-MAP-27](../specs/scenes-map.md#6-functional-requirements) |
| sceneId | ID → Scene | Tokens per scene (#124); cascade on scene delete | MAP §8, [FR-MAP-05](../specs/scenes-map.md#6-functional-requirements) |
| definitionId | ID → Entity | Via `resolveDefinition`: global or same campaign. **Never sent to players** | [FR-MAP-13](../specs/scenes-map.md#6-functional-requirements), [FR-MAP-26](../specs/scenes-map.md#6-functional-requirements) |
| name | text 1–40 | **Token-owned** instance state; numbered `B <N>` on place/duplicate; never changed by a definition edit | [FR-MAP-16](../specs/scenes-map.md#6-functional-requirements), #126 |
| imageAssetId | ID → Asset \| null | **Display copy**: portrait at place; refreshed by the hook only while it equals the old portrait (#127); DM may set custom art | FR-MAP-13, [FR-MAP-18](../specs/scenes-map.md#6-functional-requirements), [FR-MAP-20](../specs/scenes-map.md#6-functional-requirements) |
| size | `tiny`…`gargantuan` | **Display copy** of `statBlock.size`, refreshed by the hook, unless the DM set this token's size (`sizeOverridden`) | FR-MAP-13, FR-MAP-20, #120, FR-MAP-150 |
| sizeOverridden *(#429)* | bool | Column `size_overridden` not null default false. The DM set `size` from the token menu; the hook leaves it. Copied by token and scene duplicate. Server only: on no wire | [FR-MAP-150](../specs/scenes-map.md#6-functional-requirements) |
| col, row | int | Top-left cell; footprint must overlap the map | [FR-MAP-14](../specs/scenes-map.md#6-functional-requirements) |
| ownerPlayerId | ID → Player \| null | One owner; defaults from the character's owner; DM reassigns | FR-MAP-13, FR-MAP-18, #124 |
| hidden | bool | Visibility flag on the record | [FR-MAP-19](../specs/scenes-map.md#6-functional-requirements) |
| dead | bool | Column `dead` not null default false. Set by `map.updateToken {dead}` and by combat End (monster combatants at 0 HP). Not copied by token duplicate; scene duplicate keeps it. Wire: only when true, to everyone who receives the token | [FR-MAP-151](../specs/scenes-map.md#6-functional-requirements) |
| shape *(feedback pass, built)* | `round` \| `square` \| `none` | Column `shape` text not null default `round`. **Token-owned** instance state: from the definition's `tokenShape` at place, copied by duplicate, set by `map.updateToken {shape}`; a definition `tokenShape` edit changes it only while it equals the old default (null = `round`; fix/sheet-token-shape) | [FR-MAP-35](../specs/scenes-map.md#6-functional-requirements), #148 |
| speed *(feedback pass, built)* | int \| null | Column `speed` int, nullable. **Display copy** of `statBlock.speed`, written at place / duplicate and by the definition-changed hook; never per-token editable. Players: own tokens only | [FR-MAP-36](../specs/scenes-map.md#6-functional-requirements), OQ-MAP-24 |
| creatureType *(sprint 4, built, fix/cmp-art-core)* | one of the 14 SRD types \| `initials` \| null | Column `creature_type` text, nullable (zod checks values). **Display copy** of the monster's `statBlock.type` at place, token-owned after (like `shape`); set by `map.updateToken {creatureType}`; filled once by the definition-changed hook (null tokens only). Players: every token they receive ([§59](059-tokens-and-creatures.md#59-sprint-4-token-creature-type-c-art-core)) | [FR-ENT-27](../specs/entities.md#6-functional-requirements), [ADR-0050](../architecture/adr/0050-token-creature-type.md) |
| characterId *(sprint 2, built, fix/combat2-core)* | ID \| null | Column `character_id` text, nullable, no FK. **Display copy**: `definitionId` when the definition is a `character`, else null; written at place / `placeTokenIn` / duplicate / scene copy, re-asserted by the definition-changed hook; idempotent boot backfill for older rows. Never in an intent. **Sent to every player who sees the token** (unlike `definitionId`) | [FR-MAP-50](../specs/scenes-map.md#6-functional-requirements), FR-MAP-26 (ruling P2b-1) |
| fogged *(sprint 2 phase 2, built, fix/fog-core)* | bool | Column `fogged` int bool not null default false. **Server copy**: every footprint cell fogged; written in the same transaction by every write of the token's scene, cell or size (via `deriveSceneObject`) and by fog commands; never in an intent. Wire: only when true. [§24](024-fog-and-walls.md#24-sprint-2-fog-of-war) | [FR-FOG-10](../specs/fog-of-war.md#6-functional-requirements), [ADR-0039](../architecture/adr/0039-fog-visibility.md) |
| createdAt, updatedAt | timestamp | | MAP §8 |

- Only `map.placeToken`, `map.duplicateToken`, scene duplicate and the definition-changed hook write `imageAssetId` / `size` / `speed` copies; `map.updateToken` may set `imageAssetId` (custom art), never `size` ([ADR-0024](../architecture/adr/0024-definition-visibility.md), FR-MAP-18).
- Caps *(proposed, OQ-MAP-20)*: ≤ 200 tokens per scene, ≤ 1,000 per campaign → `conflict` (FR-MAP-14).
- Combatant → token FK and the token-delete rule: [§17](014-combat.md#17-combat-encounter-combatant-combat-log-entry) (CON-37).
- **Built** (build/scenes-map), tables `scene_folder`, `scene`, `token` in `src/server/db/schema.ts`: `seq` DB-assigned at insert via `sceneFolderSeqNext` / `sceneSeqNext` / `tokenSeqNext` (CON-20), unique indexes `scene_folder_seq`, `scene_seq`, `token_seq`; indexes `scene_folder_campaign`, `scene_campaign`, `token_scene`, `token_campaign`, `token_definition`; `scene_one_active` = unique `(campaign_id) where active = 1`. Grid columns `real`; `token.size` text enum. Rows map 1:1 to the DM wire records ([protocol §12](../protocol/012-scenes.md#12-scenes-record-types)).
- Token deletes (token or scene) run the token-changed hooks first and delete tokens explicitly; the `token.sceneId` cascade is a backstop ([protocol §25](../protocol/023-combat-notifications-windows.md#25-combat-token-changed-hooks)).

## 13. Scenes: constraints, not in DB, derived, visibility fields

**Constraints the DB enforces**

| Constraint | Source |
|---|---|
| `Asset (campaignId, hash)` unique | [FR-ASSET-03](../specs/assets-pipeline.md#6-functional-requirements) |
| `Asset.seq` unique; DB-assigned at insert (CON-20) | [FR-ASSET-08](../specs/assets-pipeline.md#6-functional-requirements) |
| `Entity (campaignId, kind, lower(name))` unique where `campaignId` not null | [FR-ENT-08](../specs/entities.md#6-functional-requirements) |
| `Entity (source, sourceKey)` unique (globally; nulls for customs) | [FR-ENT-05](../specs/entities.md#6-functional-requirements), [FR-FIX-20](../specs/fixtures-adapters.md#6-functional-requirements) |
| `Scene.active`: ≤ 1 `true` per campaign (partial unique index `scene_one_active`) *(proposed, OQ-MAP-18)* | [FR-MAP-06](../specs/scenes-map.md#6-functional-requirements) |
| `SceneFolder.seq`, `Scene.seq`, `Token.seq` unique; DB-assigned at insert (CON-20) | [FR-MAP-27](../specs/scenes-map.md#6-functional-requirements) |
| `Token.sceneId` → Scene, `ON DELETE CASCADE` | [MAP §8](../specs/scenes-map.md#8-data-model) |
| `Scene.folderId` → SceneFolder (folder delete moves scenes to root first, same transaction) | [FR-MAP-02](../specs/scenes-map.md#6-functional-requirements) |
| `Entity.derivedFromId`: **no** FK | [ENT §8](../specs/entities.md#8-data-model) |

**Not in the DB**

| Thing | Where | Source |
|---|---|---|
| Asset files | `PP_ASSET_DIR/<hash>/{original, display.webp, thumb.webp}`; temp `PP_ASSET_DIR/.tmp/` | [FR-ASSET-04](../specs/assets-pipeline.md#6-functional-requirements) |
| Active scene id cache | server memory, rebuilt at boot; updated by a commit hook (`r.afterCommit`) after `SceneActivated` commits, before listeners ([CON-23](../protocol/011-conflicts-log.md#11-conflicts-log)); read by the scene gate via `r.activeScene` ([CON-22](../protocol/011-conflicts-log.md#11-conflicts-log)) | [FR-MAP-06](../specs/scenes-map.md#6-functional-requirements), [SYNC §8](../specs/live-sync.md#8-data-model) |
| Layout (windows, geometry, z-order) | browser `localStorage` key `pp.layout.v1.<campaignId>.<dm \| playerId>`, zod-parsed, ≤ 40 windows; *(playtest pass, built)* each window `area? {w, h}` (work area when its geometry was last set, FR-SHELL-29) | [FR-SHELL-15/17](../specs/play-shell.md#6-functional-requirements), [ADR-0025](../architecture/adr/0025-play-shell-windows.md) |
| Window types, canvas layers, token menu entries, `creatureActions`, definition-changed hooks, token-changed hooks ([FR-MAP-30](../specs/scenes-map.md#6-functional-requirements), CON-37), kind registry | code registries | [FR-SHELL-07](../specs/play-shell.md#6-functional-requirements), [FR-MAP-29](../specs/scenes-map.md#6-functional-requirements), [FR-ENT-19/20](../specs/entities.md#6-functional-requirements), [FR-ENT-01](../specs/entities.md#6-functional-requirements) |
| Viewed scene, camera, selection, ruler, move overlay | client memory | [FR-MAP-08](../specs/scenes-map.md#6-functional-requirements), [FR-MAP-12](../specs/scenes-map.md#6-functional-requirements), MAP §8 |
| *(built, fix/active-scene-window)* DM loaded-scene set `{loaded, loading}` (scenes whose `dmWindow` rows the store holds in full); reset to the active scene by every snapshot | client memory (`SyncConnection.snapshot.scenes`) | [ADR-0041](../architecture/adr/0041-active-scene-window.md) |
| *(built, fix/lazy-records)* Lazy loaded set `{generation, loaded, loading, failed}` (`loaded` = whole-type loads + loaded ids per type); reset by every snapshot, which also drops every lazy-type row from the store | client memory (`SyncConnection.snapshot.lazy`) | [ADR-0045](../architecture/adr/0045-lazy-record-types.md), [FR-SYNC-35/37](../specs/live-sync.md) |
| *(feedback pass, built)* DM selection set + targeting flag (`src/client/dm/features/scenes-map/selection.ts`); token overlay registry `tokenOverlays` (`src/client/common/features/scenes-map/token-overlays.ts`, append-only; drawn by `TokensLayer`) | client memory; code registry | [FR-MAP-31–34](../specs/scenes-map.md#6-functional-requirements) |
| Sound settings `{muted, volume}` (**built**) | browser `localStorage` `pp.sound.v1.<campaignId>.<playerId>`, zod-parsed; never sent; *(sprint 6, built, build/prefs-window)* edited in the players' Preferences Sound section (the speaker retired), same key and defaults | [FR-SHELL-24](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-73](../specs/play-shell.md#6-functional-requirements) |
| *(sprint 6, built, build/prefs-window)* Preference sections `{id, title, order, available?, Component}` (`src/client/{dm,player}/pref-sections.ts`, append-only; `PrefSection` in `@ui/features/play-shell/PreferencesWindow`) | code registry; no new storage: each section keeps its setting where it lives (FR-SHELL-76) | [FR-SHELL-72](../specs/play-shell.md#6-functional-requirements) |

**Derived values** (computed, never stored or sent)

| Value | From | Source |
|---|---|---|
| Asset URL | `assetUrl(id, file)` → `/api/assets/:id/:file` | [FR-ASSET-16](../specs/assets-pipeline.md#6-functional-requirements) |
| Entity `readOnly` | `source != null` | [FR-ENT-05](../specs/entities.md#6-functional-requirements) |
| XP | SRD CR table in `@shared/entities` (CR 0 → 10 *proposed*) | [FR-ENT-03](../specs/entities.md#6-functional-requirements) |
| `effectiveStats(def, inst)` | `def.statBlock` in MVP (modifiers hook later) | [FR-ENT-13](../specs/entities.md#6-functional-requirements) |
| Token footprint | size → 1/1/1/2/3/4 cells | [FR-MAP-14](../specs/scenes-map.md#6-functional-requirements) |
| Cell → px | `offset + index × cellSize` (display px) | [MAP §8](../specs/scenes-map.md#8-data-model) |
| Ruler distance | `5 × (max(dx, dy) + floor(min(dx, dy) / 2))` ft, `dx = abs Δcol`, `dy = abs Δrow` (5/10/5, #145) | [FR-MAP-22](../specs/scenes-map.md#6-functional-requirements) |
| Rendered window geometry | clamp(stored, viewport), render-only | [FR-SHELL-12](../specs/play-shell.md#6-functional-requirements) |
| *(feedback pass, built)* Movement indicator | move = ruler distance; used = first non-null overlay `movedFt` (combat), else 0; tone vs `speed` (≤ speed normal, ≤ 2× dash, > 2× over) | [FR-MAP-37](../specs/scenes-map.md#6-functional-requirements) |
| *(feedback pass, built)* Ability helpers | `abilityMod`, `proficiencyBonus(stats)` (level / CR), `checkBonus`, `saveBonus` in `@shared/entities`; take the stat block ([ADR-0032](../architecture/adr/0032-ability-derivation.md)) | [FR-ENT-24](../specs/entities.md#6-functional-requirements) |
| *(sprint 1, built)* Full-sheet values with overrides | `skillBonus` (mod + PB × 0/1/2), `passiveScore` (10 + skill), `spellAttackBonus` (PB + mod), `spellSaveDc` (8 + PB + mod), `hitDice` (Σ class levels per die), `concentrationSaveBonus` (= `saveBonus(stats, "con")`), `sheetValue(stats, key)`; `overrides[key]` replaces the derived value in every helper, the four above included (`proficiency` feeds the others; a leaf without scores / spellcasting stays null); `isOverridden`, `withoutOverride` ([ADR-0036](../architecture/adr/0036-full-sheet-derivation.md)) | [FR-CHARX-05–07](../specs/character-sheet-full.md#6-functional-requirements) |
| *(feedback pass, built)* Redacted character `down` | `hpCurrent = 0`, in the `entity` visibility fn | [FR-ENT-15](../specs/entities.md#6-functional-requirements), #154 |

**Visibility-relevant fields** (full rules: [protocol §12](../protocol/012-scenes.md#12-scenes-record-types))

| Record | Fields the filter reads | Never leaves the server / never to players |
|---|---|---|
| Asset | — (players: always hidden) | `hash` (no field in the record type) |
| Entity | `kind`, `ownerPlayerId` vs `ctx.playerId`; `hpCurrent` (→ `down`) | Players: monster rows; other characters' stat block + `hpCurrent` (only derived `down`; *(sprint 1, built)* plus `level`, `className`, `species` from the whitelist) |
| Imported entity | — (players: always hidden) | — |
| Scene | `id` vs active scene (scope gate) | Players: `name`, `folderId`, `position`, `mapLocked`, `seq` |
| Scene folder | — (players: always hidden) | — |
| Token | `hidden`; `sceneId` vs active scene (scope gate; *(built)* also the DM snapshot window, [ADR-0041](../architecture/adr/0041-active-scene-window.md)); `ownerPlayerId` vs `ctx.playerId` (→ `speed`) | Players: `definitionId`; `speed` unless they own the token |
