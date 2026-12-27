# Data model

Consolidated domain model. Entities and relationships, **not SQL**. **Living doc**: the integrator extends it after each build phase's specs reach `complete` ([process](../process.md#stages), [roadmap](../roadmap.md#build-order-mvp)). Don't edit from a feature worktree; it is a shared file ([AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files)).

| Phase | Specs consolidated | Status |
|---|---|---|
| Foundation | [live-sync](../specs/live-sync.md), [campaign-management](../specs/campaign-management.md), [fixtures-adapters](../specs/fixtures-adapters.md) | done (2026-10-12); CON-01–04 resolved (#118) and built in the skeleton (`src/server/db/schema.ts`) |
| Scenes | assets-pipeline, entities, play-shell, scenes-map | consolidated (2026-10-12): [§9–§13](009-scenes.md#9-scenes-er-diagram); CON-18–21 resolved (fix/scenes-core) |
| Combat | character-sheet, dice-roll-log, notifications, combat-tracker | consolidated (2026-10-12, #142): [§14–§18](014-combat.md#14-combat-er-diagram); CON-34–37 resolved; all Combat tables built as shared definitions in `src/server/db/schema.ts` (fix/combat-core) |
| Reward | [party-loot](../specs/party-loot.md) | built (build/party-loot): [§19](019-loot-gold-inventory.md#19-reward-loot-entry-party-pot-wallet) |
| Sprint 1 | [character-sheet-full](../specs/character-sheet-full.md) (CHARX, #178) | core built (fix/charx-core): [§20](020-character-sheet.md#20-sprint-1-creature-sheet), stat-block additions in [§11](009-scenes.md#11-scenes-entity); record type, commands, hook, fixtures **built** (build/character-sheet-full); combat routes **built** (fix/charx-combat-routes, slice 4) |
| Sprint 1 | [combat-extras](../specs/combat-extras.md) (CBTX, #178) | core built (fix/cbtx-core): [§21](021-combat-extras-and-damage.md#21-sprint-1-effect-and-combat-play-state), play-state columns in [§11](009-scenes.md#11-scenes-entity) and [§17](014-combat.md#17-combat-encounter-combatant-combat-log-entry); commands, rules, record-type registration, fixtures built (build/combat-extras) |
| Sprint 2 | [effect-modifiers](../specs/effect-modifiers.md) (MOD tier 1, #190) | core built (fix/mod-core): [§23](023-effect-modifiers.md#23-sprint-2-effect-modifiers-tier-1), `effect` columns in [§21](021-combat-extras-and-damage.md#21-sprint-1-effect-and-combat-play-state); commands, hook, record-type registration, fixtures: build/effect-modifiers |
| Sprint 2 phase 2 | [fog-of-war](../specs/fog-of-war.md) (FOG, #196) | core built (fix/fog-core): [§24](024-fog-and-walls.md#24-sprint-2-fog-of-war), `token.fogged` in [§12](009-scenes.md#12-scenes-scene-scene-folder-token); commands, undo, fixtures: build/fog-server |
| Sprint 2 phase 2 | [scene-tools](../specs/scene-tools.md) (SCN, #196) | core built (fix/scn-core): [§25](025-scene-tools.md#25-sprint-2-scene-tools), record types + visibility, scene hooks; commands, guard, fixtures: build/scene-tools-structure / -props / -templates / -settings |

Every fact links its source. Protocol side (record types, intents, events): [protocol](../protocol/README.md).

## Find a section

- A citation like "data model §154" is a number in the table below. Open only that file.
- Files group sections by feature and are named after their first section. Looking for a name: `grep -rn "token_mirror" docs/data-model`.

## Add a section

- Number: the one the sprint plan reserved for you, else the next free one. A number never changes and is never reused.
- The feature has a file → append the section there. New feature, or a file near 40 KB → a new file `<number, three digits>-<slug>.md` with the same two-line head as the others.
- Add its row to the table. Same merge as the matching `src/server/db/schema.ts` change.
- `scripts/lib/doc-links.test.ts` fails on a missing row, a number used twice, or a broken link.

## Sections

| § | Section | File |
|---|---|---|
| 1 | Rules for every table | [001-foundation](001-foundation.md) |
| 2 | ER diagram (Foundation) | [001-foundation](001-foundation.md) |
| 3 | Persisted entities | [001-foundation](001-foundation.md) |
| 4 | Constraints the DB enforces | [001-foundation](001-foundation.md) |
| 5 | Not in the DB | [001-foundation](001-foundation.md) |
| 6 | Derived values | [001-foundation](001-foundation.md) |
| 7 | Visibility-relevant fields | [001-foundation](001-foundation.md) |
| 8 | Conflicts log | [001-foundation](001-foundation.md) |
| 9 | Scenes: ER diagram | [009-scenes](009-scenes.md) |
| 10 | Scenes: asset | [009-scenes](009-scenes.md) |
| 11 | Scenes: entity | [009-scenes](009-scenes.md) |
| 12 | Scenes: scene, scene folder, token | [009-scenes](009-scenes.md) |
| 13 | Scenes: constraints, not in DB, derived, visibility fields | [009-scenes](009-scenes.md) |
| 14 | Combat: ER diagram | [014-combat](014-combat.md) |
| 15 | Combat: roll, game log entry, public log settings | [014-combat](014-combat.md) |
| 16 | Combat: notification | [014-combat](014-combat.md) |
| 17 | Combat: encounter, combatant, combat log entry | [014-combat](014-combat.md) |
| 18 | Combat: constraints, not in DB, derived, visibility fields | [014-combat](014-combat.md) |
| 19 | Reward: loot entry, party pot, wallet | [019-loot-gold-inventory](019-loot-gold-inventory.md) |
| 20 | Sprint 1: creature sheet | [020-character-sheet](020-character-sheet.md) |
| 21 | Sprint 1: effect and combat play state | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 22 | Sprint 2: combat (P2a) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 23 | Sprint 2: effect modifiers (tier 1) | [023-effect-modifiers](023-effect-modifiers.md) |
| 24 | Sprint 2: fog of war | [024-fog-and-walls](024-fog-and-walls.md) |
| 25 | Sprint 2: scene tools | [025-scene-tools](025-scene-tools.md) |
| 26 | Sprint 3: vision core (V0) | [026-vision](026-vision.md) |
| 27 | Sprint 3: rule triggers core (R0) | [027-rule-triggers](027-rule-triggers.md) |
| 28 | Sprint 3: effect modifiers tier 2 (R1) | [023-effect-modifiers](023-effect-modifiers.md) |
| 29 | Sprint 3: freeform fog + darkness (V1) | [024-fog-and-walls](024-fog-and-walls.md) |
| 30 | Sprint 3: rule-trigger engine (R4) | [027-rule-triggers](027-rule-triggers.md) |
| 31 | Sprint 3: party board core (P core) | [031-party-board](031-party-board.md) |
| 32 | Sprint 3: freeform walls + wall hint (V4) | [024-fog-and-walls](024-fog-and-walls.md) |
| 33 | Sprint 3: effect modifiers tier 3 (R3) | [023-effect-modifiers](023-effect-modifiers.md) |
| 34 | Sprint 3: compendium core (C1) | [034-compendium](034-compendium.md) |
| 35 | Sprint 3: trigger presets + fixtures (R5) | [027-rule-triggers](027-rule-triggers.md) |
| 36 | Sprint 3: dynamic vision server + Invisible (V2) | [026-vision](026-vision.md) |
| 37 | Sprint 3: party board handouts (P2) | [031-party-board](031-party-board.md) |
| 38 | Sprint 3: dice looks (D2) | [038-dice](038-dice.md) |
| 39 | Sprint 3: effect modifiers tier 2 client (R2) | [023-effect-modifiers](023-effect-modifiers.md) |
| 40 | Sprint 3: vision client (V3) | [026-vision](026-vision.md) |
| 41 | Sprint 3: party board gold (P3) | [019-loot-gold-inventory](019-loot-gold-inventory.md) |
| 42 | Sprint 3: party inventory (P4) | [019-loot-gold-inventory](019-loot-gold-inventory.md) |
| 43 | Sprint 3: rule-trigger combat parts (R7) | [027-rule-triggers](027-rule-triggers.md) |
| 44 | Sprint 3: compendium read (C2) | [034-compendium](034-compendium.md) |
| 45 | Sprint 3: compendium window (C3) | [034-compendium](034-compendium.md) |
| 46 | Sprint 3: compendium homebrew (C4) | [034-compendium](034-compendium.md) |
| 47 | Sprint 4: die shapes and log dice (D5) | [038-dice](038-dice.md) |
| 48 | Sprint 4: vision core (V6) | [026-vision](026-vision.md) |
| 49 | Sprint 4: compendium search (C-search) | [034-compendium](034-compendium.md) |
| 50 | Sprint 4: full-screen dice layer (D6) | [038-dice](038-dice.md) |
| 51 | Sprint 4: rules core (S4-0) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 52 | Sprint 4: map-tools core (Mc) | [025-scene-tools](025-scene-tools.md) |
| 53 | Sprint 4: weapon damage parts in combat (S4-1b) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 54 | Sprint 4: magic weapon rows (S4-1a) | [020-character-sheet](020-character-sheet.md) |
| 55 | Sprint 4: trigger state (S4-3) | [027-rule-triggers](027-rule-triggers.md) |
| 56 | Sprint 4: freeform AoE tool (M1) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 57 | Sprint 4: sight while dragging (V8) | [026-vision](026-vision.md) |
| 58 | Sprint 4: roll popup (D7) | [038-dice](038-dice.md) |
| 59 | Sprint 4: token creature type (C-art core) | [059-tokens-and-creatures](059-tokens-and-creatures.md) |
| 60 | Sprint 4: fog brush and Ctrl+Z / redo (V9) | [024-fog-and-walls](024-fog-and-walls.md) |
| 61 | Sprint 4: drag path and combat trail (M2) | [025-scene-tools](025-scene-tools.md) |
| 62 | Sprint 4: label collisions, icon chips, best-rectangle Fit (M5) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 63 | Sprint 4: party vision client, View as Party, Blinded (V10) | [026-vision](026-vision.md) |
| 64 | Sprint 4: token art (C-art) | [059-tokens-and-creatures](059-tokens-and-creatures.md) |
| 65 | Sprint 5: party core (P0) | [031-party-board](031-party-board.md) |
| 66 | Sprint 5: combat core (R0) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 67 | Sprint 5: kept-template right-click menu (K1) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 68 | Sprint 5: compendium entry images (C5 core) | [068-images-and-assets](068-images-and-assets.md) |
| 69 | Sprint 5: late damage (R1) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 70 | Sprint 5: dice landing (D8) | [038-dice](038-dice.md) |
| 71 | Sprint 5: player colours core (K0) | [071-player-colours](071-player-colours.md) |
| 72 | Sprint 5: Add to party from the compendium (P4) | [031-party-board](031-party-board.md) |
| 73 | Sprint 5: compendium entry images client (C5 UI) | [068-images-and-assets](068-images-and-assets.md) |
| 74 | Sprint 5: Initiative trigger chips, Effect… source, one Invisible (W4) | [074-initiative](074-initiative.md) |
| 75 | Sprint 5: combat log wording (R2) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 76 | Sprint 5: Fit keeps every token visible (W2) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 77 | Sprint 5: compressed + cached built client (D12) | [001-foundation](001-foundation.md) |
| 78 | Sprint 5: popup line (D11) | [038-dice](038-dice.md) |
| 79 | Sprint 5: ally side client (R4) | [074-initiative](074-initiative.md) |
| 80 | Sprint 5: tray preview (D10) | [038-dice](038-dice.md) |
| 81 | Sprint 5: combat trails drawn from the token (R3) | [025-scene-tools](025-scene-tools.md) |
| 82 | Sprint 5: tool bars at home, windows pushed right (W3) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 83 | Sprint 5: roll-button hints and slot labels (D9) | [038-dice](038-dice.md) |
| 84 | Sprint 5: player colours on the map (K3) | [071-player-colours](071-player-colours.md) |
| 85 | Sprint 5: player colours in the Game log, roll popup and notifications (K4) | [071-player-colours](071-player-colours.md) |
| 86 | Sprint 6: image tags core (IM-1) | [068-images-and-assets](068-images-and-assets.md) |
| 87 | Sprint 6: free player colour core (PF0) | [071-player-colours](071-player-colours.md) |
| 88 | Sprint 6: Initiative rows (WF4) | [074-initiative](074-initiative.md) |
| 89 | Sprint 6: companions core (CP0) | [089-companions](089-companions.md) |
| 90 | Sprint 6: companion turns client (CP2) | [089-companions](089-companions.md) |
| 91 | Sprint 6: Fit without the empty box, pcs keeps the top row, players' reveal refit (WF3) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 92 | Sprint 6: colour picker and Dice section (PF2) | [071-player-colours](071-player-colours.md) |
| 93 | Sprint 6: pets (CP1) | [089-companions](089-companions.md) |
| 94 | Sprint 6: layout test cells at the new Fit (WF follow-up) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 95 | Sprint 6: summons (CP3) | [089-companions](089-companions.md) |
| 96 | Sprint 7: gems core and campaign feature switches (GM0) | [096-gems](096-gems.md) |
| 97 | Sprint 7: combat follow-ups (FU-combat) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 98 | Sprint 7: small copy (FU4) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 99 | Sprint 7: gems sheet block, counts and Campaign options (GM3) | [096-gems](096-gems.md) |
| 100 | Sprint 7: window frame (FU1) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 101 | Sprint 7: Inspiration reroll (GM1) | [096-gems](096-gems.md) |
| 102 | Sprint 7: map follow-ups (FU3) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 103 | Sprint 7: stats core (ST-core) | [103-stats](103-stats.md) |
| 104 | Sprint 7: Stats window (ST2) | [103-stats](103-stats.md) |
| 105 | Sprint 7: Combat gem (GM2) | [096-gems](096-gems.md) |
| 106 | Sprint 8: table-tools core (TT0) | [106-table-tools](106-table-tools.md) |
| 107 | Sprint 8: combat polish core (CB0) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 108 | Sprint 8: alert sounds (TT3) | [106-table-tools](106-table-tools.md) |
| 109 | Sprint 8: one window placer (WF1) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 110 | Sprint 8: stats tier B core (SB0) | [103-stats](103-stats.md) |
| 111 | Sprint 8: toast policy (WF4) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 112 | Sprint 8: tool-bar pushes through the ladder, rail inset (WF2) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 113 | Sprint 8: map refits after the placer (WF3) | [062-map-fit-and-labels](062-map-fit-and-labels.md) |
| 114 | Sprint 8: saved macros and roll requests (TT1+TT2) | [106-table-tools](106-table-tools.md) |
| 115 | Sprint 8: Party status (CB3) | [031-party-board](031-party-board.md) |
| 116 | Sprint 8: stats tier-B UI (SB1 + SB2) | [103-stats](103-stats.md) |
| 117 | Sprint 8: current-turn token highlight (CB2) | [074-initiative](074-initiative.md) |
| 118 | Sprint 8: pause screen (TT4) | [106-table-tools](106-table-tools.md) |
| 119 | Sprint 9: reminders + strongholds core (RS0) | [119-reminders-and-strongholds](119-reminders-and-strongholds.md) |
| 120 | Sprint 9: dice + gems lines (FX2) | [096-gems](096-gems.md) |
| 121 | Sprint 9: command palette and keyboard shortcuts (SP1) | [121-command-palette-and-rules](121-command-palette-and-rules.md) |
| 122 | Sprint 9: Party Manager (PM2) | [031-party-board](031-party-board.md) |
| 123 | Sprint 9: Reminders tab and sheet tab (RS1) | [119-reminders-and-strongholds](119-reminders-and-strongholds.md) |
| 124 | Sprint 9: Strongholds tab and Stronghold window (RS2) | [119-reminders-and-strongholds](119-reminders-and-strongholds.md) |
| 125 | Sprint 9: Stronghold Stores tab (RS3) | [119-reminders-and-strongholds](119-reminders-and-strongholds.md) |
| 126 | Sprint 9: rules quick reference (SP2) | [121-command-palette-and-rules](121-command-palette-and-rules.md) |
| 127 | Sprint 9: session recap (SP3) | [127-sessions-and-recap](127-sessions-and-recap.md) |
| 128 | Sprint 10: window frame and Party Manager hardening (H2) | [082-windows-and-toasts](082-windows-and-toasts.md) |
| 129 | Sprint 10: Stats Campaign tab (T3) | [103-stats](103-stats.md) |
| 130 | Sprint 11: combat + dice fixes (F3) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| 131 | Sprint 12: theme switch (T1) | [131-themes-and-kit](131-themes-and-kit.md) |
| 132 | Sprint 12: Gilt & Stone (T2) | [131-themes-and-kit](131-themes-and-kit.md) |
| 133 | Sprint 12: Gilt & Stone default, Simple Dark (T3) | [131-themes-and-kit](131-themes-and-kit.md) |
| 134 | Sprint 13: kit parts (K0) | [131-themes-and-kit](131-themes-and-kit.md) |
| 135 | Sprint 13: Game log rows (K1) | [131-themes-and-kit](131-themes-and-kit.md) |
| 136 | Sprint 13: Initiative rows (K2) | [131-themes-and-kit](131-themes-and-kit.md) |
| 137 | Sprint 13: compendium, Party status, Creatures, sheet header (K4) | [131-themes-and-kit](131-themes-and-kit.md) |
| 138 | Sprint 13: notices and the damage card (K3) | [131-themes-and-kit](131-themes-and-kit.md) |
| 139 | Sprint 13: stat-block window (K7) | [131-themes-and-kit](131-themes-and-kit.md) |
| 140 | Sprint 13: kit polish (K9) | [131-themes-and-kit](131-themes-and-kit.md) |
| 141 | Sprint 13: kit round 3, wide sheet, compendium rows, top bar (K13) | [131-themes-and-kit](131-themes-and-kit.md) |
| 142 | Spell FX core: `effect.fx`, `spells[].fx` (VFX core) | [142-spell-fx](142-spell-fx.md) |
| 143 | Spell FX build: client preference `pp.vfx`, visual-kit auras (VFX build) | [142-spell-fx](142-spell-fx.md) |
| 144 | AoE cell origin (fix/aoe-cell-origin) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 145 | Rest buttons (fix/rest-buttons) | [020-character-sheet](020-character-sheet.md) |
| 146 | Rename and delete an image (fix/image-manage) | [068-images-and-assets](068-images-and-assets.md) |
| 147 | Tray attacks core (fix/tray-core) | [038-dice](038-dice.md) |
| 148 | Assets window; rename and delete sounds (fix/assets-window) | [068-images-and-assets](068-images-and-assets.md) |
| 149 | Compendium expansion core: replaced entries, art path, imported art (fix/cmpx-core) | [034-compendium](034-compendium.md) |
| 150 | Overview scenes core (fix/ovw-core) | [150-overviews-and-map-variants](150-overviews-and-map-variants.md) |
| 151 | Send to game log (build/log-share) | [038-dice](038-dice.md) |
| 152 | AoE tool polish (fix/aoe-template-polish) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 153 | Clear damage (build/cbt-clear-damage) | [021-combat-extras-and-damage](021-combat-extras-and-damage.md) |
| — | Token mirrors (build/token-mirrors) | [059-tokens-and-creatures](059-tokens-and-creatures.md) |
| 154 | Linked notes records (build/notes-core) | [154-linked-notes](154-linked-notes.md) |
| 155 | Class resources: pact slots, pact weapons, sorcery points, uses with a cost (build/cres-pact) | [020-character-sheet](020-character-sheet.md) |
| 156 | Entry present (build/item-present, DM #458) | [031-party-board](031-party-board.md) |
| 157 | Compendium character options (build/cmpx-options) | [034-compendium](034-compendium.md) |
| 158 | Animated tokens (build/animated-tokens) | [059-tokens-and-creatures](059-tokens-and-creatures.md) |
| 159 | Token forms (build/token-forms) | [059-tokens-and-creatures](059-tokens-and-creatures.md) |
| 160 | Template looks (build/zone-looks) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 161 | Campaign reference folder (build/campaign-reference) | [161-settings-and-updates](161-settings-and-updates.md) |
| 162 | Map variants and player switches (build/map-variants) | [150-overviews-and-map-variants](150-overviews-and-map-variants.md) |
| 163 | Prop tools (build/prop-tools) | [025-scene-tools](025-scene-tools.md) |
| 164 | Map notes core (fix/mapn-core) | [164-map-notes-and-traps](164-map-notes-and-traps.md) |
| 165 | Traps core (build/traps) | [164-map-notes-and-traps](164-map-notes-and-traps.md) |
| 166 | Session timeline (build/session-timeline) | [127-sessions-and-recap](127-sessions-and-recap.md) |
| 167 | Loot by session (build/loot-sessions) | [019-loot-gold-inventory](019-loot-gold-inventory.md) |
| 168 | Product updates (build/product-updates) | [161-settings-and-updates](161-settings-and-updates.md) |
| 169 | Area spells (build/area-spells) | [056-area-templates-and-spells](056-area-templates-and-spells.md) |
| 170 | In-game calendar (build/calendar) | [170-calendar](170-calendar.md) |
| 171 | Sessions (build/sessions) | [171-sessions](171-sessions.md) |
| 172 | Stronghold details (build/stronghold-details) | [172-stronghold-details](172-stronghold-details.md) |
| 173 | Walks (build/token-walk) | [173-walks](173-walks.md) |
