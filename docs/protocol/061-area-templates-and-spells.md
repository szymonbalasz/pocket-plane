# Protocol: area templates and area spells

Part of the [protocol](README.md): the section index and how to add one are there.

## 61. Sprint 4: area / coverage helper (M0)

Built by `fix/area-geom` ([FR-SCN-41/42](../specs/scene-tools.md#6-functional-requirements), seams S2). Pure, no dependency, no wire change: no caller switched yet (Mc switches `templateCells`, V9's brush imports it).

| Export (`@shared/scenes-map/area`) | Contract | Source |
|---|---|---|
| `AreaShape` | Template kinds in grid units `{kind: circle, x, y, r}` \| `{kind: cone, x, y, length, angle}` \| `{kind: line, …, width}` \| `{kind: square, x, y, side, angle}` (origin = a corner, sides along `angle` / `angle + 90°`), plus FOG geometry as is: `{rect}` \| `{polygon}` (simple, even-odd) \| `{circle}` \| `{stroke [r, x0, y0, …]}` | FR-SCN-42, FR-FOG-26 |
| `templateArea(t)` | `TemplateGeometry` → shape (ft / 5; line width default 5 ft) | FR-SCN-42 |
| `cellCoverage(shape)` | `{col, row, share}[]`, row-major, share in (0, 1], exact (closed-form circle ∩ cell; cell clipped against convex templates, four corners inside = 1; polygons clipped on edge cells, scanline inside). Strokes throw | FR-SCN-41 |
| `cells(shape, mode, {axis?, rule?})` | `half`: share > 0.5 + `AREA_TOL` (1e-9); a tie counts iff the cell centre is strictly right of the axis (line, cone), of either centre line (square), of `axis` (FOG geometry; absent → never), never for circles; strokes throw. `centre`: `contains(centre)`. `distance` (circles, strokes): cells within `r × 5` ft of the cell holding each centre / stroke point by `rule` (default `5-10-5`), deduped, row-major; other shapes throw | FR-SCN-41/42, FR-FOG-55 |
| `contains(shape, x, y)` | Boundary-inclusive; template kinds within `AREA_TOL`; FOG rect / polygon / circle exact on 1/100-cell integers (as FR-FOG-26); stroke = distance to the polyline ≤ r | FR-SCN-21, FR-FOG-26 |
| `areaBox`, `snapPoint(p, free)`, `snapAngle(deg, free)` | Bounding box; nearest vertex or 0.01 cell; 15° or 0.1° in [0, 360) | FR-SCN-43 |

- Measured: 300-ft sphere at a free origin (11,553 cells) `cells(…, "half")` ≈ 0.3 ms median, p95 ≤ 1.2 ms (bound 3 ms).

## 73. Sprint 4: freeform AoE tool (M1)

Built by `build/aoe-freeform` ([FR-SCN-21, -22, -43, -44, -45](../specs/scene-tools.md#6-functional-requirements); #243 [8], #245). **No wire change**: the client sends the intents and signal of [§68](036-scene-tools.md#68-sprint-4-map-tools-core-mc) with decimal fields. Data side: [data model §56](../data-model/056-area-templates-and-spells.md#56-sprint-4-freeform-aoe-tool-m1).

| Client action | Sends | Source |
|---|---|---|
| AoE press + drag (both clients) | `scn.template` frames (≤ 20 / s, 1 s repeat): origin = the press point snapped to the nearest vertex (*#375, [§182](#182-aoe-cell-origin-fixaoe-cell-origin):* a cell centre / big token's centre / cube vertex), or with Ctrl rounded to 0.01 cell; `angle` = the drag direction (cone, line) or a cube's diagonal − 45°, 15° steps, or 0.1° with Ctrl (Ctrl read on every move and on a Ctrl key press); sphere / cylinder radius from the drag in 5-ft steps | FR-SCN-22, -43 |
| Kept template's origin handle drag (placer, DM) | one `scn.updateTemplate {templateId, x, y}` on release (snapped / Ctrl); a click without a move only selects | FR-SCN-26, -45 |
| Selected kept template's end handle drag | one `scn.updateTemplate {templateId, angle}` (cone, line; cube: diagonal − 45°) or `{templateId, size}` (sphere, cylinder, 5-ft steps) on release; the drag previews locally only | FR-SCN-45 |
| DM "Clear templates on this scene" → AlertDialog Confirm | `scn.clearTemplates {sceneId}`, or `{sceneId, players: true}` with "Also players' kept templates" ticked; Cancel / Esc send nothing; Confirm disabled while the scope holds 0 or not live | FR-SCN-44 |

- **Squares:** every client computes them from the record / signal with `templateCells(…, {cut: true})` (FR-SCN-41); no cell list on any wire.
- **Konva** (`scn-template`): attrs `cells` = "c,r c,r …" (row-major; was the count), `origin` = "x,y", `angle`, `shape`, `ephemeral`; handles `scn-template-handle-origin` (every template this client may edit, AoE tool active) and `scn-template-handle-end` (the selected one), id = template id. **DOM:** `scn-free-chip` (AoE tool, Ctrl held over the map), `scn-aoe-hint`, `scn-aoe-clear-dialog`, `scn-aoe-clear-players` (`data-count` = players' kept templates), `scn-aoe-clear-confirm` (`data-count` = the chosen scope), `scn-aoe-clear-cancel`.

## 84. Sprint 5: kept-template right-click menu (K1)

Built by `fix/tpl-menu` ([FR-SCN-48–51](../specs/scene-tools.md#6-functional-requirements), [FR-MAP-71](../specs/scenes-map.md#6-functional-requirements); #250 [1], #256). **No wire change**: the menu sends the existing intents of [§68](036-scene-tools.md#68-sprint-4-map-tools-core-mc) / FR-SCN-26; no new event, record, signal or field. Data side: [data model §67](../data-model/056-area-templates-and-spells.md#67-sprint-5-kept-template-right-click-menu-k1).

| Client action | Sends | Source |
|---|---|---|
| Right-click (button-2 press + release < 4 px) on a kept template this client may edit, under any tool | nothing (the menu opens at the pointer; no `map.laser` frame) | FR-SCN-48, FR-MAP-71 (4) |
| Right-*drag* (≥ 4 px) starting on such a template | `map.laser` as today, its first point = the press point (gated by `signalsLive`) | FR-MAP-71 (4) |
| Player right press on a token with no own template under it | nothing (no laser, FR-MAP-24) | FR-MAP-71 (2) |
| Menu **Delete** | `scn.deleteTemplate {templateId}` (no confirm, not optimistic); `forbidden` / `not_found` → Toast ("Template already removed" for `not_found`) | FR-SCN-50 |
| Menu **Edit…** | nothing: the AoE tool becomes active with the template selected (panel, handles) | FR-SCN-48 |
| Menu **Hide** / **Reveal** (DM) | `scn.updateTemplate {templateId, hidden}` | FR-SCN-48, -26 |

- **Routing** (`scenes-map/right-press.ts`, pure `rightPress`): door / prop node menus (`cancelBubble`) → not live: nothing → token (DM: token menu on release; player: a layer menu hit there, else nothing) → the drawing tool's `pointer.menu` → first layer `contextMenu` hit (deferred: < 4 px opens, ≥ 4 px lasers) → laser. The menu needs `live`; the laser `signalsLive`.
- **Hit test** `templateAt` (`scene-tools/templates.ts`): topmost editable kept template whose true outline (`templateArea`, uncut) contains the point or lies within 6 screen px; hidden ones only for the DM with DM-only items on; none while the DM's Templates switch is off; a blind player only their own.
- **DOM:** `scn-template-ctx` (`data-record-id` = template id), items `scn-template-ctx-delete`, `-edit`, `-hide` (`data-hidden` `true` \| `false`; label Reveal when `true`). Items disabled while not live; the menu closes when its template leaves what this client may edit on the shown scene (deleted, cleared, hidden for this player, scene switch, snapshot), on Esc or a click outside.
- **Visibility / leaks:** unchanged (the intents' rules, FR-SCN-26): a player's Delete of another player's template → `forbidden`, nothing to anyone; of a hidden one → `not_found`. Tested: `FR-SCN-50 delete for everyone` (harness DM, `player-1`, `player-2`, reconnect convergence + leak scan).
- **CON-44:** no snapshot growth (no new record or field).

## 116. Sprint 6: template "by ‹name›" on hover (WF6)

From [scene-tools](../specs/scene-tools.md#6-functional-requirements) FR-SCN-52 (amends FR-SCN-47's hover; sim-9 j09, BL-47). **Built by `fix/tray-roll-label`**: client only. No intent, event, record type, signal or wire field (CON-44: 0 B). Amends §106's label hover (pill only).

| Piece | Contract | Source |
|---|---|---|
| Hover target (`templateUnder(p, drawn, scale, grid, pills)`, `templates.ts`, pure) | Map point `p` (map px) → the id of the topmost drawn template (last in draw order) whose true outline (`templateArea`, uncut) contains `p` or lies within `TEMPLATE_HIT_PX` 6 screen px, or whose label pill rect (map px, as drawn) contains `p`; else null. Shares `templateAt`'s geometry (`isUnder`) without its edit / role filters: every template this client draws counts (kept or ephemeral, others' too; the DM's hidden ones while drawn) | FR-SCN-52 |
| Layer (`TemplatesLayer.tsx` `useTemplateHover`) | Still `listening={false}`; stage `mousemove` (any tool) → the pointer in the layer's map px, the pills' current client rects → `templateUnder`; a held button (dragging) or `mouseleave` → none. The hovered pill is read grown, so hover ends only once the pointer leaves both the area (+ 6 px) and the grown pill: no flicker. Hovered or selected → "‹label› · N squares · by ‹name›" | FR-SCN-52 |
| Konva attrs | `scn-template-label` gains `hovered` (`true` \| absent) | FR-SCN-52 |
| Tests | `template-hover.test.ts` (`FR-SCN-52 template label on hover`: any drawn template's area incl. one the player can't edit, 6-px tolerance per scale, topmost, the pill and its grown rect), `e2e/tray-label-s6.e2e.ts` (Player 1 hovers Player 2's kept Thunderwave on a square Web doesn't cover → "· by Player 2" + `hovered`; away → gone; the pill, then six steps across its grown part → hovered throughout) | — |

## 182. AoE cell origin (fix/aoe-cell-origin)

From [scene-tools](../specs/scene-tools.md) FR-SCN-43 / -20 / -41 as amended by DM [#375](../decisions-log.md) and [#377](../decisions-log.md). **Built by `fix/aoe-cell-origin`** (shared change granted: DB schema, scene-tools wire schemas). New optional field **`footprint`** (int 1–4) on `scn.template` place frames, `scn.placeTemplate` (DM and player), `scn.updateTemplate` (`1–4 | null`; absent = unchanged) and the `aoe-template` record (DM and players; omitted when null). Sphere / cylinder only, and `x − n / 2`, `y − n / 2` must be whole (the origin is the block's centre), else `invalid` (zod on place / signal; the server re-checks an update after merging, so moving a footprint template off its block without a new `footprint` → `invalid`). Absent = the exact > 50 % rule (every stored row, Ctrl-free spheres).

| Client action | Origin sent | FR |
|---|---|---|
| AoE press (no Ctrl): sphere, cylinder, cone, line | the centre of the cell under the pointer, clamped to the map's cells; sphere / cylinder add `footprint: 1` | FR-SCN-43 |
| … sphere / cylinder over a token larger than one cell (the shown tokens; the topmost wins) | the token's footprint centre (`col + n / 2`, `row + n / 2`; a vertex for Large / Gargantuan), `footprint: n` | FR-SCN-43 |
| … cube | the nearest vertex, clamped to the map's cells | FR-SCN-43 |
| Ctrl held | the pointer, 0.01 cell (unchanged); no `footprint` | FR-SCN-43 |
| Kept template's origin handle drag | the same snap for the template's shape; one `scn.updateTemplate {x, y, footprint?}` on release (`footprint: null` when a footprint sphere is moved with Ctrl) | FR-SCN-26, -45 |
| Panel shape change with an ephemeral shown | the ephemeral re-snapped from its press point | FR-SCN-43 |

- **Squares** (`templateCells(t, scene, {cut, rule})`, server and clients, #377): with `footprint`, every cell whose grid distance from the nearest cell of the origin block is ≤ `size`, the block included, by the **campaign's diagonal rule** like the ruler (`map-settings` `diagonalRule`, FR-SCN-30; clients `diagonalRuleIn(store)`, server `diagonalRuleOf(read, campaignId)`): `5-10-5` (default) 10 ft = 21, `5` 10 ft = 25 (`reachCells(block, ft, rule)` in `@shared/scenes-map/area`; Spell FX's `emanationCells(…, rule)` wraps it, FR-VFX-24); otherwise the exact rule. Fog `derive` (`templateCopies` reads the rule), fog's scene re-derive, the boot re-derive and the `scn.template` DM audience all use it.
- **Diagonal-rule change** (`scn.setDiagonalRule`, #377 ruling): in the same transaction every kept `footprint` template of the campaign whose `fogged` / `seenBy` change is re-derived (`updatedAt` = the change's) and listed in `DiagonalRuleSet`'s `changes` after the `map-settings` upsert (visibility-filtered per viewer as any template change). No change → only the settings row, as before.
- **Drawing:** a footprint sphere / cylinder's outline is the stepped edge of its squares (`templateArea` → `{polygon}`; hit test and hover use it); its end handle sits on that edge, east of the origin (`x + size / 5 + n / 2`), and a drag measures the radius from the block's edge.
- **Helper:** `src/client/common/features/scene-tools/aoe-snap.ts`: `aoeOrigin(shape, p, {free, tokens?, bounds?}) → {x, y, cell}`, `footprintOf(shape, origin)`, `mapCells(mapRect)`, `snapTokens(tokens)`; `templates.ts` `movedOrigin(shape, press, p, opts)`; `gestureTemplate(…, press)` measures "dragged" (≥ ½ cell) from the press.
- **Konva:** `scn-aoe-origin-cell` (in `scn-templates`, AoE tool active, while a placement or an origin move is held): attrs `col`, `row`, `n` (1 = a cell, 2–4 = a token footprint); outline in the placer's colour over the black casing.
- **DOM:** the AoE panel hint reads "Drag from a square to aim" (cube: "Drag from a grid corner").
- **Tests:** `scene-tools/aoe-snap.test.ts` (snap `FR-SCN-43 …` ×4 + `FR-SCN-45 …`; coverage `FR-SCN-41 #377 …` ×3 + cone / line / cube `FR-SCN-41 …` ×2; outline `FR-SCN-20 #377 …`; through the tool `FR-SCN-43 …` ×2 + `FR-SCN-22 …`), `aoe-freeform.test.ts` (`FR-SCN-45 #377 …` moves), shared `schemas.test.ts` (`FR-SCN-20 #377 footprint …`), server `templates.test.ts` (`FR-SCN-41 #377 …`, `FR-SCN-45 #377 …`, `FR-SCN-35 #377 …` fog over the reach cells, `FR-SCN-41 #377 the server derives … a rule change re-derives …`), `con44.test.ts` (`CON-44 #377 …`); both rules: `aoe-snap.test.ts` `FR-SCN-41 #377 ruling …` (10 / 20 ft, square and Large, sphere and cylinder), `spell-fx.test.ts` `FR-VFX-24 #377 ruling …`; e2e `aoe-freeform` (+ the #375 / #377 case: 61 squares for 20 ft), `scene-tools-templates` (Fireball pressed in a square: 21 squares).
- **CON-44 (measured):** `,"footprint":N` = **+14 B per snapped sphere / cylinder row** (DM and every player that sees it). Heavy harness at the template cap, 6 round templates snapped: DM 697,508 → 697,592 B (875,272 B left of 1.5 MiB); players 263,686–266,941 B (257,347 B left of 512 KiB).

## 193. AoE tool polish (fix/aoe-template-polish)

From [scene-tools](../specs/scene-tools.md#6-functional-requirements) FR-SCN-57–60 ([#427](../decisions-log.md)). **Built by `fix/aoe-template-polish`.** One new signal; no record type, event type, intent or field. `cylinder` stays valid in `TemplateShape` (old kept templates); only the tool stops offering it.

| Signal | Payload | Who sends | Who receives | FR |
|---|---|---|---|---|
| `scn.templateClear` | `{sceneId, key, playerId?}` | DM only (`forbidden` otherwise). Scene not the campaign's → `not_found` | The DM's other tabs + the player named; no `playerId` or a non-active scene → the DM's tabs only | FR-SCN-58 |

- **Receiver:** the connection whose ephemeral has `key` ends it (`scn.template {sceneId, key, end: true}`, FR-SCN-23), so everyone drops it; others ignore it. Transient: not stored, logged or queued; a sender that is gone drops out on the 3 s silence.
- **Client only:** the label pill moves to its own canvas layer `scn-template-labels` (order 47, `top`; Konva nodes `scn-template-label`, id = template id, with `scn-template-label-text` and the new `scn-template-label-measures`), no longer inside the `scn-template` group. `LayerContextMenu.first?(ctx)`: true = asked ahead of the other layers' menus, and its hit goes ahead of the DM's token menu.

## 207. Template looks (build/zone-looks)

From [scene-tools](../specs/scene-tools.md) FR-SCN-64–73, [spell-fx](../specs/spell-fx.md) FR-VFX-45 (#466). No new intent, event, route or record type. Data side: [data model §160](../data-model/056-area-templates-and-spells.md#160-template-looks-buildzone-looks).

| Surface | Change |
|---|---|
| `scn.placeTemplate` (DM and player schemas) | + `look?`, `tint?` (`#rrggbb`, lower-cased), `cellOpacity?` (0–50, step 5); a bad value → `invalid` |
| `scn.updateTemplate` | + `look?`, `tint?`, `cellOpacity?`, each nullable (`null` clears; absent keeps); placer or DM as today (another player's → `forbidden`); unchanged values → ack, no event |
| Signal `scn.template` (place frame) | + `look?`, `tint?`, `cellOpacity?`; the `end` frame takes none (strict) |
| `aoe-template` record | + `look?`, `tint?`, `cellOpacity?` (only when set) |
| Fixtures | unit `template-looks` (a DM Mist sphere "Caustic smoke", a `player-1` Ground cube "Spike Growth"); bundle `template-looks` = `scene-tools` + it |
| Client | registry `src/client/common/features/scene-tools/template-looks.ts` (append-only, one look per key); FX engine `setTemplateLooks(owner, entries)`, `templateLookShare()`, `clockNow()` (FR-SCN-70, -71) |
| Test IDs | `scn-aoe-looks`, `scn-aoe-look-<none\|mist\|motes\|ground\|glow\|ripple\|swirl\|hatch>`, `scn-aoe-look-anchored`, `scn-aoe-tint-swatch` (`data-value`, `data-default`), `scn-aoe-tint-custom`, `scn-aoe-cells` (`data-value`); Konva `scn-template` attrs `look`, `tint`, `cellOpacity`; `scn-template-look` (id = template id or `eph-<key>`; attrs `look`, `level`) |

## 221. Area spells (build/area-spells)

From [area-spells](../specs/area-spells.md) §6, §8, §9 (#492). Shapes: `@shared/combat-tracker/schemas` (`CardSaveDc`, `ApplyCardTarget.save`, `CardSaveTarget`, `CardSavesRecord`, `RollSavesInput`), `@shared/combat-tracker/rules` (`steppedDamage`, `stepSuffix`); `SaveStep`, `OnSuccess`, `outcomeAmount` are the traps' (§214). Columns: [data model §169](../data-model/056-area-templates-and-spells.md#169-area-spells-buildarea-spells).

**The save step at Apply** (amends `cbt.applyCard`, §21)

| Surface | Change | Visibility | FR |
|---|---|---|---|
| `cbt.applyCard` `targets[].save?` | `full` \| `half` \| `none`; save cards only (`invalid` "This card has no save"); absent = full. Raw = ⌊⌊part × save⌋ × multiplier⌋ for the base part, each extra part and each trigger part, summed. A caller that doesn't send it gets today's amounts, lines and rows | DM | FR-AREA-18, -19 |
| `hp-change.saveStep?` | Save cards: the step (full when absent on the intent). Other rows: the key is absent. Also on `AttackApplied`'s facts | DM | FR-AREA-19 |
| `cbt.attack` payload `save?` | `half` \| `none`: "14 fire damage (half on a save)", "7 fire damage (half on a save, then half)". Only where players may read it (below), whoever sees the line now, so a later reveal tells nothing new | As the entry | FR-AREA-20 |
| `cbt.attack` dmPayload `save?` | The step where players may not read it (`payload.save` is then absent) | DM | FR-AREA-20 |
| `damage-card` resolution `targets[].save?` | As the payload's | Card's audience | FR-AREA-20 |
| `damage-card` payload `saveDc.onSuccess?` | `half` \| `none`; absent (older cards) = half | Card's audience | FR-AREA-07 |
| `char.putRow` spell `onSuccess?` | `half` \| `none`, only with `roll: "save"` (`invalid`); absent = from the spell's text | As the sheet | FR-AREA-06 |

**Who may read a creature's save** (`combat-tracker/saves.ts`). The **saves line** decides, for itself and for the words above:

- The line, when rolled: public if the DM shows saving throws and the attacker isn't hidden (`savesShown`). It lists the creatures neither hidden (`combatantVisibility`) nor kept back by the roll guard (`creatureListed`, `creatureGuard`: hidden by its token or fog, or renamed).
- The words, at Apply (`saveReaders`): the line holding the creature's kept save is public **now**, and the creature passes `creatureListed` now. So `dice.setEntryHidden` moves the outcome lines written after it, and the card's `resolution`; those already written keep their words. The setting isn't asked again.
- A creature without a kept save (a player's, or set by hand): every line of this card that lists somebody is public. No such line: no words.

**Roll saves** (`cbt.rollSaves`, DM; `combat-tracker/saves.ts`)

| Name | Shape | Visibility | FR |
|---|---|---|---|
| `cbt.rollSaves` | `{cardId, targets: 1–20 × {targetId, mode: "normal" \| "advantage", replaces?}}`, targets unique → `{entryId \| null, skipped: targetId[]}`. Rolls `1d20 + save bonus` per target (overrides and active effects count); success = total ≥ the card's DC. Every target without ability scores → `skipped`, `entryId` null, nothing written | DM (`forbidden` for players) | FR-AREA-10, -11 |
| Refusals, before any die | `not_found`: card, unknown or removed target. `conflict`: "Encounter has ended", "No longer pending", "Saves were just rolled". `invalid`: "This card has no save", a PC, the attacker, a target twice | | FR-AREA-11 |
| `replaces` | **One save per target.** The roll id of the save the popup shows for it; a stored save not named there → "Saves were just rolled". The new roll takes its place (`asked` = the switch it was rolled with, `mode` = the mode actually rolled); nothing keeps the old one but the log | | FR-AREA-11, -15 |
| record `card-saves` | `{id, campaignId, encounterId, cardId, targets: 1–40 × {targetId, rollId, asked, mode, total, success}, createdAt}`. Snapshot: pending cards of the started encounter. Live: upsert on `SavesRolled`; delete on the last `AttackApplied` of its card or on `NotificationDismissed`; upsert on the last `CombatEntryUndone` | **DM only** (`hidden` for players) | FR-AREA-13 |
| event `SavesRolled` | `{cardId, encounterId, entryId}`; logged, not undoable. Changes: `card-saves`, the `game-log-entry` | Per record | FR-AREA-10 |
| log kind `cbt.saves` payload | `{attackName, ability, saves: 0–20 × {name, total, success}}`: only creatures players may know of (`creatureListed`), whatever `public` is | Players iff saving throws are shown, the attacker isn't hidden and the list isn't empty | FR-AREA-21, -22 |
| `cbt.saves` dmPayload | `{dc, saves: 1–20 × {name, total, success, mode, expression, dice, constant, mods?}, rollIds?}`: everyone rolled; `rollIds` = the left-out creatures' d20s and every bonus die | DM | FR-AREA-22, -23 |
| `cbt.saves` `rollIds` | The listed creatures' d20s only (≤ 20) | As the entry | FR-AREA-23 |
| `dice.setEntryHidden` | Revealing a saves line that lists nobody → `conflict` "No creature players may see", with or without `confirmGuarded` | DM | FR-AREA-22 |
| `GET /api/encounters/:id/magic-resistance` | `{combatantIds}`: monsters with a trait named "Magic Resistance" (case and a trailing bracket ignored): an imported one's compendium entry, a custom one's Features rows, else the creature it derives from. Another campaign's encounter → 404 | DM | FR-AREA-14 |

**What a success does** (FR-AREA-06 to -08; `@shared/compendium/on-success`, `compendium/spell-texts.ts`)

- `cbt.rollDamage` stamps `saveDc.onSuccess` on every new save card: the row's `onSuccess`, else read from the texts of every spell entry of that exact name (matched as FR-CMP-77) **the roller may read**, else `half`. A player's card so never tells of a DM-only homebrew spell.
- One text: "half as much" / "half damage" → half; "succeed on a … saving throw or take ‹dice›", or "On a failed save, … takes ‹dice› … damage" → none; else unknown. All entries none → `none`; anything else → `half`.
- The texts reach the command through a reader given at registration (`rollDamageCommandWith(spellTextsOf(db))`); the bare `rollDamageCommand` (fixtures, tests) has none.

**The DM's popup on a save card** (FR-AREA-09 to -18; `dm/features/combat-tracker/{save-rows.tsx,targets.ts}`)

- A card with `saveDc` draws `SaveCells` rows: every row goes out with `hit: true`, its `save` step and `multiplier` = the defense. Presets come from `card-saves` (current = asked as the adv switch stands) and `saveDc.onSuccess`; the DM's edits (`CardDraft.area`) are client memory until Apply.
- `GET /api/encounters/:id/magic-resistance` is read when a spell's save card opens and when the fight's monsters change; Roll saves waits for it, and a failed read counts as nobody.
- `PopupRowView.save` (popup parts) = the row's save step; absent = no save card. Trigger parts default to the first row whose step isn't `none`.
- A card without a to-hit is placed at the height of its **full** target list (`fullListHeight`), so filling the list never grows it over a player's token.

**Targets in area** (FR-AREA-01 to -04, -24; `dm/features/combat-tracker/{area-targets.ts,area-button.tsx}`): DM client only, no intent, record or signal of its own.

- Reads what the DM's map draws: kept `aoe-template` records, `useAoe().others` (`scn.template` signals) and this tab's `own`; the squares are `templateCells(…, {cut: true, rule})`, as drawn. It replaces the map selection; the rows follow (FR-CBT-33).
- The popup's targeting (`setTargeting`) holds this tab's ephemeral (`holdOwn`): `cancelAoe("tool")` keeps it and its `scn.template` frames go on as before. `TemplatesLayer` ends a held one on a scene switch, unmount or leaving live (`endHeld`); released while another tool than AoE comes back, it ends too.
