# Protocol: overview scenes, map variants, player switches

Part of the [protocol](README.md): the section index and how to add one are there.

## 190. Overview scenes core (fix/ovw-core)

From [overview-scenes](../specs/overview-scenes.md) FR-OVW-01–08, -15, -17, -19, -23, -24, -26, -27, -35, -39, -40, -42–48 ([ADR-0075](../architecture/adr/0075-overview-scenes.md), #398). **Built by `fix/ovw-core`: server only.** Shapes: `@shared/overview-scenes/schemas`; events: `@shared/events/overview-scenes`; server: `src/server/features/overview-scenes/`.

**Record types**

| Type | Scope | `sceneOf` | DM | Player | FR |
|---|---|---|---|---|---|
| `overview` | scene | its `id` | Every overview of the campaign, in the snapshot | The shown one only: `{id, campaignId, active}` | FR-OVW-08, -39 |
| `overview-item` | scene, `dmWindow: "active-scene"` | `overviewId` | The shown overview's in the snapshot; others with `sync.loadScene` | The shown overview's non-hidden items, no `locked`, `createdAt`, `updatedAt` (so a lock change reaches no player). Reveal = `upsert`, hide = `delete` | FR-OVW-08, -39, -40 |

**Resolver.** In the sync layer "active scene" means the shown thing: `ActiveSceneCache` reads the active scene, else the shown overview, refreshed on `SceneActivated` and `OverviewShown` before listeners. `provideSceneCampaign` answers overview IDs. `activeSceneOf(tx, cid)` stays battle-only: null while an overview is shown (FR-OVW-07).

**Intents** (WS; `roles` DM unless marked; IDs and time from `ctx`; other campaigns' rows → `not_found`)

| Intent | Payload | Rule | Event | FR |
|---|---|---|---|---|
| `ovw.create` | `{name, folderId?}` → `{overviewId}` | Name as a scene's (1–60). ≤ 50 per campaign else `conflict` | `OverviewCreated` | FR-OVW-01 |
| `ovw.update` | `{overviewId, name?, folderId?}` | `folderId: null` = root. No change → no event | `OverviewUpdated` | FR-OVW-02 |
| `ovw.duplicate` | `{overviewId}` → `{overviewId}` | "‹name› (copy)" cut to 60, same folder, not shown, every item with a new ID. Caps → `conflict` | `OverviewDuplicated` | FR-OVW-03 |
| `ovw.delete` | `{overviewId}` | Items go with it. Shown → `conflict` "Show something else first" | `OverviewDeleted` | FR-OVW-04 |
| `ovw.show` | `{overviewId}` | One transaction: active scene off, shown overview off, target on, `sceneHooks.deactivated` for the scene that went off. Already shown → no event. Every player of the campaign resyncs | `OverviewShown` | FR-OVW-05 |
| `ovw.placeImage` | `{overviewId, assetId, x, y, w, h, hidden?}` → `{itemId}` | `assets.require`; sides 8–16384; on top of its band | `OverviewItemsPlaced` | FR-OVW-15, -22, -23 |
| `ovw.placeLabel` | `{overviewId, x, y, text, style, hidden?}` → `{itemId}` | Text clean, one line, 1–80; `style` strict (`LabelStyle`) | `OverviewItemsPlaced` | FR-OVW-25–27 |
| `ovw.updateItems` | `{overviewId, items: [{itemId, x?, y?, w?, h?, hidden?, locked?, stack?, text?, style?, assetId?, shape?, ownerPlayerId?}]}`, 1–50, none twice | All or nothing. `stack`: `front` / `back` within the band, a group keeping its order. Locked and `x`, `y`, `w` or `h` given → `conflict` (unlock first). By kind, else `invalid`: image no `text` / `style`; label no `w`, `h`, `assetId`, its style has a `dot`; miniature square 8–4096, name 0–40, no `dot`, owner a player of the campaign or null, and a linked one's `text` / `assetId` / `ownerPlayerId` → `conflict`; `shape` and `ownerPlayerId` on miniatures only. No change → no event | `OverviewItemsUpdated` | FR-OVW-19, -21, -23, -24, -26, -27, -32–34 |
| `ovw.placeMiniature` | `{overviewId, assetId, x, y, size, text?, ownerPlayerId?, hidden?}` → `{itemId}` | `assets.require`; side 8–4096 (`w` = `h` = `size`); name 0–40, empty = none; owner a player of the campaign else `invalid`; round, no link, name in the default style at 14 × `size` ÷ 64, inside 8–512 (FR-OVW-36: 14 ÷ the placer's zoom); on top of its band | `OverviewItemsPlaced` | FR-OVW-32, -34 |
| `ovw.addParty` | `{overviewId, x, y, size, hidden?}` → `{itemIds}` | One linked miniature per `partyOf` character not yet on this overview, in a row centred on `x, y`; name (cut to 40), portrait, owner and token shape from the character, name size as `ovw.placeMiniature`. All or nothing; caps → `conflict`. None missing → no event, `itemIds: []`. `hidden`: the panel's Add hidden (FR-OVW-20) | `OverviewItemsPlaced` | FR-OVW-20, -31, -33, -38 |
| `ovw.moveItems` | `{overviewId, moves: [{itemId, x, y}]}`, 1–50, none twice. **DM, player** | All or nothing; locked → `conflict`. Player: one item, else `invalid`; hidden, not shown or unknown → `not_found`, checked first; visible but not their miniature → `forbidden` | `OverviewItemsMoved`, not logged | FR-OVW-17, -35 |
| `ovw.duplicateItems` | `{overviewId, itemIds}`, 1–50 → `{itemIds}` | Copy +24, +24 clamped to the bounds, flags kept, on top of its band. A linked miniature's copy drops `characterId` (one per character per overview, FR-OVW-31). Caps → `conflict` | `OverviewItemsPlaced` | FR-OVW-15, -21 |
| `ovw.deleteItems` | `{overviewId, itemIds}`, 1–50 | All or nothing | `OverviewItemsDeleted` | FR-OVW-21 |

Every item ID must be on `overviewId`, else `not_found`, nothing written. **Built by `build/ovw-minis`:** `ovw.placeMiniature`, `ovw.addParty`, the character link and `ovw.drag`.

**Character link** (FR-OVW-33): the definition-changed hook line `overview-scenes.character-link`: a change to a character's name, portrait or owner reaches its linked miniatures in `entities.update`'s transaction, the rows listed in `EntityUpdated.changes`. Position, size and shape stay.

**Signal `ovw.drag`** (FR-OVW-37; DM, player; `@shared/overview-scenes/schemas` `ItemDragData`): `{overviewId, moves: [{itemId, x, y}]}` or `{overviewId, itemIds, end: true}`, 1–50 items, none twice. No DB, log or `seq`. Sender as `map.drag`: at most one frame per 50 ms, only when it moved, the last position repeated every 1 s at rest; on a drop `ovw.moveItems` first, then `end`; `end` on cancel. Receivers draw the items there and drop the preview on `end`, on an event changing the item, on a snapshot, or after 3 s without a frame (a dropped sender). A client dragging an item ignores others' previews of it. `audience`: **player** sender: one item, else `invalid`; hidden, on an overview not shown or unknown → `not_found`, checked first; not their miniature, or locked (its drop would be refused) → `forbidden`. **DM** sender: every item on that overview of the campaign, else `not_found`. Then any hidden item in the frame, or an overview not shown → other DM connections only; else every other connection.

**Events** (`OverviewCreated`, `OverviewUpdated`, `OverviewDuplicated`, `OverviewDeleted`: `{overviewId}`; `OverviewShown`: `{overviewId, previousSceneId, previousOverviewId}`; `OverviewItemsPlaced`, `OverviewItemsUpdated`, `OverviewItemsDeleted`, `OverviewItemsMoved`: `{overviewId, itemIds}`). None undoable; players get them only through the scene gate, `OverviewShown` by resync.

**Registries and seams**

| Where | Change | Rule | FR |
|---|---|---|---|
| `scenes-map/scene-hooks.ts` | `deactivated?` *(new, non-append member)* | `(env, scene) → RecordChange[]` in `ovw.show`, after the flips, only when a scene went off. `map.activateScene` doesn't run it (`activated` covers a switch). First line: entities re-derive `petPresent` | FR-OVW-44 |
| `sceneHooks` | + `overviewSceneHook` | `activated`: a shown overview off, in `SceneActivated`'s transaction; the row joins its `changes`. `map.activateScene` itself is unchanged | FR-OVW-06 |
| `map.deleteFolder` | also moves overviews to the root | Rows join `SceneFolderDeleted` | FR-OVW-02 |
| `ASSET_USE_KINDS` | + `overview image`, after `prop` | Any item's `assetId`; name = the overview's, one per overview | FR-OVW-45 |

**Signals.** `map.ping`, `map.laser`, `map.pull` carry the overview's ID as `sceneId`, unchanged. `scn.template` from a player with the overview's ID passes the audience hook (it compares IDs) and reaches clients, which draw no template on an overview; a DM's with an overview ID → `not_found` (no such scene).

**Unchanged, tested with an overview shown** (ADR-0075's risk, `overview-scenes/fight.sync.test.ts`, no combat, dice or fog code touched): a running fight (Initiative, attack roll, damage card, next turn), Start on a battle scene not shown, `cbt.start` with an overview ID → `not_found`, pets, free rolls, templates, ping, reconnect, `sync.loadScene` of an overview plain and View as.

**CON-44** (measured, `FR-OVW-08 CON-44`, bundle `overview-scenes` with `ovw-crowd` shown, 300 items and 50 overviews): item row label 594 B, image 436 B, widest (80-char text) 684 B; overview row 277 B (the spec's estimates: 500 B, 200 B). Snapshot DM 184,803 B, player 136,837 B, under the ceilings (DM 1.5 MiB since #256, players 512 KiB). In the DM snapshot in place of the battle scene's tokens and props.

**Fixtures** (FR-OVW-46): units `ovw-sword-coast` (shown; locked `map-large`, three styled labels, one hidden; hidden scroll, `fixtures/assets/props/scroll.svg`), `ovw-phandalin`, `ovw-crowd` (200 labels + 100 images); bundle `overview-scenes` = `scenes` + those. Party miniatures join `ovw-sword-coast` and the crowd's mix with `ovw.addParty` in the miniatures slice. Tests insert miniatures through `overview-scenes/testing.ts` until then.

## 209. Map variants (build/map-variants)

From [map-variants](../specs/map-variants.md) FR-MVAR-01–10, -40–42, -44 ([ADR-0082](../architecture/adr/0082-player-switches.md)). Two intents; no new event, route or record type (both reuse `SceneUpdated`). Data side: [data model §162](../data-model/150-overviews-and-map-variants.md#162-map-variants-and-player-switches-buildmap-variants). Player switches (`map.setPlayerSwitches`, FR-MVAR-20–29, -43): [§210](#210-player-switches-buildplayer-switches).

| Surface | Change |
|---|---|
| `map.putVariants {sceneId, variants: [{id?, name, assetId}] 0–8}` | **DM.** Whole replace, in order. Names trimmed 1–24, unique case-insensitive; duplicate ids → `invalid` (schema). An `id` not one of the scene's → `invalid` "Unknown map variant"; no `id` → `ctx.ids`; each asset `assets.require`. First save (no shown variant): a variant holding the current map becomes the shown one, else "Map" (made unique) is prepended with the current map and shown; > 8 after that → `invalid`. Removing the shown variant → `conflict` "Show another variant first". Empty list → shown cleared, map kept. Shown variant's image changed → the map follows (asset + display size). Same list → ack, no event. Not lock-guarded. → `SceneUpdated` |
| `map.showVariant {sceneId, variantId}` | **DM** (also while the scene is locked). Unknown id → `invalid`. Already shown → ack, no event. Sets `shownVariantId`, `mapAssetId` and the display size from the asset → `SceneUpdated` (+ `mapChanged` hook rows when the map rectangle moved) |
| `map.setSceneMap` | On a scene with variants, also sets the shown variant's `assetId` |
| `map.duplicateScene` (REST duplicate) | Copies the variants with new ids; the copy shows the copied shown variant |
| `scene` record (DM) | + `mapVariants: [{id, name, assetId}]`, `shownVariantId`, `playersFog`, `playersTokens`, `playersProps`, `playersStructure`. Not in `PlayerSceneRecord`: players get only `mapAssetId` and the size, so an unshown variant's asset id never reaches them (FR-MVAR-06) |
| Assets | A variant's asset counts as in use (`scene map`: delete refused); the Maps tag backfill counts variant assets |
| MCP | `scenes_list {q?, cursor?}` (read; overviews excluded), `scene_variants_put` (= `PutVariantsInput` → `map.putVariants`), `scene_show_variant {sceneId, variantId? \| name?}` (exactly one; a name matches case-insensitively, none → `not_found` naming the variants) → `map.showVariant`; both intents on `ALLOWED_INTENTS`; `plan_check` reads the scenes (`PlanWorld.scenes`) and checks scene, ids, names and the shown variant, following earlier planned puts |
| Fixtures | unit `harbour` (maps `maps/harbour-day.svg`, `harbour-night.svg`, `harbour-roofs.svg`; variants Day / Night / Roofs off, Day shown); bundle `map-variants` |
| Client registries | no top-bar item (FR-MVAR-10 as built, integrator ruling); palette commands `mvar.show.0`–`mvar.show.7` ("Show map: ‹name›", DM); Map tool sections `MAP_TOOL_SECTIONS` (`src/client/dm/features/map-variants/map-tool-sections.ts`, append-only: `{id, order, Section({scene, live}), railMark?(scene) → label \| null}`; sections render below the variants, a non-null `railMark` puts the Layers-style dot on `mvar-tool` and joins its Tooltip); bridge store `useViewedSceneBridge` (`src/client/common/features/map-variants/logic.ts`, the DM's viewed scene, overviews excluded) |
| Test IDs | `mvar-tool` (`data-marked`), `mvar-empty`, `mvar-change-map`, `mvar-list`, `mvar-item` (`data-record-id`, `data-shown`), `mvar-name`, `mvar-show` (`data-state`), `mvar-remove`, `mvar-add`, `mvar-section` (`data-record-id` = section id) |

## 210. Player switches (build/player-switches)

From [map-variants](../specs/map-variants.md) FR-MVAR-20–29, -43, -44 ([ADR-0082](../architecture/adr/0082-player-switches.md): server-written copies). One intent, one event; no new route or record type. Columns: [data model §162](../data-model/150-overviews-and-map-variants.md#162-map-variants-and-player-switches-buildmap-variants).

| Surface | Change |
|---|---|
| `map.setPlayerSwitches {sceneId, fog?, tokens?, props?, structure?}` | **DM.** ≥ 1 switch, else `invalid` (schema); unknown scene → `not_found`. Prep, active and locked scenes. Same values → ack, no event. Writes the scene's switches, then `rederiveScene` (with the old Fog value) rewrites every copy in the same transaction → `PlayerSwitchesSet` |
| `PlayerSwitchesSet {sceneId}` | **New event**, logged, not undoable. Changes: the DM scene record (upsert, DM only) + the re-derive's rows. A copy-only change moves neither `updatedAt` nor `rev` and runs no token-changed hooks: the DM gets only the scene upsert; players get deletes / upserts |
| Copies (server only) | `playersOff` on token, token mirror, prop and fog row; `doorsOff` on the structure row; `off` on the server `vision` / `fog-explored` records (from the fog row). Set from the scene by every write that creates or moves one (`tokenCopies`, `mirrorSight`, `propCopies`, a new structure row). Stripped by the DM mappers (`dmTokenRecord`, `dmMirrorRecord`, `withoutSeenBy`, `dmStructureRecord`, `dmFogRecord`) and the player redacts: **never on a wire**, DM included |
| Visibility | Scene visibility hook `map-variants.player-switches` (appended to `visibility-hooks.ts`): `hides` = `playersOff` true, for every player, ahead of fog's owner / placer exemptions (own and party tokens hide too). So `map.moveToken` / `checkMove` → `not_found`; a switched-off token's drag frames and `fog.sight` reach no player. Structure off: the player structure row is `{id, doors: []}`; walls keep blocking moves and sight. Fog off: `fog` row hidden, `vision` / `fog-explored` rows hidden (deleted live); every subject `seenBy` = all players, `fogged` false (an unowned Invisible token still needs Sees invisible, integrator ruling on FR-MVAR-22); explored memory doesn't grow; back on → re-derive, memory grows from current sight |
| `map.duplicateScene` | Copies the switches; the copy's re-derive writes its copies |
| View as (DM client) | Reads the switches from the DM scene record (`viewAsSwitches`): Tokens off dims every token; Fog off = every point clear, no fog-view-as shape; Props off dims every prop (`scn-prop`), Structure off every door (`scn-door`): ×0.5 and Konva attr `dimmed`, P and Party (`viewAsDimmed`) |
| MCP | `scene_player_switches` (= `SetPlayerSwitchesInput` → `map.setPlayerSwitches`, returns the scene summary); intent on `ALLOWED_INTENTS`; `plan_check` checks the scene exists |
| Client registries | No top-bar item. Map tool section `players-see` (`MAP_TOOL_SECTIONS`, order 10: `PlayersSeeSection`, `src/client/common/features/map-variants/PlayersSeeSection.tsx`); its `railMark` = "Players see: n / 4" while a switch is off (dot on `mvar-tool`, joins its Tooltip). Palette commands `mvar.players.fog` / `.tokens` / `.props` / `.structure` ("Players: show / hide ‹category›", DM, viewed scene) |
| Test IDs | `mvar-section` `data-record-id="players-see"` (the Map tool's wrapper), `mvar-switches` (inside it, a `fieldset` whose legend is the label; `data-label`, `data-off`), `mvar-switch` (`data-value` fog / tokens / props / structure, `data-state` checked / unchecked), `mvar-scene-off-icon` (Scenes window row) |
