# Protocol: player colours

Part of the [protocol](README.md): the section index and how to add one are there.

## 91. Sprint 5: player colours core (K0)

From [campaign-management](../specs/campaign-management.md#9-api--events) FR-CAMP-23–26, -28, -29, [notifications](../specs/notifications.md#9-api--events) FR-NOTE-38 and [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-61 ([ADR-0055](../architecture/adr/0055-player-colour.md); DM gate #256). **Built by `fix/colours-core`**: server, zod, the client helper and theme tokens; the picker is K2, map / log / notification colouring K3 / K4. **No signal change** (0 B: the colour derives from the server-stamped `from`). Data side: [data model §71](../data-model/071-player-colours.md#71-sprint-5-player-colours-core-k0).

**Intent** (strict zod `SetColorInput`, `@shared/campaign-management/schemas`; command in `src/server/features/campaign-management/colors.ts`)

| Intent | Who | Validation | Result | Source |
|---|---|---|---|---|
| `camp.setColor {playerId: Id \| null, color}` *(new; the first CAMP WS intent)* | DM, player | player: `playerId` ≠ own (another player or `null`) → `forbidden`; DM: not a player of the connection's campaign → `not_found`; `color` not one of the 8 keys, or extra keys → `invalid`; same as the current colour → `ack`, no write, no event; taken by the DM colour or another player of the campaign → `conflict` "Taken by ‹name›" (the player's name or "DM"), checked in the transaction (racing picks: one `ack`, one `conflict`) | `{}` | FR-CAMP-25, -26 |

**Record types** (scope, visibility and snapshot as before: every connection of the campaign)

| Type | Change | Source |
|---|---|---|
| `campaign` | + `dmColor` (palette key) | FR-CAMP-24, -29 |
| `player` | + `color` (palette key, never null: the boot backfill runs before the server listens); still no `linkToken` | FR-CAMP-23, -29 |
| `notification` | + `byRole` (`dm` \| `player` \| null), `byPlayerId` (ID \| null): who caused it; null on older rows and system rows; never in a helper argument or intent (`note.testSend {byPlayerId}` → `invalid`) | FR-NOTE-38 |

- The wire zod reads `color` / `dmColor` as a non-empty string: a client meeting a key it doesn't know (newer server, edited DB) falls back to the role accent instead of failing the frame.

**Domain events** (`src/shared/events/campaign-management.ts`)

| Event | Changes | Player sees | Logged | Undoable |
|---|---|---|---|---|
| `PlayerColorSet {playerId: Id \| null, color}` *(new)* | one `player` upsert, or one `campaign` upsert when `playerId` is null (DM colour) | the upsert (every connection of the campaign) | yes | no |
| `PlayerAdded` | its `player` upsert carries the default `color` (payload unchanged) | as before | yes | no |
| `CampaignCreated` / `CampaignRenamed` | the `campaign` upsert carries `dmColor` | as before | yes | no |
| `NotificationCreated` | the `notification` upsert carries `byRole` / `byPlayerId` | per FR-NOTE-06 (unchanged) | yes | no |

**Helpers, hooks and seams**

- Start hook `campaign-management.color-backfill` (`backfillPlayerColors`): fills null `player.color` before the server listens; one transaction, no event, no log row.
- `notify` (`src/server/features/notifications/helpers.ts`) stamps the causer from `env.actor`; a **system** actor stamps null / null and closes with null closer fields (`resolveNotification`, dismiss). `gameLog.append` (`src/server/features/dice-roll-log/game-log.ts`) **throws** under a system actor (the command fails `internal`, nothing written).
- Client: `colorOf(store, {role, playerId?})`, `colorKeyOf`, `colorHex`, `useColorOf()` (`@ui/features/campaign-management/colors`); tokens `--player-<key>` in `src/client/common/styles.css`. Palette, `defaultColor` and the contrast / CIEDE2000 checks: `@shared/campaign-management/colors`.
- Tests: `@shared/campaign-management/colors.test.ts` (FR-CAMP-23 default colour, FR-CAMP-28 palette contrast ×3), server `campaign-management/colors.test.ts` (FR-CAMP-23 default ×2, backfill ×2, backfill rerun; FR-CAMP-24; FR-CAMP-25 permissions, crash; FR-CAMP-26), `stamp.test.ts` (FR-NOTE-38 ×3, FR-DICE-61 system actor), `colours-sync.test.ts` (FR-CAMP-29 ×2 over WS with reconnect, restart and leak scan; FR-NOTE-38 visibility), client `colors.test.tsx` (FR-CAMP-28 colorOf ×4), `db/colours-schema.test.ts` (push), `ws/snapshot-size.test.ts` (CON-44 colours).

## 98. Sprint 5: colour picker (K2)

*(Superseded by [§119](#119-sprint-6-colour-picker-and-dice-section-pf2), build/colour-picker-2: `ColorPopover.tsx`, the player header dot `camp-my-color` and `data-taken-by` retired.)*

From [campaign-management](../specs/campaign-management.md#7-uiux-notes) FR-CAMP-27 ([ADR-0055](../architecture/adr/0055-player-colour.md); DM gate #256). **Built by `build/colour-picker`**: client only; sends K0's `camp.setColor` ([§91](#91-sprint-5-player-colours-core-k0)). No new route, intent, event, record type, registry or snapshot byte. No data-model change.

| Piece | Contract |
|---|---|
| `ColorPopover` (`@ui/features/campaign-management/ColorPopover.tsx`) | Trigger: a round 12 / 16 px Button filled with `colorOf` of the target, Tooltip = its `tip`; `data-value` = the target's stored key. Popover: 8 round 24 px swatches, 4 × 2, palette order. `colorSwatches(holders, target)` (pure): the target's own key checked and never taken (also when a repeated default shares it); any other key held by the DM (target ≠ DM) or another player → taken, disabled, label "‹Key› — taken by ‹name›" ("DM" for the DM); free → "‹Key›". Label = `aria-label` and Tooltip |
| Send | A click closes the Popover and sends `camp.setColor {playerId: target, color}` (`target` null = the DM colour). Not optimistic: trigger and swatches read the `player` / `campaign` records, so a `reject` (Toast with the server's message, scenes-map's `toastReject`; `disconnected` / `offline` → the banner only) leaves the server's colour |
| Not live | Every swatch disabled; the trigger still opens the Popover; marks keep the last colours |
| Player (`@player/features/campaign-management/screens.tsx` `JoinedHeader`) | "Playing as ● **Player 1** in …": the dot before the name, target = `you.playerId`, Tooltip "Your colour" (no play-shell frame edit) |
| DM (`@dm/features/campaign-management/PlayersPanel.tsx`, `camp.players`) | "Your colour (DM)" + swatch (target null) as one 16 px line above the table, inside the scrolling body (body / footer gaps 4 / 6 px, so two players with two character lines each still fit 400×220 unscrolled at 1440×900, the P3 glitch-5 guard); each player row starts with that player's swatch (Tooltip "‹name›'s colour"). Window size unchanged (400×220) |
| Test IDs | `camp-my-color` (player dot, `data-value`), `camp-color-dm` (`data-value`), `camp-player-color` (+ `data-record-id` = player id, `data-value`), `camp-color-popover`, `camp-color-swatch` (+ `data-value` = key, `data-taken-by` = player id \| `dm` \| absent, `data-state` = `checked` \| `unchecked`) |
| Fixtures | Bundle `player-colours` and unit `pc-colours` (K0); `session-sim-9` already holds `pc-colours`; nothing new |
| Tests | `ColorPopover.test.tsx` (FR-CAMP-27 picker ×7: swatch model per target, 9th player, static render taken / checked / not live, send, reject keeps the server's colour), player `screens.test.tsx` (header dot); e2e `colour-picker.e2e.ts` (`player-colours`: CAMP §13 K1, K2, K10, K11) |
| CON-44 | 0 B (no record) |

## 106. Sprint 5: player colours on the map (K3)

From [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-68–70, -72, -73, [scene-tools](../specs/scene-tools.md#6-functional-requirements) FR-SCN-47 and [notifications](../specs/notifications.md#6-functional-requirements) FR-NOTE-40's cue ring ([ADR-0055](../architecture/adr/0055-player-colour.md); OQ-MAP-52 A, OQ-MAP-53 A, OQ-SCN-41 A, OQ-CAMP-25 A, OQ-CAMP-27 A, #256). **Built by `build/map-colours`** on K0's `colorOf` ([§91](#91-sprint-5-player-colours-core-k0)): client drawing only. No intent, event, record type, field, registry or signal field; every signal frame keeps its sprint 4 shape. Data side: [data model §84](../data-model/071-player-colours.md#84-sprint-5-player-colours-on-the-map-k3).

| Piece | Contract | Source |
|---|---|---|
| Person per mark | Ping / pull and laser: the frame's server-stamped `from` (the pointer store keeps `{role, playerId}` per ping and trail; own marks = the own person). Drag path + trail: the token's `ownerPlayerId` (null → the DM), whoever drags. Kept template: `placedByPlayerId` (null → the DM); ephemeral: the `scn.template` frame's `from`; own: the own. Cue ring: the notification's `actionPlayerId` | FR-MAP-68–70, FR-SCN-47, FR-NOTE-40 |
| Colour | `markColor(store, person)` = `colorOf` (`scenes-map/mark-colors.ts`), resolved on every draw from the store's `player` / `campaign` records: a `PlayerColorSet` / campaign upsert recolours live pings, trails, paths, templates and cues with no resend. Unknown player or key → the role accent. Hidden templates keep `visibility.hidden` (no casing). Ruler, drag target, box select stay `primary` | FR-MAP-72, -73; OQ-SCN-41, OQ-MAP-53 |
| Casing | Opaque `#000` under every coloured stroke, 2 screen px wider (`casingWidth`): laser, ping ring, path / trail line and step dots, template outline, cue ring. Konva `map-casing`, id = its mark's id | FR-MAP-72 |
| Name chip | Others' pings (under the pulse, its 2 s) and laser trails (up-right of the head, fading with it): 11 px name ("Player 1" / "DM") in the colour on a dark pill; none on own marks. Konva `map-pointer-chip`, id = the mark's id, attr `by` | FR-MAP-68, -69 |
| Template label | Pill: 8 px colour dot + "‹label› · N squares"; hovered (read from the stage pointer; the layer stays non-listening) or selected → "… · by ‹name›" | FR-SCN-47 |
| Konva attrs | `map-ping` (id = `<senderKey>:<n>`), `map-laser` (id = `senderKey`, own too): `color`, `by`; `map-drag-path`, `map-drag-trail`: `color`, `by`; `scn-template`: `color` (drawn hex; hidden → the hidden tone), `by`; `scn-template-label` id = template id, child `scn-template-label-dot`; cue group (`note-token-cue`): `color`. `by` = player id \| `dm` everywhere (own marks carry the own id) | MAP §7, SCN App. A |
| Contract | Token overlay `cue.color?` ([§26](026-combat-registries.md#26-combat-registries-and-seams) token overlays row) | FR-NOTE-40 |

- **Fixtures:** none new: bundle `player-colours` (K0) is the walkthrough's; `session-sim-9` already holds `pc-colours`.
- **Tests:** `scenes-map/map-colours.test.ts` (`FR-MAP-68 laser colour`, `FR-MAP-69 ping colour`, `FR-MAP-70 path colour`, `FR-MAP-72 casing`, `FR-MAP-73 recolour`), `scene-tools/template-colour.test.ts` (`FR-SCN-47 template colour` ×2), `notifications/token-cue.test.ts` (`FR-NOTE-40 names and cue`: the cue colour); server `scenes-map/map-colours.sync.test.ts` over real sockets (`FR-MAP-73 signal frames unchanged`: ping, pull, laser, drag, `scn.template` keep `{type, name, data, from}`, no `color`, before and after a recolour; leak scans clean); `e2e/map-colours.e2e.ts` (`player-colours`: CAMP §13 K2's template recolour, K3, K4, K5).
- **CON-44:** 0 B (no record, field or signal byte).

## 107. Sprint 5: player colours in the Game log, roll popup and notifications (K4)

From [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-60, -61 (OQ-DICE-39 A′, OQ-DICE-40 A) and [notifications](../specs/notifications.md#6-functional-requirements) FR-NOTE-39–41 (OQ-NOTE-22–24 A, OQ-CAMP-27 A; DM gate #256). **Built by `build/log-note-colours`**: client only; reads K0's `rollerRole` / `rollerPlayerId` and `byRole` / `byPlayerId` / `closedBy*` stamps ([§91](#91-sprint-5-player-colours-core-k0)) through `colorKeyOf`. No intent, event, record type, signal or wire field. Data side: [data model §85](../data-model/071-player-colours.md#85-sprint-5-player-colours-in-the-game-log-roll-popup-and-notifications-k4).

| Piece | Contract |
|---|---|
| Rule (`@ui/features/dice-roll-log/name-color.tsx`) | `rollerColorKey(keyOf, entry)`: `kind === "roll"` → `colorKeyOf({role: rollerRole, playerId: rollerPlayerId})`, else null. Reads only `kind` and the stamp, never the payload. null = the default text colour: other kinds (`cbt.attack`, `cbt.hp`, `cbt.side`: DM-applied, stamped `dm`), a roller without a `player` record, an unknown key (no role accent in text). `useColorKeyOf()` re-renders on a `player` / `campaign` change only (recolour ≤ 1 s, OQ-CAMP-21) |
| Game log (`GameLog.tsx`) | `dice-log-entry` + `data-roller` (player id \| `dm`, every entry) and `data-color` (the key; absent = neutral). The `actor` segment (`dice-log-entry-actor`, bold) gets `color: colorHex(key)`; targets, totals, chips, badges unchanged. Hidden lines (DM) keep the muted + eye-off styling, the name still coloured |
| Roll popup (`RollPopup.tsx`, one line) | The row's name is `<RollerName entryId name>`: the entry from the store, the same rule; `dicex-popup-actor` + `data-color` |
| Toast + history row (`ToastRuntime.tsx`, `HistoryWindow.tsx`, `parts.tsx`) | `useNoteStripe(n)`: key = `colorKeyOf(causerOf(n))` (`byRole` null → none; unknown player → none). `note-toast` / `note-history-row` + `data-by` (player id \| `dm` \| absent) and `data-color` (absent = no stripe); `<NoteStripe>` = `note-stripe`, a 3 px absolute left stripe inside the border (box `relative`; a pending row's `border-primary` kept). Toast otherwise unchanged (OQ-NOTE-24 A) |
| "Resolved by ‹name›" | `closerOf(n)` (resolved with `closedByRole` set; "Closed" rows null). The badge reads "Resolved by ‹name›" as before; the name span `note-history-closed-by` + `data-color` in the closer's colour. The badge is `outline` (the window surface `#171717`, every key ≥ 4.5 : 1, CAMP §7) instead of `secondary` (`#262626`: vermillion 3.91, bronze 3.82 : 1). "Closed" unchanged (`secondary`) |
| Not here | The DM's action-cue ring colour (FR-NOTE-40 second half): K3 (`cue.color?`) |
| Fixtures | Units `log-colours` (dice-roll-log: Mira's Athletics by `player-1`, a roll by `player-2`, the DM's DEX save for Mira) and `note-colours` (notifications, test mode: `player-1`'s pending card, the DM's info to Player 2, a row resolved by Player 1); bundle `log-note-colours` = `player-colours` + both; `session-sim-9` + `log-colours` |
| Tests | `name-color.test.tsx` (`FR-DICE-60 log name colour` ×3 over real entry shapes incl. the DM's `cbt.attack` apply → neutral, hidden line, popup name; `FR-DICE-61 kinds and fallback` ×2), `note-colors.test.tsx` (`FR-NOTE-39 accent stripe` ×2, `FR-NOTE-40 names`, `FR-NOTE-41 old rows`), `log-note-colours.fixtures.test.ts`; e2e `log-note-colours.e2e.ts` (CAMP §13 K6, K7) |
| CON-44 | 0 B: no record, field or frame |

## 110. Sprint 6: free player colour core (PF0)

From [campaign-management](../specs/campaign-management.md#9-api--events) FR-CAMP-30–34, -36, -37 ([ADR-0057](../architecture/adr/0057-free-player-colour.md); DM gate #288). **Built by `fix/colour-free-core`**: the colour on every field and frame is a lowercase `#rrggbb`. No new route, intent, event, record type, signal or registry; the picker is PF2. Data side: [data model §87](../data-model/071-player-colours.md#87-sprint-6-free-player-colour-core-pf0).

**Intent** (strict zod `SetColorInput`; command `src/server/features/campaign-management/colors.ts`)

| Intent | Who | Validation (in the command's transaction, in order) | Result | Source |
|---|---|---|---|---|
| `camp.setColor {playerId: Id \| null, color}` *(changed)* | DM, player | zod: `color` = `^#[0-9a-fA-F]{6}$`, stored lowercase (palette names and `#rgb` → `invalid` "Invalid input"); permissions and `not_found` as [§91](#91-sprint-5-player-colours-core-k0); `colorProblem` → `invalid` "Too dark to see" \| "Too grey" \| "Too close to the danger red"; same as the current colour → `ack`, no write, no event; distance < 9 from the DM colour (player targets only) or another player's → `conflict` "Taken by ‹name›" (distance 0) \| "Too close to ‹name›'s colour" (+ " for colour-blind players" when normal vision alone is ≥ 9); the closest holder is named | `{}` | FR-CAMP-31–33 |

**Record types** (unchanged visibility: every connection of the campaign)

| Type | Change | Source |
|---|---|---|
| `campaign` | `dmColor` = `#rrggbb` | FR-CAMP-30, -37 |
| `player` | `color` = `#rrggbb` (never null, never a key: the boot migration runs before the server listens) | FR-CAMP-30, -34, -37 |

- The wire zod still reads `color` / `dmColor` as a non-empty string: an older peer's key maps to its palette hex, anything else to the role accent (FR-CAMP-36).

**Domain events**

| Event | Changes | Player sees | Logged | Undoable |
|---|---|---|---|---|
| `PlayerColorSet {playerId: Id \| null, color}` *(changed)* | as §91; `color` = lowercase `#rrggbb` (old log rows: a palette key; the payload schema reads both) | the upsert (every connection of the campaign) | yes | no |

**Helpers and seams**

- `@shared/campaign-management/colors.ts`: `colorProblem`, `colorDistance`, `colorClash`, `defaultColor`, `normalizeColor`, `paletteKeyOf`, `colorName`, `HexColorInput`, `PaletteKey` (`PlayerColor` kept as a deprecated alias of `PaletteKey` for old tests).
- Client `colorOf(store, person)` keeps its signature and returns a CSS colour string (seams S8); `colorHex(color)` takes a hex or a key; `colorKeyOf` gives the `data-color` value (palette name for a palette colour, else the hex). `GameLog.tsx`, `name-color.tsx`, notifications `parts.tsx`: type-only `PlayerColor` → `string`.
- Start hook `campaign-management.color-backfill` now runs `migratePlayerColors` (two passes, one transaction).
- ~~Until PF2: the sprint-5 `ColorPopover` sends the palette hex and marks a swatch taken by FR-CAMP-32's distance; its `data-value` stays the palette name (the hex for a free colour).~~ *(built, build/colour-picker-2: `ColorPopover` replaced by the `ColorPicker`, [§119](#119-sprint-6-colour-picker-and-dice-section-pf2); `PlayerColor` alias removed)*
- **CON-44:** −21 to +14 B per snapshot frame (data model §87); event frames ± 3 B; signals 0 B.

## 119. Sprint 6: colour picker and Dice section (PF2)

From [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-35 (OQ-CAMP-28 A, -29 B + (a), -31 A; BL-36) and [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-57, -58 (OQ-DICEX-48 A). **Built by `build/colour-picker-2`**: client only; sends PF0's `camp.setColor` ([§110](#110-sprint-6-free-player-colour-core-pf0)) and the existing dice settings / `dicex.setLook`. No new route, intent, event, record type, signal, browser key or snapshot byte. Supersedes [§98](#98-sprint-5-colour-picker-k2). Data side: [data model §92](../data-model/071-player-colours.md#92-sprint-6-colour-picker-and-dice-section-pf2).

| Piece | Contract | Source |
|---|---|---|
| Model (`@ui/features/campaign-management/color-picker.ts`, pure) | `hsvToHex` / `hexToHsv` (h whole degrees, S / V whole %); `parseHexInput(text, short)` (`#rrggbb`, `#rgb` when `short`, `#` optional, any case → lowercase); `judge(hex, others)` = FR-CAMP-31 then FR-CAMP-32 (`reason` `too-dark` \| `too-grey` \| `too-red` \| `taken` \| `too-close`, the shared messages); `pickerRules(others)` memoises per hex, `key` = the others' colours sorted | FR-CAMP-35 |
| Clamp (`clamp(target, rules, cache)`, `searchSv`) | Every target (pointer, arrow key, hue change with the marker where it is) judged by the exact rules; allowed → taken. Else nearest first: column (same S, V ± d; ties higher V), row (same V, S ± d; ties higher S), rings (Manhattan d; higher V, then higher S). None at this hue → the target with `none` (reason `no-colour` "No allowed colour at this hue", Apply disabled), cached per hue and `rules.key`, so the next target there costs no check. Measured (Bun): worst case 10,201 checks ≈ 40 ms (7 other colours) | FR-CAMP-35 |
| Mask (`maskPath(h, rules)`) | Drawing only: one SVG path in a 32 × 32 viewBox, a rect per run of blocked cells (judged at each cell centre), filled with the `background` token at 70 %. ≈ 12 ms per hue change (Bun, 7 others) | FR-CAMP-35 |
| `ColorPicker` (`ColorPicker.tsx`, `target` = player id \| null = DM) | Palette row (8, palette order, one row; a palette colour breaking FR-CAMP-32 for this person is `aria-disabled` at 40 %, still hoverable / focusable: its reason goes to the status line, **no Tooltip**; the target's own stored colour is never blocked); S × V square (288 × 128, pointer capture, `role="slider"`, arrows 1 % / Shift 10 %, Home / End = S 0 / 100, PageUp / PageDown = V 100 / 0); hue Slider (0–359, the existing Slider over a hue gradient); hex Input (live on a full `#rrggbb`, `#rgb` on Enter / blur; Enter sets the draft, never sends); preview (the name chip in the draft colour on a `#000` 85 % pill, on a light and a dark tile); status line (hovered / focused swatch → its block or its name; else the draft's problem; else, while a drag is held off a refused target, that target's reason; `accent.danger` for a block, muted for a name); others ("● DM · ● Player 2" in their colours); Apply = one `camp.setColor {playerId: target, color: draft}`, disabled while unchanged, refused, not `live` or in flight. A reject → Toast (`toastReject`) and the draft resets to the stored colour; the draft follows the store once they match | FR-CAMP-35 |
| Places | Preferences `camp.color` "Your colour" (order 10, both clients; the player's own colour, the DM's DM colour). DM Players panel: "Your colour (DM)" and each row's 16-px swatch (`data-value` = hex) open a Popover "Colour for ‹name›" with the picker. The player header's dot retired (the identity chip shows the colour) | FR-CAMP-35 |
| Dice section (`@ui/features/dice-extras/DiceSection.tsx`) | `dicex.dice` "Dice" (order 30, both clients): the gears' `SettingsPanel` (lazy: the chunk the roll popup's gear already loads); "Dice look…" switches the section to the look pane in place (`dicex-prefs` `data-pane` = `settings` \| `look`). Same `useDiceSettings` store (`pp.dicex.v2.<campaignId>.<dm \| playerId>`) and `dice-look` record as the tray / popup gears, which stay (OQ-DICEX-48 A); `TrayWindow.tsx` unchanged | FR-DICEX-57, -58 |
| Test IDs | `camp-color-picker` (`data-target` = player id \| `dm`), `camp-color-swatch` (`data-value` = hex, `data-name`, `data-blocked-by` = player id \| `dm` \| absent, `data-state`), `camp-color-sv` (`data-hue`), `camp-color-sv-marker`, `camp-color-hue`, `camp-color-hex`, `camp-color-preview` (`data-color`), `camp-color-status` (`data-reason`), `camp-color-others`, `camp-color-apply`; kept `camp-color-dm`, `camp-player-color` (`data-value` = hex), `camp-color-popover`; retired `camp-my-color`. Dice: `dicex-prefs` (+ the panel's existing `dicex-settings-*`, `dicex-look-*`) | CAMP §7, DICEX §7 |
| Bundle | The picker's own code (`ColorPicker.tsx`, `color-picker.ts`, `ColorSection.tsx`), measured as the OQ-CAMP-31 spike (`bun build --minify`, everything else external, `gzip -9`): **4.8 KB gz** (spike 3.6 KB; this build adds the Players panel Popover and the section); `bundle-size.test.ts` gate 5 KB. The Dice section adds no eager settings code | OQ-CAMP-31 |
| Tests | `color-picker.test.ts` (`FR-CAMP-35 picker` model ×3; `FR-CAMP-35 clamp` (a) hue change → column, (b) row / rings and none + cache, (c) mask vs rules), `ColorPicker.test.tsx` (`FR-CAMP-35 picker` ×7: palette row, static render in the section and the Players panel trigger, reason line / Apply, not live, keyboard, send / reject; `FR-CAMP-35 clamp` held-drag reason), `bundle-size.test.ts`, player `screens.test.tsx` (`camp-my-color` gone), `{dm,player}/features/campaign-management/pref-sections.test.ts`, `dice-section.test.tsx` (`FR-DICEX-57 dice section` ×2, `FR-DICEX-58 one store`); e2e `colour-picker-2.e2e.ts` (`prefs-s6-e2e`: SHELL §13 P3–P6, P9, P10, P14); `colour-picker`, `map-colours`, `log-note-colours` and `prefs-window` moved to the Preferences picker / the new section lists | |
| CON-44 | 0 B: no record, field or frame | — |
