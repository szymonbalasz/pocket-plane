# Data model: token art, mirrors, animated tokens, forms

Part of the [data model](README.md): the section index and how to add one are there.

## 59. Sprint 4: token creature type (C-art core)

From [entities](../specs/entities.md#8-data-model) FR-ENT-26, -27, -30 and [compendium](../specs/compendium.md#6-functional-requirements) FR-CMP-39, OQ-CMP-33; [ADR-0050](../architecture/adr/0050-token-creature-type.md) (refines ADR-0024). **Built by `fix/cmp-art-core`** (schema lock, last core this sprint; drizzle push). Protocol side: [protocol §76](../protocol/076-tokens-and-creatures.md#76-sprint-4-token-creature-type-c-art-core).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `token` | + `creature_type` text, nullable: one of `CREATURE_TYPES` (14) or `initials` (`TokenCreatureType`) | null (= not known yet; old rows parse) | as the token: players only on tokens they receive (never hidden, fogged-out or invisible ones) | FR-ENT-27, -30 |
| `entity.statBlock` (monster, JSON leaf) | + optional `type` (14 SRD types, lower-case); characters `invalid` | absent (stored rows stay valid) | DM only for monsters (unchanged) | FR-ENT-26 |
| `entity.statBlock.attacks[]` (imported, Open5e adapter) | SRD second damage dice → `extraDamage [{damage, type}]` (S4-0's shape); a part that doesn't fit stays text with a warning (Djinni's "lightning or thunder") | absent until the Update | as the stat block | OQ-CMP-33 |

- **Written:** at placement (`map.placeToken`, `placeTokenIn`: the monster's `statBlock.type`, characters null), by `map.duplicateToken` and scene duplicate (copied), by `map.updateToken {creatureType}` (DM), and by the definition-changed hook line `scenes-map.creature-type-fill` (`src/server/features/entities/creature-type-fill.ts`): an update whose definition goes from no `type` to a `type` sets it on that definition's tokens whose `creatureType` is null, in the update's transaction (imported definitions: every campaign's tokens), listed in `EntityUpdated` / `ImportedEntityUpdated` `changes` after the copies hook's rows (a token whose size changes in the same edit is listed twice; the last row is final). `initials` is never filled. Later type changes don't propagate. `updatedAt` from `ctx.clock`.
- **Adapter:** `ADAPTER_VERSION` 3 (the bundled `version` changes → **Update**): Open5e `type` ("Humanoid") → `type` (`humanoid`); outside the 14 → dropped + warning; absent → no type (the entry's type facet reads `unknown`). 322 / 322 bundled monsters typed; 43 / 44 second damage dice mapped.
- **Derived (client, C-art):** the art drawn = image > type > initials (`initials` and null both draw initials). Glyphs and colours are never stored.
- **Fixtures:** `enemy-1` humanoid, `enemy-2` beast, `enemy-custom` humanoid, `enemy-custom-second` giant; units `ent-art-tokens` (joins `compendium-full`), `cmp-srd-mini-s3`, `art-update-tokens`; bundle `token-art-update`.
- **CON-44** (realistic heavy, `src/server/ws/snapshot-size.test.ts`, measured): `"creatureType":null` = +20 B per token received (+1,200 B for the 60 active-scene tokens per viewer); worst case `monstrosity` on every token, +9 B more each: DM 637,357 → 637,897 B (410,679 B left of 1 MiB); players ≤ 258,017 B (512 KiB); largest scene load 39,529 B. FOG / CMP `con44` heavy DM 672,310–681,445 B, players ≤ 283,518 B. Monster `type` lives in `imported-entity` / `entity` rows (DM only; `imported-entity` lazy).

## 64. Sprint 4: token art (C-art)

From [entities](../specs/entities.md#8-data-model) FR-ENT-28, -29. **Built by `build/cmp-token-art`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent beyond [§59](#59-sprint-4-token-creature-type-c-art-core)'s `token.creatureType`. Protocol side: [protocol §81](../protocol/076-tokens-and-creatures.md#81-sprint-4-token-art-c-art).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| Token art | derived per render | `tokenArtOf(token)` = `image` if `imageAssetId`, else the `creatureType` type, else `initials` (`"initials"` and null) | each client its own tokens (players: only tokens they receive, FR-ENT-30) | FR-ENT-27, -28 |
| Glyphs, credits | client bundle (both clients) | 14 path strings + `{icon, author, url}`; `creature-art/ATTRIBUTION.md` | not secret | FR-ENT-28, -29 |
| Type colours | canvas colour tokens | `creature.<type>` (`--creature-<type>`, fallback visual-direction's values), white glyph | — | OQ-ENT-30 |
| Credits sources | read on demand (dialog open) | attributions of the imported sources (search page + one entry per source) | as the compendium's REST reads | FR-CMP-19 |

- **Fixtures:** none new; `compendium-full` (`ent-art-tokens`) and `token-art-update` (`art-update-tokens`, from C-art core) cover the walkthroughs T1–T7, U1–U3.

## Token mirrors (build/token-mirrors)

New table `token_mirror` ([token-mirrors §8](../specs/token-mirrors.md#8-data-model)): `id`, `campaign_id`, `scene_id` (cascade), `token_id` (cascade), `seq`, `col`, `row`, `mode`, copies `name`, `image_asset_id`, `creature_type`, `size`, `shape`, derived `suppressed`, `fogged`, `seen_by`, `created_at`, `updated_at`. No existing table changes.

| Derived | Rule | FR |
|---|---|---|
| `suppressed` | Token `hidden` or `invisible`, or no cell of the footprint on the map | FR-MIR-09 |
| `fogged`, `seenBy` | Fog subject at the mirror's own cells; never the token's copies | FR-MIR-06 |

## 158. Animated tokens (build/animated-tokens)

From [animated-tokens](../specs/animated-tokens.md) (FR-ANIM-03, -04, -06; [ADR-0080](../architecture/adr/0080-animated-tokens.md)). No new table, column or record type; `upgrade:check` has nothing to move.

| Field / store | Change | Rule | Source |
|---|---|---|---|
| `asset.mime` | + `video/webm`, `video/mp4` | an **animated** image: `kind` stays `image`; `bytes` / `hash` = the video's; `width` / `height` / display sizes = the still frame's | FR-ANIM-03, -04 |
| Asset files `<hash>/` | `original` = the video, as uploaded | `display.webp` / `thumb.webp` from the still frame; same write order, dedupe and sweep | FR-ANIM-03 |
| `token` wire row | + `imageAnimated?: true` (derived, not stored) | `imageAssetId` names an animated asset; absent otherwise; DM and players alike | FR-ANIM-06 |
| `token-mirror` wire row | + `imageAnimated?: true` (derived) | from the copied `imageAssetId`; never on a player's Shadow | FR-ANIM-06 |
| Animated-ID set (server memory) | asset IDs whose `mime` is a video | filled at ingest and at start (`assets-pipeline.animated` start hook); read by the token and mirror row builders | FR-ANIM-06 |

## 159. Token forms (build/token-forms)

From [token-forms](../specs/token-forms.md) (FR-FORM-01–12; [ADR-0081](../architecture/adr/0081-token-forms.md)). Added columns only (drizzle push, no FK, no index); `upgrade:check` has nothing to move. No new record type.

| Table / field | Change | Rule | Visibility | Source |
|---|---|---|---|---|
| `entity.token_forms` | + **JSON leaf** `{id, name 1–24, imageAssetId}[]` 0–6, not null default `[]` | characters only (others `[]`); names unique per character (case-insensitive); each image an asset reference via `assets.require` (no FK); written only by `forms.put` | DM + owner (full character); **not** in `RedactedCharacter` | FR-FORM-01, -02, -12 |
| `entity.form_id` | + text, nullable | soft id into `token_forms`: the hand-picked form; null = Base; cleared when its form is removed | DM + owner | FR-FORM-03 |
| `effect_preset.form_id` | + text, nullable | character presets only (zod refine); soft id into the character's forms; absent on a replace = kept; cleared when its form is removed | the preset's rule (DM, owner) | FR-FORM-04 |
| `token.form_image_asset_id` | + text, nullable | **display copy** of the character's shown form image (null = Base) on every token with that `character_id`; written by token-forms' writer (`rederiveForms`: form commands, `mod.putPreset` / `mod.deletePreset`, the `effectHooks` line) and at place / `placeTokenIn` / duplicate (scene duplicate copies it); never in an intent. Wire: `formImageAssetId`, only when set | everyone who receives the token | FR-FORM-06, -07 |
| `token` / `token-mirror` wire rows | `imageAnimated` from the **drawn art** (`formImageAssetId ?? imageAssetId`); a mirror's stored `image_asset_id` copy = the drawn art (FR-MIR-08 `sourceCopies`) | | as the row | FR-FORM-08, FR-ANIM-06 |
| `combatant.image_asset_id` | the bound token's drawn art (bind at Start, `cbtx.bindToken`, add, summon, join, the combat token-changed hook) | | as today | FR-FORM-09 |
| Asset "in use" holders | + `token.form_image_asset_id`; + `entity.token_forms` (`json_each` … `json_extract(value, '$.imageAssetId')`), kind **`token form`** (holder name = the character) | | DM | FR-FORM-11 |

- **Derived** (never stored): `shownFormOf(character)` = among the character's active effects whose `preset_key` is one of its presets with a `form_id` naming an existing form, the latest (`created_at`, then `seq`); else `form_id`; else none. `tokenImageOf(token)` (`@shared/scenes-map/schemas`) = `formImageAssetId ?? imageAssetId`.
- **Snapshot size** (CON-44): 0 B in the heavy scenario (no forms); + ≤ 6 × ≈ 90 B per character with forms (DM, owner) and ≈ 55 B per token while a form shows.
