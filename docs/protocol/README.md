# Protocol

Consolidated REST (Hono RPC) + WebSocket catalogue. **Living doc**: the integrator extends it after each build phase's specs reach `complete`, alongside the [data model](../data-model/README.md) ([process](../process.md#stages)). Shared file: changes only via the orchestrator, in the same merge as the matching `src/shared/protocol/` code ([AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files)).

| Phase | Specs consolidated | Status |
|---|---|---|
| Foundation | [live-sync](../specs/live-sync.md), [campaign-management](../specs/campaign-management.md), [fixtures-adapters](../specs/fixtures-adapters.md) | done (2026-10-12); CON-01–17 resolved ([decisions-log](../decisions-log.md) #118) and built in the skeleton |
| Scenes / Combat / Reward | see [roadmap](../roadmap.md#build-order-mvp) | > Later phase |

Spec shorthand: SYNC = live-sync, CAMP = campaign-management, FIX = fixtures-adapters. Code: zod schemas in `src/shared/protocol/` (`frames.ts`, `codes.ts`, `store.ts`).

## Find a section

- A citation like "protocol §217" is a number in the table below. Open only that file.
- Files group sections by feature and are named after their first section. Looking for a name: `grep -rn "cbt.clearDamage" docs/protocol`.

## Add a section

- Number: the one the sprint plan reserved for you, else the next free one. A number never changes and is never reused.
- The feature has a file → append the section there. New feature, or a file near 40 KB → a new file `<number, three digits>-<slug>.md` with the same two-line head as the others.
- Add its row to the table. Same merge as the matching `src/shared/protocol/` change.
- `scripts/lib/doc-links.test.ts` fails on a missing row, a number used twice, or a broken link.

## Sections

| § | Section | File |
|---|---|---|
| 1 | Flow | [001-flow-auth-websocket](001-flow-auth-websocket.md) |
| 2 | Auth | [001-flow-auth-websocket](001-flow-auth-websocket.md) |
| 3 | WebSocket | [001-flow-auth-websocket](001-flow-auth-websocket.md) |
| 4 | Scopes | [001-flow-auth-websocket](001-flow-auth-websocket.md) |
| 5 | Record-type registry | [005-records-intents-events](005-records-intents-events.md) |
| 6 | Intents and commands | [005-records-intents-events](005-records-intents-events.md) |
| 7 | Signals | [005-records-intents-events](005-records-intents-events.md) |
| 8 | Domain events | [005-records-intents-events](005-records-intents-events.md) |
| 9 | How a feature plugs in | [005-records-intents-events](005-records-intents-events.md) |
| 10 | Versioning | [005-records-intents-events](005-records-intents-events.md) |
| 11 | Conflicts log | [011-conflicts-log](011-conflicts-log.md) |
| 12 | Scenes: record types | [012-scenes](012-scenes.md) |
| 13 | Scenes: intents, REST and internal APIs | [012-scenes](012-scenes.md) |
| 14 | Scenes: asset route | [012-scenes](012-scenes.md) |
| 15 | Scenes: signals | [012-scenes](012-scenes.md) |
| 16 | Scenes: domain events | [012-scenes](012-scenes.md) |
| 17 | Scenes: definition-changed hooks | [012-scenes](012-scenes.md) |
| 18 | Scenes: client registries | [018-scenes-client](018-scenes-client.md) |
| 19 | Scenes: build notes | [018-scenes-client](018-scenes-client.md) |
| 20 | Combat: record types | [020-combat](020-combat.md) |
| 21 | Combat: intents, REST and internal APIs | [020-combat](020-combat.md) |
| 22 | Combat: domain events | [020-combat](020-combat.md) |
| 23 | Combat: notification kinds | [023-combat-notifications-windows](023-combat-notifications-windows.md) |
| 24 | Combat: windows | [023-combat-notifications-windows](023-combat-notifications-windows.md) |
| 25 | Combat: token-changed hooks | [023-combat-notifications-windows](023-combat-notifications-windows.md) |
| 26 | Combat: registries and seams | [026-combat-registries](026-combat-registries.md) |
| 27 | Combat: build notes | [023-combat-notifications-windows](023-combat-notifications-windows.md) |
| 28 | Feedback pass (to build) | [028-feedback-and-playtest](028-feedback-and-playtest.md) |
| 29 | Reward: party loot | [029-loot-gold-inventory](029-loot-gold-inventory.md) |
| 30 | Playtest pass (to build) | [028-feedback-and-playtest](028-feedback-and-playtest.md) |
| 31 | Sprint 1: character-sheet-full | [031-character-sheet](031-character-sheet.md) |
| 32 | Sprint 1: combat-extras | [032-combat-extras](032-combat-extras.md) |
| 33 | Sprint 2 phase 1: combat (P2a) | [032-combat-extras](032-combat-extras.md) |
| 34 | Sprint 2 phase 1: effect modifiers (tier 1) | [034-effect-modifiers](034-effect-modifiers.md) |
| 35 | Sprint 2 phase 2: fog of war | [035-fog-and-walls](035-fog-and-walls.md) |
| 36 | Sprint 2 phase 2: scene tools | [036-scene-tools](036-scene-tools.md) |
| 37 | Sprint 3: vision core (V0) | [037-vision](037-vision.md) |
| 38 | Sprint 3: lazy record types | [005-records-intents-events](005-records-intents-events.md) |
| 39 | Sprint 3: sheet senses (V5) | [031-character-sheet](031-character-sheet.md) |
| 40 | Sprint 3: rule triggers core (R0) | [040-rule-triggers](040-rule-triggers.md) |
| 41 | Sprint 3: effect modifiers tier 2 (R1) | [034-effect-modifiers](034-effect-modifiers.md) |
| 42 | Sprint 3: freeform fog + darkness (V1) | [035-fog-and-walls](035-fog-and-walls.md) |
| 43 | Sprint 3: rule-trigger engine (R4) | [040-rule-triggers](040-rule-triggers.md) |
| 44 | Sprint 3: party board core (P core) | [044-party-board](044-party-board.md) |
| 45 | Sprint 3: freeform walls + wall hint (V4) | [035-fog-and-walls](035-fog-and-walls.md) |
| 46 | Sprint 3: effect modifiers tier 3 (R3) | [034-effect-modifiers](034-effect-modifiers.md) |
| 47 | Sprint 3: compendium core (C1) | [047-compendium](047-compendium.md) |
| 48 | Sprint 3: trigger presets + fixtures (R5) | [040-rule-triggers](040-rule-triggers.md) |
| 49 | Sprint 3: dynamic vision server + Invisible (V2) | [037-vision](037-vision.md) |
| 50 | Sprint 3: party board handouts (P2) | [044-party-board](044-party-board.md) |
| 51 | Sprint 3: rule-trigger sheet UI (R6) | [040-rule-triggers](040-rule-triggers.md) |
| 52 | Sprint 3: dice looks (D2) | [052-dice](052-dice.md) |
| 53 | Sprint 3: effect modifiers tier 2 client (R2) | [034-effect-modifiers](034-effect-modifiers.md) |
| 54 | Sprint 3: vision client (V3) | [037-vision](037-vision.md) |
| 55 | Sprint 3: party board gold (P3) | [029-loot-gold-inventory](029-loot-gold-inventory.md) |
| 56 | Sprint 3: party inventory (P4) | [029-loot-gold-inventory](029-loot-gold-inventory.md) |
| 57 | Sprint 3: rule-trigger combat parts (R7) | [040-rule-triggers](040-rule-triggers.md) |
| 58 | Sprint 3: compendium read (C2) | [047-compendium](047-compendium.md) |
| 59 | Sprint 3: compendium window (C3) | [047-compendium](047-compendium.md) |
| 60 | Sprint 3: compendium homebrew (C4) | [047-compendium](047-compendium.md) |
| 61 | Sprint 4: area / coverage helper (M0) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 62 | Sprint 4: die shapes and log dice (D5) | [052-dice](052-dice.md) |
| 63 | Sprint 4: vision core (V6) | [037-vision](037-vision.md) |
| 64 | Sprint 4: compendium search (C-search) | [047-compendium](047-compendium.md) |
| 65 | Sprint 4: full-screen dice layer (D6) | [052-dice](052-dice.md) |
| 66 | Sprint 4: rules core (S4-0) | [066-combat-damage](066-combat-damage.md) |
| 67 | Sprint 4: window placement (M4) | [067-window-placement](067-window-placement.md) |
| 68 | Sprint 4: map-tools core (Mc) | [036-scene-tools](036-scene-tools.md) |
| 69 | Sprint 4: weapon damage parts in combat (S4-1b) | [066-combat-damage](066-combat-damage.md) |
| 70 | Sprint 4: middle pan, plain map, Konva layers, Fit (V7) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 71 | Sprint 4: magic weapon rows on the sheet (S4-1a) | [031-character-sheet](031-character-sheet.md) |
| 72 | Sprint 4: trigger state (S4-3) | [040-rule-triggers](040-rule-triggers.md) |
| 73 | Sprint 4: freeform AoE tool (M1) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 74 | Sprint 4: sight while dragging (V8) | [037-vision](037-vision.md) |
| 75 | Sprint 4: roll popup (D7) | [052-dice](052-dice.md) |
| 76 | Sprint 4: token creature type (C-art core) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 77 | Sprint 4: fog brush and Ctrl+Z / redo (V9) | [035-fog-and-walls](035-fog-and-walls.md) |
| 78 | Sprint 4: drag path and combat trail (M2) | [036-scene-tools](036-scene-tools.md) |
| 79 | Sprint 4: label collisions, icon chips, best-rectangle Fit (M5) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 80 | Sprint 4: party vision client, View as Party, Blinded (V10) | [037-vision](037-vision.md) |
| 81 | Sprint 4: token art (C-art) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 82 | Sprint 5: party core (P0) | [044-party-board](044-party-board.md) |
| 83 | Sprint 5: combat core (R0) | [066-combat-damage](066-combat-damage.md) |
| 84 | Sprint 5: kept-template right-click menu (K1) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 85 | Sprint 5: image attach control (P1) | [085-images-and-assets](085-images-and-assets.md) |
| 86 | Sprint 5: compendium entry images (C5 core) | [085-images-and-assets](085-images-and-assets.md) |
| 87 | Sprint 5: handout present client (P2) | [044-party-board](044-party-board.md) |
| 88 | Sprint 5: late damage (R1) | [066-combat-damage](066-combat-damage.md) |
| 89 | Sprint 5: window layout (W1) | [067-window-placement](067-window-placement.md) |
| 90 | Sprint 5: dice landing (D8) | [052-dice](052-dice.md) |
| 91 | Sprint 5: player colours core (K0) | [091-player-colours](091-player-colours.md) |
| 92 | Sprint 5: Add to party from the compendium (P4) | [044-party-board](044-party-board.md) |
| 93 | Sprint 5: Loot tab (P3) | [029-loot-gold-inventory](029-loot-gold-inventory.md) |
| 94 | Sprint 5: compendium entry images client (C5 UI) | [085-images-and-assets](085-images-and-assets.md) |
| 95 | Sprint 5: Initiative trigger chips, Effect… source, one Invisible (W4) | [095-initiative](095-initiative.md) |
| 96 | Sprint 5: combat log wording (R2) | [066-combat-damage](066-combat-damage.md) |
| 97 | Sprint 5: Fit keeps every token visible (W2) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 98 | Sprint 5: colour picker (K2) | [091-player-colours](091-player-colours.md) |
| 99 | Sprint 5: compressed + cached built client (D12) | [099-client-delivery-and-errors](099-client-delivery-and-errors.md) |
| 100 | Sprint 5: popup line (D11) | [052-dice](052-dice.md) |
| 101 | Sprint 5: ally side client (R4) | [095-initiative](095-initiative.md) |
| 102 | Sprint 5: tray preview (D10) | [052-dice](052-dice.md) |
| 103 | Sprint 5: combat trails drawn from the token (R3) | [036-scene-tools](036-scene-tools.md) |
| 104 | Sprint 5: tool bars at home, windows pushed right (W3) | [067-window-placement](067-window-placement.md) |
| 105 | Sprint 5: roll-button hints and slot labels (D9) | [052-dice](052-dice.md) |
| 106 | Sprint 5: player colours on the map (K3) | [091-player-colours](091-player-colours.md) |
| 107 | Sprint 5: player colours in the Game log, roll popup and notifications (K4) | [091-player-colours](091-player-colours.md) |
| 108 | Sprint 6: image tags core (IM-1) | [085-images-and-assets](085-images-and-assets.md) |
| 109 | Sprint 6: window reopen, footprints, token-free spots (WF1) | [067-window-placement](067-window-placement.md) |
| 110 | Sprint 6: free player colour core (PF0) | [091-player-colours](091-player-colours.md) |
| 111 | Sprint 6: Initiative rows — whole names, whole trigger chips, nothing below "↓ N more" (WF4) | [095-initiative](095-initiative.md) |
| 112 | Sprint 6: companions core (CP0) | [112-companions](112-companions.md) |
| 113 | Sprint 6: image picker search + tags (IM-2 + IM-3) | [085-images-and-assets](085-images-and-assets.md) |
| 114 | Sprint 6: the DM toast stack stays home (WF2) | [114-toasts](114-toasts.md) |
| 115 | Sprint 6: tray keeps Roll visible (WF5) | [052-dice](052-dice.md) |
| 116 | Sprint 6: template "by ‹name›" on hover (WF6) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 117 | Sprint 6: companion turns client (CP2) | [112-companions](112-companions.md) |
| 118 | Sprint 6: Fit without the empty box, pcs keeps the top row, players' reveal refit (WF3) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 119 | Sprint 6: colour picker and Dice section (PF2) | [091-player-colours](091-player-colours.md) |
| 120 | Sprint 6: companion card (CP4) | [112-companions](112-companions.md) |
| 121 | Sprint 6: pets — New pet, pet HP, Companions tab (CP1) | [112-companions](112-companions.md) |
| 122 | Sprint 6: layout test cells at the new Fit, the oracle ranks the PC cut (WF follow-up) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 123 | Sprint 6: companion marker and double-click to the card (CP5) | [112-companions](112-companions.md) |
| 124 | Sprint 6: summons (CP3) | [112-companions](112-companions.md) |
| 125 | Sprint 7: gems core and campaign feature switches (GM0) | [125-gems](125-gems.md) |
| 126 | Sprint 7: combat follow-ups (FU-combat) | [032-combat-extras](032-combat-extras.md) |
| 127 | Sprint 7: small copy (FU4) | [028-feedback-and-playtest](028-feedback-and-playtest.md) |
| 128 | Sprint 7: gems sheet block, counts and Campaign options (GM3) | [125-gems](125-gems.md) |
| 129 | Sprint 7: window frame — auto-minimise instead of covering PCs, useful sizes, pushed windows return, Space + focus Tooltips (FU1) | [067-window-placement](067-window-placement.md) |
| 130 | Sprint 7: Inspiration reroll (GM1) | [125-gems](125-gems.md) |
| 131 | Sprint 7: map follow-ups (FU3) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 132 | Sprint 7: stats core — `stats.query`, Show awards, From on heals, overkill line callout (ST-core) | [132-stats](132-stats.md) |
| 133 | Sprint 7: Stats window — Fight leaderboard, Session awards, live refresh, overkill toast, Show awards (ST2) | [132-stats](132-stats.md) |
| 134 | Sprint 7: Combat gem (GM2) | [125-gems](125-gems.md) |
| 135 | Sprint 8: table-tools core — macros, roll requests, audio assets, pause and sound fields (TT0) | [135-table-tools](135-table-tools.md) |
| 136 | Sprint 8: combat polish core — `cbtx.moveCombatant`, tie order (CB0) | [095-initiative](095-initiative.md) |
| 137 | Sprint 8: alert sounds — audio upload + probe, sound picks, shell playback (TT3) | [135-table-tools](135-table-tools.md) |
| 138 | Sprint 8: drag to reorder initiative — DM client (CB1) | [095-initiative](095-initiative.md) |
| 139 | Sprint 8: one window placer (WF1) | [067-window-placement](067-window-placement.md) |
| 140 | Sprint 8: stats tier B core — `fell` lines, fight summary, Highlights, luck, trophies, session partials (SB0) | [132-stats](132-stats.md) |
| 141 | Sprint 8: one toast policy, Stats and companion card useful sizes (WF4) | [114-toasts](114-toasts.md) |
| 142 | Sprint 8: tool-bar pushes through the ladder, more push triggers, rail inset (WF2) | [067-window-placement](067-window-placement.md) |
| 143 | Sprint 8: map refits after the placer (WF3) | [070-map-fit-and-labels](070-map-fit-and-labels.md) |
| 144 | Sprint 8: saved macros and DM roll requests — intents, prompt views, Requests window (TT1+TT2) | [135-table-tools](135-table-tools.md) |
| 145 | Sprint 8: Party status — other PCs' HP, temp HP, AC; `party.summary` window (CB3) | [044-party-board](044-party-board.md) |
| 146 | Sprint 8: stats tier-B UI — kill feed, Highlights, End summary open, Luck tab, Trophies tab (SB1 + SB2) | [132-stats](132-stats.md) |
| 147 | Sprint 8: current-turn token highlight — turn ring (CB2) | [095-initiative](095-initiative.md) |
| 148 | Sprint 8: pause screen — `camp.pause` / `camp.resume`, the card, the DM control (TT4) | [135-table-tools](135-table-tools.md) |
| 149 | Sprint 9: reminders + strongholds core — records, intents, Stores holder (RS0) | [149-reminders-and-strongholds](149-reminders-and-strongholds.md) |
| 150 | Sprint 9: dice + gems lines (FX2) | [125-gems](125-gems.md) |
| 151 | Sprint 9: window memory, frame and canvas follow-ups (PM1) | [151-window-frame](151-window-frame.md) |
| 152 | Sprint 9: command palette and keyboard shortcuts (SP1) | [152-command-palette-and-rules](152-command-palette-and-rules.md) |
| 153 | Sprint 9: Party Manager — Party status tab, companions under owners, tab registry (PM2) | [044-party-board](044-party-board.md) |
| 154 | Sprint 9: toast stack, kill feed, stats retry, load clock (FX1) | [114-toasts](114-toasts.md) |
| 155 | Sprint 9: Reminders tab and sheet tab (RS1) | [149-reminders-and-strongholds](149-reminders-and-strongholds.md) |
| 156 | Sprint 9: Strongholds tab and Stronghold window (RS2) | [149-reminders-and-strongholds](149-reminders-and-strongholds.md) |
| 157 | Sprint 9: Stronghold Stores tab, Move form Stores options, Inventory filter (RS3) | [149-reminders-and-strongholds](149-reminders-and-strongholds.md) |
| 158 | Sprint 9: rules quick reference (SP2) | [152-command-palette-and-rules](152-command-palette-and-rules.md) |
| 159 | Sprint 9: session recap — `recap.query`, `recap.share`, `session-recap` kind (SP3) | [159-sessions-and-recap](159-sessions-and-recap.md) |
| 160 | Sprint 10: window frame and Party Manager hardening (H2) | [151-window-frame](151-window-frame.md) |
| 161 | Sprint 10: the DM toast stack keeps off window content and modal dialogs (H3) | [114-toasts](114-toasts.md) |
| 162 | Sprint 10: Stats Campaign tab — `stats.query {scope: "campaign"}` (T3) | [132-stats](132-stats.md) |
| 163 | Sprint 11: combat + dice fixes (F3) | [032-combat-extras](032-combat-extras.md) |
| 164 | Sprint 11: frame and camera fixes (F1) | [151-window-frame](151-window-frame.md) |
| 165 | Sprint 11: the DM toast stack keeps off primary content and settles (F2) | [114-toasts](114-toasts.md) |
| 166 | Sprint 12: toast fold before paint, record headings, one pending count (X1) | [114-toasts](114-toasts.md) |
| 167 | Sprint 12: theme switch (T1) | [167-themes](167-themes.md) |
| 168 | Sprint 12: Gilt & Stone (T2) | [167-themes](167-themes.md) |
| 169 | Sprint 12: Gilt & Stone default, Simple Dark (T3) | [167-themes](167-themes.md) |
| 170 | Sprint 13: kit parts, variants as data, dialog title bar (K0) | [167-themes](167-themes.md) |
| 171 | Sprint 13: Game log rows, roll popup totals (K1) | [171-kit-windows](171-kit-windows.md) |
| 172 | Sprint 13: Initiative rows on the kit grid (K2) | [171-kit-windows](171-kit-windows.md) |
| 173 | Sprint 13: compendium table, stat block card, party cards, Creatures, sheet header (K4) | [171-kit-windows](171-kit-windows.md) |
| 174 | Sprint 13: notices and the damage card on the kit grid (K3) | [171-kit-windows](171-kit-windows.md) |
| 175 | Sprint 13: stat-block window (K7) | [175-kit-polish](175-kit-polish.md) |
| 176 | Sprint 13: chrome + controls polish (K10) | [175-kit-polish](175-kit-polish.md) |
| 177 | Sprint 13: kit polish: Initiative bars and pending lines, medallion fill, toasts, Notifications cards, stat-block labels (K9) | [175-kit-polish](175-kit-polish.md) |
| 178 | Sprint 13: kit round 3, wide sheet, compendium rows, top bar (K13) | [175-kit-polish](175-kit-polish.md) |
| 179 | Spell FX core: `effect.fx`, `vfx.cast`, `vfx.setEffectFx`, the `vfx.hit` cue (VFX core) | [179-spell-fx](179-spell-fx.md) |
| 180 | Sprint 14: kit nits, the compact summary (F3) | [175-kit-polish](175-kit-polish.md) |
| 181 | Spell FX build: auras, hit looks, Cast, Preferences, Layers, cells (VFX build) | [179-spell-fx](179-spell-fx.md) |
| 182 | AoE cell origin (fix/aoe-cell-origin) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 183 | Rest buttons (fix/rest-buttons) | [031-character-sheet](031-character-sheet.md) |
| 184 | Rename and delete an image (fix/image-manage) | [085-images-and-assets](085-images-and-assets.md) |
| 185 | Tray attacks core (fix/tray-core) | [185-tray-attacks](185-tray-attacks.md) |
| 186 | Use as attack / damage from the log (fix/tray-use-roll) | [185-tray-attacks](185-tray-attacks.md) |
| 187 | Tray attacks compose (fix/tray-compose) | [185-tray-attacks](185-tray-attacks.md) |
| 188 | Tray attacks buttons (fix/tray-buttons) | [185-tray-attacks](185-tray-attacks.md) |
| 189 | Assets window; rename and delete sounds (fix/assets-window) | [085-images-and-assets](085-images-and-assets.md) |
| 190 | Overview scenes core (fix/ovw-core) | [190-overviews-and-map-variants](190-overviews-and-map-variants.md) |
| 191 | Send to game log (build/log-share) | [052-dice](052-dice.md) |
| 192 | Teleport (build/token-teleport) | [036-scene-tools](036-scene-tools.md) |
| 193 | AoE tool polish (fix/aoe-template-polish) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 194 | Clear damage (build/cbt-clear-damage) | [066-combat-damage](066-combat-damage.md) |
| 195 | Token mirrors (build/token-mirrors) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 196 | Linked notes records (build/notes-core) | [196-linked-notes](196-linked-notes.md) |
| 197 | Linked notes co-writing (build/notes-collab) | [196-linked-notes](196-linked-notes.md) |
| 198 | Linked notes links (build/notes-links) | [196-linked-notes](196-linked-notes.md) |
| 199 | Linked notes search (build/notes-search) | [196-linked-notes](196-linked-notes.md) |
| 200 | Linked notes rename rewrite (build/notes-rename) | [196-linked-notes](196-linked-notes.md) |
| 201 | Class resources: pact slots, pact weapons, sorcery points, uses with a cost (build/cres-pact) | [031-character-sheet](031-character-sheet.md) |
| 202 | Entry present (build/item-present, DM #458) | [044-party-board](044-party-board.md) |
| 203 | Compendium character options (build/cmpx-options) | [047-compendium](047-compendium.md) |
| 204 | Linked notes categories (build/notes-categories) | [196-linked-notes](196-linked-notes.md) |
| 205 | Animated tokens (build/animated-tokens) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 206 | Token forms (build/token-forms) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 207 | Template looks (build/zone-looks) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 208 | Campaign reference folder (build/campaign-reference) | [208-settings-and-updates](208-settings-and-updates.md) |
| 209 | Map variants (build/map-variants) | [190-overviews-and-map-variants](190-overviews-and-map-variants.md) |
| 210 | Player switches (build/player-switches) | [190-overviews-and-map-variants](190-overviews-and-map-variants.md) |
| 211 | Creature tags (fix/creature-tags) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 212 | Prop tools (build/prop-tools) | [036-scene-tools](036-scene-tools.md) |
| 213 | Map notes core (fix/mapn-core) | [213-map-notes-and-traps](213-map-notes-and-traps.md) |
| 214 | Traps core (build/traps) | [213-map-notes-and-traps](213-map-notes-and-traps.md) |
| 215 | Creature delete (build/creature-delete) | [076-tokens-and-creatures](076-tokens-and-creatures.md) |
| 216 | Browser errors (fix/play-safety) | [099-client-delivery-and-errors](099-client-delivery-and-errors.md) |
| 217 | Session timeline (build/session-timeline) | [159-sessions-and-recap](159-sessions-and-recap.md) |
| 218 | Loot by session (build/loot-sessions) | [029-loot-gold-inventory](029-loot-gold-inventory.md) |
| 219 | Settings (build/settings) | [208-settings-and-updates](208-settings-and-updates.md) |
| 220 | Product updates (build/product-updates) | [208-settings-and-updates](208-settings-and-updates.md) |
| 221 | Area spells (build/area-spells) | [061-area-templates-and-spells](061-area-templates-and-spells.md) |
| 222 | In-game calendar (build/calendar) | [222-calendar](222-calendar.md) |
| 223 | Sessions (build/sessions) | [223-sessions](223-sessions.md) |
| 224 | Sessions in stats and recap (build/sessions-stats) | [224-sessions-in-stats-and-recap](224-sessions-in-stats-and-recap.md) |
| 225 | Session tools, MCP (build/sessions-mcp) | [225-sessions-mcp](225-sessions-mcp.md) |
| 226 | Handout tools, MCP (build/mcp-handouts) | [226-handouts-mcp](226-handouts-mcp.md) |
| 227 | Stronghold details, morale and MCP tools (build/stronghold-details) | [227-stronghold-details](227-stronghold-details.md) |
| 228 | Walks (build/token-walk) | [228-walks](228-walks.md) |
