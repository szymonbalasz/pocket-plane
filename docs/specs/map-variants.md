---
title: Map variants and player switches
prefix: MVAR
status: complete
owner: spec-map-variants
phase: post-mvp
---

# Map variants and player switches

> Five-minute read. Asked by the DM in conversation, 2026-12-05: a harbour map by day or by night ("swap them out without recreating the map with the same tokens, walls, etc"), and a rooftop opening ("everything off and players see rooftops … then I toggle on fog and tokens and switch to the map with roofs removed"). The DM picked **named variants** (option B over a bare "Change map…") and takes responsibility for variants being the same size. Cross-cutting part: [ADR-0082](../architecture/adr/0082-player-switches.md). Amends [scenes-map](scenes-map.md), [fog-of-war](fog-of-war.md), [scene-tools](scene-tools.md), [token-mirrors](token-mirrors.md), [assets-pipeline](assets-pipeline.md), [play-shell](play-shell.md). Closes [OQ-MAP-60](scenes-map.md#15-open-questions).

## 1. Summary

- **Map variants:** a scene holds up to 8 named map images ("Day", "Night", "Roofs off"). The DM switches the **shown variant** in one click; tokens, walls, doors, props, templates and fog stay where they are.
- **Player switches:** four per-scene switches, **Fog · Tokens · Props · Structure**. On = today's behaviour. Off = the server sends that category to no player. The DM's own view never changes.
- Together: start a scene on the rooftop variant with every switch off (players see a picture), then switch Fog and Tokens on and show the "Roofs off" variant.

## 2. Scope

- Variants on **scenes** only (not overviews). Add, rename, reorder, remove, show.
- Switches on scenes, prep and active alike, so a scene can be set up before **Show to players**.
- Agent (MCP) tools: §6.3 (OQ-MVAR-08).

## 3. Goals

- Day ↔ night in one click, mid-session, with nothing to rebuild or re-place.
- A switch never touches a record's own **Hide** flag: switching back on restores exactly what was there.
- Players never learn what's switched off or which variants exist (no ids, no names, no counts).

## 4. Non-goals

- Overhead (roof) props drawn above fog: a separate idea, not decided.
- Per-player switches, or switches on part of a scene (indoor vs outdoor tokens: the DM hides those one by one, as today).
- Checking that variants are the same size (the DM's responsibility, decided; FR-MVAR-04 only warns).
- Switching templates, pings, pointers or the grid (templates are mostly players' own and short-lived).
- Changing how walls block: walls block player moves and sight whatever the switches say.

## 5. User stories

**DM**
- As the DM, I want to give the harbour scene a Day and a Night map and pick one when the party arrives, so I prep the scene once.
- As the DM, I want to open on a rooftop view with nothing but the map showing, then reveal fog and tokens and lift the roofs, so the reveal is a moment.

**Player**
- As a player, I see the map the DM shows; when the DM switches tokens or fog off, they simply aren't there.

## 6. Functional requirements

### 6.1 Map variants

| ID | Requirement | Notes |
|---|---|---|
| FR-MVAR-01 | **Variants list.** A scene holds `mapVariants`: 0–**8** `{id, name 1–24 (trimmed, unique per scene, case-insensitive), assetId}`, in list order. Each asset through `assets.require` (same campaign, image, else `not_found` / `invalid`). Empty list = today's single-map scene. | OQ-MVAR-02 |
| FR-MVAR-02 | **Shown variant.** `shownVariantId` names one of the list, or null (no variants). The scene's existing `mapAssetId`, `mapWidth`, `mapHeight` stay the **shown map** and are what every client draws, so nothing downstream changes. Invariant: while the list is non-empty, `shownVariantId` is set and `mapAssetId` = its asset. | |
| FR-MVAR-03 | **`map.putVariants {sceneId, variants}`** (DM): whole replace. A variant sent with `id` keeps it (unknown id → `invalid`); without → `ctx.ids`. First save of a scene with no variants: if the list doesn't already hold the current map, the server prepends it as a variant named "Map" (made unique). Removing the shown variant is refused (`conflict` "Show another variant first"). Emptying the list → `shownVariantId` null, the shown map stays. `SceneUpdated`. | |
| FR-MVAR-04 | **Size warning, never a refusal.** "Size" = the **`display` copy's** size, the pixel space the grid is calibrated in ([FR-ASSET-05](assets-pipeline.md#6-functional-requirements), [OQ-ASSET-07](assets-pipeline.md#15-open-questions)), never the stored original's. Since #467 originals are kept as uploaded (up to 250 MP) and the display copy's long edge is capped at 8192 px, two exports of the same map at different resolutions match once both are ≥ 8192 px on the long edge. Display sizes differing by more than **1 px** on either side: saved, and the DM client shows a Toast "Night shows at 8192 × 4096; this map at 6000 × 3000. The grid won't line up." (1 px: same-aspect images can round the short edge differently.) | DM 2026-12-05; #467 |
| FR-MVAR-05 | **`map.showVariant {sceneId, variantId}`** (DM): sets `shownVariantId` and writes the shown map exactly as `map.setSceneMap` does (`mapAssetId`, display width / height; tokens keep their cells; `mapChanged` hook only if the map rectangle moved). Same variant → success, no event. Allowed on a **locked** scene (OQ-MVAR-01). `SceneUpdated`. | Amends FR-MAP-09, -11 |
| FR-MVAR-06 | **Visibility.** `mapVariants` and `shownVariantId` ride the DM's scene record only; **not** in the player scene record. Players get the shown `mapAssetId` as today, so a variant's image is never fetchable before it's shown. | |
| FR-MVAR-07 | **Asset in use.** Each variant's `assetId` joins the "in use" holders and the backfill ([FR-ASSET-64](assets-pipeline.md#6-functional-requirements)): it can't be deleted while listed. | Amends assets-pipeline |
| FR-MVAR-08 | **Scene duplicate** copies the list and the shown variant (new variant ids from `ctx.ids`). | Amends FR-MAP-27 |
| FR-MVAR-09 | **Map tool** (DM tool rail, beside Grid): popover listing variants (thumbnail, name Input, **Show**, remove ×, drag to reorder), **Add variant** (asset picker `context="map"`, name defaults to the image name, cut to 24, made unique). The shown one has a check; ~~no remove~~ *as built (integrator ruling 2026-12-05):* its × is disabled with the Tooltip "Show another variant first". Each change sends one `map.putVariants` (a name commits on blur / Enter). With no variants the popover offers **Change map…** (one `setSceneMap`) and **Add variant**. | Closes OQ-MAP-60 |
| FR-MVAR-10 | **Quick switch.** ~~The DM top bar gets a **Map** select (only for a scene with ≥ 2 variants) listing the variants; picking one sends `map.showVariant`.~~ *As built (integrator ruling 2026-12-05: no top-bar slot; the bar has no room at 1280 wide):* the Map tool popover's **Show** per variant (FR-MVAR-09) plus palette commands "Show map: ‹name›" for the viewed scene (≥ 2 variants; the shown one disabled "Shown now"), each sending `map.showVariant`. Other features add popover sections below the variants and a rail-button mark through the append-only registry `MAP_TOOL_SECTIONS` (`src/client/dm/features/map-variants/map-tool-sections.ts`). | play-shell palette registry (append) |

### 6.2 Player switches

| ID | Requirement | Notes |
|---|---|---|
| FR-MVAR-20 | **Switches.** A scene holds four booleans, all **on** by default (new scenes and existing ones): `playersFog`, `playersTokens`, `playersProps`, `playersStructure`. Scene duplicate copies them. | |
| FR-MVAR-21 | **`map.setPlayerSwitches {sceneId, fog?, tokens?, props?, structure?}`** (DM): sets the given ones (≥ 1, else `invalid`); no change → success, no event. Works on prep and active scenes and on locked scenes. In the same transaction it re-derives the scene's copies (FR-MVAR-26). `PlayerSwitchesSet {sceneId}`, logged, not undoable. | |
| FR-MVAR-22 | **Fog off.** For every player: no `fog` row, no `vision` rows, no `fog-explored` row for that scene (the player client draws no fog when it has no row). No darkness and no dark screen. Every fog subject counts as seen by every player (`seenBy` = all players, so the DM's Fog badges clear too); every door counts as seen. Explored memory doesn't grow. Back on: the scene re-derives and memory grows from current sight. | Amends FR-FOG-10, -34, -36, -37 |
| FR-MVAR-23 | **Tokens off.** Every token and token mirror on the scene is hidden from every player, **their own and party tokens included**. Their token-row moves therefore get `not_found` as for any token they can't see. Initiative rows: unchanged (§11). | DM 2026-12-05; amends FR-MAP-14, FR-MIR |
| FR-MVAR-24 | **Props off.** Every prop on the scene is hidden from every player. | Amends FR-SCN-19 |
| FR-MVAR-25 | **Structure off.** Every door is dropped from every player's structure row. Walls keep blocking player moves and sight (FR-SCN-10, -37), and the wall hint still shows. | Amends FR-SCN-14 |
| FR-MVAR-26 | **How it's enforced** ([ADR-0082](../architecture/adr/0082-player-switches.md)): server-written copies, like `seenBy`. `rederiveScene` reads the scene's switches and writes a server-only `playersOff` bool on each token, mirror and prop and `doorsOff` on the structure row and `playersOff` on the fog row; `vision` / `fog-explored` take the fog row's state. The visibility fns hide a record for every player while its copy is true, before the owner and placer exemptions. Never on the wire, DM included. Every write that creates or moves one of these records on the scene sets the copy from the scene (the derive it already calls). | ADR-0021 copies |
| FR-MVAR-27 | **Own `Hide` untouched.** A switch never writes `hidden`. Hiding or revealing a token while Tokens is off changes only what shows once it's back on. | |
| FR-MVAR-28 | **View as** shows the switches' effect (it runs the player visibility fns), Party included. | FR-FOG-43 |
| FR-MVAR-29 | **Players see** (DM top bar, DM client only): a compact button showing "Players see: all" or the count "Players see: 2 / 4", opening four Switches (Fog, Tokens, Props, Structure) for the **viewed** scene. A switch that's off also tints the button (`accent.primary`). Palette commands "Players: show / hide ‹category›". The Scenes window row shows a small eye-off icon on any scene with a switch off. | |

> **Build note (`build/player-switches`, 2026-12-05).** Where the build differs from or details the rows above, as built:
> - **FR-MVAR-22 Invisible** (integrator ruling): Fog off doesn't reveal an unowned, unplaced **Invisible** token; it still needs a Sees-invisible polygon. Invisible is a token state, not fog.
> - **FR-MVAR-22 copies:** the fog row's `playersOff` drives the server `vision` / `fog-explored` records (an `off` flag, stripped from every wire), so they delete live and return on re-derive.
> - **FR-MVAR-28 View as** (P and Party), from the DM scene record: Tokens off dims every token; Fog off = every point clear, no fog shape; Props off dims every prop and Structure off every door (×0.5, as a token P can't see; Konva attr `dimmed`). With Fog off an unowned Invisible token stays dimmed (the Invisible ruling above).
> - **FR-MVAR-29 placement** (integrator ruling): **no top-bar item** (the top bar has no room at 1280). The four Switches sit in a **"Players see"** section of the Map tool popover in the DM tool rail (below the variants), headed by the label ("Players see: all" / "Players see: 2 / 4"); while any switch is off the Map rail button carries a dot and its Tooltip adds "Players see: 2 / 4". Palette commands and the Scenes row icon as specified.
> - **§13 E2E:** the Goblin starts in fog, so the walkthrough (from the Map tool's Players see section) turns Fog off first (Goblin shows for both players), then Tokens off (Mira and the Goblin vanish), Tokens on (back), Fog on (Goblin gone).

### 6.3 Agent (MCP) tools

Per [agent-api](agent-api.md) (FR-AGENT-01–19 apply: lock discovery, one WS per call, errors, allow-list, annotations, `plan_check`). Amends agent-api §9.

| ID | Requirement | Notes |
|---|---|---|
| FR-MVAR-40 | **`scenes_list {q?, cursor?}`** (read, `readOnlyHint`): the active campaign's scenes from the DM snapshot, ≤ 50 summaries per FR-AGENT-12: `{id, name, active, mapLocked, mapAssetId, variants: [{id, name, assetId}], shownVariantId, players: {fog, tokens, props, structure}}`. Overviews excluded. | OQ-MVAR-08 |
| FR-MVAR-41 | **`scene_variants_put {sceneId, variants: [{id?, name, assetId}]}`** (write) → `map.putVariants`, whole replace as FR-MVAR-03. Images come from the existing `asset_upload` (`context: "map"`). Returns the scene summary. | |
| FR-MVAR-42 | **`scene_show_variant {sceneId, variantId? , name?}`** (write): exactly one of `variantId` / `name` (case-insensitive match in the scene's list, else `not_found` naming the variants) → `map.showVariant`. | |
| FR-MVAR-43 | **`scene_player_switches {sceneId, fog?, tokens?, props?, structure?}`** (write) → `map.setPlayerSwitches`. | |
| FR-MVAR-44 | The three intents join the MCP allow-list (FR-AGENT-14) and `plan_check` (zod body, scene exists in the active campaign, variant ids / names exist); the list-tools snapshot test lists the four tools. | |

## 7. UI/UX notes

Per [visual-direction](../design/visual-direction.md); shadcn parts only.

- **Map tool popover:** like the Token forms row: 40 px thumbnails, name Input, Show button, ×. Empty: "One map for now. Add a variant to switch, e.g. Day and Night."
- **Top bar:** *as built (integrator ruling 2026-12-05):* no `Map` select; quick switch = Map tool + palette (FR-MVAR-10). `Players see`: see FR-MVAR-29. Neither on the player client.
- **Map swap on screen:** a plain image swap, no animation; the camera doesn't move.
- **States:** disconnected → selects, switches and Add disabled, as other intents. A variant image that fails to load → the map's existing fallback.
- **DM view:** everything as today, plus the controls. **Player view:** only the result: a different map image, categories present or absent.
- Test IDs: `mvar-tool`, `mvar-list`, `mvar-item` / `mvar-name` / `mvar-show` / `mvar-remove` (+ `data-record-id` = variant id), `mvar-add`, `mvar-change-map`, `mvar-empty`, `mvar-section` (+ `data-record-id` = section id), `mvar-tool` `data-marked`, `mvar-switches`, `mvar-switch` (+ `data-value` = `fog` / `tokens` / `props` / `structure`, `data-state`), `mvar-scene-off-icon`.

## 8. Data model

Columns only; no rename, no drop (`upgrade:check`).

| Entity | Field | Type | Notes |
|---|---|---|---|
| Scene | mapVariants | **JSON leaf** `{id, name, assetId}[]` 0–8, column `map_variants` default `[]` | FR-MVAR-01 |
| Scene | shownVariantId | text \| null, column `shown_variant_id` | Soft id into `mapVariants` |
| Scene | playersFog / playersTokens / playersProps / playersStructure | bool default true, columns `players_fog` … | FR-MVAR-20 |
| Token, TokenMirror, Prop | playersOff | bool default false, column `players_off`, server only | Copy (FR-MVAR-26) |
| SceneStructure | doorsOff | bool default false, server only | Copy |
| SceneFog | playersOff | bool default false, server only | Copy; `vision` / `fog-explored` read it |

- **Relations:** variant asset → Asset (`assets.require`, no FK, like other JSON leaves).
- **Derived:** shown map = the shown variant's asset (stored on the scene as today).
- **Persisted runtime state:** the shown variant, the switches, the copies.

## 9. API & events

**REST:** none new.

**WS intents (client → server)**

| Intent | Who | Validation / ownership |
|---|---|---|
| `map.putVariants {sceneId, variants}` | DM | FR-MVAR-01, -03 |
| `map.showVariant {sceneId, variantId}` | DM | FR-MVAR-05 |
| `map.setPlayerSwitches {sceneId, fog?, tokens?, props?, structure?}` | DM | FR-MVAR-21 |

**WS events (server → client)**

| Event | Payload / changes | Visibility rule |
|---|---|---|
| `SceneUpdated` (existing) | `{sceneId}`; scene row (+ `mapChanged` rows) | Scene record rule; variants DM only (FR-MVAR-06) |
| `PlayerSwitchesSet` (new, logged) | `{sceneId}`; scene row + re-derived tokens, mirrors, props, structure, fog, vision, explored rows | Each row by its record type's rule: players get deletes / upserts as categories leave or return |

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Add / rename / remove / show variants | ✓ | ✗ | DM secret |
| Set player switches | ✓ | ✗ | DM secret |
| See the shown map | ✓ | ✓ active scene | scene scope gate |
| See the variants list or switches | ✓ | ✗ | DM-only fields |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** the snapshot is built by the same visibility fns, so it matches the switches.
- **DM disconnect:** controls disabled; players keep what they have.
- **Server crash mid-action:** the switches, the copies and the shown map are each written in their command's one transaction.
- **Concurrent edits:** last write wins; `showVariant` and `setPlayerSwitches` are idempotent.
- **Tokens off during combat:** Initiative rows are unchanged (party rows stay; monsters follow fog as today). Switching tokens off mid-fight is the DM's call.
- **Fog off + Tokens on:** every token the DM hasn't hidden shows to every player, wherever it stands. Expected.
- **Prep scene with switches off, then Show to players:** activation re-derives (existing), so players never see a flash of tokens.
- **Variant of a different size:** FR-MVAR-04 warns; showing it rewrites the map size and re-derives fog (existing `mapChanged`), tokens keep their cells. A 1 px rounding difference also re-derives (harmless; the grid stays aligned to the eye).
- **Very large originals** (up to 250 MP, #467): Add variant uploads through the normal picker, ~20 s processing near the limit; players only ever download the ≤ 8192 px display copy, so a switch costs them one display-sized image.
- **Variant image deleted elsewhere:** refused while listed (FR-MVAR-07).
- **Invalid / malicious input:** strict zod; a player sending any of the three intents → `forbidden`; another campaign's asset → `not_found`; a variant id of another scene → `invalid`.

## 12. Performance & bandwidth

- DM scene record: + ≈ 70 B per variant (≤ 8). Players: 0 B extra.
- `setPlayerSwitches` writes ≤ the scene's tokens + mirrors + props + 2 rows; players receive deletes (ids) or upserts for one category. Heavy scenario (CON-44 scene): measure a Tokens off → on round trip; budget one frame per player, ≤ 50 KB.
- A variant switch: one scene row; each client loads the new image once (immutable cache).

## 13. Test plan

| Level | What | Fixtures |
|---|---|---|
| Unit (shared) | zod: variant caps, names, ids; switch input ≥ 1 field | in-code |
| Integration (server) | `FR-MVAR-03` first save prepends the current map, ids kept, remove shown → `conflict`; `FR-MVAR-05` show sets the map, idempotent, allowed while locked, same size → no `mapChanged`; `FR-MVAR-06` player snapshot and live: no variants, no unshown asset ids; `FR-MVAR-07` delete refused; `FR-MVAR-08` duplicate; `FR-MVAR-22..25` each switch off / on: player-1 and player-2 deletes then upserts, owned token hidden from its owner, move → `not_found`, own `hidden` untouched (`FR-MVAR-27`), walls still block with Structure off, memory doesn't grow with Fog off and grows when back on, DM wire never carries `playersOff` / `doorsOff`; `FR-MVAR-28` View as P and Party; crash: `PP_TEST_CRASH=map.setPlayerSwitches:before-commit` → old state; `upgrade:check` clean | bundle `map-variants` |
| Integration (MCP) | `FR-MVAR-40..44` via the server test harness: `scenes_list` summaries (no overviews), `scene_variants_put` round trip, `scene_show_variant` by id and by name (unknown name → `not_found` listing names), `scene_player_switches`, `plan_check` on a plan with all three, allow-list and list-tools snapshot | bundle `map-variants` |
| Unit (client) | Map tool (add, rename, show, remove disabled on shown, size Toast, sections registry), palette Show map commands (≥ 2), Players see button (label, tint, switches) | jsdom |
| E2E | `e2e/map-variants.e2e.ts`, bundle `map-variants`: DM shows Night → both players' map image changes; DM switches Tokens off → Mira's and the Goblin's canvas nodes vanish for both players, on → back | bundle |

- **Fixtures:** `fixtures/assets/maps/harbour-day.svg`, `harbour-night.svg`, `harbour-roofs.svg` (same size, CC0, in-repo). Unit `units/map-variants/harbour.ts`: scene `harbour` with variants Day (shown), Night, Roofs off; `char-mira`'s token (owner `player-1`), a Goblin, a barrel prop, a wall with a door, partial fog. Bundle `map-variants` on `base` + `player-2`.
- **Browser walkthrough** (bundle `map-variants`): DM opens Map tool → three variants → shows Night → both players see the night image, tokens in the same cells. DM → Players see → all four off → players see only the night map, no fog, no tokens (Mira's player can't see Mira), no barrel, no door; DM sees everything, button reads "Players see: 0 / 4". DM → Roofs off, Fog + Tokens on → players see fog, Mira and (in sight) the Goblin; barrel and door still absent. Structure + Props on → both appear. DM hides the Goblin with Tokens off, switches Tokens on → Goblin stays hidden. View as player-2 matches player-2. Reload all → same.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [scenes-map](scenes-map.md) | scene columns, `setSceneMap` path, duplicate, tool rail, token visibility | Amended here |
| [fog-of-war](fog-of-war.md) | `rederiveScene` reads switches, fog / vision / explored hidden, memory gate | Amended here |
| [scene-tools](scene-tools.md) | prop and door visibility, copies on writes | Amended here |
| [token-mirrors](token-mirrors.md) | mirror copy | Amended here |
| [assets-pipeline](assets-pipeline.md) | in-use holders, backfill | Amended here |
| [agent-api](agent-api.md) | four tools, allow-list, `plan_check`, §9 table | Amended here |
| [play-shell](play-shell.md) | palette commands (append-only); no top-bar item (FR-MVAR-10 as built) | Exists |
| `docs/data-model/`, `docs/protocol/` | the columns, intents, event | Written at build (§9.9) |

## 15. Open questions

**Bold** = suggested pick (not decided).

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-MVAR-01 | May the DM switch variants on a **locked** scene? | **Decided (DM 2026-12-05, taken as proposed): A. Yes** (lock guards grid and map setup; day / night is play). Options were: A / B. No, unlock first | no (decided) | FR-MVAR-05 |
| OQ-MVAR-02 | Cap on variants per scene | **Decided (taken as proposed): A. 8.** Options were: A / B. 4 / C. 16 | no (decided) | FR-MVAR-01 |
| OQ-MVAR-03 | How switches are enforced | **Decided (DM 2026-12-05): A. Server-written copies via `rederiveScene`** (fits ADR-0021, DM badges stay honest). Options were: A / B. Scene cache read by the visibility fns + player resync on change | no (decided) | FR-MVAR-26 |
| OQ-MVAR-04 | Where the switches live | **Decided (taken as proposed): A. Top-bar "Players see" + palette.** Options were: A / B. Tool rail popover / C. Both | no (decided) | FR-MVAR-29 |
| OQ-MVAR-05 | Tokens off hides players' own tokens too? | **Decided (DM 2026-12-05): A. Yes, every token** ("everything will be off"). Options were: A / B. Own and party tokens stay | no (decided) | FR-MVAR-23 |
| OQ-MVAR-06 | Which switches | **Decided (DM 2026-12-05): Fog, Tokens, Props, Structure**; templates always on; walls keep blocking | no (decided) | §6.2 |
| OQ-MVAR-07 | Glossary: *map variant* (one of a scene's named map images), *shown variant*, *player switches* (a scene's four players-only on / off switches; distinct from campaign feature switches and the DM's Layers toggles) | **Decided: A. Added at merge** | no (decided) | glossary |
| OQ-MVAR-08 | Agent API: variants and switches from the MCP tools? | **Decided (DM 2026-12-05): B. In this build** (§6.3). Options were: A. Later / B | no (decided) | agent-api |

## 16. Out of scope

- Overhead (roof) props above fog; prop height levels (separate idea).
- Per-player or per-area switches.
- Animated cross-fade between variants.
