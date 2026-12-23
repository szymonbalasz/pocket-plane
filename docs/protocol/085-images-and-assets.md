# Protocol: images, tags, picker, Assets window

Part of the [protocol](README.md): the section index and how to add one are there.

## 85. Sprint 5: image attach control (P1)

From [assets-pipeline](../specs/assets-pipeline.md#61-sprint-5-image-attach-control-and-attachments) FR-ASSET-20–23, -27 and [party-board](../specs/party-board.md#66-sprint-5-loot-tab-present-uploads) FR-PARTY-39 (DM gate #256; seams S4, S5; rulings P #17, #18). **Built by `build/image-attach`**: client only; no record type, event, intent or schema change (the `listed` field and attachments: [§82](044-party-board.md#82-sprint-5-party-core-p0)). No data-model change.

| Piece | Contract |
|---|---|
| `ImageAttach` (`@ui/features/assets-pipeline/attach/ImageAttach.tsx`) | Props `max`, `count`, `onAdd(assetId)`, `owner`, `pasteTarget?`, `dropTarget?` (`RefObject<HTMLElement>`, may sit inside a portal: native listeners on the ref's element, re-attached when it changes), `library?` (default true), `disabled?`. Free = `max − count − queued − in flight`. `onAdd` once per finished image, in order, straight from the upload response; the same id may repeat (dedupe is the caller's). Renders nothing without an uploader context |
| Queue (`attach/queue.ts`, DOM-free) | One `POST /api/assets` at a time, multipart `listed=false` (+ `name` for pastes). Pre-check by MIME (PNG / JPEG / WebP / SVG, else "Unsupported file type"; > 25 MB "File over 25 MB"); beyond the free slots "Only ‹n› more images" (first n sent) / "No more images (‹max›)". Progress "Uploading ‹i› of ‹n› · ‹pct› %", then "Processing…". Per-file error lines `‹name›: ‹message›`, cleared by the next add; the queue continues. 401 drops the rest |
| Paste / drop (`attach/paste.ts`, `attach/handlers.ts`) | Paste: no plain text, or a single `http(s)://` token, + ≥ 1 `image/*` file → `preventDefault`, images queued as "Pasted image ‹yyyy-mm-dd hh:mm›" (local); other text → the browser's paste, no upload; no slot / disabled → "No more images (‹max›)". Drop: drags carrying `Files` outline the target (the picker's dashed outline, `data-attach-dragging`) and queue on drop; other drags ignored |
| Uploader context (`@ui/features/assets-pipeline/uploader.tsx`) | `AttachUploaderProvider` / `useAttachUploader()`: `{upload(file, {listed, name?}, handlers)}`. Provided **only** by the DM client root (`DmAttachUploaderProvider`, `@dm/features/assets-pipeline/uploader.tsx`: DM secret; 401 → secret reset). The player client mounts none: no control, picker Upload disabled |
| Picker + upload (`@ui/features/assets-pipeline/AssetPicker.tsx`, `upload.ts`) | Moved from `@dm`; the picker uploads through the context with `listed=true` (its own uploads stay in the library). `uploadAsset(file, secret, {listed, name?}, handlers)` |
| Test IDs | `asset-attach` (+ `data-owner`, `data-remaining`), `asset-attach-upload`, `asset-attach-file-input`, `asset-attach-library`, `asset-attach-hint` / `asset-attach-full`, `asset-attach-progress`, `asset-attach-error` + `asset-attach-error-line`. `asset.test`: `asset-test-attached-id` (+ `data-record-id`), `asset-test-dialog-open`, `asset-test-dialog`, `asset-test-dialog-text`, `asset-test-dialog-drop`. Handout editor: `party-editor-duplicate` |
| Callers | Handout editor: `max` 10, `owner` `party-editor`, paste and drop target = the whole editor form, `disabled` while a save is in flight; an id already in the strip → not added, "Already in this handout". `asset.test` (test mode): one control (`owner` `asset-test`) + one in a Dialog (`asset-test-dialog`, targets inside the portal) |
| CON-44 | No record, no snapshot bytes (attachments are 0 B, §82) |

## 86. Sprint 5: compendium entry images (C5 core)

From [compendium](../specs/compendium.md#9-api--events) FR-CMP-45–49, -53 and [assets-pipeline](../specs/assets-pipeline.md#6-functional-requirements) FR-ASSET-35–38 ([ADR-0054](../architecture/adr/0054-compendium-rest-asset-ids.md), amending ADR-0023 "Secrecy"; DM gate #256). **Built by `fix/cmpimg-core`**: server only (form slots, gallery and lightbox are C5 UI). No new route, event, intent, record type or registry. Data side: [data model §68](../data-model/068-images-and-assets.md#68-sprint-5-compendium-entry-images-c5-core).

| Piece | Contract |
|---|---|
| zod (`@shared/compendium/schemas`) | `IMAGE_SLOTS_MAX = 4`; `EntryImages` = `AssetId[]`, ≤ 4 ("At most 4 images"), unique ("Same image twice"). `CompendiumEntry.imageAssetIds: EntryImages` (an entry with a `source` must have `[]`). `PutEntryBody.imageAssetIds = EntryImages.default([])` (`@shared/compendium/homebrew`) |
| `POST` / `PUT /api/compendium/entries[/:id]` | Body gains `imageAssetIds` (slot order, first = main; whole replace). > 4 or a duplicate → `400 invalid` (issue message as above). In the command's transaction, before any write, each ID through `assets.require` in the entry's campaign: unknown or another campaign's → `404 not_found` "Image not found" (the ID is not echoed), nothing written, no event. Listed assets and attachments both accepted. `CompendiumEntrySaved {entryId, kind, shared}` unchanged (no IDs) |
| `GET /api/compendium/entries/:id` | `entry.imageAssetIds` only after `entryVisibleTo` passes (a hidden entry → `404`, also with `If-None-Match`; never `304`). IDs without an asset row in the entry's campaign are dropped (FR-ASSET-37). `ETag` = opaque SHA-256 over (`updatedAt`, source `version`, monster definition `updatedAt`, delivered IDs): a dropped image changes it; no ID is readable from it |
| Search, `sameAs` | Summaries unchanged: no image fields (OQ-CMP-42) |
| Players (FR-ASSET-36) | A player's compendium REST body may carry an asset ID only for an entry `entryVisibleTo` lets them read; never in an error body, `304` or `ETag`. Entry images never travel on the WS (no record, no event field; attachments have no `asset` record) |
| Fixture loader (`src/server/features/fixtures-adapters/loader.ts`) | Records an attachment's `AssetIngested.assetId` (no record change) under type `asset`: `r.id(key, "asset", i)` and the manifest `records` count attachments and listed ingests in order |
| Fixtures | Unit `cmp-images` (3 attachments; "Moonlit Lantern" shared, "CMP-IMG-SECRET" DM only); bundle `cmp-images`; unit in `session-sim-9` |
| Tests | `images.test.ts` (FR-CMP-45 over REST, -46, -47, -48 ×2, -49, `cmp.putEntry:before-commit`), `image-leak.test.ts` (`FR-ASSET-36 leak property over REST`: 60 seeded steps, both players), `snapshot-size.test.ts` `FR-CMP-53` (+0 B every viewer) |

## 94. Sprint 5: compendium entry images client (C5 UI)

From [compendium](../specs/compendium.md#6-functional-requirements) FR-CMP-49–52 (OQ-CMP-37–42, DM gate #256; seams S5) and [assets-pipeline](../specs/assets-pipeline.md#6-functional-requirements) FR-ASSET-20 (the `ImageAttach` contract, consumed unchanged). **Built by `build/cmpimg-ui`**: client only, both clients. No new route, intent, event, record type or registry: the form sends §86's `imageAssetIds` on `POST` / `PUT /api/compendium/entries`; views read §86's `GET` body. Data side: [data model §73](../data-model/068-images-and-assets.md#73-sprint-5-compendium-entry-images-client-c5-ui).

| Piece | Contract |
|---|---|
| Homebrew form (`@dm/features/compendium/HomebrewForm.tsx`, `homebrew-form.ts`) | Every homebrew kind: "Images (‹n› / 4)" strip below the text preview; tiles in slot order (`thumb`), "Main" Badge on the first; Move left / Remove / Move right. `ImageAttach` with `max = IMAGE_SLOTS_MAX`, `count` = draft length, `owner = "cmp-form"`, `disabled` while saving, `pasteTarget` = `dropTarget` = the form `DialogContent` (portalled; name and text included). `onAdd` appends; an ID already in the draft is skipped with "Already in this entry" (caller-side dedupe, seams S5). Clone prefills a homebrew base's IDs (a copy); an imported base has none; Edit holds the entry's. Cancel drops the draft (uploaded attachments stay) |
| Entry view (`@ui/features/compendium/gallery.tsx`, used by `views.tsx`) | Under the header of every non-monster kind: main image (`thumb`, full width, ≤ 240 px high), others as 64 px `thumb` tiles; nothing without images. Click → lightbox (`display`, ≤ 90 vw × 80 vh; Prev / Next wrap, ← / → keys; "‹n› / ‹N›"; Esc closes). `AssetImg` states (skeleton, broken tile with no text). Same markup in both clients; a player sees exactly what `GET` delivered (FR-CMP-48). Refresh unchanged (FR-CMP-23 / -52) |
| Test IDs | Form: `cmp-form-images` (`data-value` = count), `cmp-form-image` (`data-record-id` = asset ID, `data-value` = slot 1–4), `cmp-form-image-main`, `cmp-form-image-left`, `cmp-form-image-right`, `cmp-form-image-remove`, `cmp-form-image-dup`; control `asset-attach[data-owner="cmp-form"]`. View: `cmp-entry-images` (`data-value` = count), `cmp-entry-image-main` (`data-record-id`), `cmp-entry-image` (`data-record-id`, `data-value` = position 2–4), `cmp-lightbox`, `cmp-lightbox-prev`, `cmp-lightbox-next`, `cmp-lightbox-count` |
| Fixtures | None new: §86's `cmp-images` unit / bundle (already in `session-sim-9`) |
| Tests | `homebrew-images.test.tsx` (FR-CMP-50 form slots ×5, FR-CMP-49 clone prefill), `gallery.test.tsx` (FR-CMP-51 entry gallery ×6: none, spell 2, item 3, lightbox wrap / counter, error tile, player markup), `e2e/cmpimg-ui.e2e.ts` (upload + paste "E2E Lamp", dedupe, move, share; DM lightbox; player-1 main image `naturalWidth > 0`) |
| CON-44 | No record, no snapshot bytes (entry images are REST-only attachments, §86) |

## 108. Sprint 6: image tags core (IM-1)

From [assets-pipeline](../specs/assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im) FR-ASSET-39–43, -49, -50 (DM gate #288; seams S1, S12; rulings IM #10, #23, #25, #28). **Built by `fix/im-core`**: server, shared schemas, fixtures; no client UI (picker: IM-2). Data side: [data model §86](../data-model/068-images-and-assets.md#86-sprint-6-image-tags-core-im-1).

| Piece | Contract |
|---|---|
| Shared (`@shared/assets-pipeline/tags.ts`) | `ImageTag`, `ImageTags` (FR-ASSET-39 rules), `tagKey` (= compendium `fold`), `IMAGE_TAGS`, `ImageContext`, `IMAGE_CONTEXT_TAG`, `ASSET_INTENTS`, intent schemas (strict), `TagChangeResult {changed}`, `DroppedTag {tag, reason: image-full \| campaign-full}`; messages "Too many tags (51)", "Built-in tag", "Tag not found" |
| Record type `asset` | + `tags: string[]` (row null → `[]`). Visibility unchanged: DM `full`, players `hidden` (audience DM; no player snapshot list). Listed rows only |
| `POST /api/assets` `tags` field | Optional multipart `tags` = JSON array under `ImageTags`; anything else → 400 `invalid` (path `tags`), nothing written. Response `{asset, droppedTags?}` (omitted when empty); `asset.tags` = the row's tags after the upload. Parsed in the assets feature route; no `app.ts` change |
| `assets.ingest` `tags?` | `created`: row gets the tags (campaign spelling) or `[]`. `existing`: the sent tags are added (union, existing spelling) → `AssetTagsSet` if anything was added (then `AssetListed` if the request also lists an attachment). A tag past 8 on the image (`image-full`) or a new DM tag past 50 distinct (`campaign-full`) is dropped; checked inside the transaction after the files are written, so the upload never fails for a tag |
| `assets.setTags {assetId, tags}` (DM) | Whole replace, campaign spelling. Asset not in `ctx.campaignId` → `not_found`. Same tags by fold and order → `ack`, no event, no log row. After-state > 51 distinct → `conflict` "Too many tags (51)", nothing written. Result: none (`ack`). Event `AssetTagsSet` |
| `assets.renameTag {from, to}` (DM) | `from` built-in → `invalid` "Built-in tag"; held by no asset of the campaign → `not_found` "Tag not found". Every holder (listed + attachments): `from` → `to` in place, or just `from` removed if it holds `to` (merge); `to` takes the campaign spelling unless fold-equal to `from` (respell). Nothing changed → `{changed: 0}`, no event. Result `{changed}` |
| `assets.deleteTag {tag}` (DM) | Held by none → `not_found`. Removed from every holder, built-ins too. Result `{changed}` |
| `AssetTagsSet {assetId, tags}` | Logged, not undoable. `asset` upsert if listed; an attachment's has no change |
| `AssetTagRenamed {from, to, assetIds}` / `AssetTagDeleted {tag, assetIds}` | Logged, not undoable. `assetIds` = every changed asset (listed + attachments, seq order); one `asset` upsert per changed listed asset. One frame per DM connection (≈ 423 B per image, ASSET §12; ≤ 4 MiB send buffer) |
| `AssetIngested` | Payload + `tags` (the new row's) |
| Visibility (FR-ASSET-50) | All three tag events change only `asset` records → DM connections only; players at most an empty-change frame. Event payloads never go on the wire. No tag in any player REST body (compendium entry bodies carry IDs only) |
| Start hook `assets-pipeline.tags-backfill` | FR-ASSET-49, once per DB (`db_meta` `asset-tags-backfill`); see data model §86. No event, no log row |
| Fixtures | `ingestStep(file, {name?, listed?, tags?})`; units `images` (tagged), `image-tags`; bundles `image-search`, `session-sim-10` |
| Tests | `src/shared/assets-pipeline/tags.test.ts` (`FR-ASSET-39 tag rules`, `FR-ASSET-40 built-ins`), `tags.test.ts` (`FR-ASSET-39 spelling`, `cap 50`, `FR-ASSET-40 built-ins`, `FR-ASSET-41 auto-tag on upload`, `re-upload adds`, `cap on upload`, `FR-ASSET-42 set tags`, `FR-ASSET-43 rename merges`, `delete`, `crash`), `backfill.test.ts` (`FR-ASSET-49 backfill guesses`, no null row), `tags-leak.test.ts` (`FR-ASSET-50 tags never reach a player`), `image-tags.fixtures.test.ts` (`FR-ASSET-39 session-sim-10 loads`, CON-44 sim-10), `snapshot-size.test.ts` (`FR-ASSET-39 CON-44 tags`), `src/server/db/im-schema.test.ts` (push) |
| CON-44 | Heavy + 500 images: DM 817,909 → 925,409 B worst tags (59 % of 1.5 MiB); players byte-identical. Upload `tags` ≤ 220 B per POST |

## 113. Sprint 6: image picker search + tags (IM-2 + IM-3)

From [assets-pipeline](../specs/assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im) FR-ASSET-41 (client), -44–48; hosts [FR-MAP-86, -87](../specs/scenes-map.md#6-functional-requirements), [FR-SCN-55](../specs/scene-tools.md#6-functional-requirements), [FR-ENT-41](../specs/entities.md#6-functional-requirements), [FR-PARTY-47, -48](../specs/party-board.md#6-functional-requirements), [FR-CMP-55](../specs/compendium.md#6-functional-requirements) (DM gate #288; seams S3, S6). **Built by `build/im-picker`**: DM client only; no new intent, event, record, field, route or schema (sends IM-1's, [§108](#108-sprint-6-image-tags-core-im-1)).

| Piece | Contract |
|---|---|
| Matcher (`@shared/assets-pipeline/search.ts`) | `matchImages(assets, q, filter)`: filter narrows first (`all` \| `untagged` \| one tag by `tagKey`), then `searchTier(foldName(name), textWordsOf(tags), queryWords(q))` from `@shared/search/match` (no copy); order tier, then picker order; empty `q` → picker order. Folded name / tag words memoised per record object. `tagChips` (built-ins in `IMAGE_TAGS` order, then DM tags A–Z, counts, Untagged), `tagSuggestions` (≤ 8, by `nameTier`), `existingSpelling`, `renamePrompt` / `deletePrompt` |
| Picker (`AssetPicker`, `AssetPickerDialog`) | + `context?: ImageContext` (`data-context`), search Input (the Dialog focuses it on open; the inline New scene picker never does), Esc clears a non-empty search (window capture, before the Dialog's Esc), chips (one at a time, AND search), selected image's tag editor (`assets.setTags`, whole list), Manage tags (`assets.renameTag` / `assets.deleteTag`). Tag controls disabled unless `live` ("Reconnecting…"); search and chips work on the store. Search and filter reset per open (state lives in the mounted picker) |
| `ImageAttach` | + `context?` (`data-context`): its uploads / drops / pastes send the context tag; From library opens the picker with it |
| `POST /api/assets` from the client | Multipart `tags` = `JSON.stringify([IMAGE_CONTEXT_TAG[context]])` when the context has a tag; no field otherwise (`compendium`, none). `droppedTags` → one Toast each: "Tag ‹tag› not added: 8 tags on this image \| 50 tags in this campaign" |
| Hosts | token Image… `token`; New scene `map` (inline); Props place / Change image `prop`; creature form Portrait… `portrait`; handout editor `handout` (Images block above the body, FR-PARTY-48); homebrew slots `compendium-item` for items, else `compendium`; stronghold room editor `stronghold` (its uploads are listed); `asset.test` none. Players: no picker (FR-ASSET-23, -27) |
| Visibility | Unchanged (FR-ASSET-50): tags only on the DM's `asset` records; IM-1's leak property covers every frame |
| Test IDs | ASSET §7 S6 list, plus `asset-picker-selected` (the selected image's name, also when hidden by search / filter), `asset-picker-no-match-clear` (Clear search in the empty result), `asset-tags-rename-to` (Rename Input), `asset-tags-prompt` (merge / delete line), `asset-tags-dialog` |
| Tests | `src/shared/assets-pipeline/search.test.ts` (`FR-ASSET-44 "Gob el" finds Elite Goblin`, `tags searched`, `order`; `FR-ASSET-46 tag filter`; `FR-ASSET-47 edit tags` helpers), `src/client/common/features/assets-pipeline/picker.test.tsx` (`FR-ASSET-45 search`, `FR-ASSET-46 tag filter`, `FR-ASSET-47 edit tags`, `FR-ASSET-48 context tags uploads`, `FR-ASSET-41 cap on upload` client), one `FR-ASSET-48 every picker filters` test per host (`scenes-map/image-pickers.test.tsx` FR-MAP-86 / -87, `scene-tools/props-host.test.tsx` FR-SCN-55, `combat-tracker/portrait-picker.test.tsx` FR-ENT-41, `party-board/editor-images.test.tsx` FR-PARTY-47 / -48, `compendium/homebrew-context.test.tsx` FR-CMP-55); e2e `image-search.e2e.ts` (bundle `image-search`) |
| CON-44 | 0 B: no record, field or frame. Upload `tags` field ≤ 220 B per POST (as §108) |

## 184. Rename and delete an image (fix/image-manage)

From [assets-pipeline](../specs/assets-pipeline.md#65-rename-and-delete-an-image-386) FR-ASSET-62–66 (DM decision #386; OQ-ASSET-05 A, OQ-ASSET-19). **Built by `fix/image-manage`.**

| Item | Shape | Rule | FR |
|---|---|---|---|
| Intent `assets.rename {assetId, name}` *(new, DM)* | `RenameAssetIntent` (`@shared/assets-pipeline/manage`); `name` = `AssetName` (FR-ASSET-08); result none (`ack`) | Image of `actor.campaignId` (listed or attachment) else `not_found` (a sound too). Same name → `ack`, no event, no log row | FR-ASSET-62 |
| Intent `assets.delete {assetId}` *(new, DM)* | `DeleteAssetIntent`; result none (`ack`) | Same `not_found` rule. In use → `conflict` `inUseMessage(uses)`: "In use: ‹name› (‹kind›), … and ‹n› more. Change those first.", nothing written. Else ended-encounter combatants' `imageAssetId` → null, row deleted, one transaction | FR-ASSET-63, -64 |
| Uses (`assetUses`, server) | kinds in order: `scene map`, `prop` (name = its scene; one per scene), `token`, `portrait` (entity), `combatant` (encounter not ended), `handout`, `compendium entry`, `pause card` (unnamed) | By name within a kind; first 5 named (`USES_SHOWN`) | FR-ASSET-64 |
| Event `AssetRenamed {assetId, name}` *(new)* | Logged, not undoable | `asset` upsert if listed; an attachment has no change | FR-ASSET-62 |
| Event `AssetDeleted {assetId, name}` *(new)* | Logged, not undoable | `asset` delete if listed; an attachment has no change (no frame, log row only) | FR-ASSET-63, -65 |
| Serving | `GET /api/assets/:id/:file` | The row is gone → the common 404 at once. Files stay until the start sweep (FR-ASSET-07), which keeps a hash another row holds | FR-ASSET-63 |

- **Visibility:** both events change only `asset` (audience DM) → DM connections only; players get nothing.
- **Registry lines** (append-only): bundle `image-manage-e2e` in `fixtures/bundles/index.ts`. No new record type, log-entry kind or hook.
- **Client:** picker tag row `asset-rename` / `asset-delete` + `data-record-id`, Dialog `asset-manage-dialog` (`asset-rename-name`, `asset-delete-prompt`, `asset-manage-confirm`, `asset-manage-error`).
- **CON-44:** 0 B snapshot growth (no new field); a delete shrinks the DM snapshot by the image's record.

## 189. Assets window; rename and delete sounds (fix/assets-window)

From [assets-pipeline](../specs/assets-pipeline.md#65-rename-and-delete-an-image-386) FR-ASSET-67–70 (DM decision #394; OQ-ASSET-24 C, OQ-ASSET-30 reversed). **Built by `fix/assets-window`.**

| Item | Shape | Rule | FR |
|---|---|---|---|
| Intent `assets.uses {assetId}` *(new, DM)* | `AssetUsesIntent` (`@shared/assets-pipeline/manage`); result `{uses: AssetUse[]}` | An image or sound of `actor.campaignId` else `not_found`; player → `forbidden`. Reads only: no event, no log row | FR-ASSET-68 |
| `assets.rename` / `assets.delete` *(changed)* | as §184 | Accept a sound (`kind` `audio`) too. A sound's use: kind `alert sound`, name = the alert's label (`ALERT_SOUND_NAMES`: Your turn, Roll request, Pause, Resume) for each `campaign.alertSounds` key picking it | FR-ASSET-67 |
| `AssetRenamed` / `AssetDeleted` of a sound | as §184 | `audio-asset` upsert / delete (audience DM, lazy) in place of `asset` | FR-ASSET-67 |
| Window `asset.library` *(new; `@dm/features/assets-pipeline/assets-window`, DM registry line)* | "Assets", launcher order 85 (after Notifications: the first into ⋯ on a narrow bar, so the bell stays), DM only | top-left `dx` 56, 440×560, min 320×280, useful 440×400, `minOpenH` 400; not protected, parkable | FR-ASSET-69 |

- **Registry lines** (append-only): `src/client/dm/windows.ts` (`assetsWindow`), `size-table.ts` DM row `asset.library`, bundle `assets-window-e2e` in `fixtures/bundles/index.ts`; `useful-size.e2e.ts` DM case. Goldens unchanged (the kind is checked by the window contract, FR-SHELL-61).
- **Picker** (`AssetPicker`): `onSelect` optional (none → no Select button); `onOpen(id)` on double-click when there's no `onSelect`; `selectedExtra(asset)` under the tag row. `ImageActions` takes `noun` (`image` | `sound`).
- **Visibility:** unchanged: `asset` and `audio-asset` reach DM connections only; `assets.uses` answers its sender only.
- **CON-44:** 0 B snapshot growth. The Sounds tab loads `audio-asset` lazily (≤ 50 rows, ≈ 14 KB).
