# Data model: area templates and area spells

Part of the [data model](README.md): the section index and how to add one are there.

## 56. Sprint 4: freeform AoE tool (M1)

From [scene-tools](../specs/scene-tools.md#8-data-model) sprint 4 (FR-SCN-43–45). **Built by `build/aoe-freeform`**; no table, column or record type. Protocol side: [protocol §73](../protocol/061-area-templates-and-spells.md#73-sprint-4-freeform-aoe-tool-m1).

- **Client only (never stored or sent):** each drawn template's covered cells (memoised per geometry), the Free chip state, the gesture in progress (`place` from the raw press point, `move` of a kept origin, `end` handle preview).
- **Fixtures:** `mt-templates` (`fixtures/units/scene-tools/`): **Thunderwave** kept cube 15 ft at (1.5, 10.5), angle 300, `placedByPlayerId` player-2 (8 golden squares); **Web** kept DM cube 20 ft at (0, 6), angle 0 (seen by both players). `mt-crowd` (`fixtures/units/scenes-map/`): Goblin Sneak (4, 9), Goblin Sneak 2 (5, 9) (`enemy-1`), Crypt Ogre (4, 10) (`scenes-extras`' Cave Ogre, large); all visible, seen by both players. Bundle **`map-tools`** = `vision` + `scn-templates` + `mt-templates` + `mt-crowd` (Goblin Ambush inactive at load).
- **CON-44:** no new record type and no new field; the heavy harness is unchanged (template cap with decimals measured in §52).

## 67. Sprint 5: kept-template right-click menu (K1)

From [scene-tools](../specs/scene-tools.md#8-data-model) sprint 5 (FR-SCN-48–51) and [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-71. **Built by `fix/tpl-menu`**; no table, column, record type or field. Protocol side: [protocol §84](../protocol/061-area-templates-and-spells.md#84-sprint-5-kept-template-right-click-menu-k1).

- **Client only (never stored or sent):** the open template menu `{templateId, sceneId, at}` (one per page, `aoe-store.ts`); the deferred right press `{screen, p, laser, menu}` (`MapCanvas.tsx`, FR-MAP-71 step 4: dropped on release, a ≥ 4 px drag, leaving live).
- **Derived:** the menu's template = `templateAt` over the shown scene's kept templates in draw order (FR-SCN-49); its items from the role and `hidden` (Delete, Edit…, DM Hide / Reveal), disabled while not live.
- **Fixtures:** no new unit; bundle **`tpl-menu`** = `map-tools` (Spirit Guardians `player-1`, Thunderwave `player-2`, Web DM, hidden Glyph), its own server for the e2e (which deletes templates). The K8 / K9 walkthrough runs on `map-tools` until `player-colours` is on `main`.
- **CON-44:** no new bytes (no record or field).

## 144. AoE cell origin (fix/aoe-cell-origin)

From [scene-tools](../specs/scene-tools.md) FR-SCN-43 / -20 / -41 (DM [#375](../decisions-log.md), [#377](../decisions-log.md)). **Built by `fix/aoe-cell-origin`** (shared change granted). Protocol side: [protocol §182](../protocol/061-area-templates-and-spells.md#182-aoe-cell-origin-fixaoe-cell-origin).

| Table / record | Change | Notes |
|---|---|---|
| `aoe_template` | + `footprint integer` (nullable; push-safe ADD COLUMN) | #377: a snapped sphere / cylinder's origin block, 1–4 cells per side (1 = a square, 2–4 = a Large / Huge / Gargantuan token), centred on `(x, y)`. Null = the exact > 50 % rule |
| `aoe-template` record (DM, players) | + `footprint?` 1–4, omitted when null | Not redacted (geometry, like `x`, `y`) |

- **Stored rows:** existing ones get `footprint` null and keep their origin and their squares (exact rule). New snapped origins are cell centres (`c.5`), a big token's centre or (cube) a vertex: all valid under FR-SCN-20's ≤ 2 decimals.
- **Derived (never stored):** with `footprint`, the squares within its radius by grid distance of the origin block, the block included (`reachCells`), under the campaign's diagonal rule (`map-settings`, FR-SCN-30; #377 ruling); fog's `fogged` / `seenBy` are derived over those (uncut) and re-derived when the rule changes (`scn.setDiagonalRule`, same transaction).
- **Client only (never stored or sent):** the shown scene's token footprints for the snap (`useAoe.tokens`, written by `TemplatesLayer`), the highlighted origin cells while a press is held (`useAoe.originCell`), the last placement's raw press point (a panel shape change re-snaps from it).
- **Fixtures:** none new: the e2e uses `map-tools`' Crypt Ogre (Large, (4, 10), `mt-crowd`); `session-sim-13` gets a comment line only.
- **CON-44 (measured):** +14 B per snapped sphere / cylinder row; heavy DM 697,592 B, players ≤ 266,941 B (protocol §182).

## 152. AoE tool polish (fix/aoe-template-polish)

From [scene-tools](../specs/scene-tools.md#6-functional-requirements) FR-SCN-57–60 ([#427](../decisions-log.md)). **No new table, column or record type.** `aoe_template.shape` keeps `cylinder` as a valid value: rows kept earlier stay as they are, the AoE tool just no longer places new ones. Protocol side: [protocol §193](../protocol/061-area-templates-and-spells.md#193-aoe-tool-polish-fixaoe-template-polish).

## 160. Template looks (build/zone-looks)

From [scene-tools](../specs/scene-tools.md) FR-SCN-64–73 (#466). Added nullable columns only (drizzle push, no index); `upgrade:check` has nothing to move. No new record type.

| Table / field | Change | Rule | Visibility | Source |
|---|---|---|---|---|
| `aoe_template.look` | + text enum `mist` \| `motes` \| `ground` \| `glow` \| `ripple` \| `swirl` \| `hatch`, nullable | null = no look | as the row (FR-SCN-27) | FR-SCN-64 |
| `aoe_template.tint` | + text `#rrggbb` (lower case), nullable | null = the look's own colour; kept but unused without a look | as the row | FR-SCN-64 |
| `aoe_template.cell_opacity` | + integer 0–50, step 5, nullable | null = 22 % without a look, 10 % with one | as the row | FR-SCN-64 |

- **Wire** (`aoe-template`): `look`, `tint`, `cellOpacity`, each only when set (as `footprint`).
- **Derived** (never stored): `cellOpacityOf(t)` (`@shared/scene-tools/schemas`); the drawn tint `tint ?? look's colour` (client `template-looks.ts`).
- **Snapshot size** (CON-44): 0 B for rows without a look; ≤ ≈ 45 B per template with all three set (≤ 900 B per scene at the 20-template cap).

## 169. Area spells (build/area-spells)

From [area-spells](../specs/area-spells.md#8-data-model) (#492). One **new table** and one **new nullable column**; nothing renamed or dropped, so `upgrade:check` has nothing to move. Wire shapes and rules: [protocol §221](../protocol/061-area-templates-and-spells.md#221-area-spells-buildarea-spells).

**`card_saves`** (record type `card-saves`, DM only): a save card's rolled saves, one row per card.

| Field | Type | Rule | Source |
|---|---|---|---|
| `id`, `campaign_id` | ID, ID → Campaign | | |
| `encounter_id` | ID → Encounter | Deleted with it (cascade) | FR-AREA-13 |
| `card_id` | ID → Notification | Unique (`card_saves_card`) | FR-AREA-13 |
| `targets` | **JSON leaf** | 1–40 × `{targetId, rollId, asked: "normal" \| "advantage", mode, total, success}`, oldest first; the oldest drops over 40 | FR-AREA-13, -15 |
| `created_at` | ISO | `ctx.clock` | |

Index: `card_saves_encounter`.

| Where | Field | Type | Rule | Source |
|---|---|---|---|---|
| `hp_change` | `save_step` | `full` \| `half` \| `none` \| null | The save step, before `multiplier`; null = not a save card (every older row) | FR-AREA-19 |
| `creature_sheet.spells` (JSON) | `onSuccess?` | `half` \| `none` | Only with `roll: save`; absent = from the spell's text | FR-AREA-06 |
| `notification.payload` of a damage card (JSON) | `saveDc.onSuccess?` | `half` \| `none` | Absent = half | FR-AREA-07 |
| `notification.resolution` of a damage card (JSON) | `targets[].save?` | `half` \| `none` | Only where players may read it | FR-AREA-20 |

- **Derived (never stored):** the amount (`steppedDamage`), the Save and Defense presets, who is in the area, Magic Resistance.
- **Not stored:** the popup's unsent edits (FR-CBT-90).
