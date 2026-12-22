# Protocol: token art, mirrors, animated tokens, forms, creatures

Part of the [protocol](README.md): the section index and how to add one are there.

## 76. Sprint 4: token creature type (C-art core)

Built by `fix/cmp-art-core` ([FR-ENT-26, -27, -30](../specs/entities.md#6-functional-requirements), [FR-CMP-39](../specs/compendium.md#6-functional-requirements), OQ-CMP-33; [ADR-0050](../architecture/adr/0050-token-creature-type.md)). No new record type, intent, signal or event name. The draw and the Art menu are C-art (`build/cmp-token-art`); until then tokens carry `creatureType` and still draw initials. Data side: [data model §59](../data-model/059-tokens-and-creatures.md#59-sprint-4-token-creature-type-c-art-core).

| Change | Contract | Source |
|---|---|---|
| `token` record (DM and player shapes) | + `creatureType`: one of the 14 SRD types \| `"initials"` \| null, always present. Players: the token's own visibility rule (hidden, fog-hidden, invisible → nothing); no definition field reaches players | FR-ENT-27, -30 |
| `map.placeToken`, `placeTokenIn` (combat Start / Add), `map.duplicateToken`, scene duplicate | placement sets it from the monster's `statBlock.type` (characters null); duplicates copy it; `map.placeToken` never takes it (`invalid`) | FR-MAP-13, -17, -48 |
| `map.updateToken {creatureType?}` | DM only (a player → `forbidden`); a type or `"initials"`; null, `swarm`, `Humanoid` → `invalid`. `TokenUpdated`, logged; token-changed hooks run as before | FR-ENT-27 |
| `EntityUpdated` / `ImportedEntityUpdated` | `changes` may list tokens filled by the definition-changed hook line `scenes-map.creature-type-fill`: the definition gained a type, its tokens with `creatureType` null get it (never `"initials"`); imported: every campaign's, frames only to the active one (one log row per campaign, FR-CMP-08) | FR-ENT-27, FR-MAP-20 |
| Monster `statBlock.type` (entity / imported-entity, DM only) | optional, 14 lower-case types; the Open5e adapter maps it (`ADAPTER_VERSION` 3), and SRD second damage dice into `attacks[].extraDamage` | FR-ENT-26, FR-CMP-39, OQ-CMP-33 |

- CON-44: +20 B per token received as null, ≤ +29 B with `monstrosity`; heavy DM ≤ 637,897 B, players ≤ 258,017 B ([data model §59](../data-model/059-tokens-and-creatures.md#59-sprint-4-token-creature-type-c-art-core)).

## 81. Sprint 4: token art (C-art)

From [entities](../specs/entities.md) FR-ENT-28, -29 (OQ-ENT-22, -30), [compendium](../specs/compendium.md) FR-CMP-19 (S4), [combat-tracker](../specs/combat-tracker.md) FR-CBT-43 (S4 Type), [scenes-map](../specs/scenes-map.md) FR-MAP-29, -35. **Built by `build/cmp-token-art`** (canvas lock after M5): client only; no record type, intent, event, signal or wire field (CON-44: 0 B; the menu sends §76's `map.updateToken {creatureType}`). Data model: [§64](../data-model/059-tokens-and-creatures.md#64-sprint-4-token-art-c-art).

| Piece | Contract | Source |
|---|---|---|
| Glyphs `src/client/common/features/entities/creature-art/` | `index.ts`: `CREATURE_ART` = type → `{viewBox, path}` (14, game-icons.net, glyph path only); `credits.ts`: type → `{icon, author, url}`, CC BY 3.0; `ATTRIBUTION.md` the same 14 rows. Path strings only (licence test) | FR-ENT-28, -29 |
| Draw (`layers/TokensLayer.tsx`, `shape.ts`) | No image + a type → the glyph (65 % of the footprint, `creatureGlyph` white) on `creature.<type>` in a disc (round), rounded square (square) or bare (none, `artBackdropOf`); `"initials"` / null → initials as before; an image wins. `map-token` attr `art` = `image` \| `<type>` \| `initials` (`tokenArtOf`); glyph node `map-token-art`, attr `creature` | FR-ENT-28, FR-MAP-35 |
| Canvas colours (`scenes-map/theme.ts`) | `colors.creature[<type>]` read from `--creature-<type>`, falling back to visual-direction's proposed values (`CREATURE_COLORS`); `colors.creatureGlyph` from `--creature-glyph`, else `#ffffff` | OQ-ENT-30 |
| DM token menu (registry line `entTokenMenu`, order 26, after Shape) | **Art ▸ Creature type (‹Type›)** (the definition's current type via `useDefinitions`; disabled without one) / **Initials**: each sends `map.updateToken {tokenId, creatureType}` on select; checked = the token's `creatureType` (type → Creature type, `"initials"` → Initials, null → neither). Test IDs `ent-token-menu-art`, `ent-token-menu-art-type` (+ `data-value` = the type), `ent-token-menu-art-initials` | FR-ENT-28 |
| Creature form Type (`dm/features/combat-tracker/creature-form.tsx`) | Select `cbt-form-type`: None + the 14 types; Derive / Edit prefill from the source's `statBlock.type`; None omits `type` from the whole `PUT` / `POST` stat block | FR-CBT-43, FR-ENT-26 |
| Credits (`common/features/compendium/credits.tsx`) | Footer **Credits** in the Compendium list view (both clients, `cmp-credits`, always shown) and the DM Creatures window (`ent-list-credits`) → About dialog `cmp-about-dialog`: each imported source (`cmp-about-source` + `data-record-id` = key, `cmp-about-text`) then **Token art** (`cmp-about-token-art`, 14 × `cmp-about-token-art-row` + `data-value` = type). Sources read on open: one `GET /api/compendium/search` page (empty `q`), then one `GET /entries/:id` per non-homebrew source label. The entry view's **About** opens the same dialog with its own source | FR-CMP-19, FR-ENT-29 |
| Bundle (measured, in-memory Vite build, gzip -9 of exactly these modules) | Glyphs 13.1 KB gz in the lazy `canvas-layers` chunk (both clients; raw 27.4 KB); credits 1.9 KB + `art.ts` 0.3 KB in shared chunks; the DM menu 0.7 KB in the DM entry. 16.0 KB gz upper bound in all | §12 (≈ 12.7 KB expected) |

## 195. Token mirrors (build/token-mirrors)

From [token-mirrors](../specs/token-mirrors.md) ([ADR-0077](../architecture/adr/0077-token-mirrors.md)). **Built by `build/token-mirrors`.** New record type `token-mirror`, four intents, four events; one new line each in `tokenChangedHooks`, the features list, the bundle and fixture registries and the canvas layers; fog's scene re-derive gains the subject.

| Intent (DM only) | Payload | Rule | Event | FR |
|---|---|---|---|---|
| `mir.create` | `{tokenId, col, row, mode?}` → `{mirrorId}` | Token's scene; footprint overlaps the map; caps 200 / 2,000 → `conflict`; default `visible` | `MirrorCreated` | FR-MIR-01 – -05 |
| `mir.move` | `{mirrorId, col, row}` | Footprint overlaps the map; same cell → no event | `MirrorMoved` | FR-MIR-12 |
| `mir.setMode` | `{mirrorId, mode}` | `hidden` \| `visible` \| `transparent` \| `shadow`; same → no event | `MirrorModeSet` | FR-MIR-06 |
| `mir.delete` | `{mirrorId}` | | `MirrorDeleted` | FR-MIR-13 |

- **Visibility:** scope `scene`, `dmWindow: "active-scene"`. DM: all but `seenBy`. Player: hidden if `mode` is `hidden` or `suppressed`; `visible` also needs `seenBy` to hold them (fog's `hides`); `transparent` and `shadow` reach every player.
- **Player wire:** `{id, sceneId, col, row, mode, size, shape}`, + `{name, imageAssetId, creatureType}` unless `shadow`.
- **Following:** token-changed hook `token-mirrors.follow`: a move steps each mirror by the same amount; a teleport (`env.teleport`) sets `mode: hidden` and doesn't step; delete removes them; the rows join the token's event. `fog.setInvisible` and the definition refresh call the same sync.
- **Sight:** `rederiveScene` re-derives each mirror as a fog subject at its own cells, and `suppressed` from its token and the map rectangle.
- **Test IDs:** `mir-token-menu-create`, `mir-pick-panel`, `mir-pick-cancel`, `mir-menu` (`data-record-id`), `mir-menu-mode-<mode>` (`data-current`), `mir-menu-delete`; canvas `mir-mirror` (id = mirror id; attrs `mode`, `off`), `mir-label` (attr `text`), `mir-outline`.
- **Assets:** `MAX_UPLOAD_BYTES` 100 MB, `MAX_PIXELS` 250 MP (raster), `MAX_SVG_PIXELS` 100 MP, `DISPLAY_EDGE` 8192.

## 205. Animated tokens (build/animated-tokens)

From [animated-tokens](../specs/animated-tokens.md) FR-ANIM-01–16 ([ADR-0080](../architecture/adr/0080-animated-tokens.md)). One new route; no new intent, event or record type. Data side: [data model §158](../data-model/059-tokens-and-creatures.md#158-animated-tokens-buildanimated-tokens).

| Surface | Change |
|---|---|
| `POST /api/assets` | + optional multipart `poster` (a file). `file` sniffed as WebM (EBML DocType `webm`) or MP4 (`ftyp`, not `qt  ` / `M4A ` / `M4B ` / `M4P `) → `poster` required, else `422` "A video needs its still frame (upload it from the picker)"; video > 20 MB → `413` "Video over 20 MB" (before the poster is read). `poster` with an image or sound → `400`; with any other file → `415`; `poster` not a file → `400` (path `poster`) |
| `GET /api/assets/:id/motion` | **Anyone holding the ID.** The video (`Content-Type` = row `mime`), iff an animated image of the active campaign, else the common `404`. `Cache-Control` / `ETag` / `nosniff` as the other files; `Accept-Ranges: bytes`; one `Range` (`a-b`, `a-`, `-n`) → `206` + `Content-Range`; past the end → `416` + `Content-Range: bytes */size`; several ranges → the whole file |
| `token` record | + `imageAnimated?: true`, the token's existing visibility (players get it with `imageAssetId`) |
| `token-mirror` record | + `imageAnimated?: true`; a player's Shadow carries neither art nor flag |
| `AssetIngested` / `asset` record | unchanged; `mime` tells a video (DM only) |
| MCP `asset_upload` | unchanged; a video gets the `422` above |
| Fixtures | `ingestStep(file, {poster})` (FR-ANIM-16); unit `animated-token`, `animated-town`; bundle `animated-tokens` |
| Test IDs | `anim-upload-webm-note`, `anim-upload-webm-note-dismiss`, `anim-picker-badge`, `anim-preview-video` |

## 206. Token forms (build/token-forms)

From [token-forms](../specs/token-forms.md) FR-FORM-01–16 ([ADR-0081](../architecture/adr/0081-token-forms.md)). Two intents, two events; no new route or record type. Data side: [data model §159](../data-model/059-tokens-and-creatures.md#159-token-forms-buildtoken-forms).

| Surface | Change |
|---|---|
| `forms.put {characterId, forms: [{id?, name, imageAssetId}] 0–6}` | **DM.** Whole replace of a character's forms. Unknown `id` → `invalid`; no `id` → `ctx.ids`; names trimmed 1–24, unique (case-insensitive); each image `assets.require` (`not_found` for another campaign's); not a character of the campaign → `not_found`. Same list → ack, no event. Clears `formId` / preset `formId` naming a removed form. → `TokenFormsSaved {characterId}` |
| `forms.choose {characterId, formId \| null}` | **DM; owner** (also while the sheet is locked); another player → `forbidden` "Not your character". `formId` not a form of the character → `invalid`. Same value → ack, no event. → `TokenFormChosen {characterId, formId}` |
| `mod.putPreset` | `preset.formId?` (character presets only, else `invalid` "Token forms on character presets only"; must name one of the character's forms, else `invalid`; absent on a replace = kept). A changed link re-derives the tokens in `EffectPresetSaved` |
| `mod.deletePreset` | a deleted preset's form drops in `EffectPresetDeleted` (deleting doesn't end the effect) |
| Effect events (`EffectToggled`, `PresetApplied`, CBTX effect events, turn / undo events that end or restore effects) | + `token` rows (and their `token-mirror` / `combatant` rows from the token-changed hooks) from the `token-forms.shown-form` line in `effectHooks` |
| `TokenFormsSaved`, `TokenFormChosen` | logged, not undoable; changes: `entity` (+ `effect-preset` on a removal) + `token` (+ `token-mirror`, `combatant`) rows, each by its record type's rule |
| `entity` record (character) | + `tokenForms`, `formId` (DM, owner; never in the redacted whitelist) |
| `effect-preset` record | + `formId?` |
| `token` record | + `formImageAssetId?` (only when set; everyone who receives the token); `imageAnimated` from the drawn art |
| Internal command | `forms.putPresetWithForm {preset, form}` (fixtures; not an intent): `mod.putPreset` with the form named `form` |
| Fixtures | unit `mira-forms` (assets `tokens/mira-raging.svg`, `tokens/mira-enlarged.svg`); bundle `token-forms` |
| Client registries | DM token menu `forms.form` (order 27); player token menu `forms.form` (order 20); the player registry's `available(t, store?)` gains the client's records (`playerMenuFor(t, entries, store)`) |
| Test IDs | `form-row`, `form-row-add`, `form-row-item`, `form-row-name`, `form-row-change`, `form-row-remove`, `form-header-select`, `form-header-option`, `form-header-preset`, `form-menu`, `form-menu-item`, `form-preset-select`, `form-preset-option`, `form-preset-mark` |

## 211. Creature tags (fix/creature-tags)

From [entities](../specs/entities.md) FR-ENT-45. One command and route; no new event, intent or record type. Column: [data model §11](../data-model/009-scenes.md#11-scenes-entity).

| Surface | Change |
|---|---|
| `POST /api/entities` (monster), `POST /api/compendium/derive-monster` `entity` | + `tags?` (`CreatureTags`, `@shared/entities/tags`: 0–8, trimmed 1–24 chars, fold-unique, built-ins normalised to their spelling); omitted = `[]` |
| `PUT /api/entities/:id/tags {tags}` | **DM.** `entities.setTags`: whole replace of the tag list only → `EntityUpdated {entityId}` (the `entity` change only; no definition hooks). Character → `invalid` "Characters are always tagged Player"; imported → `forbidden`; other campaign → `not_found` |
| `PUT /api/entities/:id` | Unchanged body; the stored tags are kept |
| `entity` record | Monster records + `tags: string[]` (DM). Not in `RedactedPet`; a pet owner's row omits it (`OWNER_PET_OMITTED`); characters and `imported-entity` carry none |
| Derived (client, MCP) | `creatureTagsOf(def)`: character / pet → Player (+ a pet's own), imported → Monster, custom with none → Monster |
| MCP | `PUT /api/entities/:id/tags` on `ALLOWED_ROUTES`; `creature_create` / `creature_derive` `tags?`; `creature_edit` `set.tags` → that route (a step after the definition `PUT`); `creatures_list` + `tags`, filters `tag?`, `untagged?` |
| Fixtures | unit `npc-tagged` (Grek the Cult Leader: Named NPC, Cult; Town Guard: Generic NPC; Spiritual Weapon: Player); bundle `creature-tags` |
| Test IDs | `ent-list-tab-all` / `-player` / `-named-npc` / `-generic-npc` / `-monster` (replace `ent-list-tab-character`), `ent-list-row-tags` |

## 215. Creature delete (build/creature-delete)

From [entities](../specs/entities.md) FR-ENT-14 (DM, 2026-12-19; OQ-ENT-07 and ADR-0009's open row decided: block while used). One command, route and event; no intent, record type or column.

| Surface | Change |
|---|---|
| `DELETE /api/entities/:id` | **DM.** `entities.delete {id}` → `200 {entityId}` (`DeleteEntityResponse`, `@shared/entities/schemas`). Imported → `forbidden`; character → `invalid` "Characters can't be deleted"; pet → `conflict` "Release the pet first"; fought (a combatant, or an entry of a started / ended encounter) → `conflict` "‹name› has been in a fight (encounter ‹name›), so it can't be deleted. Rename or retag it instead."; otherwise used → `conflict` "‹name› is still used: a token on ‹scene›, encounter ‹name›. Remove those first." (tokens per scene, planned encounters' entries, a compendium entry; ≤ 5 named, then "and N more"); other campaign / unknown → `not_found` |
| `EntityDeleted {entityId, name}` | Logged, not undoable. Changes in order: `creature-sheet` delete, per definition trigger its `trigger-state` deletes then the `rule-trigger` delete, `roll-macro` deletes (whole lists rolling as it), the `entity` delete. All DM only (custom monsters are hidden from players, FR-ENT-15) |
| Kept | `roll` / game-log rows (actor name copied), other rows' `derived_from_id` (informational, no FK) |
| Classification | `ENTITY_REFERENCES` in `src/server/features/entities/delete.ts`: blocks / owned / other. The test `FR-ENT-14 schema walk` fails on a foreign key to `entity.id` that isn't listed |
| MCP | `DELETE /api/entities/:id` on `ALLOWED_ROUTES` (the one delete, FR-AGENT-14 amended); tool `creature_delete {id, name}` (name must match) |
| Client | Creatures window row action `ent.delete` (`creatureActions`, append): **Delete…** on custom non-pet monster rows → confirm Dialog. Test IDs `ent-delete` (+ `data-record-id`), `ent-delete-dialog`, `ent-delete-confirm`, `ent-delete-cancel`, `ent-delete-error` |
