# Data model: images, tags, Assets window

Part of the [data model](README.md): the section index and how to add one are there.

## 68. Sprint 5: compendium entry images (C5 core)

From [compendium](../specs/compendium.md#8-data-model) FR-CMP-45–49, -53 and [assets-pipeline](../specs/assets-pipeline.md#8-data-model) FR-ASSET-35–38 ([ADR-0054](../architecture/adr/0054-compendium-rest-asset-ids.md); DM gate #256; seams S1, S5, S14). **Built by `fix/cmpimg-core`** (schema lane 1, after P0): one column (drizzle push, push-safe, no backfill). Server only; the form slots and gallery are C5 UI. Protocol side: [protocol §86](../protocol/085-images-and-assets.md#86-sprint-5-compendium-entry-images-c5-core).

| Table / column | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `compendium_entry.image_asset_ids` | **JSON leaf** 0–4 unique asset IDs, slot order, first = main | `[]` (old rows: none) | the entry's (FR-CMP-14): only in the REST body of a readable entry, stale IDs dropped; never on the WS, never in search summaries | [FR-CMP-45](../specs/compendium.md#6-functional-requirements), -47, -48 |

- **Writes:** only `cmp.putEntry` (whole replace, default `[]`); each ID through `assets.require` in the entry's campaign before any write (listed assets and attachments alike), else `not_found` "Image not found". Imported rows are always `[]` (zod refuses images on an entry with a `source`). Not in `body`: `dataHash`, `searchText` and the per-kind zod are untouched.
- **Relations:** homebrew entry *—* Asset (same campaign; many entries may share one). No FK: a missing asset row is dropped at read (FR-CMP-47, FR-ASSET-37); no asset delete exists (OQ-ASSET-05), a future one must count entry images as references (OQ-ASSET-19). Deleting an entry never touches its assets.
- **Derived:** main image = `imageAssetIds[0]`; the delivered list = stored IDs with an asset row in the entry's campaign; the entry `ETag` hashes it (never the raw IDs).
- **Fixture loader:** an attachment's `AssetIngested` (no record change) is recorded under type `asset`, so `r.id(key, "asset", i)` and the load manifest's `records` list attachments and listed assets in ingest order (P0's `fixtureAttachmentId` removed).
- **Fixtures:** `cmp-images` (`fixtures/assets/items/{lantern, lantern-lit, relic}.svg`, 256 × 256, as attachments; "Moonlit Lantern" shared `[lantern, lantern-lit]`, "CMP-IMG-SECRET" DM only `[relic]`); bundle `cmp-images` = `compendium` + `cmp-images`; the unit also in `session-sim-9`.
- **Snapshot size** (CON-44, `snapshot-size.test.ts`): heavy harness + 20 homebrew entries × 4 attachment images (half shared): every viewer **+0 B** (DM 642,270 B, 930,594 B left of 1.5 MiB; players max 258,498 B).

## 73. Sprint 5: compendium entry images client (C5 UI)

From [compendium](../specs/compendium.md#6-functional-requirements) FR-CMP-49–52 (DM gate #256). **Built by `build/cmpimg-ui`**: client only; no table, column or record type (writes and reads §68's `compendium_entry.image_asset_ids` through the existing REST routes). Protocol side: [protocol §94](../protocol/085-images-and-assets.md#94-sprint-5-compendium-entry-images-client-c5-ui).

- **Client draft:** the homebrew form holds `images: string[]` (slot order, first = main) and sends it as `imageAssetIds` in the whole replace; uploads and pastes become attachments (`asset.listed = false`) at once, whether or not the entry is saved (P's "Never saved" case).
- **Derived:** the view's main image = `imageAssetIds[0]`; the lightbox index is local UI state.
- **Fixtures:** none new (`cmp-images`, §68). **Snapshot size** (CON-44): +0 B per viewer (no record; attachments are outside the `asset` record type).

## 86. Sprint 6: image tags core (IM-1)

From [assets-pipeline](../specs/assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im) FR-ASSET-39–43, -49, -50 (OQ-ASSET-21–26, DM gate #288; seams S1, S12; rulings IM #10, #23, #25, #28). **Built by `fix/im-core`** (schema lane, first): one nullable column (drizzle push, push-safe), no table. Protocol side: [protocol §108](../protocol/085-images-and-assets.md#108-sprint-6-image-tags-core-im-1).

| Table / column | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `asset.tags` | **JSON leaf** `string[]` \| null | null (old rows = pre-IM-1; every ingest since writes an array, `[]` when none sent) | `asset` record field `tags` (null → `[]`): DM `full`, players `hidden`; attachments have no record | [FR-ASSET-39](../specs/assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im), -41, -50 |
| `db_meta` `asset-tags-backfill` | key / value row (no schema change) | absent; written once with the backfill (value = `ctx.clock` ISO time) | server-only (`state:digest` skips `db_meta`) | FR-ASSET-49 |

- **Tag rules** (`ImageTag` / `ImageTags` in `@shared/assets-pipeline/tags.ts`): control characters removed, whitespace runs → one space, trimmed, 1–24 code points, `fold(tag)` non-empty; 0–8 per asset, fold-equal duplicates dropped (first kept, order as given). **Identity = `fold`** (`tagKey`). A tag fold-equal to one already in the campaign (any asset, either kind, or a built-in) is stored in that spelling; only `assets.renameTag` respells.
- **Built-ins** `IMAGE_TAGS` = Tokens, Portraits, Maps, Handouts, Props, Items, Strongholds (chip order); never renamed, may be deleted from assets. **Campaign set** = built-ins ∪ distinct folded tags over all its rows (listed + attachments), ≤ 51 (so 44 DM tags). No tag table; derived per command by a scan of the campaign's rows (`campaignTagSpellings`, seq order).
- **Context tags** `IMAGE_CONTEXT_TAG` (`ImageContext`): token → Tokens, portrait → Portraits, map → Maps, prop → Props, handout → Handouts, compendium-item → Items, compendium → none, stronghold → Strongholds (IM-2 / IM-3 send them).
- **Written** by `assets.ingest` (new row: the sent tags or `[]`; `existing`: union, a tag past 8 on the image or a new DM tag past 50 dropped), `assets.setTags` (replace), `assets.renameTag` / `assets.deleteTag` (every holder, one transaction), and the start backfill (null rows only).
- **Backfill** (`backfill.ts`, start hook `assets-pipeline.tags-backfill`, before listening): skipped if the marker exists; else one transaction: every null row gets the built-ins its uses suggest (`scene.map_asset_id` → Maps, `token.image_asset_id` → Tokens, `entity.portrait_asset_id` → Portraits, `prop.asset_id` → Props, `handout.image_asset_ids` → Handouts, item `compendium_entry.image_asset_ids` → Items; built-in order; none → `[]`) + the marker; no null row → no write, no marker. No event, no log row. A crash commits nothing; the next start reruns it.
- **Persisted runtime state:** none beyond the column and the marker. Crash: each tag command is one transaction (all holders or none).
- **Fixtures:** `image-tags` (requires `images`): 24 listed SVGs under `fixtures/assets/library/` with tags (Ruined Keep + DM tag `zz-lair-secret`, Misc Sketch `[]`) + 2 attachments tagged Handouts; `upload-ogre.svg` committed, not ingested. The `images` unit's steps carry tags (maps → Maps, token art → Tokens; IDs unchanged). Bundles `image-search` = `session-sim-9` + `image-tags`; **`session-sim-10`** = `session-sim-9` + `image-tags` (seams S12; later sprint-6 slices append). No fixture row is null.
- **Snapshot size** (CON-44, `snapshot-size.test.ts` `FR-ASSET-39 CON-44 tags`): heavy harness + 500 library images (80-char names) → DM **817,909 B** no tags, **827,909 B** typical (Tokens + Portraits, +20 B per image), **925,409 B** worst (8 × 24 chars, +215 B per image; 647,455 B left of 1.5 MiB); every player frame byte-identical. `session-sim-10`: DM +6,498 B over `session-sim-9` (24 listed assets), players unchanged.

## 146. Rename and delete an image (fix/image-manage)

From [assets-pipeline](../specs/assets-pipeline.md#65-rename-and-delete-an-image-386) FR-ASSET-62–66 (DM decision #386). **No new table, column or record type.** `assets.rename` / `assets.delete` ([protocol §184](../protocol/085-images-and-assets.md#184-rename-and-delete-an-image-fiximage-manage)):

| Write | Rule |
|---|---|
| `asset.name` | `assets.rename`: FR-ASSET-08's rule (1–80) |
| `asset` row delete | `assets.delete`, only when no holder uses it (below); its files go at the next start's sweep (FR-ASSET-07) |
| `combatant.image_asset_id` → null | `assets.delete`: combatants of **ended** encounters only (history, not synced), same transaction |

- **Holders checked** (derived "in use", never stored): `scene.map_asset_id`, `prop.asset_id`, `token.image_asset_id`, `entity.portrait_asset_id`, `combatant.image_asset_id` (encounter not ended), `handout.image_asset_ids`, `compendium_entry.image_asset_ids` (JSON leaves, `json_each`), `campaign.pause.imageAssetId`; *(token forms, §159)* `token.form_image_asset_id`, `entity.token_forms` (kind `token form`). An asset ID belongs to one campaign, so holders are matched by the ID alone.

## 148. Assets window; rename and delete sounds (fix/assets-window)

From [assets-pipeline](../specs/assets-pipeline.md#65-rename-and-delete-an-image-386) FR-ASSET-67–70 (DM decision #394). **No new table, column or record type.** `assets.rename` / `assets.delete` ([protocol §189](../protocol/085-images-and-assets.md#189-assets-window-rename-and-delete-sounds-fixassets-window)) now also write `asset` rows of kind `audio` (name; row delete).

- **Holder of a sound** (derived, never stored): `campaign.alert_sounds` values (JSON leaf, `AlertKey` → asset ID). A picked sound can't be deleted; deleting an unpicked one frees a slot under the 50-sound cap (FR-ASSET-58).
