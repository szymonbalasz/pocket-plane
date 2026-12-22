# Data model: overview scenes, map variants, player switches

Part of the [data model](README.md): the section index and how to add one are there.

## 150. Overview scenes core (fix/ovw-core)

From [overview-scenes](../specs/overview-scenes.md#8-data-model) ([ADR-0075](../architecture/adr/0075-overview-scenes.md), #398). Two new tables; no existing table changes. Wire shapes and rules: [protocol §190](../protocol/190-overviews-and-map-variants.md#190-overview-scenes-core-fixovw-core).

### Overview (`overview`, record type `overview`) — owner [overview-scenes](../specs/overview-scenes.md#8-data-model)

| Field | Type | Default | Rule | Source |
|---|---|---|---|---|
| `id`, `campaign_id` | ID, ID → Campaign | — | IDs from the same generator as scenes, never colliding | FR-OVW-01 |
| `folder_id` | ID → SceneFolder \| null | null | A folder delete moves its overviews up a level | FR-OVW-02 |
| `position` | int | 0 | As Scene; not sent to players | FR-MAP-116 |
| `seq` | int | — | Unique (`overview_seq`), `overviewSeqNext` | CON-20 |
| `name` | text 1–60 | — | As a scene's name, not unique | FR-OVW-01 |
| `active` | bool | false | Partial unique index per campaign (`overview_one_active`). With `scene.active`, at most one per campaign, kept by the commands | FR-OVW-05, -06 |
| `created_at`, `updated_at` | ISO | — | `ctx.clock` | |

### Overview item (`overview_item`, record type `overview-item`) — owner overview-scenes

| Field | Type | Default | Rule | Source |
|---|---|---|---|---|
| `id`, `campaign_id` | ID, ID → Campaign | — | | |
| `overview_id` | ID → Overview | — | `ON DELETE CASCADE` | FR-OVW-04 |
| `seq`, `z` | int, int | —, 0 | `seq` unique (`overview_item_seq`). Draw order: band (images < labels < miniatures), `z`, `seq` (`compareItems`) | FR-OVW-19 |
| `kind` | `image` \| `label` \| `miniature` | — | | FR-OVW-22, -25, -31 |
| `x`, `y` | real | — | ±16384, 2 dp | FR-OVW-15 |
| `w`, `h` | real \| null | null | Null on labels. Image 8–16384; miniature square 8–4096 | FR-OVW-23, -34 |
| `hidden`, `locked` | bool | false | `locked` DM only | FR-OVW-20, -39 |
| `asset_id` | ID → Asset \| null | null | **Asset reference**; required on images; blocks the asset's delete (use kind `overview image`) | FR-OVW-45 |
| `text` | text \| null | null | Label 1–80; miniature name 0–40 | FR-OVW-26, -32 |
| `style` | **JSON leaf** \| null | null | `LabelStyle`; miniature `MiniatureStyle` (no `dot`) | FR-OVW-27, -36 |
| `character_id` | ID → Entity \| null | null | Miniature link. Characters can't be deleted today (FR-ENT-14); should that change, the delete path must handle these | FR-OVW-33 |
| `owner_player_id` | ID → Player \| null | null | Miniature only | FR-OVW-35 |
| `shape` | `round` \| `square` \| `none` \| null | null | Miniature only | FR-OVW-34 |
| `created_at`, `updated_at` | ISO | — | `ctx.clock` | |

Indexes: `overview_item_overview`, `overview_item_campaign`, `overview_item_asset`.

- **Caps:** ≤ 50 overviews, ≤ 300 items per overview, ≤ 3,000 per campaign (OQ-OVW-02).
- **Visibility-relevant:** `overview.active` (scene gate through the resolver), `overview_item.hidden`. `locked` and the timestamps never reach a player.
- **Derived (never stored):** a label's box and the party's missing list (clients and the miniatures slice).
- **Not stored:** selection, last label style, Add hidden, camera, drag previews.

## 162. Map variants and player switches (build/map-variants)

From [map-variants](../specs/map-variants.md) §8 (FR-MVAR-01, -02, -20, -26; [ADR-0082](../architecture/adr/0082-player-switches.md)). Added columns only (drizzle push, no FK, no index); `upgrade:check` has nothing to move. No new record type.

| Table / field | Change | Rule | Visibility | Source |
|---|---|---|---|---|
| `scene.map_variants` | + **JSON leaf** `{id, name 1–24, assetId}[]` 0–8, not null default `[]` | names trimmed, unique per scene (case-insensitive); each asset via `assets.require` (no FK); written only by `map.putVariants` (and scene duplicate, new ids) | **DM only**: on `SceneRecord` as `mapVariants`, never on `PlayerSceneRecord` | FR-MVAR-01, -06 |
| `scene.shown_variant_id` | + text, nullable | soft id into `map_variants`; null = no variants. Invariant: list non-empty ⇒ set and `map_asset_id` = its asset | DM only (`shownVariantId`) | FR-MVAR-02 |
| `scene.players_fog` / `players_tokens` / `players_props` / `players_structure` | + bool, not null default **true** | written only by `map.setPlayerSwitches`; scene duplicate copies them | DM only (`playersFog` … `playersStructure`) | FR-MVAR-20 |
| `token.players_off`, `token_mirror.players_off`, `prop.players_off` | + bool, not null default false | **server copy** of the scene's Tokens (token, mirror) / Props switch being off; written by `rederiveScene` and by every create / move write on the scene | **never on a wire**, DM included (row mappers drop it) | FR-MVAR-26 |
| `scene_structure.doors_off` | + bool, not null default false | server copy: Structure off | never on a wire | FR-MVAR-26 |
| `scene_fog.players_off` | + bool, not null default false | server copy: Fog off; `vision` and `fog-explored` follow it | never on a wire | FR-MVAR-22, -26 |

- **Derived** (never stored): the shown map = the shown variant's asset, stored on the scene as `map_asset_id` / `map_width` / `map_height` (display size) as today.
- **Snapshot size** (CON-44): DM scene record + ≈ 70 B per variant (≤ 8) + ≈ 90 B for the switches and `shownVariantId`; players 0 B.
