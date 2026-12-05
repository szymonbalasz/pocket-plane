---
title: Prop tools
prefix: PROPX
status: complete
owner: spec-prop-tools
phase: post-mvp
---

# Prop tools

> Five-minute read. Asked by the DM in conversation, 2026-12-05: a treetops prop "should cover the whole map, but I can't stretch it over the whole map"; "individually select props from the props menu for removal, or to hide props"; hide "from everyone or players … a toggle for each … per prop"; treetops "over tokens". Cross-cutting part: [ADR-0083](../architecture/adr/0083-overhead-props.md). Amends [scene-tools](scene-tools.md) (FR-SCN-01, -02, -15, -17, -18, -19, -35; OQ-SCN-10; §4 non-goal "overhead props above tokens"), [map-variants](map-variants.md) §4 / §16 (overhead props: decided here, above tokens; over-token props over fog: OQ-PROPX-02, decided).

## 1. Summary

- **Big props:** a prop side may be up to 2,048 cells (was 20). **Fit to map** makes a prop cover the map exactly and follow it through grid and map changes.
- **Props list:** the Props panel lists every prop on the scene. Click a row to select it; each row has **Players** and **Me** eyes, a ⋯ menu and Delete.
- **Two hides per prop:** *Players* (today's Hide) and the new *Me* (not drawn on the DM's own map). Both off = hidden from everyone.
- **Over tokens:** a per-prop switch draws that prop above tokens (treetops, roofs); other props stay under.

## 2. Scope

- Props on scenes (not overviews): size cap, covering mode, list, Me switch, over-tokens switch, menu additions.
- DM only. Players see only the result.
- Agent (MCP) tools: **N/A**. There are no prop tools in `src/mcp` today; adding them is a separate idea.

## 3. Goals

- A map-wide canopy in two clicks (place, Fit to map), aligned to the map, even when the grid has an offset or the map isn't a whole number of cells.
- Every prop is reachable even when a covering prop sits on top.
- The DM can work under a canopy without hiding it from players, and hide it from players without losing sight of it.
- Nothing new leaks: players never learn of a Me flag or of a prop they don't receive.

## 4. Non-goals

- Props that block movement or sight (SCN §4 stays).
- Free rotation or free (non-cell) sizing, except the covering mode's exact map rectangle.
- Auto-fading a roof when a token walks under it; prop height levels.
- A name field on props (OQ-PROPX-04).
- Per-player prop visibility.

## 5. User stories

**DM**
- As the DM, I place a treetops image, pick Fit to map and Draw over tokens, so the forest is a canopy from above.
- As the DM, I switch the canopy's Me eye off to place tokens and props underneath, while players still see the canopy.
- As the DM, I hide the canopy from everyone (both eyes off) when the party goes under the trees, and bring it back later.
- As the DM, I pick the chest out of the list, even though the canopy covers it, and drag or delete it.

**Player**
- As a player, I see the canopy over the tokens while the DM shows it; when it's hidden, it's simply gone.

## 6. Functional requirements

### 6.1 Size and covering

| ID | Requirement | Notes |
|---|---|---|
| FR-PROPX-01 | **Side cap 1–2,048 cells** for `w` and `h` (was 1–20), in `scn.placeProp`, `scn.updateProp` and the resize handles. 2,048 covers any map: ≤ 8,192 px display edge ÷ ≥ 8 px cells = 1,024, plus offset slack. The footprint must still overlap the map (FR-SCN-16). | Amends FR-SCN-17, OQ-SCN-10; OQ-PROPX-07 |
| FR-PROPX-02 | **Fit to map** (prop menu): `scn.updateProp {coversMap: true}`. The prop draws at the **exact map rectangle** (0, 0, `mapWidth`, `mapHeight`), its image cover-fitted, rotation ignored. The server writes its footprint = every cell that overlaps the map rectangle (from the grid offset and cell size); that footprint is what fog and hit testing use. | OQ-PROPX-01 |
| FR-PROPX-03 | **A covering prop stays put:** move, resize and rotate on it → `conflict` "Stop covering the map first"; the canvas shows no handles and doesn't drag it. Menu item **Stop covering map** → `coversMap: false`; the prop keeps its current cell footprint and draws by cells again. | |
| FR-PROPX-04 | **Follows the map:** scenes-map's `sceneHooks.mapChanged` (grid recalibration, Change map, a variant of another size, FR-MVAR-05) rewrites each covering prop's footprint in the same transaction (with its fog derive); the rows join that event. | Seam with scenes-map |
| FR-PROPX-05 | **Fog cost on big props:** a prop's fog derive samples **≤ 4,096 points**. A footprint over 4,096 cells passes `points` on a stride grid (stride ⌈√(w·h / 4,096)⌉ cells; the last row and column always included) instead of every cell centre. | Amends FR-SCN-35 |

### 6.2 Players and Me

| ID | Requirement | Notes |
|---|---|---|
| FR-PROPX-10 | **Two switches per prop.** **Players** = today's `hidden` inverted (`scn.setPropHidden`, unchanged). **Me** = new `dmHidden` bool, default false, `scn.updateProp {dmHidden}`. Saved on the prop, so every DM tab and device agrees. | DM 2026-12-05 |
| FR-PROPX-11 | **Who sees a prop** (table below). Me never affects players; Players never affects the DM's canvas beyond today's `visibility.hidden` styling. | |
| FR-PROPX-12 | **`dmHidden` never reaches a player** (redacted like `locked`). Flipping it changes nothing in any player's row. | Amends FR-SCN-19 |
| FR-PROPX-13 | **A Me-off prop** is not drawn and not hit on the DM canvas, with any tool. Selected from the list, it shows its dashed outline and (unless covering or locked) handles, but no image, so it can still be moved and resized. | |

| Prop is drawn on… | when |
|---|---|
| **DM canvas** | Me on **and** Layers "Props" on **and** not (`hidden` **and** Layers "DM-only items" off) |
| **Player canvas** | received: not `hidden` **and** the scene's Props switch on (FR-MVAR-24) **and** not fog-hidden (FR-SCN-35; over-token props too, art then drawn whole, OQ-PROPX-02) |
| **View as P** (FR-FOG-43) | what P would receive, **whatever Me says** (dimming per FR-MVAR-28) (OQ-PROPX-05) |
| **Props list** | always, every prop of the viewed scene |

### 6.3 Props list

| ID | Requirement | Notes |
|---|---|---|
| FR-PROPX-20 | **List in the Props panel**, below "Choose image…": one row per prop on the viewed scene, **top of the draw order first** (`z`, then `seq`, reversed). Row: 32 px thumbnail, image name (OQ-PROPX-04), size "40 × 30", **Players** eye, **Me** eye, an "over tokens" mark when set, **⋯** (opens the prop menu) and **Delete** ×. ScrollArea after 8 rows. | |
| FR-PROPX-21 | **Select from the list:** a row click selects that prop exactly as a canvas click does (outline, handles, menu target). Selecting on the canvas highlights its row and scrolls it into view. | |
| FR-PROPX-22 | **Press on the selected prop wins:** with the Props tool, a press inside the selected prop's footprint drags it (or its handle) even when another prop is drawn on top. A press elsewhere selects the topmost hit, as today. So a chest picked from the list can be dragged out from under a canopy. | Amends FR-SCN-17 |
| FR-PROPX-23 | **Eyes and Delete** send `scn.setPropHidden`, `scn.updateProp {dmHidden}` and `scn.deleteProp`; no confirm (as the menu). Each is undoable per FR-SCN-15 (previous fields; Delete re-places). | |
| FR-PROPX-24 | Empty list: "No props on this scene yet." Panel hint under the list: "Right-click a prop on the map, or use ⋯, for more." | Discoverability |

### 6.4 Over tokens

| ID | Requirement | Notes |
|---|---|---|
| FR-PROPX-30 | **`overhead` bool**, default false. Menu **Draw over tokens** / **Draw under tokens** → `scn.updateProp {overhead}`. It reaches players on a visible prop (they need it to draw). | |
| FR-PROPX-31 | **Canvas layer** `scn-props-over`, order **44**: above tokens (40) and the spell-fx over pass (43), below token labels (45) and template label pills (47). Konva layer `objects`, the tokens' own Konva layer, so the FR-SCN-02 budget (≤ 8 Konva layers) holds. Over-token props draw there in `z` / `seq` order; the rest stay at `scn-props` (20). | Amends FR-SCN-01, -02; OQ-PROPX-03 |
| FR-PROPX-32 | Pointer rules as FR-SCN-18: over-token props take pointer events only while the DM's Props tool is active; otherwise a drag on one reaches the token or map below. | |
| FR-PROPX-33 | The Layers popover's "Props" switch covers both layers. | FR-SCN-05 |

### 6.5 Prop menu (final)

| ID | Requirement | Notes |
|---|---|---|
| FR-PROPX-40 | Items, in order: Rotate 90° · **Hide from players** / **Show to players** · **Hide from me** / **Show to me** · **Draw over tokens** / **Draw under tokens** · **Fit to map** / **Stop covering map** · Lock / Unlock · To front · To back · Duplicate · Image… · Delete. Rotate is disabled on a covering prop (Tooltip "Covers the map"). | Amends FR-SCN-17 |
| FR-PROPX-41 | **Duplicate** (`scn.duplicateProp`) and **scene duplicate** (FR-SCN-31) copy `dmHidden`, `overhead` and `coversMap`. A covering copy covers the map too (its placement is the source footprint). | |

## 7. UI/UX notes

Per [visual-direction](../design/visual-direction.md); shadcn parts only.

- **Props panel** (Popover from the rail): "Choose image…", Undo, then the list. Row like the Map tool's variant rows: thumbnail, name (truncate + Tooltip), size in `text.muted`, icon Buttons (ghost, 28 px): `Eye` / `EyeOff` with Tooltips "Players see it" / "Hidden from players" and "You see it" / "Hidden from you"; `Layers` mark for over tokens; `MoreHorizontal`; `X`.
- **Selected row:** `accent.primary` background tint. A Me-off row's name in `text.muted`.
- **Canvas:** a Me-off selected prop's outline uses `visibility.hidden` (dashed). A covering prop's selection outline is the map rectangle, no handles.
- **States:** disconnected → list controls disabled (FR-SCN-34). Image failing to load → broken-image thumbnail (assets-pipeline §7).
- **DM view:** as above. **Player view:** only the result: props present or absent, some drawn over tokens.
- **Test IDs:** `propx-list`, `propx-row` (+ `data-record-id`, `data-selected`), `propx-row-players` / `propx-row-me` (+ `data-state` `on`/`off`), `propx-row-more`, `propx-row-delete`, `propx-row-over`, `propx-empty`; menu `scn-prop-menu-<me|over|fit>` beside the existing ones; Konva node attrs `overhead`, `covers`, `dmHidden` on `scn-prop`; layer group `scn-props-over`.

## 8. Data model

Columns only; no rename, no drop (`upgrade:check`).

| Entity | Field | Type | Notes |
|---|---|---|---|
| Prop | dmHidden | bool default false, column `dm_hidden` | DM only (FR-PROPX-12) |
| Prop | overhead | bool default false, column `overhead` | Reaches players (FR-PROPX-30) |
| Prop | coversMap | bool default false, column `covers_map` | Reaches players (they draw the map rectangle) |
| Prop | w, h | int 1–**2,048** (zod; no column change) | FR-PROPX-01 |

- **Derived:** a covering prop's footprint (from map rectangle + grid, FR-PROPX-02 / -04); stride sample points (FR-PROPX-05).
- **Client only:** list scroll position; selection (existing).
- **Persisted runtime state:** the three flags.

## 9. API & events

**REST:** none.

| Intent | Who | Change |
|---|---|---|
| `scn.updateProp {propId, …, dmHidden?, overhead?, coversMap?}` | DM | new optional fields; `w` / `h` to 2,048; move / resize / rotate on a covering prop → `conflict` |
| `scn.placeProp`, `scn.setPropHidden`, `scn.duplicateProp`, `scn.deleteProp` | DM | unchanged (place takes `w` / `h` to 2,048) |

| Event | Payload / changes | Visibility rule |
|---|---|---|
| `PropUpdated` (existing) | `{propId}`; `scene-prop` upsert | `scene-prop` rule (FR-SCN-19) + `dmHidden` stripped for players |
| `SceneUpdated` / `mapChanged` rows (existing) | + covering props' rewritten footprints (FR-PROPX-04) | `scene-prop` rule |

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Every action in this spec | ✓ | ✗ | DM secret (default-DM intents, as SCN §10) |
| See a prop | ✓ (unless Me off on the canvas) | ✓ per FR-PROPX-11 | visibility fn |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** snapshot from the same visibility fns; over-token props redraw on top.
- **DM disconnect:** list controls disabled; nothing changes for players.
- **Server crash mid-action:** each intent is one transaction; a `mapChanged` footprint rewrite commits with its map write or not at all.
- **Concurrent edits:** last write wins (two DM tabs flipping Me).
- **Covering prop + a variant of another size:** footprint follows (FR-PROPX-04); the image re-fits the new rectangle.
- **Canopy under the selected prop:** FR-PROPX-22; or switch the canopy's Me off.
- **All props Me-off:** the canvas looks empty of props; the list still shows them, Me eyes off.
- **Prop cap:** 200 per scene unchanged; a 2,048-cell prop counts as one.
- **Image quality:** a map-sized prop draws the ≤ 8,192 px `display` copy (FR-ASSET-05), the same as a map, so a map-resolution canopy stays sharp.
- **Invalid / malicious input:** strict zod; a player sending any prop intent → `forbidden`; `w` 2,049 → `invalid`.

## 12. Performance & bandwidth

- Wire: + ≤ 30 B per prop row (`overhead`, `coversMap` only when true; `dmHidden` DM only, only when true).
- Fog: a 2,048 × 2,048 prop derives on ≤ 4,096 points (FR-PROPX-05). Gate: derive for a 1,024 × 1,024 prop ≤ 5 ms, added to `bun run bench`.
- Canvas: still one cached image node per prop; a map-sized prop costs what a second map image costs. The list renders ≤ 200 rows.

## 13. Test plan

| Level | What | Fixtures |
|---|---|---|
| Unit (shared) | zod: `w` / `h` 2,048 ok, 2,049 `invalid`; `resizeFromHandle` clamps at 2,048; covering footprint math with a non-zero grid offset and a map that isn't whole cells; stride points ≤ 4,096, edges included | in-code |
| Integration (server) | `FR-PROPX-02` Fit to map writes the footprint; `FR-PROPX-03` move / resize / rotate on a covering prop → `conflict`, Stop covering keeps the footprint; `FR-PROPX-04` grid recalibration and `map.showVariant` to another size rewrite it in the same event; `FR-PROPX-05` derive point count; `FR-PROPX-12` `dmHidden` never in player-1 / player-2 frames, their rows unchanged on a flip; `FR-PROPX-30` `overhead` in player rows of visible props only; `FR-PROPX-41` duplicate and scene duplicate copy the flags; crash `PP_TEST_CRASH=scn.updateProp:before-commit` → old state; `upgrade:check` clean | bundle `prop-tools` |
| Unit (client) | `FR-PROPX-20..24` list rows, order, eyes, delete, empty text; selection both ways; `FR-PROPX-13` Me-off node not drawn, selected outline shown; `FR-PROPX-22` press inside the selected chest under the canopy drags the chest; `FR-PROPX-31` over-token prop under `scn-props-over` above the tokens group; menu labels and Rotate disabled on covering | jsdom |
| Bench | covering-prop derive (§12) | in-code |
| E2E | `e2e/prop-tools.e2e.ts`, bundle `prop-tools`: DM selects the chest from the list and deletes it (gone for both players); DM switches the canopy's Players eye off → its node gone for both players, still on the DM canvas; Me off → gone on the DM canvas too | bundle |

- **Fixtures:** `fixtures/assets/props/prop-canopy.svg` (semi-transparent tree crowns, CC0, in-repo). Unit `units/prop-tools/canopy.ts` (key `propx-canopy`, requires `harbour`): on the active scene Harbour, the canopy prop with `coversMap` and `overhead` (Players and Me on) and a chest (`prop-chest`, 1 × 1, under the canopy). Bundle `prop-tools`: includes `map-variants` (`base`, `player-2`, Mira, a Goblin, the barrel, partial fog), + `propx-canopy`.
- **Browser walkthrough** (bundle `prop-tools`, contexts `dm`, `player-1`, `player-2`): DM opens Props → list shows canopy, chest, barrel (canopy first). Both players see the canopy over Mira's token. DM resizes the barrel to 30 × 25 with a handle → fine. DM places a second canopy, Fit to map → it matches the map edges; Stop covering → handles back. DM switches the first canopy's Me eye off → DM sees tokens and the chest; players still see the canopy. DM selects the chest in the list, drags it 2 cells. DM switches the canopy's Players eye off → players lose it. DM recalibrates the grid → the covering canopy still matches the map. View as player-2 matches player-2. Reload all → same state.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [scene-tools](scene-tools.md) | prop record, intents, menu, layer, visibility, undo | Amended here |
| [scenes-map](scenes-map.md) | `sceneHooks.mapChanged`, canvas layer registry (one new line) | Exists |
| [fog-of-war](fog-of-war.md) | `derive` accepts `points` for scene objects (already does) | Exists |
| [map-variants](map-variants.md) | Props switch, View as dimming; §4 / §16 overhead note | Amended here |
| [assets-pipeline](assets-pipeline.md) | picker, thumbnails, `display` copy | Exists |
| `docs/data-model/`, `docs/protocol/` | three columns, intent fields | Written at build (§9.9) |

## 15. Open questions

All decided (DM 2026-12-05: "go with your pick"; the rest taken as proposed).

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-PROPX-01 | How does **Fit to map** fit? | **Decided (taken as proposed): A. Covering mode: drawn at the exact map rectangle, footprint follows the map** (aligned even with a grid offset; survives recalibration and variants) / B. Just set a cell footprint over the map (simpler; can overhang the map edge by part of a cell and drifts on recalibration) | no (decided) | FR-PROPX-02..04 |
| OQ-PROPX-02 | What do players see of an **over-token prop over fogged areas**? It draws above fog. | **Decided (DM 2026-12-05, taken as proposed): A. As today: a fog subject; once a player sees any of its cells they get all of it, art over fog included** (a canopy seen from above). Options were: A / B. Never a fog subject: shown whenever Players is on / C. Clip its art to what the player sees (new canvas work) | no (decided) | FR-PROPX-11, -31; FOG |
| OQ-PROPX-03 | Over-token layer order | **Decided (taken as proposed): A. 44: above tokens and spell auras, below token labels and template pills** (labels stay readable) / B. Above labels too (canopy hides names; harder to find your token) / C. Below spell auras (41) | no (decided) | FR-PROPX-31 |
| OQ-PROPX-04 | Row label | **Decided (taken as proposed): A. The image's name** (no new field; two barrels both read "Barrel", order and size tell them apart) / B. A new optional prop name | no (decided) | FR-PROPX-20 |
| OQ-PROPX-05 | Does **View as** draw a Me-off prop the player would see? | **Decided (taken as proposed): A. Yes: View as shows what the player sees** / B. No: Me hides it everywhere on the DM client | no (decided) | FR-PROPX-11 |
| OQ-PROPX-06 | Glossary: *covering prop* (a prop fitted to the map rectangle), *over-token prop* (drawn above tokens), *Hide from me* (a prop's DM-only drawing switch; distinct from DM-only = `hidden`). **Owner: integrator** | **Decided: A. Added at merge** | no (decided) | glossary |
| OQ-PROPX-07 | Side cap | **Decided (taken as proposed): A. 2,048 cells** (any map) / B. 200 / C. No cap but the map | no (decided) | FR-PROPX-01 |

## 16. Out of scope

- Roof props that fade when a token walks under them; prop height levels.
- Prop names, prop folders or groups in the list.
- MCP tools for props.
- Props that block movement or sight.

> **Build note (build/prop-tools, as built):**
> - **FR-PROPX-05 stride:** the formula ⌈√(w·h / 4,096)⌉ with the last row and column forced in gives 65 × 65 = 4,225 points at 2,048 × 2,048, over the cap. As built the stride grows by one until the count is ≤ 4,096 (2,048 × 2,048: stride 33, 64 × 64 points). Fog's `rederiveProps` uses the same points as `propCopies`.
> - **Fit to map on a locked prop** → `conflict` "Prop is locked — unlock it first" (it moves the footprint, as a move). A `mapChanged` rewrite follows the map whatever the lock.
> - **FR-PROPX-22:** the selected prop wins a press inside its footprint only when it can move (not locked, not covering). Otherwise the topmost drawn prop is hit as before.
> - **Covering props and left presses (pick):** a left press passes through a covering prop. It sits under every cell and can't move, so otherwise no prop under it could be picked and nothing placed (§13 places a second canopy while the first is Me on). Select a covering prop from the list or by right-click; its footprint still drives fog and the right-click menu.
> - **View as (OQ-PROPX-05):** a Me-off prop is drawn when the player would receive it: Players on and not `fogged`. The DM has no per-player fog copy, so `fogged` (seen by nobody) stands in for "not seen by P".
> - **`coversMap: true`** ignores box fields sent in the same intent; `coversMap: false` with box fields stops covering, then moves (undo of Fit to map restores the old box this way).
> - **Layer `scn-props-over`:** order 44 as a literal in its registry line (no `LAYER_ORDER` key). It has no registry toggle (one entry per key), so it reads the "Props" switch itself and is the props list's publisher.
> - **Panel** width 288 px (was 224) to fit the list rows.
