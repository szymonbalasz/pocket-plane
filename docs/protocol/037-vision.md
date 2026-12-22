# Protocol: token vision

Part of the [protocol](README.md): the section index and how to add one are there.

## 37. Sprint 3: vision core (V0)

From [fog-of-war](../specs/fog-of-war.md) v2 (FOG, `complete`; gate 1 #207, #208, #210; [ADR-0042](../architecture/adr/0042-dynamic-vision.md)), [scene-tools](../specs/scene-tools.md) (SCN sprint 3), [live-sync](../specs/live-sync.md) (FR-SYNC-19 / -28 as amended by ADR-0042). **Built by `fix/vision-core`** (V0, schema + ws + MAP locks): every contract below; fog's lines are static (no vision source exists before V2), so **players see nothing new**. Supersedes in part [§35](035-fog-and-walls.md#35-sprint-2-phase-2-fog-of-war) (`fog` never windowed, `hides(type, record)`, `dragToDm`, `fogHidden(type, record)`). Data side: [data model §26](../data-model/026-vision.md#26-sprint-3-vision-core-v0).

**ws / registry** (`src/server/ws/`, `src/shared/protocol/`)

| Piece | Contract |
|---|---|
| Identical-upsert drop (FR-SYNC-19 amended, OQ-FOG-37) | `RecordRegistry.classifyChange(change, viewer)` → wire change \| `"same"` \| null: `visible → visible` whose wire data (after `redact` / `dmRedact`) is deep-equal for that connection = `"same"` (dropped). Stateless before / after compare, **per change**. The hub sends nothing when no change passes the matrix (FR-SYNC-17); an event whose surviving changes were all dropped still goes out **empty** (keeps `seq`), unless the event carries `quietWhenUnchanged: true` ([§101](095-initiative.md#101-sprint-5-ally-side-client-r4)): then that connection gets no frame; the frame schema allows `changes: []` and the client advances `seq` with no store change and no `resync`. `filterChange` = the wire change or null; `filterChanges(changes, v) → {changes, touched}` |
| `dmRedact?(record)` on registration | The DM's `full` wire: strips server-only copies. `token` (`seenBy`), `scene-prop` / `aoe-template` (`seenBy`), `scene-structure` (`doorSeen`), `fog` (darkness `seenBy`), `fog-explored` / `vision` (`campaignId`) |
| `derived?: true` | No table; `snapshot` computes rows (`vision`); commands list before / after |
| `snapshot(src, v, scope?: {sceneId})` | A scene load passes the scene; providers may return only its rows |
| `dmWindow: "active-scene" \| "view-as"` | `view-as` (FR-FOG-43, scene scope only): never in the DM snapshot; `sync.loadScene {sceneId, viewAs}` → `ack {records}` = every `view-as` type's rows of that scene that player may see (their visibility fn, no active-scene gate), on the DM wire; only `view-as` types. `viewAs` not a player of the DM's campaign → `not_found` (resolver `records.providePlayerCampaign`, campaign-management). Without `viewAs`: `active-scene` types only (ADR-0041). Live events unchanged |
| Signal audience (FR-SYNC-28 amended) | `"all" \| "dm" \| {players: string[]}`: `{players}` = other live DM connections + those players'. `validAudience`, `reaches` in `signals.ts` |
| `SNAPSHOT_CEILING` (`hub.ts`, #208, #256) | DM **1.5 MiB** (1,572,864 B; was 1 MiB), players 512 KiB; over → `warn`, never blocks |
| Test helpers | `convergence` compares `view-as` types only for the client's loaded pair (`ClientView.viewAs`); `leakScan` scans every `ack.records` incl. View-as acks; `playerViewer(campaignId, playerId)`; harness `loadViewAs(sceneId, playerId)` + `viewAs` |
| DM client (`src/client/common/sync/connection.ts`) | `SyncSnapshot.viewAs {loaded, loading, types}`; `loadViewAs(sceneId, playerId)` (one load in flight; a superseded ack is dropped; the ack replaces every row of the `view-as` types it lists); `clearViewAs()`; a snapshot resets it (pure helpers `samePair`, `dropTypes`, `viewAsAfterSnapshot` in `@shared/protocol/scene-window`) |

**Record types** (fog-of-war `records.ts`)

| Type | Scope | DM wire | Player visibility | Snapshot |
|---|---|---|---|---|
| `fog` | scene, `sceneOf = id`, **`dmWindow: "active-scene"`** (OQ-FOG-30 B) | `{id, campaignId, fill, box, runs, shapes, darkness, explored, undo}` (darkness without `seenBy`) | redacted `{id, fill, box, runs, shapes, darkness, explored}`; darkness = shapes with the viewer in `seenBy` (FR-FOG-44) | DM: active scene (+ `sync.loadScene`); player: active scene |
| `fog-explored` | scene, **`dmWindow: "view-as"`** | `{id, sceneId, playerId, shape}` ([ADR-0076](../architecture/adr/0076-explored-memory-shapes.md)) | redacted (same fields) iff `playerId = viewer`, else hidden | player: own rows; DM: none (View-as load). V0: no writer |
| `vision` | scene, **`dmWindow: "view-as"`**, `derived` | `{id, sceneId, playerId, blind, see, dark, inv?}` | own row only | V0: none (no source; V2 computes) |
| `token`, `scene-prop`, `aoe-template`, `scene-structure` | unchanged | never `seenBy` / `doorSeen`; token `invisible: true` only when true (DM) | `hidden` or fog-hidden **for that player** (`fogHidden(type, record, playerId)`: not in `seenBy` and not their own token; `seenBy` null → hidden); doors iff the viewer is in `doorSeen[n]`; never `seenBy`, `doorSeen`, `invisible` | unchanged |

**Intent** `map.checkMove {tokenId, col, row}` → `{ok, hints: [{guard, segments: [x1, y1, x2, y2][]}]}` (scenes-map, `CheckMoveInput` / `CheckMoveResult`; DM, player): read-only dry run of the move guards (`MoveGuards.check`); not logged, no event, no `seq`. Same authorization as `map.moveToken`: a token the player does not see (hidden, fog-hidden for them, not on the active scene, unknown) → `not_found`, checked before ownership; visible but not theirs → `forbidden`; off the map → `invalid`. The wall guard's hint = one piece of the **first** crossed segment, clipped to 0.5 cell either side of the crossing (FR-SCN-38); the DM gets `{ok: true, hints: []}`.

**Registries** (append-only, [AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files))

| Registry | Member | Signature (V0 call sites) |
|---|---|---|
| `scenes-map/visibility-hooks.ts` | `derive?` | `(read, {type, sceneId, cells, points?, ownerPlayerId?, placedByPlayerId?, invisible?}) → {fogged?, seenBy?}` via `deriveSceneObject` before every subject write: place, `placeTokenIn`, duplicate (copies `invisible`), move, owner change (`map.updateToken`), size refresh, scene duplicate, SCN prop / template writes, `scn.addDoor` (`points` = door samples) |
| | `hides?` | `(type, record, viewer) → boolean` (record + viewer; per player) |
| | `dragAudience?` | `(read, token, at \| null) → playerId[]` (replaces `dragToDm`): several hooks → intersection; `map.drag` → `"dm"` while hidden, seen by nobody or off the active scene, else `{players}` (`"dm"` when empty) |
| | `rederive?` | `(env, change: RecordChange) → RecordChange[]` after a token write (place, move, update, hide / reveal, duplicate, delete, size refresh) or a structure edit (FR-SCN-39); rows join the event after the write's own row, before token-hook rows. Fog's line: `[]` in V0 |
| `scenes-map/scene-hooks.ts` | `activated?` | `(env, scene) → RecordChange[]` in `map.activateScene` after both flags flip; rows join `SceneActivated`. Fog: a `visionStale` scene re-derives and clears the flag |
| `scenes-map/move-guards.ts` | guard result | a guard may return `{refuse?: message, hint?: {segments}}` (refuse = `conflict(message)`; throwing still works); `MoveGuards.check(...) → {ok, hints}` for `map.checkMove` |
| `campaign-management/player-hooks.ts` *(new, `playerHooks`)* | `added?` | `(env, player) → RecordChange[]` in `player.add` after the insert; rows join `PlayerAdded`. Fog's line (`fog-of-war.player-membership`): the active scene re-derives (the new player joins `seenBy` / `doorSeen`); other scenes with a fog row → `visionStale`; scenes without one re-derive at once |

- **Exports** (scenes-map): `tokenHiddenForPlayers(t)` = `hidden` or (`fogged` and unowned) = party-level "seen by no player" (FR-FOG-14, OQ-FOG-36; combat call sites unchanged); `tokenHiddenFor(t, playerId, campaignId)` (FR-FOG-11 per player); `rederiveDependants(env, change)`. `placeTokenIn` returns `dependants` (none in V0; combat's Start / Add callers list only `change` until V2).
- **Fog lines** (`fog-of-war/hooks.ts`: visibility; `lifecycle.ts`: scene + player hooks; `derive.ts`, `rederive.ts`, `backfill.ts`): static per-player copies (data model §26); fog commands re-derive with `rederiveScene` (undo entries keep `prevShapes` / `prevDarkness`, `rev` + 1); `created` writes the v2 defaults; `duplicated` copies shapes / darkness / setting (not memory, `rev` 0, not stale); `deleting` lists the `fog` delete and every `fog-explored` row. Start hook `fog-of-war.seen-by-backfill` (FR-FOG-40) before listen.
- **Shared geometry** (pure): `@shared/fog-of-war/shapes` (zod `Dec2`, `FogShapeGeom`, `FogShapeOp`, `FogLayerShape`, `DarknessShape`, `DarknessRow`; caps 100 shapes / 20 darkness / 16 KiB row / 3–64 vertices / circle 0.5–60; `shapeProblem`, `shapeContains` (exact on 1/100-cell integers, boundary-inclusive, even-odd), `shapeBox`, `shapeEdges` (circle as a circumscribed polygon), `legacyShape` (sprint-2 forms → the same cells), `staticState`, `inDarkness`); `@shared/fog-of-war/vision` (`sightPolygon(origin, r, occluders)`: two-pass angular sweep with radius culling, 64-gon bound, rounded to 0.01; `sightPolygons`, `playerVision` (blind, `see`, `dark`, `inv`), `pointVisible`, `invisibleSeen`, `prepareStaticLayer` / `samplePoint`, `pointInPolygon`, `polygonCells`). `@shared/scene-tools`: segment coordinates ≤ 2 decimals, `SEGMENT_MIN_LENGTH` 0.05, `blockingSegments` on coordinates scaled by 200 (exact), `sightOccluders`, `doorSamplePoints`, `wallHint`.
- **Benchmark** (`vision.bench.ts`, `bun run bench`, V0 exit gate, FOG §12; median ms): one polygon typical 0.14 / caps 0.55 (≤ 2 / ≤ 10); a move 0.88 / 6.80 (≤ 10 / ≤ 30); full-scene re-derive 2.91 / 21.07 (≤ 20 / ≤ 60); `vision` record at 4 sources ≤ 22,430 B (≤ 48 KiB). Caps = 2,000 segments within r 24, 100 fog + 20 darkness shapes, 200 tokens × 16 cells, 6 players × 4 sources.
- **Events** (declared, logged, not undoable; darkness / explored commands built in V1, [§42](035-fog-and-walls.md#42-sprint-3-freeform-fog--darkness-v1); `TokenInvisibleSet` in V2): `DarknessPlaced` / `DarknessMoved` / `DarknessRemoved` / `DarknessCleared` `{sceneId, editId, darknessId?}`, `FogExploredSet {sceneId, on}`, `ExploredForgotten {sceneId}`, `TokenInvisibleSet {sceneId, tokenId, invisible}`; `FogEditKind` gains the v2 kinds.
- **CON-44** ([§11](011-conflicts-log.md#11-conflicts-log), #208), measured: data model §26.

## 49. Sprint 3: dynamic vision server + Invisible (V2)

From [fog-of-war](../specs/fog-of-war.md) v2 (FOG §14 slice V2; #207, #210, #216). **Built by `build/vision-server`**: the server side of dynamic vision on [§37](#37-sprint-3-vision-core-v0)'s contracts: each player's sight from their own tokens (FR-FOG-32 / -33, cached, FR-FOG-38), per-player copies by sight (FR-FOG-34 / -36 / -46), the derived `vision` record (FR-FOG-39), explored memory (FR-FOG-37), darkness filtered by sight (FR-FOG-44), the re-derive triggers (FR-FOG-35), per-player `map.drag` / `scn.template` audiences (FR-FOG-15) and `fog.setInvisible` (FR-FOG-45). V3 draws it. Data side: [data model §36](../data-model/026-vision.md#36-sprint-3-dynamic-vision-server--invisible-v2).

**Intent** (DM only, ADR-0021 D; a player → `forbidden`)

| Intent | Payload (zod, `@shared/fog-of-war/schemas`) | Ack | Rejects |
|---|---|---|---|
| `fog.setInvisible` | `FogSetInvisibleInput {tokenId, invisible}` | `{}`; same value → no event | `not_found` (token not in `ctx.campaignId`); `invalid` (zod) |

One transaction: the token's `invisible` + its `derive`d `fogged` / `seenBy` (`updatedAt` moves only when `fogged` flips: `invisible` is on the DM wire only, so a player who keeps seeing the token gets nothing) + token-changed hook rows on a party-level flip (FR-FOG-13 / -14) + one log entry → **`TokenInvisibleSet {sceneId, tokenId, invisible}`** (logged, not undoable); changes: `token`, hook rows. Not a source change: an owned token keeps its vision. Any scene, prep or live.

**`vision` record** (derived, [§37](#37-sprint-3-vision-core-v0)): one per (scene, player with ≥ 1 source on it), even with senses all 0 (`see: [], dark: []`). Snapshot: a player's own row on the active scene; the DM only through `sync.loadScene {sceneId, viewAs}` (FR-FOG-43), computed from the DB through the cache. Events list a player's row when their sight's inputs **and** polygons changed (create on the first source, delete when the last one goes, update otherwise; `before` = the cached sight clients last got, else a placeholder that never equals a record, so the update always goes out). Only the players whose sight the write changed are listed: a source write → its old and new owner; a senses edit → the definition's owners; a player add → that player; fog, darkness and structure edits, activation of a stale scene and a scene copy → every player.

**Re-derive triggers** (FR-FOG-35; scenes-map's `rederive` member, bound by `fog-of-war/lifecycle.ts`; one transaction with the write, rows after the write's own row, before token-hook rows; one change per record, BL-13)

| Write | Re-derive |
|---|---|
| Fog edit / setAll / undo, darkness place / move / remove / clear | The scene, every player (V1 call sites) |
| `scn.*` structure edit, door state (FR-SCN-39) | The scene, every player |
| A **source** (owned, not hidden) placed (`map.placeToken`, `placeTokenIn` incl. combat Start / Add), moved, duplicated, deleted, resized (FR-MAP-20 size refresh), hidden / revealed, owner changed | Its scene(s); `vision` + memory for the old and new owner. A non-source token write: only its own `derive` |
| Senses edit (entities' definition-changed hook `fog-of-war.senses`, incl. Sees invisible) | The active scene if it holds a source of that definition; its other source scenes → `visionStale` (no fog row → re-derived at once) |
| Player added (`player-hooks.ts`) | The active scene for that player; other scenes → `visionStale` |
| `map.activateScene` of a `visionStale` scene | Inside the activation (V0); any full re-derive also clears the flag |
| `map.duplicateScene` (#216) | The copy, once its tokens are copied (folded into the creates: one change per record); never active, so no memory and no player frame |
| `map.setGrid`; `fog.setInvisible` | None beyond the write (`fog.setInvisible`: that token's `derive`) |

- **Order** in a re-derive: `fog` (darkness `seenBy`, FR-FOG-44), `vision`, `fog-explored`, tokens, props, templates, `scene-structure` (doors), token-hook rows.
- **Explored memory** grows only on the **active** scene with Explored on, for the players a re-derive lists (never on a prep scene, so View-as testing grows nothing), and only when a polygon adds real ground; ≥ 5,000 vertices → stops growing (`warn`).
- **Darkness filter** (FR-FOG-44): `seenBy` adds the players whose sight polygons meet the shape's bounding box. A darkness edit, a move or a memory change reaches a player as a `fog` upsert only when their filtered list changed.
- **Combat** (FR-FOG-14): `TokenPlacer` lists each placed token's `dependants` after its create (combat-tracker `join.ts`, #216); no other combat change.
- **Signals** (FR-FOG-15): `map.drag` position frames → the DM + the players in the stored token's `seenBy` (owner included) who also see the token at the previewed cell on the cached polygons (an unowned invisible token: Sees-invisible polygons only); `end` frames → the stored token's seers. DM `scn.template` → the players who see an uncut cell (via `derive`).
- **Cache** (FR-FOG-38, `fog-of-war/vision-cache.ts`): per SQLite connection, LRU 256, key = fog `rev`, structure `rev`, darkness geometry, sources `(tokenId, col, row, size, senses)`; entries computed in a transaction stay pending until it commits (a TEMP marker row, so a rolled-back rev leaves no entry).
- **Tests**: per player on snapshot, every frame, View-as ack, fresh connection and `resync` (`vision-leak`, `invisible`, `vision-triggers`, `con44` tests; harness `fixtures/units/fog-of-war/vision-harness.ts`). Fixtures: unit `vision-crypt` (FOG §13), bundle `vision` = `scenes` + `goblin-2` + `encounter-1` + `fog-ambush` + `scn-walls` + `vision-senses` + `vision-crypt`.

## 54. Sprint 3: vision client (V3)

From [fog-of-war](../specs/fog-of-war.md) v2 (FOG §14 slice V3; #207, #210). **Built by `build/vision-client`** (canvas lock 3rd): the clients draw [§49](#49-sprint-3-dynamic-vision-server--invisible-v2)'s records. No new intent, event, record type, signal or wire field. Data side: [data model §40](../data-model/026-vision.md#40-sprint-3-vision-client-v3).

| Client part | Where | Rule | Source |
|---|---|---|---|
| Player render | `fog` layer (order 30), one `fog-mask` shape, `fog-of-war/vision-render.ts` | Static fog (explored memory draws Fog as Explored while the scene's `explored` is on), then from the player's own `vision` row: `dark` ring dimmed + grey where not statically clear, `see` clear, darkness inside any polygon as a darker transparent tint (only see-through polygons reach inside darkness, FR-FOG-33); blind → map dark, grid redrawn, chip `fog-blind` | FR-FOG-21, -36 |
| Blind (player) | `MapCanvas`: `isBlind` / `blindStore`; `TemplatesLayer`: `canvasBlind` (`fog-of-war/blind.ts`) | Others' pings, pull marks and laser are not drawn; others' kept AoE templates are dropped from the store the layers read, their live previews skipped; own placement draws | FR-FOG-36 |
| View as (DM) | fog bar `fog-view-as` (Players + "DM"); fog layer keeps the pair | Pick → `sync.loadScene {sceneId, viewAs}` (one in flight, spinner `data-loading`); another pick / viewed scene → that pair; "DM" → `clearViewAs`; snapshot → reload; reject → Toast, back to "DM". Draws only the loaded pair matching the pick and the shown scene: P's render at 70 % (`fog-view-as`, attr `player`), markers `fog-vision` / `fog-explored` (attr `player`) | FR-FOG-20, -43 |
| Token menu line | `src/client/dm/features/scenes-map/token-menu.ts` ← `fogTokenMenu` (`fog.invisible`, order 45) | `fog-token-menu-invisible` (`data-state` checked / unchecked) → `fog.setInvisible {tokenId, invisible: !current}` | FR-FOG-47 |
| Token overlay line | `tokenOverlays` ← `fogTokenOverlay` (DM only) | Fog badge (seen by nobody); `fog-token-invisible` badge + `dim` on invisible tokens; with View as P: `dim` = P can't see it (FR-FOG-34 / -46 on P's loaded polygons; `vision.inv` for invisible ones), replacing the Invisible fade; `subscribe` re-runs on a new pair | FR-FOG-20, -47 |
| No-vision hint | fog bar `fog-no-vision` | "No vision set for: ‹names›": owned tokens on the viewed scene whose definition's senses are 0 / 0 (absent = 0) | FR-FOG-17 |

- Colours are placeholder tokens until theme-system (OQ-FOG-17): `--fog-darkvision` (fallback `#52525b`, 50 %), `--fog-darkness-seen` (`#1e1033`, 45 %).
- Others' *ephemeral* `scn.template` previews: scene-tools' `TemplatesLayer` draws none while `canvasBlind` (`fog-of-war/blind.ts`) holds (granted shared change).

## 63. Sprint 4: vision core (V6)

From [fog-of-war](../specs/fog-of-war.md) (FOG sprint 4, `complete`; gate 1 #245; [ADR-0047](../architecture/adr/0047-party-vision.md), refines [ADR-0042](../architecture/adr/0042-dynamic-vision.md)), [character-sheet-full](../specs/character-sheet-full.md) (FR-CHARX-49 / -50 amended), [live-sync](../specs/live-sync.md) (OQ-FOG-58). **Built by `fix/vision-s4-core`** (V6; schema + ws + sheet locks): the 999 ft default, map edges and inward simplification, party vision on the server, the redo stack, the brush shape schemas, server-originated signals and View as → Party. No party-vision or brush UI yet (V9 / V10); `fog.sight` is sent by V8's `map.checkMove` hint. Data side: [data model §48](../data-model/026-vision.md#48-sprint-4-vision-core-v6).

**Intents** (DM only, ADR-0021 D; a player → `forbidden`)

| Intent | Payload (zod, `@shared/fog-of-war/schemas`) | Ack | Rejects | Source |
|---|---|---|---|---|
| `fog.setPartyVision` | `FogSetPartyVisionInput {on}` | `{}`; same value → no event | `invalid` (zod) | FR-FOG-49 |
| `fog.redo` | `FogRedoInput {sceneId, expectedEditId}` | `{editId}` | `not_found` (scene); `conflict` "Nothing to redo" / "Fog changed — check and redo again" (not the most recently undone entry) | FR-FOG-56 |
| `fog.edit` (extended) | `shape` may be a brush shape `stroke [r, x0, y0, …]` (r 0.5–10, 1–256 points) or `cells {box: [col0, row0, cols, rows], runs}` (box ≤ 128 × 128, FR-FOG-04 runs ≤ 500, "1" painted, ≥ 1 cell) | `{editId}` (kind `‹op›-shape`) | as before; a brush shape in `fog.placeDarkness` → `invalid` (zod) | FR-FOG-26 |
| `sync.loadScene` (extended, hub) | `viewAs: "party"` (`VIEW_AS_PARTY`) | `ack {records}` = every player's `vision` + `fog-explored` of the scene (DM wire) | as before (DM only) | FR-FOG-43 |

- **`fog.setPartyVision`**, one transaction: the `fog_settings` row + the **active** scene re-derived for every player (subjects, darkness `seenBy`, memory, every `vision` listed with its new `shared` flag) + `visionStale` on the campaign's other scenes with a fog row (scenes without one re-derive at once) + one log entry → **`PartyVisionSet {on}`** (logged, not undoable). Changes: `fog-settings` first, then the re-derive rows. Prep or live. Crash hooks `fog.setPartyVision:before-commit` / `:after-commit`.
- **Undo / redo** (FR-FOG-07 / -56): the stack is ≤ **50** entries (was 20). `fog.undo` now marks the entry undone (`undoneAt`, `next*` = the state it replaced) instead of deleting it; undone entries are the redo list (always the newest `seq`s). `fog.redo` re-applies the most recently undone entry (the undone one with the lowest `seq`), clears its mark → **`FogRedone {sceneId, editId, kind}`** (logged, not undoable; changes as `FogEdited`). Any new fog edit / setAll / darkness intent deletes the redo list first. Survives reload and restart.
- **`fog` record (DM wire):** + `redo?: {n, editId, kind}` (the next redo entry and the redo depth; absent when nothing to redo); `undo.n` ≤ 50. Players: unchanged (no `undo`, no `redo`).

**Record types**

| Type | Scope | DM wire | Player visibility | Snapshot | Source |
|---|---|---|---|---|---|
| `fog-settings` *(new)* | campaign; id = campaignId | `{id, partyVision}` | full | everyone, one record per campaign (no row = `partyVision: false`) | FR-FOG-49 |
| `vision` (amended) | as [§37](#37-sprint-3-vision-core-v0) | `{id, sceneId, playerId, blind, see, dark, inv?, src}`; server-only `shared` never on a wire | own row: full (minus `campaignId`, `shared`); another player's row: **redacted without `inv`** iff `shared` (party vision on at compute time), else hidden | players: every row of the active scene the fn allows (own; + every other player's while party vision is on); DM: View-as loads only | FR-FOG-39, -51 |

- `src` = the source token id of each polygon of `see ++ dark`. Polygons are rounded to 0.01 and simplified inward-only at 0.05 cell (FR-FOG-33); `dark` is omitted when darkvision ≤ vision.
- **Switch transitions** (one `PartyVisionSet`, per player): on = upserts of every other player's `vision` on the active scene and of every subject another player sees, own memory grown; off = deletes of the others' `vision` and of every subject not seen by own sight (incl. invisible tokens seen only through another player's Sees invisible); memory kept. After the event each store equals that player's fresh snapshot (convergence). Reconnect: the snapshot reads stored `seenBy` and computes `vision` with `shared` from `fog_settings`.

**Server-originated signals** (OQ-FOG-58; `src/server/ws/signals.ts`, `hub.ts`)

| Piece | Contract |
|---|---|
| `registerServer(def)` on `SignalRegistry` (`defineServerSignal({name, schema, rate?: {perSecond, key(data)}})`) | A signal type only the server sends; a client sending its name → `unknown_intent` |
| `withSignals(result, [{name, payload, audience: playerId[]}])` | A command result carrying signals on a symbol key (never serialized with the ack); `resultSignals(result)` reads them |
| Hub fan-out | After the intent's `ack`, in that connection's frame order: the payload through the registered schema (unregistered / invalid → `error` log, nothing sent), then every **other** live connection of the sender's campaign whose **player** is in the audience (never a DM connection, never the origin connection) gets `{type: "signal", name, data, from}` (`from` = the intent's sender). Rate per receiver: ≤ `perSecond` frames with the same `key` in any 1 s window; an excess frame is **dropped, never delayed** (nothing is held, so no preview can follow a later event) |

| Signal | From | Audience | Rate | Source |
|---|---|---|---|---|
| `fog.sight {sceneId, tokenId, see, dark}` (`FogSightPayload`) | the server, on a `map.checkMove` that returned a `fog-sight` hint (V8); `from` = the sender | `fogSightAudience(read, token, sender)` (`fog-of-war/sight-signal.ts`): nobody unless the token's scene is **active** and the token isn't hidden; only players who hold it (`seenBy` + owner); party vision off: the owner when the sender isn't the owner; on: every holder but the sender, nobody while party-blind; never the DM | ≤ 4 / s per token per receiver, excess dropped | FR-FOG-53 |

**Registries**

| Registry | Member | Signature |
|---|---|---|
| `scenes-map/scene-hooks.ts` | `mapChanged?` *(new, non-append member, review A8)* | `(env, scene) → RecordChange[]` in `map.setGrid` / `map.setSceneMap` after the scene row, **only when the map rectangle moved** (map size, cell size or offsets); rows join `SceneUpdated`. Fog's line: re-derives the scene (sight is cut by the map edges); memory grows only on the active scene |

- **Fog's `activated` line** (FR-FOG-35): a stale scene's re-derive rows carry each subject's `before` as seen by nobody (`seenBy: []`, `doorSeen: {}`): players held nothing of a non-active scene, so a stale copy that over-included them becomes nothing instead of a `delete` naming a record they never got.
- **Senses** (FR-CHARX-49 amended, `@shared/entities/schemas`): `senses.visionFt` optional, 0–995 step 5; absent (or no `senses`) = Normal = 999 ft; `999` / `1000` → `invalid`. `char.edit {set: {senses}}` without `visionFt` clears a stored value. Open5e adapter: no `visionFt` with SRD darkvision; `ADAPTER_VERSION` "2".
- **Shared geometry** (`@shared/fog-of-war/vision`): *(#434)* an occluder `[x1, y1, x2, y2, 1]` is one-way: the sweep drops it for an origin on its right (`sightOccluders`, FR-SCN-61); `senseRadii(senses)` (`[see, dark]` cells; vision ≤ 999 ft = 199.8, darkvision ≤ 120 ft, `dark` 0 when ≤ `see`); `mapBounds(scene)` (grid units, rounded inward) + `boundsEdges`; `prepareScene(walls, darkness, bounds?)`; `simplifyInward(flat, origin)`; `sourcePolygons(scene, source)`; `playerVision` adds `src`; `partyVision(list)` (FR-FOG-50); `NORMAL_SENSES`, `VISION_NORMAL_FT`, `SIMPLIFY_CELLS`. `@shared/fog-of-war/brush` (stroke / cells containment; stroke via `area.ts` since V9, §77); `@shared/fog-of-war/shapes`: `FogBrushGeom`, `FogLayerShape` + `stroke` / `cells`, `isBrush`, `LayerShapeLike`.
- **Server** (`fog-of-war`): `sight.ts` sources with Normal default and the 12-source party cut (round robin over players in campaign order, `warn`, FR-FOG-52); cache key + map rectangle + party flag (FR-FOG-38); `derive.ts` party sight into `seenBy` (`visionOf` = the party's while on; party-blind); `rederive.ts` party memory (every player's row grows from the changed players' polygons) and `shared` on `vision` changes; `settings.ts` (`fog-settings`); `upgrade.ts` start hook `fog-of-war.vision-model-upgrade` (FR-FOG-40: `db_meta` `fog-vision-model` < 2 → re-derive each campaign's active scene, mark the rest `visionStale`, write 2 last; a DB created from scratch is stamped 2).
- **Test helpers:** `convergence` projects `view-as` rows by the ids the loaded pair's `loadViewAs` returns now (party and party vision included); harness `visionHarness(bundle)` / `visionServices(bundle)`, `expectSee(want, marks, {party})`; fog `legacySenses(db)` (0 / 0 senses for static-fog tests).
- **Benchmark** (`vision-s4.bench.ts`, `bun run bench`, r 199.8, 2,000 walls on 120 × 120 + edges, medians): one polygon 1.48 ms (≤ 10), a move with party vision on at 12 sources 22.6 ms (≤ 30), the switch 125.7 ms (≤ 150), own `vision` at 4 sources 23,250 B (≤ 48 KiB).
- **CON-44** (#208, never raised; `con44-s4.test.ts`, measured): data model §47.

## 74. Sprint 4: sight while dragging (V8)

From [fog-of-war](../specs/fog-of-war.md) FR-FOG-53 / -54, [scenes-map](../specs/scenes-map.md) FR-MAP-39, [scene-tools](../specs/scene-tools.md) FR-SCN-38 (seams S1, S12; review A1–A3, A6, A7; [ADR-0047](../architecture/adr/0047-party-vision.md) option 3A, refines [ADR-0040](../architecture/adr/0040-token-move-guards.md)). **Built by `build/vision-drag`** (canvas lock 2nd; `move-guards.ts` non-append edit). No new intent, signal, record type, event or `map.drag` field; `fog.sight` is [§63](#63-sprint-4-vision-core-v6)'s, now sent. Data side: [data model §57](../data-model/026-vision.md#57-sprint-4-sight-while-dragging-v8).

| Piece | Contract |
|---|---|
| `map.checkMove` ack (`CheckMoveResult`, `@shared/scenes-map/schemas`) | `{ok, hints: MoveHint[]}`; `MoveHint` = `SegmentsHint {guard ≠ "fog-sight", segments [x1, y1, x2, y2][]}` \| **`FogSightHint {guard: "fog-sight" (FOG_SIGHT_HINT), tokenId, see: number[][], dark: number[][]}`** (flat grid units, rounded + simplified, FR-FOG-33). Guard hints first (list order), then the hint phase's |
| Hint phase (`move-guards.ts`: `moveHints` append-only list, `MoveHintRegistration {name, hint(env, token, to) → {hint, signals?} \| undefined}`) | `MoveGuards.check(env, token, from, to, {as?})` runs every guard (dry run), then the hint members **only when every guard passed**, wherever a guard sits (a refusing guard registered later → no hint, no signal). `as: {role: "player", playerId}` gates the phase on the guards run **as that player**; the sender's own `ok` / guard hints stay its own. Hint members get the real sender. The result carries the members' signals (`withSignals`). `map.moveToken` (`run`) never runs the phase |
| `map.checkMove` (scenes-map) | A DM checking a token with an owner passes `as` = the owner (FR-FOG-53 review A2: a DM drag's sight only from cells the owner could reach; the DM's move stays unguarded). Authorization unchanged |
| Fog's member `fog-of-war.sight` (`fog-of-war/sight-hint.ts`) | For a counted source (owned, not hidden, within the 4 / 12 caps): `previewSight` = `playerVision(occluders, [the source at the checked cell])` → `{see, dark}` (empty arrays when its origin is in darkness without see-through); the hint + `fog.sight {sceneId, tokenId, see, dark}` to `fogSightAudience` (§63). Read-only; own LRU (`PREVIEW_CACHE_MAX` 64) keyed by the scene's sight base (fog rev, structure rev, map rect, darkness) + the moved source's `(tokenId, col, row, size, senses)` |
| Client drag probe (`scenes-map/drag-probe.ts`, `DragProbe`, one per canvas, in `CanvasContextValue.probe`) | Fed by the drag state (`drag-preview.ts` `DragState` in `pointers.drag` + `previews.local` x / y). `map.checkMove` per previewed-cell change: debounce 50 ms (`PROBE_DEBOUNCE_MS`), ≥ 100 ms apart (`PROBE_MIN_GAP_MS`, ≤ 10 / s), **one in flight**, newest cell wins; acks of an older cell / drag / pre-snapshot dropped, zod-parsed, rejects ignored. Players probe their drags, the DM only tokens with an owner (`probesDrag`). Subscribers: `cell`, `ack(drag, result)`, `done(tokenId, settled)` (settled = the drop's `map.moveToken` answer, at once on cancel), `reset` (snapshot, leaving live, scene switch, unmount); `recheck()` re-sends the current cell |
| Wall hint (`scene-tools/wall-hint.ts`) | `subscribeWallHint(probe, onChange)`: `scene-tools.walls` pieces of the current cell's ack; cleared on `cell`, `done`, `reset` (FR-SCN-38 unchanged) |
| Sight preview (`fog-of-war/sight-preview.ts`, `FogLayer.tsx`) | Dragger: the newest ack's `fog-sight` for the dragged token; no hint (refused cell) keeps the last; kept until `done`'s settle or `reset`. Receivers: the newest `fog.sight` for T kept only while the canvas shows T's drag preview (FR-MAP-40), so it drops on `end`, a `token` change for T (`TokenMoved`), a snapshot, a scene switch, 3 s after the last `map.drag`; also on leaving live. `previewVision(vision, previews)` replaces T's polygons (by `src`) in **T's owner's** `vision` record only (`inv` re-indexed; blind only while no polygon is left). A drawn `vision` change mid-drag → `probe.recheck()`. `fog-vision` marker: previewed `see` / `dark` + attr `preview` = token ids |

- **Order:** the hub answers each frame before the next (FR-SYNC-14) and sends `fog.sight` right after the ack, never later (excess dropped, §63), so every preview precedes the drop's `TokenMoved` (test `FR-FOG-53 order`).
- **Traffic** (FOG §12, test `FR-FOG-53 drag traffic`, `vision-party`, party on, 30-cell drag in 3 s): `map.drag` ≤ 20 / s with keys `sceneId, tokenId, x, y` / `end`; `map.checkMove` ≤ 10 / s, one in flight, ack ≤ 1 KiB typical; `fog.sight` ≤ 4 / s per receiver, ≤ 1 KiB typical.

## 80. Sprint 4: party vision client, View as Party, Blinded (V10)

From [fog-of-war](../specs/fog-of-war.md) (FR-FOG-48, -21, -20, -43, -49–51; OQ-FOG-50, -55, -61; [ADR-0047](../architecture/adr/0047-party-vision.md), [ADR-0049](../architecture/adr/0049-trigger-state.md) D2; seams S6). **Built by `build/party-vision`**. No new record type, intent, event or signal; one optional wire field on `vision`. Data side: [data model §63](../data-model/026-vision.md#63-sprint-4-party-vision-client-view-as-party-blinded-v10).

| Piece | Contract |
|---|---|
| Fog's `effectHooks` line `fog-of-war.blinded` (`fog-of-war/blinded.ts`) | For each `{characterId}` creature: the character's source tokens (owned, not hidden); `markScenesStale` on their scenes → the active one (and any without a fog row) re-derives for the tokens' owners (party vision on: every player), in the causing transaction; the others get `visionStale`. `{combatantId}` (monsters) → nothing. Rows join the causing event (`EffectsAdded`, `EffectsEnded`, `EffectUpdated`, `HpApplied`, …) |
| Blinded source (`sight.ts`) | A source whose character has an active `blinded` condition effect (`effect.kind = condition`, `condition = blinded`, `endedAt` null; secret or not) has **no polygon**. Blind = every source Blinded or dark-blind. The sight cache key carries each source's Blinded bit (`-` / `open` / `secret`, FR-FOG-38). The drag hint (`fog-sight`) of a Blinded source: none |
| `vision` (amended) | + optional **`reason`** = `blinded` \| `unknown` (`BlindReason`): only while blind with a Blinded source among the causes; `unknown` when a **secret** one is (OQ-FOG-61). Absent = not blind or darkness only. Server-only `secret: true` (never on a wire) |
| Visibility (amended `redactVision`) | Own row: full (with `reason`). Another player's shared copy: no `inv`, **no `reason`**; when `secret`: a **non-source** `{id, sceneId, playerId, blind: false, see: [], dark: [], src: []}`. DM (View as): full, with `reason` |
| Party sight with a secret Blinded (`partyOf`) | A `secret` player's sight counts as none (no polygon, not blind), so party-blind and every `seenBy` match the others' copies |
| Leak tests (`blinded.test.ts`, `vision-party`) | Per player: snapshot, every frame, a fresh connection, a `resync`; the secret case: no P1 or P2 frame contains `Blinded`, `blinded`, `"secret"` or the effect id |
| Party vision Switch (`fog-of-war/PartyVisionSwitch.tsx`, fog bar) | `fog-party-vision` (`data-state`), Tooltip "Every player sees what any player sees — all scenes"; follows the campaign's `fog-settings` record; sends `fog.setPartyVision {on}` (DM) |
| View as → **Party vision** (`fog-view-as` `data-value` = `party`) | `sync.loadScene {sceneId, viewAs: "party"}` (V6's ack: every player's `vision` + `fog-explored` of the scene); allowed while party vision is off (OQ-FOG-55) |
| Drawn union (`fog-of-war/party-view.ts` `partyView`) | Player: own `vision`; party vision on (`fog-settings`): every `vision` record of the scene it holds. DM View as P: P's; party on: every record + P's memory. View as Party: every record + every memory row. Each record first takes its owner's sight previews (`previewVision`, FR-FOG-54: a party member's drag shows for all who draw it). Union = the polygons listed together (`inv` re-indexed); blind = every drawn record blind (own record with `reason: unknown` under party vision = a non-source, as the server) |
| Blind chip (`fog-blind`) | `data-reason` = `darkness` \| `blinded` \| `unknown`; text "Magical darkness — you can't see" / "Blinded — you can't see" / "You can't see" (own record's reason; party-blind without a blind own record → `unknown`) |
| Grey darkvision ring (`vision-render.ts`, `grey-map.ts`) | The map image's greyscale copy (once per image: offscreen canvas `filter: grayscale(1)`, else Konva's Grayscale filter) drawn into the ring's static cover (`source-in`), then `fog.darkvision` at 50 % (`source-atop`); statically clear parts of the ring and `see` stay in colour; one Konva layer |
| Konva markers (FOG §7) | `fog-vision` + attrs `src` (token ids), `shared` (other players drawn), `preview`; `player` = `party` for View as Party. `fog-darkvision-grey` attr `on`. `fog-explored` `cells` = the union's |
| E2E (`e2e/party-vision.e2e.ts`, `vision-party`) | Grey ring by composited pixel (`e2e/support/pixels.ts` `canvasPixel`: `stage.toCanvas()` → `getImageData`; HSL saturation ≤ 0.05 in player-2's ring, > 0.5 on the DM's plain map); the Switch; party drag preview; reload; View as Party; Blinded / secret Blinded chips (Initiative row conditions, Effect… Hidden from players) |
