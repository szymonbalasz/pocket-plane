# Data model: scene tools: walls, props, templates, drag path

Part of the [data model](README.md): the section index and how to add one are there.

## 25. Sprint 2: scene tools

From [scene-tools](../specs/scene-tools.md#8-data-model) (SCN, `complete`; DM gate 2, #196; [ADR-0039](../architecture/adr/0039-fog-visibility.md), [ADR-0040](../architecture/adr/0040-token-move-guards.md), [ADR-0041](../architecture/adr/0041-active-scene-window.md)). **Built by `fix/scn-core`**: the tables below (drizzle push), the zod shapes and pure geometry (`@shared/scene-tools`: `schemas`, `geometry`), the four record types and their visibility, the scene-hook rows. Commands that write them: build/scene-tools-structure, -props, -templates, -settings. Protocol side: [protocol §36](../protocol/036-scene-tools.md#36-sprint-2-phase-2-scene-tools).

| Table | Record type | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `scene_structure` (new) | `scene-structure` | no row = no walls, no doors | DM full; players redacted (doors only) | [FR-SCN-07](../specs/scene-tools.md#6-functional-requirements) |
| `prop` (new) | `scene-prop` | — | `hidden` / fog-hidden → hidden; else redacted | [FR-SCN-16](../specs/scene-tools.md#6-functional-requirements) |
| `aoe_template` (new) | `aoe-template` | — (ephemeral templates are signals, never rows) | `hidden` / fog-hidden (DM-placed) → hidden; else full | [FR-SCN-25](../specs/scene-tools.md#6-functional-requirements) |
| `map_settings` (new) | `map-settings` | no row = `5-10-5` | everyone | [FR-SCN-29](../specs/scene-tools.md#6-functional-requirements) |

### Structure (`scene_structure`) — owner [scene-tools](../specs/scene-tools.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| sceneId (PK), campaignId | ID → Scene (`ON DELETE CASCADE`), ID → Campaign | One row per scene, created on the first edit; wire `id` = `sceneId` | SCN §8 |
| rev, nextN | int, int | `rev` +1 per edit; `n` taken from `nextN`, unique per scene, never reused after a remove; an edit that changes nothing writes nothing *(built, build/scene-tools-structure)* | FR-SCN-07 |
| walls | **JSON** `[n, x1, y1, x2, y2, kind?][]` | *(#434, FR-SCN-61)* `kind` absent = plain, 1 window, 2 one-way (direction = `(x1, y1)` → `(x2, y2)`, sees through from its right); no migration, old rows stay valid. Vertex to vertex, length > 0, endpoints in the vertex range ± 1, deduped (either direction, walls per kind, doors against every kind); walls + doors ≤ 2,000 per scene | FR-SCN-07 |
| doors | **JSON** `[n, x1, y1, x2, y2, state, f][]` | `state` 0 open / 1 closed / 2 locked; `f` server-written fog flag: set by `scn.addDoor` (via `deriveSceneObject`, before the write), kept by `scn.setDoor`, re-derived by FOG; a door on an existing segment → `conflict` | FR-SCN-07, [FR-SCN-36](../specs/scene-tools.md#6-functional-requirements) |
| updatedAt | timestamp | `ctx.clock` | SCN §8 |

- **Written by** `scn.addWalls` / `addDoor` / `setDoor` / `removeSegments` (by `n`, never a whole-list replace) and the scene hooks *(built, build/scene-tools-structure; protocol §36)*. Read by the wall move guard (cached per scene by the row head). Fixture `scn-walls`.
- **Client only, never stored:** the DM's drawing undo stack (one per scene for structure and prop edits, 50 entries, inverse intents with `n` / prop id remap; lost on reload, FR-SCN-15), a polyline or door in progress, the erase box.

### Prop (`prop`) — owner scene-tools

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, sceneId, seq | ID, ID → Campaign, ID → Scene (`ON DELETE CASCADE`), int | `seq` DB-assigned (`propSeqNext`, CON-20), unique | SCN §8 |
| assetId | ID → Asset | **Asset reference** (`assets.require`) | FR-SCN-16 |
| col, row, w, h, rotation, z | int ×4 (w, h ~~1–20~~ **1–2,048**, [§163](#163-prop-tools-buildprop-tools)), 0 / 90 / 180 / 270, int | Footprint = `w × h` cells (`propCells`); rotation swaps only the drawn sides | FR-SCN-17, -18 |
| hidden, locked, fogged | bool ×3 | `fogged` = server copy via `deriveSceneObject`, never in an intent; wire only when true | FR-SCN-19, -35 |
| createdAt, updatedAt | timestamp | | SCN §8 |

### AoE template (`aoe_template`) — owner scene-tools

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, sceneId, seq | ID, ID → Campaign, ID → Scene (`ON DELETE CASCADE`), int | `seq` DB-assigned (`aoeTemplateSeqNext`), unique; kept templates only | SCN §8 |
| shape, x, y, size, width, angle | cone \| sphere \| cylinder \| cube \| line; ~~int ×2 (origin vertex)~~ **real ×2** (any point, ≤ 2 decimals; *sprint 4*, [§52](#52-sprint-4-map-tools-core-mc)); int ×2 (size, width); ~~int~~ **real** angle (0 ≤ a < 360, ≤ 1 decimal; *sprint 4*) | `width` null unless line; ranges FR-SCN-20; cells = `templateCells` (uncut for `fogged`; *sprint 4:* > 50 % covered, FR-SCN-41) | FR-SCN-20, -21 |
| label | text 0–40 | default "" | FR-SCN-22 |
| placedByPlayerId | ID → Player \| null | null = DM-placed (fog subject) | FR-SCN-25, -27 |
| hidden, fogged | bool ×2 | as on Prop | FR-SCN-27, -35 |
| createdAt, updatedAt | timestamp | | SCN §8 |

### Map settings (`map_settings`) — owner scene-tools

| Field | Type | Rule | Source |
|---|---|---|---|
| campaignId (PK) | ID → Campaign | Wire `id` = `campaignId`; row created on the first set | FR-SCN-29 |
| diagonalRule | `5-10-5` \| `5` | No row = `5-10-5` | FR-SCN-29, -30 |
| updatedAt | timestamp | | SCN §8 |

- **Written by** `scn.setDiagonalRule` (DM; upsert on `campaignId`; the rule already in effect writes nothing) *(built, build/scene-tools-settings; protocol §36)*. Read by the client's ruler and movement indicator (the store row) and server-side by `diagonalRuleOf` (combat `movedFt`, FR-CBT-39).
- **Client only, never stored server-side:** the DM's Layers popover switches (FR-SCN-05), per campaign in browser storage `pp.layers.v1.<campaignId>` = `{off: string[], on?: string[]}`; on by default, except FOG's `show` switch "Fog" (sprint 4, V7: off by default; `on` lists it once switched on).

- **Constraints the DB enforces:** one structure row per scene, one settings row per campaign (PKs); scene tables cascade with their scene; FKs to campaign, asset (prop), player (template); `prop.seq`, `aoe_template.seq` unique; indexes `scene_structure_campaign`, `prop_scene`, `prop_campaign`, `aoe_template_scene`, `aoe_template_campaign`. Segment, prop and template caps are command checks.
- **Wire** (compact): no `seq` (except on props: draw order, FR-SCN-18), no timestamps; `campaignId` on the DM wire only (the registry's scope gate reads it from the record).
- **Derived** (never stored): `propCells`, `templateCells(t, scene, {cut})`, `doorCells`, blocking segments (`blockingSegments`, FR-SCN-10), `distanceFt(a, b, rule)`.
- **Persisted runtime state:** walls, door states and `f`, props, kept templates, `fogged` copies, the diagonal rule; each command commits rows + one event-log entry together.
- **Snapshot size** (CON-44, heavy scenario after fix/scn-core): one typical prepped active scene (150 walls, 10 doors, 15 props, 3 kept templates with 40-char labels, `map-settings`) = 7,592 B DM, 3,418 B per player; heavy DM 671,291 B (115,141 B left of 786,432 B); players 277,041–280,101 B.

## 52. Sprint 4: map-tools core (Mc)

From [scene-tools](../specs/scene-tools.md#8-data-model) sprint 4 (FR-SCN-20, -21, -41, -44, -46; #243 [8], #245). **Built by `fix/maptools-core`** (schema lock 3rd this sprint, after R0; drizzle push). Protocol side: [protocol §68](../protocol/036-scene-tools.md#68-sprint-4-map-tools-core-mc).

### Changed

| Table | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `aoe_template` | `x`, `y`: `integer` → `real` (any point, ≤ 2 decimals); `angle`: `integer` → `real` (0 ≤ a < 360, ≤ 1 decimal). `size`, `width` stay int (5-ft steps) | push rebuilds the table and copies every row unchanged: integer origins and 15° angles stay valid and draw the same shapes (no data migration) | unchanged (FR-SCN-27) | FR-SCN-20, -46 |

- **Push:** drizzle-kit 0.31 emits a rebuilt table's `CREATE INDEX` statements twice; `pushSchema` drops the repeats (`dropDuplicateIndexCreates`, `src/server/db/push.ts`), else an old dev DB refuses to boot ("index … already exists").
- **Derived (never stored or sent):** affected squares = `templateCells` = `cells(templateArea(t), "half")` from `@shared/scenes-map/area` (> 50 % covered, exact, one-side ties; FR-SCN-41). Uncut cells (fog `derive`, the DM ephemeral audience, FOG's re-derive) = the same, or the cell holding the origin when none is covered (FR-SCN-46).
- **FR-SCN-46 boot re-derive** (start hook `scene-tools.template-rederive`, after fog's boot steps, before listen): one transaction re-derives `fogged` / `seenBy` of every DM-placed kept template over the new cells and writes only rows that change; no event, no log row, no `updatedAt`; rerun = no-op. Player-placed templates are never fog subjects.
- **Persisted runtime state:** unchanged (kept templates, their copies).
- **CON-44** (#208; `src/server/features/scene-tools/con44.test.ts`, measured): realistic-heavy DM 671,095 B; the active battle scene filled to the cap (20 kept templates, 40-char labels) 676,425 B with integer fields → **676,555 B freeform** (+130 B over 17 freeform rows, 7.6 B per row; **372,021 B left of 1 MiB**). Players 282,260–285,490 B (19 visible templates; **238,798 B left of 512 KiB**). Battle scene load ack 43,249 B.

## 61. Sprint 4: drag path and combat trail (M2)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-52–55. **Built by `build/drag-path`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent. Protocol side: [protocol §78](../protocol/036-scene-tools.md#78-sprint-4-drag-path-and-combat-trail-m2).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| Drag path | derived per render | `dragPath(from, to)` from the drag state (dragger) or the preview (receivers) | `pathShown`: DM every token's; players player tokens they hold | FR-MAP-52, -53 |
| Trails *(Sprint 5: removed, [§81](#81-sprint-5-combat-trails-drawn-from-the-token-r3))* | client memory, per canvas (`previews.trails`) | `TrailState {key: "encounter:round:turn" \| null, byToken: tokenId → Cell[][]}` | as the path | FR-MAP-54 |
| Known cells | client memory, per canvas | tokenId → the stored cell before the next frame (the move's start) | — | FR-MAP-54 |

- **Lost on reload or reconnect** (snapshot) mid-turn: accepted (FR-MAP-54).
- **Fixtures:** none new; `map-tools` (§56) has every token the walkthrough drags (Mira, Thorn, Goblin Sneak, the fog-hidden Goblin).

## 81. Sprint 5: combat trails drawn from the token (R3)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-65–67 and [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-97. **Built by `fix/combat-trails`**: no table, column, record type or payload change (R0 added `token.trail`, §66). Protocol side: [protocol §103](../protocol/036-scene-tools.md#103-sprint-5-combat-trails-drawn-from-the-token-r3).

- **Removed:** the client trail state (§61's `previews.trails`); each client draws `token.trail` from its store.
- **Derived (not stored):** a trail's segments (`dragPath` per cell pair) and its colour (the owner's `colorOf` at draw time, K3, §82).
- **Fixtures:** unit `trail-moves` (Mira ×2, Thorn ×1, Goblin ×1 this turn), appended to `late-damage` and `session-sim-9`.
- **Snapshot size** (CON-44): 0 B beyond R0's worst-case trail rows (§66); the fixture's three trails are 5 cells in all.

## 163. Prop tools (build/prop-tools)

From [prop-tools](../specs/prop-tools.md) §8 (FR-PROPX-01, -02, -04, -05, -10, -12, -30; [ADR-0083](../architecture/adr/0083-overhead-props.md)). Added columns only (drizzle push, no index); `upgrade:check` has nothing to move. No new record type.

| Table / field | Change | Rule | Visibility | Source |
|---|---|---|---|---|
| `prop.dm_hidden` | + bool, not null default false | the Me switch: not drawn or hit on the DM canvas (View as ignores it); `scn.updateProp {dmHidden}` | **DM only** (`dmHidden`, only when true); `redactProp` strips it, so a flip leaves every player row unchanged | FR-PROPX-10, -12, -13 |
| `prop.overhead` | + bool, not null default false | drawn on `scn-props-over` (order 44, above tokens) | DM and players of a visible prop (`overhead`, only when true) | FR-PROPX-30, -31 |
| `prop.covers_map` | + bool, not null default false | covering mode: drawn at the map rectangle; footprint = every cell overlapping it (`coveringBox`), rewritten by `scn.updateProp {coversMap: true}` and scenes-map's `mapChanged` hook | DM and players (`coversMap`, only when true) | FR-PROPX-02..04 |
| `prop.w`, `prop.h` | zod cap 1–20 → **1–2,048** (no column change) | the footprint must still overlap the map (FR-SCN-16) | as before | FR-PROPX-01 |

- **Copied** by `scn.duplicateProp` (a covering copy keeps the source footprint) and scene duplicate (scene-tools' `duplicated` line).
- **Derived** (never stored): `coveringBox(scene)` (`@shared/scene-tools/props`): `col = ⌊−offsetX / cell⌋`, `right = ⌈(mapWidth − offsetX) / cell⌉`, likewise rows, sides capped at 2,048. `propSamplePoints(box)` (`@shared/scene-tools/geometry`): > 4,096 cells → cell centres on a stride grid, stride ⌈√(w·h / 4,096)⌉ cells grown by one until ≤ 4,096 points with the last row and column included (2,048 × 2,048: stride 33, 64 × 64 points); used by `propCopies` and fog's `rederiveProps`.
- **Client only:** the Props list's scroll position; selection (existing).
- **Snapshot size** (CON-44): + ≤ 30 B per prop row with flags set (`overhead`, `coversMap`; `dmHidden` DM only), 0 B otherwise.
