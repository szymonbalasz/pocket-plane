# Data model: fog of war, freeform fog and walls

Part of the [data model](README.md): the section index and how to add one are there.

## 24. Sprint 2: fog of war

From [fog-of-war](../specs/fog-of-war.md#8-data-model) (FOG, `complete`; DM gate 2, #196; [ADR-0039](../architecture/adr/0039-fog-visibility.md)). **Built by `fix/fog-core`**: the tables and column below (drizzle push), the zod shapes and pure mask code (`@shared/fog-of-war`: `schemas`, `mask` codec / box / re-base / footprint, `raster`, `visibility` `fogHidden`). Commands that write them *(built, build/fog-server)*: `fog.edit` / `fog.setAll` / `fog.undo` and fog's `derive` / `duplicated` / `deleting` registry lines; *(built, build/fog-visibility)* the `created` line (new scenes fully fogged) and the fog commands' re-derive of SCN subjects and door flags ([protocol §35](../protocol/035-fog-and-walls.md#35-sprint-2-phase-2-fog-of-war)). Protocol side: [protocol §35](../protocol/035-fog-and-walls.md#35-sprint-2-phase-2-fog-of-war).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `token` | + `fogged` (bool): server copy, [§12](009-scenes.md#12-scenes-scene-scene-folder-token) | false | wire only when true; DM + players who see the token | [FR-FOG-10](../specs/fog-of-war.md#6-functional-requirements) |
| `scene_fog` (new, record type `fog`) | see below | no row = every cell clear (scenes before this build stay clear); *(build/fog-visibility)* `map.createScene` writes `{fill: fog, box: fogBox(scene), runs: ""}` (FR-FOG-02) | DM full; players redacted, active scene only | [FR-FOG-01](../specs/fog-of-war.md#6-functional-requirements) |
| `scene_fog_edit` (new, server table, **not** a record type) | see below | — | DM sees depth + latest entry on the `fog` record | [FR-FOG-07](../specs/fog-of-war.md#6-functional-requirements) |
| prop, AoE template (SCN) | + `fogged` | created with their tables by `fix/scn-core` ([§25](025-scene-tools.md#25-sprint-2-scene-tools)) | DM wire only when true; fog-hidden rows never reach players; *(build/fog-visibility)* an exempt player-placed template reaches players without it | ADR-0039 |
| `scene_structure.doors[i][6]` (`f`, SCN) | door fog flag 0 \| 1 | written by `scn.addDoor` and *(build/fog-visibility)* by every fog command (`rev` + 1 when a flag flips) | players never receive `f = 1` doors | [FR-SCN-36](../specs/scene-tools.md#6-functional-requirements), OQ-SCN-06 |

### Fog (`scene_fog`, record type `fog`) — owner [fog-of-war](../specs/fog-of-war.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| sceneId (PK), campaignId | ID → Scene (`ON DELETE CASCADE`), ID → Campaign | One row per scene; wire `id` = `sceneId` | FOG §8 |
| fill | `fog` \| `clear` | Value of every cell outside the box, and of every box cell when `runs` = "" | FR-FOG-01 |
| col0, row0, cols, rows | int ×4 | The **box** at the last edit: every cell overlapping the map rectangle at the then grid (≤ 513 × 513); wire `box [col0, row0, cols, rows]` | [FR-FOG-03](../specs/fog-of-war.md#6-functional-requirements) |
| runs | text ≤ 10 KB | Row-major runs over the box, alternating from **fogged**, base 36, comma-separated; ≤ 2,000 runs; sum ≠ `cols × rows` on read → fully fogged + `error` log (fail closed) | [FR-FOG-04](../specs/fog-of-war.md#6-functional-requirements) |
| updatedAt | timestamp | `ctx.clock` | FOG §8 |

### Fog edit (`scene_fog_edit`, undo stack) — owner fog-of-war

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, sceneId, seq | ID, ID → Campaign, ID → Scene (`ON DELETE CASCADE`), int | `seq` DB-assigned (`sceneFogEditSeqNext`, CON-20), unique; LIFO per scene by `seq`; ≤ 20 per scene (oldest dropped in the edit's transaction) | FR-FOG-07 |
| kind | `reveal-rect` \| `reveal-polygon` \| `hide-rect` \| `hide-polygon` \| `reveal-all` \| `fog-all` | Undo Tooltip | FR-FOG-17 |
| prevFill, prevCol0, prevRow0, prevCols, prevRows, prevRuns | the mask before the edit | Undo restores it. *(build/fog-server)* The row as stored; a scene without a row → `clear`, box 0 × 0, `""` (undo writes that clear row back); a corrupt row → its fail-closed fully fogged mask | FR-FOG-07 |
| createdAt | timestamp | `ctx.clock` | FOG §8 |

- **Constraints the DB enforces:** `scene_fog` PK = scene (one row per scene); both tables cascade with their scene (FR-FOG-23); FKs to campaign; `scene_fog_edit.seq` unique; indexes `scene_fog_campaign`, `scene_fog_edit_scene (scene_id, seq)`, `scene_fog_edit_campaign`. Runs cap, box size and undo depth are command checks.
- **Derived** (never stored): box (`fogBox(scene)`), mask ↔ runs (`maskOf`, `rowOf`), re-base (`rebase`), `footprintFogged` (every cell fogged; off-box cells take `fill`), fog-hidden (`fogHidden(type, record)`: `fogged` and not exempt: owned token, player-placed template), undo depth and latest edit (DM wire).
- **Persisted runtime state:** fog rows, undo stacks, `fogged` copies (tokens, props, templates) and door flags, committed together in one transaction per fog command (survive reload and a hard kill). *(build/fog-visibility)* Combat copies: `combatant.hidden` / `effect.hidden` = `hidden` or fog-hidden of the bound token (FR-FOG-14), rewritten in the same transaction when a fog edit, move or size refresh flips it.
- **Duplicate / delete** *(build/fog-server)*: `map.duplicateScene` copies the `scene_fog` row (not `scene_fog_edit`) before the copy's tokens, which derive `fogged` against it; `map.deleteScene` lists the `fog` delete, then the FK cascade removes row and stack.

## 29. Sprint 3: freeform fog + darkness (V1)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) v2 (FOG §14 slice V1). **Built by `build/fog-shapes`**: no new table or column; the commands that write [§26](026-vision.md#26-sprint-3-vision-core-v0)'s v2 fields. Protocol side: [protocol §42](../protocol/035-fog-and-walls.md#42-sprint-3-freeform-fog--darkness-v1).

| Field | Written by (V1) | Rule | Source |
|---|---|---|---|
| `scene_fog.shapes` | `fog.edit` (append), `fog.setAll` (`[]`), `fog.undo` (restore) | ≤ 100 (`conflict` past it); legacy `fog.edit` forms stored as their v2 shapes; the base mask is never re-rastered by an edit (box changes only with `fog.setAll`, FR-FOG-03) | FR-FOG-01, -05, -26, -27 |
| `scene_fog.darkness` | darkness intents, `fog.undo`; `seenBy` by every scene re-derive | ≤ 20; ids from `ctx.ids`; serialized DM row ≤ 16 KiB; `seenBy` (V1, static) = every player when some cell centre inside the shape's bounding box is statically clear or explored, plus each player with an explored-memory cell there; else `[]`. Sight polygons join in V2. A scene duplicate re-derives the copy's `seenBy` (no memory there) | FR-FOG-28, -30, -44 |
| `scene_fog.explored` | `fog.setExplored` | default false; not in the undo stack | FR-FOG-29 |
| `scene_fog_edit` | every undoable fog command | kinds per protocol §42; `prevShapes` / `prevDarkness` = the row before (darkness with its `seenBy`, re-derived on restore) | FR-FOG-07 |
| `fog_explored_shape` | `fog.forgetExplored` (delete all rows of the scene) | read through `@shared/fog-of-war/explored` | FR-FOG-31, -37 |

- **Derived (V1):** static state with shapes (`samplePoint` on a prepared layer, once per point per re-derive), darkness containment, darkness `seenBy` (static part). Client: draft, Ctrl "free" flag, darkness selection and drag offset.
- **CON-44:** unchanged (no new record type or field; V0's measured `fog` row at 12 typical shapes + 2 darkness shapes stands, §26).

## 32. Sprint 3: freeform walls + wall hint (V4)

From [scene-tools](../specs/scene-tools.md#8-data-model) (SCN §14 slice V4). **Built by `build/walls-freeform`**: no new table, column or record type; `scene_structure.walls` / `doors` take the ≤ 2-decimal points [§26](026-vision.md#26-sprint-3-vision-core-v0) allows, written by the freeform Structure tool. Protocol side: [protocol §45](../protocol/035-fog-and-walls.md#45-sprint-3-freeform-walls--wall-hint-v4).

- **Client only:** the polyline in progress may hold free points (0.01 cell); the player's current wall hint pieces (from the latest `map.checkMove` ack, cleared on cell change, drag end, snapshot, leaving live); the Ctrl state for the "Free" chip.
- **CON-44:** unchanged (no new record or field; decimal coordinates per SCN §12, ≤ 3 B per freeform number).

## 60. Sprint 4: fog brush and Ctrl+Z / redo (V9)

From [fog-of-war](../specs/fog-of-war.md#8-data-model) (FR-FOG-26, -55–57). **Built by `build/fog-brush`**: no table, column, record type or event change. Protocol side: [protocol §77](../protocol/035-fog-and-walls.md#77-sprint-4-fog-brush-and-ctrlz--redo-v9).

| Piece | Kind | Contents | Source |
|---|---|---|---|
| `scene_fog.shapes` (merge) | JSON, existing | a same-op `cells` stroke after a `cells` last shape is stored as their union in that one entry (≤ 128 × 128, ≤ 500 runs), else appended; `prevShapes` of the stroke's undo entry = the list before it | FR-FOG-57 |
| Brush radius | browser storage | `localStorage` `pp.fog.brush-ft` = ft (0–50, step 5; default 10) | FR-FOG-55 |
| Brush draft | client memory | `BrushDraft {free, ft, rule, cells \| points, last}`; sent strokes until their event / reject; the pointer's grid point (cursor) | FR-FOG-55 |

- **Derived (never stored):** the snapped stamp (`area.ts` `distance` mode with the campaign's diagonal rule), the free stroke's simplified points, the redo depth (`fog.redo.n`).
- **CON-44:** no record or field added. A merged stroke grows the DM `fog` row by its runs only (≤ 16 KiB row cap, FR-FOG-27, unchanged); players get the same `shapes` as before.
