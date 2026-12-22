# Data model: token vision

Part of the [data model](README.md): the section index and how to add one are there.

## 26. Sprint 3: vision core (V0)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) v2 (FOG, `complete`; sprint-3 gate 1 #207, #208, #210; [ADR-0042](../architecture/adr/0042-dynamic-vision.md)), [scene-tools](../specs/scene-tools.md#8-data-model) (SCN sprint 3) and [character-sheet-full](../specs/character-sheet-full.md#81-stat-block-additions-entities-json-leaf-zod-only-no-column) (senses). **Built by `fix/vision-core`** (V0): every column, table and zod below (drizzle push, push-safe defaults) plus the per-player copies' derive (static only: no vision source exists before V2) and the boot backfill. Nothing new reaches players: with no senses set, every player view and the DM's equal sprint 2's (migration test, FR-FOG-40). Protocol side: [protocol §37](../protocol/037-vision.md#37-sprint-3-vision-core-v0).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `scene_fog` | + `shapes` (JSON `{op, rect \| polygon \| circle}[]` ≤ 100), `darkness` (JSON `{id, rect \| polygon \| circle, seenBy?}[]` ≤ 20), `explored` (bool), `rev` (int, + 1 per fog write), `visionStale` (bool) | `[]`, `[]`, false, 0, false | DM: shapes, darkness **without** `seenBy`, `explored`; players: shapes, darkness with the viewer in `seenBy`, `explored`; `rev`, `visionStale` server only | [FR-FOG-26–29](../specs/fog-of-war.md#6-functional-requirements), -35, -38, -44 |
| `scene_fog_edit` | + `prevShapes`, `prevDarkness` (JSON, nullable); `kind` + `reveal-shape`, `fog-shape`, `explored-shape`, `darkness-place`, `darkness-move`, `darkness-remove`, `darkness-clear` | null (pre-v2 rows: undo → shapes `[]`, darkness unchanged) | DM: depth + latest kind on `fog` | FR-FOG-07 |
| `fog_explored_shape` (new, record type `fog-explored`) | see below | no row = nothing explored | the row's player only; DM on demand (View as) | [FR-FOG-37](../specs/fog-of-war.md#6-functional-requirements), -43 |
| `token`, `prop`, `aoe_template` | + `seen_by` (JSON player ids, nullable) | null = pre-v2: **hidden for every player** until the boot backfill (fail closed) | **server only**: no wire carries it (`dmRedact` / `redact` strip it) | [FR-FOG-10](../specs/fog-of-war.md#6-functional-requirements), -40 |
| `token` | + `invisible` (bool, #210) | false | DM wire only when true; players never get the key | [FR-FOG-45](../specs/fog-of-war.md#6-functional-requirements) |
| `scene_structure` | + `door_seen` (JSON `{<n>: playerId[]}`, nullable) | null = pre-v2: no door for any player until the backfill | server only | [FR-SCN-36](../specs/scene-tools.md#6-functional-requirements) |
| `scene_structure.walls` / `doors` (JSON leaves) | coordinates are numbers with ≤ 2 decimals (more → `invalid`); integers stay valid; length ≥ 0.05 | no migration | as before | [FR-SCN-07](../specs/scene-tools.md#6-functional-requirements) |
| `entity.statBlock.senses` (JSON leaf, both kinds) | `{visionFt, darkvisionFt: int 0–120 step 5, seesMagicalDarkness: bool, seesInvisible?: bool}` (zod in V0; `char.edit` key **built** in V5, [protocol §39](../protocol/031-character-sheet.md#39-sprint-3-sheet-senses-v5); `seesInvisible` stored only when true) | absent = 0, 0, false, false | not on the other-players whitelist (DM + owner only) | [FR-CHARX-49 / -53](../specs/character-sheet-full.md#6-functional-requirements) |
| `vision` (record type, **derived**, no table) | `{id = sceneId:playerId, sceneId, playerId, blind, see, dark, inv?}` | none in V0 (no source) | that player only; DM on demand (View as) | [FR-FOG-39](../specs/fog-of-war.md#6-functional-requirements) |

### Explored memory (`fog_explored_shape`, record type `fog-explored`, [ADR-0076](../architecture/adr/0076-explored-memory-shapes.md)) — owner [fog-of-war](../specs/fog-of-war.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| sceneId + playerId (PK), campaignId | ID → Scene (`ON DELETE CASCADE`), ID → Player (`ON DELETE CASCADE`), ID → Campaign | One row per (scene, player); wire `id` = `sceneId:playerId` | FOG §8 |
| shape | JSON | Polygons → rings (outline, then holes) → flat `[x, y, …]`, grid units, 2 decimals; never shrinks; ≥ 5,000 vertices → stops growing. The old `fog_explored` (box + runs) is emptied at start and dropped at release | FR-FOG-37 |
| updatedAt | timestamp | `ctx.clock` | FOG §8 |

- **Per-player copies** (FR-FOG-10 / -34, V0 static): a subject's sample points (token / prop / template: footprint cell centres, templates uncut; door: FR-SCN-36's points = `doorCells` centres on integer doors, 2 per cell-length piece on freeform ones) are tested once against the static state (base mask, then shapes in order; boundary-inclusive) and darkness. `seenBy` = every player of the campaign iff a point is statically clear and outside darkness, else `[]`; owned token = every player (owner + party); unowned **invisible** token = `[]`; a player-placed template is no fog subject (every player). `fogged` = seen by nobody (players exist) or statically hidden (no players); an owned token's `fogged` = statically hidden (sprint 2's value). Doors: `doorSeen[n]` likewise, `f = 1` iff seen by nobody.
- **Who writes them:** `derive` before every subject write (place, `placeTokenIn`, duplicate, move, owner change, size refresh, SCN prop / template writes, `scn.addDoor`); a scene re-derive (`rederiveScene`) after fog commands, on a new player (active scene; other scenes → `visionStale`) and on activating a stale scene; the **boot backfill** (`fog-of-war.seen-by-backfill` start hook, before listen, one transaction per scene with a null copy, no event, `updatedAt` untouched, idempotent). `updatedAt` moves only with a wire-visible field (`fogged`, `f`), so a `seenBy`-only change is dropped from every frame.
- **Derived** (never stored): static state, darkness containment, sight polygons (`@shared/fog-of-war/vision`, V2 on), `blind`, `vision`. The vision cache (FR-FOG-38) is memory only (V2).
- **Persisted runtime state:** fog rows (+ shapes, darkness, setting, `rev`, `visionStale`), undo stacks, explored memory, `seen_by` / `door_seen` / `fogged` / `invisible`, committed with their command.
- **Snapshot size** (CON-44, #208: DM ceiling 1 MiB, players 512 KiB, no headroom guard): heavy harness + FOG v2 rows on the active scene (12 typical shapes, 2 darkness shapes, each player's explored memory): DM 672,677 B (375,899 B left), `fog` 1 row 1,355 B (windowed), no `view-as` rows; players 278,468–281,528 B (`fog-explored` 297 B each); the View-as ack with memory at the run cap 6,255 B. `vision` at 4 sources ≤ 22,430 B at caps (benchmark, [protocol §37](../protocol/037-vision.md#37-sprint-3-vision-core-v0)).

## 36. Sprint 3: dynamic vision server + Invisible (V2)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) v2 (FOG §14 slice V2). **Built by `build/vision-server`**: no new table or column; V2 writes [§26](#26-sprint-3-vision-core-v0)'s per-player fields by sight. Protocol side: [protocol §49](../protocol/037-vision.md#49-sprint-3-dynamic-vision-server--invisible-v2).

| Field | Written by (V2) | Rule | Source |
|---|---|---|---|
| `token.seenBy`, `prop.seenBy`, `aoe_template.seenBy`, `scene_structure.doorSeen` | `derive` before every subject write; every re-derive (protocol §46 triggers) | P ∈ `seenBy` iff P is not blind and a sample point is statically clear outside darkness, or inside one of P's sight polygons (a polygon without see-through never counts in darkness). Owned token: owner + every non-blind player. Unowned **invisible** token: only players with a Sees-invisible polygon over a sample point (static clear, Explored and memory never count). Player-placed template: every player. A player without sources: the static rule (sprint 2) | FR-FOG-10, -34, -36, -46 |
| `fogged` (same rows), door `f` | as above | Unowned: seen by nobody (statically hidden while the campaign has no players; an unowned invisible token: true then). Owned: statically hidden | FR-FOG-10 |
| `token.invisible` | `fog.setInvisible` (DM); `map.duplicateToken` copies it; placement false | bool; DM wire only, never a player's | FR-FOG-45 |
| `scene_fog.darkness[].seenBy` | every re-derive | + the players whose sight polygons meet the shape's bounding box (V1's static part kept) | FR-FOG-44 |
| `scene_fog.visionStale` | senses edit / player add → true on non-active scenes with a fog row; the activation re-derive and any full scene re-derive → false | — | FR-FOG-35 |
| `fog_explored_shape` (one row per scene × player) | every re-derive on the **active** scene with `explored` on, for the players it lists, when a polygon adds real ground | the stored shape plus what P's polygons (`see` or `dark`) add; never shrinks; ≥ 5,000 vertices → not written (`warn`) | FR-FOG-37 |

- **Sources** (FR-FOG-32): tokens with `ownerPlayerId` of a campaign player, not `hidden`; per player oldest `seq` first, ≤ 4 (more → `warn`, ignored); senses = the definition's `statBlock.senses` (absent = 0); origin = footprint centre.
- **Derived** (not stored): each player's sight (`see` / `dark` polygons, `blind`, `inv`), the `vision` record; the vision cache (server memory, per connection, LRU 256, written after commit).
- **CON-44** (#208, `con44.test.ts`, measured): with no senses, V0's heavy figures stand (DM 673,475 B; players 278,689–281,749 B). With real sight at caps on the heavy battle scene (one player at 4 sources, see r 12 / dark r 24, 300 walls): DM 681,447 B (the 300-wall structure row and 4 tokens; 367,129 B left of 1 MiB), players ≤ 283,929 B of 512 KiB, that player's `vision` 7,789 B (≤ 48 KiB), the View-as ack with memory at the run cap 14,033 B (≤ 48 KiB). A source move at those caps (server: derive, write, re-derive, memory, log): median ≈ 7–8 ms.

## 40. Sprint 3: vision client (V3)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) v2 (FOG §14 slice V3). **Built by `build/vision-client`**: no schema change, no new record type or field. Protocol side: [protocol §54](../protocol/037-vision.md#54-sprint-3-vision-client-v3).

- **Client only** (FOG §8 "Derived"): the DM's View as pick (`fog-of-war/view-as.ts`, null = "DM") and the loaded `(sceneId, playerId)` pair it draws (mirrored from the sync connection's `viewAs`); the player's blind state (read from the own `vision` row).
- **CON-44:** unchanged (no new record or field; View-as rows load on demand, [§26](#26-sprint-3-vision-core-v0)).

## 48. Sprint 4: vision core (V6)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) (FOG sprint 4; #245) and [character-sheet-full](../specs/character-sheet-full.md#81-stat-block-additions-entities-json-leaf-zod-only-no-column) (FR-CHARX-49). **Built by `fix/vision-s4-core`** (schema lock first this sprint; drizzle push, push-safe: one new table, nullable columns). Protocol side: [protocol §63](../protocol/037-vision.md#63-sprint-4-vision-core-v6).

### Fog settings (`fog_settings`, record type `fog-settings`) — owner [fog-of-war](../specs/fog-of-war.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| campaignId (PK) | ID → Campaign | one row per campaign; no row = party vision off | FR-FOG-49 |
| partyVision | bool, default false | `fog.setPartyVision` | FR-FOG-49 |
| updatedAt | timestamp | `ctx.clock` | — |

### Changed

| Table / field | Change | Rule | Source |
|---|---|---|---|
| `scene_fog_edit.undoneAt` | + timestamp \| null | set by `fog.undo` (the entry joins the redo list), cleared by `fog.redo`; undone entries are deleted by any new edit | FR-FOG-56 |
| `scene_fog_edit.nextBase`, `nextShapes`, `nextDarkness` | + JSON \| null (`{fill, box, runs}`, shapes, darkness) | the state the undo replaced; null while not undone | FR-FOG-56 |
| `scene_fog_edit` depth | ≤ 50 per scene (was 20) | the oldest dropped past 50 | FR-FOG-07 |
| `scene_fog.shapes` | + `{op, stroke: [r, x0, y0, …]}`, `{op, cells: {box, runs}}` | fog shapes only, never darkness; containment `@shared/fog-of-war/brush` | FR-FOG-26 |
| `entity.statBlock.senses.visionFt` | optional, 0–995 step 5 (JSON leaf, zod) | absent = Normal 999 ft (never stored); a stored value, 0 included, kept; no row rewrite | FR-CHARX-49 |
| `db_meta` key `fog-vision-model` | "2" | the vision-model version; a DB created from scratch is stamped 2; a DB without it (sprint 3) gets the one-time boot re-derive | FR-FOG-40 |

- **Derived (not stored):** the `vision` record's `src` (source token id per polygon) and server-only `shared` (party vision on at compute time); party sight and party-blind (FR-FOG-50); the 12-source party set (FR-FOG-52, round robin); redo depth.
- **Written differently** (no new column): with party vision on, every subject's `seenBy` = every player iff any player sees it (owned tokens: the owner always, the rest unless party-blind); darkness `seenBy` by the party's polygons; each player's `fog_explored` row grows from the party's polygons (kept when switched off). Senses absent = Normal: sources see 999 ft bounded by walls, closed doors and the map rectangle's edges (FR-FOG-32 / -33).
- **Fixtures:** units `vision-legacy` (Mira, Thorn senses 0 / 0; first in bundle `fog`), `vision-invisible` (Goblin 2 Invisible; Thorn Sees invisible), `vision-brakka` (for session-sim-8); bundle `vision-party` = `vision` + `vision-invisible`. `session-sim-7`: Brakka (no senses) is one of player-1's Normal sources.
- **CON-44** (#208, `con44-s4.test.ts`, measured on the realistic-heavy harness; PCs at Normal 999 ft): DM 670,513 B (party on 670,512 B; 378,064 B left of 1 MiB); players party off 277,670–280,900 B (own `vision` ≤ 659 B), party on 280,730–283,790 B (+2,890 B; `vision` type ≤ 3,513 B; 240,498 B left of 512 KiB). Caps (2,000 random walls on 120 × 120, own origins), party on: 12 sources 324,284–327,344 B, 24 on the scene (12 count) 330,069–333,129 B, `vision` type ≤ 68,953 B (≤ 192 KiB); own `vision` at 4 sources ≤ 22,451 B (≤ 48 KiB); View as Party ack 94,958 B (≤ 192 KiB); DM ≤ 710,432 B (the 2,000-wall structure row).

## 57. Sprint 4: sight while dragging (V8)

From [fog-of-war](../specs/fog-of-war.md) FR-FOG-53 / -54, [scenes-map](../specs/scenes-map.md) FR-MAP-39. **Built by `build/vision-drag`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing is written while dragging. Protocol side: [protocol §74](../protocol/037-vision.md#74-sprint-4-sight-while-dragging-v8).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| `map.checkMove` ack hint `fog-sight` | wire (ack) | `{guard, tokenId, see, dark}` | the sender only (player: own token; DM: owned tokens, from cells the owner's guards allow) | FR-FOG-53 |
| Preview cache | server memory | `(connection, scene sight base, tokenId@col,row,size:senses)` → `{see, dark}`, LRU 64, separate from the vision cache (256) | never on a wire; restart → empty | FR-FOG-53, -38 |
| Drag state | client memory | `DragState {tokenId, size, from, to}` (`pointers.drag`) + `previews.local {tokenId, x, y}` | — | FR-MAP-39 (seams S1) |
| Sight preview store | client memory, per canvas | `local {tokenId, see, dark} \| null`, `remote: tokenId → {see, dark}` | — | FR-FOG-54 |

- **Derived (never stored):** the drawn sight = the owner's `vision` with the previewed token's polygons swapped (`previewVision`).

## 63. Sprint 4: party vision client, View as Party, Blinded (V10)

From [fog-of-war](../specs/fog-of-war.md) FR-FOG-48, -20, -21, -43, -49–51. **Built by `build/party-vision`**: no table or column. Protocol side: [protocol §80](../protocol/037-vision.md#80-sprint-4-party-vision-client-view-as-party-blinded-v10).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| `vision.reason` | derived wire field | `blinded` \| `unknown` (optional) | own row and the DM's View-as load; never another player's copy | FR-FOG-48, OQ-FOG-61 |
| `vision.secret` | derived, server only | `true` while blind with a secret Blinded among the causes | never on a wire; makes other players' copies a non-source | FR-FOG-48 |
| Source Blinded bit | server memory (sight cache key) | `-` / `open` / `secret` per source | never on a wire | FR-FOG-38, -48 |

| View-as Party set | client memory (DM) | the loaded pair `(sceneId, "party")` | — | FR-FOG-43 |
| Greyscale map copy | client memory | one offscreen canvas per map image (`WeakMap`) | — | FR-FOG-21 |

- **Derived (client, never stored):** the drawn union (`party-view.ts`): every drawn record's polygons (each through its owner's sight previews), party-blind, the chip reason, the union of drawn memory rows.
- **Read, not stored:** a source's Blinded state = an active `blinded` condition `effect` row on the token's definition (the character); one per character (CBTX §8 partial unique index).
- **CON-44:** `reason` adds ≤ 20 B to a blind player's own `vision` row; nothing else.
