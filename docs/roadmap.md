# Roadmap

MVP = playable session simulation ([ADR-0014](architecture/adr/0014-mvp-scope.md), [vision](vision.md#mvp-a-playable-session-simulation)). Per-feature ranking: [feature tiers](feature-tiers.md).

## Build order (MVP)

Specs are written **just in time**: each phase's specs are written, reviewed by the DM and consolidated right before that phase is built. The next phase's specs are written while the current phase builds ([orchestrator prompt](agents/orchestrator-prompt.md#6-phases-and-gates)).

| Phase | Specs | Delivers | Exit check |
|---|---|---|---|
| 1. Foundation (skeleton) | [live-sync](specs/live-sync.md), [campaign-management](specs/campaign-management.md), [fixtures-adapters](specs/fixtures-adapters.md) | Campaign, DM secret, player links, live sync, event bus + event log, fixture reset/load, import pipeline core | DM + player connect in separate browsers; snapshot on reconnect; fixture rebuild in one command |
| 2. Scenes | [assets-pipeline](specs/assets-pipeline.md), [entities](specs/entities.md), [play-shell](specs/play-shell.md), [scenes-map](specs/scenes-map.md) | Map upload, grid, tokens, hide/reveal, ruler, ping/laser, scene list + switch, floating windows | Town → battlemap; tokens moved by DM and player; hidden token revealed |
| 3. Combat | [character-sheet](specs/character-sheet.md), [dice-roll-log](specs/dice-roll-log.md), [notifications](specs/notifications.md), [combat-tracker](specs/combat-tracker.md) | Sheet basics, dice + game log, notifications, encounter builder, combat, attack popup, damage cards, undo | One full fight vs mixed enemies; public/hidden log; undo a wrong damage |
| 4. Reward + hardening | [party-loot](specs/party-loot.md) | Party loot; crash recovery across all features | Full session simulation; kill server mid-combat, resume intact |

Not blocking MVP: [ADR-0010](architecture/adr/0010-compendium-design.md), [0011](architecture/adr/0011-cross-references.md). [ADR-0012](architecture/adr/0012-character-derived-values.md): MVP basics are stored (decided); full-sheet derivation open, post-MVP.

[Data model](data-model/README.md) and [protocol](protocol/README.md) are **living docs**, extended phase by phase.
## Dependencies

```mermaid
graph LR
  A9[ADR-0009] --> ENT[entities core]
  A15[ADR-0015] --> FIX[fixtures-adapters]
  A12[ADR-0012] --> CHR[character-sheet basics]
  CAMP[campaign-management] --> SYNC[live-sync]
  SYNC --> DICE[dice-roll-log]
  SYNC --> MAP[scenes-map]
  SYNC --> CBT[combat-tracker]
  SYNC --> LOOT[party-loot]
  ASSET[assets-pipeline] --> MAP
  ENT --> CHR
  ENT --> CBT
  ENT --> MAP
  FIX --> ENT
  FIX --> MAP
  DICE --> CHR
  DICE --> CBT
  SYNC --> NOTE[notifications]
  DICE --> NOTE
  NOTE --> CBT
  NOTE --> LOOT
  SYNC --> SHELL[play-shell]
  SHELL --> MAP
  SHELL --> CBT
  CHR --> CBT
  CBT --> MAP
```

## Next features (2026-12-22)

From the DM's project review ([#489](decisions-log.md)). **Approved to build on 2026-12-22, in this order; all six landed the same day.** The DM left the open points to the orchestrator's picks; each pick is recorded in the feature's spec: [settings](specs/settings.md), [product updates](specs/product-updates.md), [Sessions tab and loot by session](specs/session-timeline.md), [area spells](specs/area-spells.md), [calendar](specs/calendar.md). The last column is what was open when the list was made.

| # | Work | What it should do | Still open |
|---|---|---|---|
| 1 | **DM and campaign options** | One dedicated place for both, after a review of what exists. Today campaign-wide options sit in at least five places: Options in the Players window (gems, alert sounds, reference folder), the campaign menu (name), the Game log's gear (public rolls), the fog bar (Party vision) and the Ruler panel (Diagonals) | A new window, or a DM section in Preferences; which quick switches also stay on the map. Would reverse [OQ-CAMP-33](specs/campaign-management.md#15-open-questions) A (gems under Players) |
| 2 | **Product updates** | A button with the options above that lists new and changed features, each a title and a brief description. Agents add an entry with every change people will notice, as data. The DM picks "since last session" and lets the players know | Where entries live; "since last session" by landing date or by when this server first ran the change; whether DM-only changes are left out for players; how players are told: shown in the app, or text the DM copies |
| 3 | **Sessions tab** (was: session timeline) | A Party Manager tab: the sessions with their dates, a party-facing recap of a few paragraphs each, a "Write recap" prompt for the latest one, and the session's stats with the text | Whether a recap also shows in Notes; the fit with [ADR-0013](architecture/adr/0013-session-journal-scope.md)'s "no session entity" |
| 4 | **Loot by session** | Recaps, the Loot tab and the Inventory tab say which session loot was awarded in. Today the Loot tab shows a clock time and Inventory shows no date | Loot handed out before the evening's first roll counts for the session before ([FR-RECAP-14](specs/session-recap.md#6-functional-requirements)); which session a stack from several sessions shows |
| 5 | **Area spells against monsters** | Target the creatures inside an area template, roll their saves together, fill in full or half damage | Players in the area: in the first version or not; spells that do nothing on a save; creatures that save and also resist |
| 6 | In-game calendar | Carried over from the list below | Not discussed in this review |
| 7 | **Sessions the DM manages** | A name and a date, detected or made by hand; upcoming, merge, move, delete; names instead of dates; MCP tools ([sessions](specs/sessions.md)) | Asked for and built on 2026-12-23 (#496) |

**From the same review, approved with the list above**
- **Campaign safety (first of all):** a restore command (a leftover `-wal` file can undo a restore without an error); daily and weekly backups beside the newest 10; crashes and browser errors written to a log.
- **Tests:** the party item links browser test failed its first try in the last 10 green `main` runs (leftovers from the test before it); the nightly speed checks fail on window placement without failing the run; no macOS run.
- **Code and docs:** split `MapCanvas.tsx` (mostly one 1,300-line function), `AGENTS.md` (42 KB, read in every session) and the protocol doc (1 MB).
- **Dependencies:** a routine update (`bun audit`: 13 advisories, 2 critical, neither critical one in the game server).
- **Window placement and map fit:** 18 of the 44 open [backlog](agents/backlog.md) rows; fix only what bothers the DM in play.

## Priority build list (2026-10-31)

DM decisions [#413](decisions-log.md), [#416](decisions-log.md). Items 1–4 are [sprint 15](agents/sprint-15.md). Tiers: [feature tiers](feature-tiers.md).

| # | Work | Spec / items | Note |
|---|---|---|---|
| 1 | Upgrade guards: a clear refusal on renames, a CI upgrade check | BL-172, BL-173 | First: notes add tables, and the real campaign upgrades itself on every `play` |
| 2 | Play fixes from session-sim-17 | BL-174, -175, -176, -164, -171, -151 | |
| 3 | Window position memory and related placement bugs | BL-146, BL-143–145 | Approved in #381 |
| 4 | **Linked notes with backlinks** | [world-builder](specs/post-mvp/world-builder.md), [ADR-0011](architecture/adr/0011-cross-references.md) | Next big feature |
| 5 | Quest log | [world-builder](specs/post-mvp/world-builder.md) | Off the list: linked notes cover it (DM, 2026-12-22) |
| 6 | In-game calendar | [campaign-manager](specs/post-mvp/campaign-manager.md) | Now in [next features](#next-features-2026-12-22) |
| 7 | Session timeline | [campaign-manager](specs/post-mvp/campaign-manager.md) | Now the Sessions tab in [next features](#next-features-2026-12-22). The spec must settle how it fits [ADR-0013](architecture/adr/0013-session-journal-scope.md)'s "no session entity" |
| 8 | NPC directory players build | [world-builder](specs/post-mvp/world-builder.md) | Off the list: linked notes cover it (DM, 2026-12-22) |

**After that (tier B, unordered):** journal entries, shared party notes and map pins (all need notes); character builder and guided level-up ([levelling](specs/post-mvp/levelling.md)).

**Background, between items:** attack and dice details (BL-150, -155–157, -177), stat block and AoE label polish (BL-149, -153), performance (BL-142, -152, -166), CI flakes (BL-154, -158, -159), smaller UI glitches (the backlog's other open rows).

**Parked**
- Tier C: legendary / lair actions, reaction tracker, encumbrance, Obsidian import.
- Only if someone else runs it: [single executable](specs/post-mvp/single-executable.md) and generated migrations (BL-167 waits for the same point).

**Handled by the MCP tools, no build:** importing existing characters, homebrew files, Griffon's Saddlebag items.

## After MVP (v1 candidates, unordered)

Historical: the original post-MVP list, mostly built. Current list: [next features](#next-features-2026-12-22).

| Stub | From original MVP list |
|---|---|
| [compendium](specs/post-mvp/compendium.md) | SRD import, browse, clone, homebrew |
| [world-builder](specs/post-mvp/world-builder.md) | NPCs, locations, factions, quests, search, cross-refs, location ↔ scenes |
| [scene-tools](specs/scene-tools.md) | **Fog first (right after MVP)**, then AoE props, layers, walls |
| [character-sheet-full](specs/character-sheet-full.md) | Full 5e sheet |
| [combat-extras](specs/combat-extras.md) | Conditions, concentration, durations, temp HP, custom actions, multi-target |
| [party-board](specs/post-mvp/party-board.md) | Handouts, party inventory |

Plus the rest of [post-MVP](specs/README.md#post-mvp).
