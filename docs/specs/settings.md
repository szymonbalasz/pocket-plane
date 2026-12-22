---
title: Settings
prefix: SET
status: complete
owner: spec-settings
phase: post-mvp
---

# Settings

> Five-minute read. Asked for by the DM, 2026-12-22 ([#489](../decisions-log.md)): "we need a dedicated place for gm options and campaign options. e.g. if i want to enable gems for the campaign, i do it from the players menu which is just weird." The DM left the open points to the orchestrator (§15). Complete 2026-12-22 ([#490](../decisions-log.md)): the orchestrator's picks under #489, for the DM's review.

## 1. Summary

- The gear by the DM's name opens one window, **Settings**, with tabs **Campaign**, **You** and **What's new**.
- **Campaign** holds every campaign-wide option, each with one plain line saying what it does. **You** is today's Preferences, unchanged. **What's new** belongs to [product updates](product-updates.md).
- Switches used during play stay where they are too. Players keep **Preferences**.

## 2. Scope

- The window, its tab registry and the campaign section registry.
- Seven campaign sections; the Players window's **Options** button and its Dialog go.
- "Campaign settings…" in the campaign menu; the search finds Settings and each of its sections, also by an option's name.

### The review: every option that is campaign-wide or the DM's own

Checked against every campaign column and settings table, every browser key, the server's `.env` values, and every gear, menu and switch in both clients.

| Option | What it changes | Kept | Today | New place |
|---|---|---|---|---|
| **Campaign name** | The name everyone sees | Campaign | Campaign menu → Rename… | **Campaign** tab; the menu stays |
| **Optional features** (gems) | A whole feature on or off | Campaign | Players → Options | **Campaign** tab |
| **Rolls players see** (9 kinds) | Which new DM rolls are public | Campaign | Game log's gear | **Campaign** tab; the gear stays |
| **Party vision** | Every player sees what any player sees | Campaign | Fog bar | **Campaign** tab; the fog bar stays |
| **Diagonals** | How distance counts on diagonals | Campaign | Ruler panel | **Campaign** tab; the panel stays |
| **Alert sounds** (4) | The sound of turn, request, pause, resume | Campaign | Players → Options | **Campaign** tab |
| **Reference folder** | The notes folder agents read | Campaign | Players → Options | **Campaign** tab |
| DM colour | Dot, rolls, pings | Campaign | Preferences; Players window | **You** tab; Players window stays |
| Dice look | The DM's dice | Campaign | Preferences; tray gear | **You** tab; the gear stays |
| Appearance, dice display, map effects, stats, keyboard, layout, Log out | This browser only | Browser | Preferences | **You** tab |
| Remember explored areas, grid, map lock, Players see, map variants, fog, darkness | One scene | Scene | Fog bar, Map tool | Stay with the scene |
| Layers, Show map notes, physical dice, Custom, Show ended, This scene, resource use in the log, brush size, open tabs | One tool or list on this screen | Browser | Next to the tool | Stay with the tool |
| Pause | A state of the table, not an option | Campaign | Top bar | Stays |
| Players, their links and colours | People | Campaign | Players window | Stay |
| Shared, DM only or on / off marks (homebrew, items, notes, effects, facilities) | One record each | Record | On the record | Stay |
| Imported rule sources | The global library | Server | Compendium → Import | Stays |
| Player link address, 5etools and Saddlebag folders, play folder, backups, ports, DM secret | The computer it runs on | `.env`, commands | `.env`, commands | Stay (OQ-SET-03) |

The ⋯ menus of Initiative, Encounters, Scenes, Props, Reminders and Strongholds hold actions, no options.

## 3. Goals

- The DM finds any campaign-wide option in two clicks, or by typing its name in the search.
- One setting, one stored value: a second place never disagrees.
- A later feature adds its options with one registry line.

## 4. Non-goals

- New options, new storage, new commands: every row uses what exists today.
- Per-scene switches in Settings. Editing `.env` from the browser.
- A Settings window for players.

## 5. User stories

**DM**
- As the DM, I want to switch gems on from Settings, so that I don't look for it among the players.
- As the DM, I want to read what an option does before I flip it mid-campaign.
- As the DM, I want to type "party vision" in the search and land on the switch.

**Player**
- As a player, my Preferences stay as they are.

## 6. Functional requirements

**Window**

| ID | Requirement | Notes |
|---|---|---|
| FR-SET-01 | On the DM client, window type **`shell.prefs`** is titled **Settings** and shows a tab row over the tab's body. Kind, sizes (360 × 560, min 320 × 280, `minOpenH` 400), position, `restoreOpen: false` and "no launcher entry" don't change, so **stored layouts carry over as they are** and the layout goldens stay green. | OQ-SET-02 |
| FR-SET-02 | **Tab registry** `src/client/dm/settings-tabs.ts` (append-only): `{id: "<prefix>.<name>", title, order, Component, sections?}`; `sections` lists the tab's sections for the search (FR-SET-14). This spec registers `set.campaign` "Campaign" 10 and `set.you` "You" 20. Product updates adds `upd.news` "What's new" 30. | One line for a later tab |
| FR-SET-03 | The gear opens Settings on **Campaign**. While the window is open or minimised it keeps its tab; closing it resets to Campaign ([FR-SHELL-200](play-shell.md#6-functional-requirements)), and so does a campaign switch, which closes it without running `onClose`. The gear's click rule (open, restore, close when on top) is unchanged. | OQ-SET-01 |
| FR-SET-04 | The DM's gear Tooltip reads "Settings"; the search lists "Settings" and "Open Settings" in place of "Preferences", and still finds both by "preferences". Players: "Preferences" everywhere, as today. | |
| FR-SET-05 | **You** renders today's `PreferencesWindow` with `dmPrefSections`: same sections, order, IDs, storage and offline behaviour. | |

**Campaign tab**

| ID | Requirement | Notes |
|---|---|---|
| FR-SET-06 | **Section registry** `src/client/dm/campaign-sections.ts` (append-only): a [`PrefSection`](play-shell.md#6-functional-requirements) plus `line?` (FR-SET-07; a function when it depends on the value), `keywords?` (its options' names, FR-SET-14; one typed in full always finds it, "5 ft" too) and `inline?` (the control on the heading's row). Sections stack in `order` under their headings. Ids follow FR-SHELL-75 (`<spec prefix>.<name>`, unique); the same test checks them. | The calendar adds its line here |
| FR-SET-07 | Every option has a label and its control. Every section has **one line (at most 120 characters)** saying what it does; Optional features has one per feature instead. | Texts below |
| FR-SET-08 | A change applies **at once**, with no Save, except the campaign name (Dialog) and the reference folder (path field), as today. Controls follow the stored record, so a refused change leaves the control as it was and shows the reason. | |

| Order | Section id | Heading | Rows | Line | Sends (exists) |
|---|---|---|---|---|---|
| 10 | `camp.name` | Campaign | Name, **Rename…** | "The name everyone sees at the top." | `PATCH /api/campaigns/:id` |
| 20 | `camp.features` | Optional features | One Switch per registered feature | The feature's own description | `camp.setFeature` |
| 25 | `cal.calendar` | Calendar *(added 2026-12-22, [#493](../decisions-log.md); only while the feature is on)* | **Edit calendar…** | "The in-game date, months and weekdays. Everyone sees the date; only you change it." | Opens the [calendar](calendar.md)'s form |
| 30 | `fog.party-vision` | Party vision | Switch | "Every player sees what any player sees, on every scene." | `fog.setPartyVision` |
| 40 | `scn.diagonals` | Diagonals | 5/10/5 · 5 ft | What the chosen option means, e.g. "Every second diagonal counts 10 ft. Used by the ruler, templates and sight." | `scn.setDiagonalRule` |
| 50 | `dice.public` | Rolls players see | 9 checkboxes, one per kind of roll | "Ticked kinds show in the players' Game log. New rolls only." | `dice.setCategoryPublic` |
| 60 | `camp.sounds` | Alert sounds | 4 Selects with Test, **Upload sound…** | "What players hear at these moments. Their own mute and volume still apply." | `camp.setAlertSound`, `POST /api/assets` |
| 70 | `camp.reference` | Reference folder | Path, Save, Clear, status | "A folder on the game's computer with this campaign's notes. Your assistant reads it; players never see it." | `PUT …/reference-dir` |

| ID | Requirement | Notes |
|---|---|---|
| FR-SET-09 | **Moved as they are:** optional features (off still asks once in the row), alert sounds and the reference folder keep their behaviour and test IDs (FR-CAMP-42, -49, -55). Alert sounds and the reference folder lose their own heading, text and top rule: the section draws them. The Players window's **Options** button and its Dialog are removed. | |
| FR-SET-10 | **Second places stay in step:** the fog bar's Party vision, the Ruler panel's Diagonals and the Game log's gear keep working. Both places read the same record and send the same intent, so a change shows in the other within a second, in every DM tab. | No copy of the value |
| FR-SET-11 | A second place has **its own element and test IDs** (`set-*`): both may be on screen together. The shared control takes its IDs from its caller. | `fog-party-vision` is fixed today |
| FR-SET-12 | Party vision and Diagonals work here with **no scene open**. | Both are campaign-wide on the server |

**Ways in**

| ID | Requirement | Notes |
|---|---|---|
| FR-SET-13 | The campaign menu ends with **Campaign settings…** (after Rename…, only with an active campaign): opens Settings on Campaign, or brings it to the front there. | Amends FR-KIT-11 |
| FR-SET-14 | **Search:** one command **per section**, "Settings: ‹heading›", generated from the tabs' `sections` (`campaign-sections.ts`, `dmPrefSections`); a tab without sections gets one for itself. The single options are keywords ("gems", "attack", "your turn"). Running it opens the tab, scrolls the section into view and focuses its first control. DM only. It changes no setting by itself. | OQ-SET-04. Sixteen commands; with many map variants `>` alone (40 rows) may cut the last few, typing finds them |
| FR-SET-15 | A window type may carry **`commands`** (`WindowDef`, optional): the palette adds those of this client's registered windows to `COMMANDS`. So the shared client code never imports DM code. | One optional field in `play-shell/registry.ts`. They carry no shortcut keys; ids stay unique across both sources (test) |

## 7. UI/UX notes

Reference [visual-direction](../design/visual-direction.md). Kit Tabs, Switch, Checkbox, ToggleGroup, Select, Input, Button, Dialog; headings and rules as Preferences. No new styling.

```text
┌ Settings ───────────────────────── – × ┐
│ [ Campaign ]  You   What's new         │
│ Campaign                               │
│ Curse of the Vale            [Rename…] │
│ The name everyone sees at the top.     │
│ ────────────────────────────────────── │
│ Optional features                      │
│ Gems (homebrew)                   [on] │
│ Award gems to characters; players …    │
│ ────────────────────────────────────── │
│ Party vision                     [off] │
│ Every player sees what any player …    │
└────────────────────────────────────────┘
```

- **States:** disconnected → controls that need the live connection are disabled; Rename and the reference folder use REST and keep working. Never empty. Loading and errors: as each section today.
- **DM view:** as above. The tab row stays put; the body scrolls.
- **Player view:** nothing new.
- **Test IDs:** `set-window` (`data-value` = tab id), `set-tab` + `data-value`, `set-section` + `data-record-id`, `set-campaign-name`, `set-campaign-rename`, `set-log-category` + `data-value`, `set-party-vision`, `set-diagonals`, `set-diagonals-<rule>`, `camp-campaign-settings`. **Kept:** `ui-prefs-open`, `ui-prefs-window`, `ui-prefs-section`, `camp-feature*`, `camp-sound*`, `camp-reference*`, `fog-party-vision`, `scn-diagonal-rule*`, `dice-settings-*`. **Gone:** `camp-options-open`, `camp-options`.

## 8. Data model

No table, column or record type. Each option stays in its owner's storage.

- **Relations / derived values:** none.
- **Persisted runtime state:** none. The open tab is page memory.

## 9. API & events

**REST, WS intents, WS events:** none new or changed; see the last column of the section table. Client contracts (tab and section registries, `WindowDef.commands`) go to protocol §219.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Open Settings | Yes | No: not in the player bundle | — |
| Change any campaign option | Yes | No | Role, as today, per command |
| Read the reference folder's path | Yes | Never | REST, DM only (FR-CAMP-52) |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** no effect.
- **DM disconnect / reconnect:** the window stays on its tab; values come back with the snapshot. An unsaved folder path stays while the window is open.
- **Optional feature switched:** the forced resync keeps the window, tab and scroll (FR-CAMP-40).
- **Campaign switched:** Settings closes, like every window that isn't restored (FR-SHELL-16, -42); opened again it shows Campaign with the new campaign's values. A half-typed folder path is dropped, never saved to the other campaign (the row is keyed by campaign).
- **Server crash mid-action:** each change is one command, as today.
- **Concurrent edits:** two DM tabs, or two places in one tab: the last change wins and both show it.
- **Invalid / malicious input:** the existing commands' checks. A player sending any of them → `forbidden`.
- **A section throws:** it is left out with a console warning; the others stay (as `shownSections`).

## 12. Performance & bandwidth

- 0 B on the wire. The sound library loads when the Alert sounds section is first shown, as today on opening the Dialog.
- Player bundle: unchanged. DM: the tab bodies move, about the same size.

## 13. Test plan

Bundle **`settings`** (new, on `base`): two campaigns (`campaign-second` with gems on), `player-1`, one battle scene, one uploaded sound. E2E alias `settings-e2e`.

| Level | What |
|---|---|
| Unit | `FR-SET-01 window` (kind, sizes, title per client); `FR-SET-02 / -06 registries` (unique ids, known prefixes, order); `FR-SET-03 tab` (kept while minimised; reset by a close and by a campaign switch); `FR-SET-07 one line each` (every section and feature, ≤ 120); `FR-SET-14 a command per section` (found by an option's name; none for players); `FR-SET-11 no shared id` (both Party vision controls in one static render) |
| Integration | `FR-SET-10 two places, one record`; `FR-SET-12 no scene`; the moved sections' tests (FR-CAMP-42, -49, -55) stay green in their new home |
| E2E | `settings.e2e.ts`: gear → Campaign → gems on → the player's sheet shows gems; Party vision flipped in Settings follows on the fog bar; search "diagonals" → focused |
| Unit updated | `prefs.test.tsx` (DM title, sections in You), `palette/commands.test.ts` ("Settings" for the DM), `campaign-options.test.tsx`, `alert-sounds-section.test.tsx`, `reference-folder-section.test.tsx` (move with the sections) |
| E2E updated | `prefs-window`, `gems-ui`, `campaign-reference`, `alert-sounds` (Options → Settings); `colour-picker*`, `theme-switch`, `theme-geometry`, `kit-round3`, `animated-tokens`, `template-looks`, `play-shell` where the DM opens Preferences (one helper, `openYou`) |

**Leak check:** player frames, acks and snapshot hold no reference folder path; the built player bundle holds no `set-window`, `set-section` or `camp-reference`, nor the lines of Rolls players see and Reference folder. (Feature texts and roll kind names are shared code and there today; neither is secret.)

**Walkthrough** (DM A, player B; bundle `settings`):

1. A: click the gear → Settings on Campaign, seven sections, each with a line. B: the gear still says Preferences.
2. A: gems on → B's sheet gains the gem block; Settings stays open. Off → asks once → gone.
3. A: open the fog bar, flip Party vision in Settings → the fog bar's switch follows; flip it back on the fog bar → Settings follows.
4. A: tick "Attack" under Rolls players see → the Game log's gear shows it ticked; A's next attack roll shows for B.
5. A: Diagonals 5 ft → the Ruler panel agrees; B measures a diagonal → 5 ft a square.
6. A: Rename… → the top bar changes for A and B.
7. A: Players window → no Options button. Campaign menu → Campaign settings… → Settings in front.
8. A: Ctrl+K, "party" → "Settings: Party vision" → the switch has the focus.
9. A: You tab → colour, dice, layout, Log out as before. Close, reopen → Campaign.
10. A: switch to the second campaign → Settings closes; the gear → Campaign, gems read on. Reload with a layout stored before this feature → no window lost.
11. Stop the server → live controls grey out.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [campaign-management](campaign-management.md) | **Amends** FR-CAMP-42 (Dialog → section), FR-CAMP-49, FR-CAMP-55; **reverses** the picks of OQ-CAMP-33 (A) and OQ-CAMP-35 (A) | complete |
| [play-shell](play-shell.md) | **Amends** FR-SHELL-70 (Tooltip), -71 (title, tabs on the DM client), -72 (registry in the You tab), -75 (campaign-wide rules now have a home: campaign sections), -184 / -186 (commands from windows, "Settings" for the DM), -185 (the window's row is also found by "preferences"), OQ-SHELL-49 (one shared window). FR-SHELL-73, -74, -76 unchanged | complete |
| [ADR-0067](../architecture/adr/0067-command-registry.md) | **Amends** by a dated note, decision 3: a command may also come with its window (`WindowDef.commands`), because `commands.ts` can't import DM code. Still one palette, one dispatcher, client only | accepted |
| [kit-parity](post-mvp/kit-parity.md) | **Amends** FR-KIT-11 (one more menu item) | complete |
| [gems](gems.md), [assets-pipeline](assets-pipeline.md) | FR-GEM-36, FR-ASSET-67: "Campaign options" now reads "Settings → Campaign" | complete |
| [dice-roll-log](dice-roll-log.md), [fog-of-war](fog-of-war.md), [scene-tools](scene-tools.md) | FR-DICE-23, FR-FOG-17, FR-SCN-29: a second place, nothing removed | complete |
| [product-updates](product-updates.md) | Registers the What's new tab | complete |

**Build slices** (branch `build/settings`, in order)

| Slice | What | Files | Shared files |
|---|---|---|---|
| S1 Frame | Tabs, both registries, `WindowDef.commands`, Tooltip, "Settings" command; sections `camp.name`, `camp.features`. Tests: `prefs.test.tsx`, `palette/commands.test.ts`, the `openYou` helper and its e2e specs (§13) | `src/client/dm/features/settings/`, `campaign-management/` (sections), those tests | `src/client/dm/{windows,settings-tabs,campaign-sections}.ts`; `play-shell/{registry.ts,IdentityChip.tsx,palette/context.ts,palette/launch.tsx,palette/rank.ts}`; protocol §219 |
| S2 Moves | `camp.sounds`, `camp.reference`; Options button and Dialog removed; menu item. Tests: `gems-ui`, `campaign-reference`, `alert-sounds`, and the three section tests (§13) | `campaign-management/{CampaignBar,PlayersPanel,AlertSoundsSection,ReferenceFolderSection}.tsx`, `CampaignOptions.tsx` (deleted) | — |
| S3 Second places | `dice.public`, `fog.party-vision`, `scn.diagonals`; bundle, e2e | the three controls (IDs from the caller), `fixtures/bundles/settings*.ts`, `e2e/settings.e2e.ts` | `fixtures/bundles/index.ts` |

After S1 is on `main`, product updates and the calendar can add their lines side by side.

## 15. Open questions

Each one: **Decided: orchestrator pick under #489, for the DM's review.** None blocks.

| ID | Question | Options (pick marked) | Reason | Affects |
|---|---|---|---|---|
| OQ-SET-01 | Which tab the gear opens | **A. Campaign, every time** · B. The last one used · C. You | It is what the DM asked to find; predictable, and You is one click | FR-SET-03 |
| OQ-SET-02 | A new window or the old one grown | **A. Keep kind `shell.prefs`** · B. A new kind that takes over the old one's place | Stored layouts, the gear and the tests carry over with no migration | FR-SET-01 |
| OQ-SET-03 | Options that live in `.env` or commands | **A. Not in Settings** · B. Shown read-only | They need a restart, and the Players and Compendium windows already show the two that matter | §2 |
| OQ-SET-04 | How the search lists options | **A. One command per section, its options as keywords** · B. One per option · C. A new group | The search shows 8 rows a group and 40 in all, so B would crowd out other commands; no change to the fixed groups | FR-SET-14 |
| OQ-SET-05 | Rename… in the campaign menu | **A. Stays, and in Settings too** · B. Settings only | The menu already names the campaign | FR-SET-13 |
| OQ-SET-06 | The DM colour in the Players window | **A. Stays** · B. Only in You | It sits beside the players' colours, where you compare them | §2 |
| OQ-SET-07 | Glossary | **A. Add "Settings"** (the DM's window: Campaign, You, What's new); **"Preferences"** becomes the players' window and the DM's You tab; "Campaign options" retired · B. Keep the old terms | One name per thing | glossary |

## 16. Out of scope

- The What's new tab: [product-updates](product-updates.md). The calendar's own options: its spec.
- Per-player permissions, settings export, copying settings between campaigns.
