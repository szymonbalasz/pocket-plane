---
title: Party board
prefix: PARTY
status: complete
owner: spec-cb, spec-pm, spec-fx, spec-rs
phase: post-mvp-9
---

# Party board

> Five-minute read. Bullets over prose. See [AGENTS.md](../../AGENTS.md). DM gate 1 decided every DM question (#207, 2026-10-16; snapshot ceilings #208) ([§15](#15-open-questions)). Seams pass applied (orchestrator ruling 2026-10-16, S1, S3, S7–S10). Review rulings applied (2026-10-16, P1–P4, L1–L3): cut options for inventory / split, `DiceText` context, unshare vs images already seen, loaded-set checks; lazy-type FRs live in [live-sync's sprint 3 revision block](live-sync.md) (FR-SYNC-30–38).
>
> **Sprint 5 revision (track P, DM [#250](../decisions-log.md) [4] [5] [11] [12], [#251](../decisions-log.md)):** Party Loot moves into a **Loot** tab right of Inventory and the "Coin: open Party loot" button goes [4]; the DM can **present** a shared handout: it opens over everything on chosen players' screens [5]; the handout editor gets **direct upload, drop and clipboard paste** through ASSET's image attach control [11] [12]. New FRs FR-PARTY-29–40; amended FR-PARTY-05, -06, -11, -15, -27. DM questions OQ-PARTY-18–21 decided at sprint-5 gate 1 ([#256](../decisions-log.md)): every pick accepted ([§15](#15-open-questions)). CON-44 measured with a throwaway probe on `session-sim-8` + the realistic-heavy harness (deleted).

> **Sprint 6 revision (track CP, DM [#252](../decisions-log.md) / BL-30):** **pets** are listed in the Party window: a **Companions** tab (after Loot) with each pet, its owner and its health; the DM makes, edits and releases pets there. New FR-PARTY-41–46, OQ-PARTY-24–27. No new record type: pets are `entity` rows ([entities FR-ENT-31–37](entities.md#6-functional-requirements)). Summons are combat's ([combat-tracker §6.4](combat-tracker.md#64-sprint-6-companions)).

### Sprint 6 at a glance

| FR | What | Slice ([CBT §14.3](combat-tracker.md#143-build-split-sprint-6-track-cp)) | Named test |
|---|---|---|---|
| FR-PARTY-41, -42, -44 | Companions tab, rows (owner full HP, others band), empty state | CP1 `build/cp-pets` | `FR-PARTY-41 companions tab`, `FR-PARTY-42 band for other players` |
| FR-PARTY-43 | DM New pet…, rename, mode, owner, release | CP1 | `FR-PARTY-43 release` |
| FR-PARTY-45, -46 | No new data; layout | CP1 | `FR-PARTY-46 tabs fit at min width` |
> **Sprint 6, track IM (image search, DM [#285](../decisions-log.md)).** The handout editor's image picking (its attach control's **From library** and its uploads / pastes) gets the search field (shared matcher: "Gob el" finds Elite Goblin), the tag filter and the tag editor of [assets-pipeline FR-ASSET-44–48](assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im); its uploads are tagged **Handouts**. Session-sim-9 found the editor's Images row **below the fold** (BL-48): it moves above the body. New FR-PARTY-47, -48. No record, event or visibility change. CP edits this spec in parallel (pets listed).

### Sprint 6 at a glance (track IM)

| FR | What | Slice ([ASSET §14.1](assets-pipeline.md#141-sprint-6-build-split)) | Named test ([§13.3](#133-sprint-6-track-im-image-search)) |
|---|---|---|---|
| FR-PARTY-47 | Editor attach control + From library: `context="handout"` | IM-3 `build/im-wiring` | `FR-PARTY-47 editor picker searches and tags` |
| FR-PARTY-48 | Images row above the body (BL-48) | IM-3 | `FR-PARTY-48 images above the fold`; walkthrough IM5 |

### Sprint 5 at a glance

| FR | What | Slice ([§14.2](#142-sprint-5-build-split)) | Named test ([§13](#13-test-plan)) |
|---|---|---|---|
| FR-PARTY-29, -30 | Loot tab right of Inventory; Coin button gone; `openPartyTab` | P3 `build/party-loot-tab` | `FR-PARTY-29 Loot tab right of Inventory`, `FR-PARTY-29 no Coin button`, `FR-PARTY-30 open on a tab` |
| FR-PARTY-31–35 | `handout-present` rows, present / close commands, access loss closes | P0 core | `FR-PARTY-32 present to one player`, `… to all`, `FR-PARTY-35 leak`, `FR-PARTY-35 reconnect` |
| FR-PARTY-36–38 | Player popup over everything; DM controls | P2 `build/party-present` | `FR-PARTY-36 popup on connect`, `FR-PARTY-37 close`, walkthrough S5-4–S5-7 |
| FR-PARTY-39 | Editor: upload, drop, paste via the attach control | P1 `build/image-attach` | `FR-PARTY-39 paste adds an image`, walkthrough S5-2–S5-3 |
| FR-PARTY-40 | Fixtures `handout-attachment`, `handout-present-1`, bundle `party-s5` | P0 core | `party-s5 loads from empty` |

> **Sprint 8, track CB (combat polish; owner spec-cb; DM [#334](../decisions-log.md)).** Decided, not open: a **party HP / AC summary for players**: a compact view with each PC's HP and AC, companions per [ADR-0056](../architecture/adr/0056-companion-visibility.md), **monsters never**. Decided (#335): a small launcher window **Party status** (`party.summary`, both clients; registration in [play-shell](play-shell.md) FR-SHELL-140–143) with one row per PC and its companions underneath (§6.10, FR-PARTY-51–58). Today other players get no HP or AC of a PC (ADR-0036's one whitelist, code read), so numbers need a **visibility change**: [ADR party HP, accepted #335](../architecture/adr/0063-party-hp-visibility.md). **For the DM:** [OQ-PARTY-29–32](#15-open-questions) (strip or window and where; numbers or bands for other PCs; a hidden PC; which AC). No record type, intent or event; CON-44 measured **players +343 B**, DM 0 B. Walkthrough: [combat-extras §13.1](combat-extras.md#131-sprint-8-track-cb-reorder-turn-highlight-party-summary) CB10–CB13.

| FR | What | Slice | Named test |
|---|---|---|---|
| FR-PARTY-51 | Rows: PCs (own first), companions under owners, never a monster | CB3 `build/cb-party` | `FR-PARTY-51 rows` |
| FR-PARTY-52 | Other players see HP, temp HP, AC (decided #335, OQ-PARTY-30 A; ADR) | CB3 (server first) | `FR-PARTY-52 party summary per player`, `FR-PARTY-52 monsters never` |
| FR-PARTY-53 | The DM's view (decided #335, OQ-PARTY-29 A) | CB3 | `FR-PARTY-51 rows` (DM case) |
| FR-PARTY-54–56, -58 | Click, live updates, states, layout | CB3 | `FR-PARTY-51 rows`; walkthrough CB10, CB11 |
| FR-PARTY-57 | CON-44 measured | CB3 | `FR-PARTY-57 CON-44 combat polish` |

> **Sprint 7, track FU (BL-48 small copy, DM [#311](../decisions-log.md)).** Decided, not open: the inventory toast's wording and a Loot draft lost on a tab switch. New FR-PARTY-49, -50 ([§6.9](#69-sprint-7-bl-48-copy-and-tabs-track-fu)); two BL-48 items dropped with reasons there. Client + one notification text, 0 B new. Tests `FR-PARTY-49 inventory toast text` (unit: `itemAddedText` → "Party inventory: Potion of healing ×2"; the DM's and players' toasts), `FR-PARTY-50 tabs keep state` (DOM: Move draft kept across Loot → Inventory → Loot; gone after close); walkthrough U17 in [play-shell §13](play-shell.md#13-test-plan); slice FU4 ([play-shell §14](play-shell.md#14-dependencies)). No open question. Edge cases: a reconnect re-renders the mounted tabs from the store (drafts kept, as minimised windows); reload drops drafts (as today).

> **Sprint 9, track PM (Party Manager; owner spec-pm; DM [#338](../decisions-log.md)).** Decided, not open: the Party window (`party.board`) and its launcher are renamed **Party Manager**; **Party status** becomes its **first** tab (ahead of Handouts); the separate `party.summary` window and its launcher button go (stored layouts and tab memory migrate); **Companions** leaves the tab bar and becomes a **section inside the Party status tab**, each owner's companions under their PC, with today's visibility ([ADR-0056](../architecture/adr/0056-companion-visibility.md), [ADR-0063](../architecture/adr/0063-party-hp-visibility.md)); default width **1.25×** (440 → 550 px). New FR-PARTY-59–67 ([§6.11](#611-sprint-9-party-manager-track-pm)); retires FR-PARTY-41's tab and the `party.summary` window of FR-PARTY-51–58 (their rows and rules move into the tab). Window rules (550 px, migration, window memory): [play-shell FR-SHELL-155–157](play-shell.md#6-functional-requirements). Decided at DM gate 1 (#339): OQ-PARTY-33–36 as picked. Seams S1 (tab registry: RS appends Reminders / Strongholds after this restructure, OQ-PARTY-37 settled), S3 applied; FX's BL-79 (OQ-PARTY-39). 0 B on the wire.

| FR | What | Slice | Named test |
|---|---|---|---|
| FR-PARTY-59 | Renamed "Party Manager"; copy that names the window | PM2 `build/party-manager` | `FR-PARTY-59 renamed` |
| FR-PARTY-60 | Tabs Party status · Handouts · Inventory · Loot (decided #339, OQ-PARTY-33 A); tab memory migrates | PM2 | `FR-PARTY-60 tabs order and memory` |
| FR-PARTY-61, -62 | Party status tab: PC rows with companions under each owner (decided #339, OQ-PARTY-35 A); the Companions tab's actions there | PM2 | `FR-PARTY-61 companions under owners`, `FR-PARTY-62 DM companion actions` |
| FR-PARTY-63 | 550 × 560, useful 440 × 400 (decided #339, OQ-SHELL-78 A); 600 × 560 since sprint 10 H2 (BL-106) | PM2; H2 | `FR-SHELL-156 Party Manager registered`, useful-size e2e, `h2-frame.e2e.ts` |
| FR-PARTY-64 | `party.summary` gone; old layouts open Party Manager on Party status | PM2 (+ PM1 hook) | `FR-SHELL-155 party.summary layout migrated`, `FR-PARTY-64 no party status window` |
| FR-PARTY-65 | No data, intent or visibility change (decided #339, OQ-PARTY-36 A) | PM2 | `FR-PARTY-65 leak` |
| FR-PARTY-66, -67 | Tabs stay mounted; append-only tab registry for RS | PM2 | `FR-PARTY-50 tabs keep state` (updated), `FR-PARTY-67 tab registry` |

> **Sprint 9, track RS (BL-73, DM [#338](../decisions-log.md); owner spec-rs).** Decided, not open: the **Party Manager** (track PM renames the Party window, makes Party status its first tab, moves Companions into it and widens it to 550 px) gains a **Reminders** tab ([reminders](reminders.md): players the party + own characters, the DM all, grouped by character, party first) and a **Strongholds** tab ([strongholds](strongholds.md): the list; each opens a Stronghold window). New **FR-PARTY-71–78** ([§6.11](#611-sprint-9-reminders-and-strongholds-tabs-track-rs)); PARTY only hosts the tabs (content is REM's and HOLD's). Stores items share `party-item` ([LOOT FR-LOOT-36, -37](party-loot.md#6-functional-requirements), amends FR-PARTY-17–23). Tabs append to PM's `party-tabs.ts` registry at orders 50 / 60 (seams S1; OQ-PARTY-41, -42 closed); Strongholds is the 6th tab, no launcher window ([OQ-HOLD-07](strongholds.md#15-open-questions) A, DM #339). 0 B snapshot from the tabs (lazy types, measured in REM / HOLD §12). Slices RS1 (Reminders tab) ∥ RS2 (Strongholds tab), both **after RS0, PM1 and PM2** (PM2 creates the tab registry; RS appends).

| FR | What | Slice | Named test |
|---|---|---|---|
| FR-PARTY-71, -78 | Two tabs appended after PM's list; tab memory; test IDs | RS1, RS2 | `FR-PARTY-71 tabs after PM's list` |
| FR-PARTY-72 | Strongholds tab only while a player sees one | RS2 | `FR-PARTY-72 strongholds tab per viewer` |
| FR-PARTY-73, -74 | Hosted content; lazy loads | RS1, RS2 | `FR-PARTY-74 tabs load once per snapshot` |
| FR-PARTY-75 | `openPartyTab` targets | RS1, RS2 | `FR-PARTY-75 open on a tab` |
| FR-PARTY-76 | Six tabs at 550 px, never cut | RS2 (e2e) | `FR-PARTY-76 six tabs fit` |
| FR-PARTY-77 | Inventory shows party rows only | RS3 | `FR-PARTY-77 inventory without Stores rows` |

> **Rest the party (DM request 2026-10-29; fix/rest-buttons).** Decided, not open: Party Manager gets the party entry point to CHARX's rest command ([FR-CHARX-121–125](character-sheet-full.md#6-functional-requirements), OQ-CHARX-08 reopened).

| FR | What | Slice | Named test |
|---|---|---|---|
| FR-PARTY-79 | Rest the party… (DM) | fix/rest-buttons | `FR-PARTY-79 rest the party`, e2e `charx-rest.e2e.ts` |

## 1. Summary

- A **Party** window, both clients, replacing Miro for the table: **handouts** the DM shares with everyone or chosen players, and a **party inventory** that items move in and out of (DM [#203](../decisions-log.md): "party board + handouts"; tier A in [feature tiers §4](../feature-tiers.md#4-notes-handouts-world-and-party)).
- A **handout** = title + plain text + 0–10 images (assets pipeline, capability IDs per [ADR-0023](../architecture/adr/0023-asset-access-by-capability-id.md)). The DM prepares it unshared, then **shares** it with everyone or chosen players, and can **unshare** it. A player it isn't shared with never receives its ID, title, text or image IDs.
- The **gold ledger** is [party-loot](party-loot.md) evolved, not replaced: item moves join the same log, plus a DM **split** of the party pot.
- Board data **loads when the window opens** ([ADR-0045](../architecture/adr/0045-lazy-record-types.md) lazy record types, the one on-demand path per seams S1): measured +0 B on every snapshot for handouts and items ([§12](#12-performance--bandwidth)).
- *(S6)* A fourth tab, **Companions**, lists the party's pets (owner, health; HP numbers for the owner and DM only) and is where the DM makes and releases pets (FR-PARTY-41–46).
- *(S5)* The Party window has three tabs: Handouts, Inventory, **Loot** (party-loot's pot, wallets, forms and log). The DM can **present** a shared handout: it opens over everything on the chosen players' screens until each closes it, also on a later connect. Handout images can be uploaded, dropped or pasted straight into the editor.
- *(S9)* The window is **Party Manager** (550 px): tabs **Party status** (first: each PC's HP / temp HP / AC, its companions under it), Handouts, Inventory, Loot. The Companions tab and the separate Party status window are gone (FR-PARTY-59–67).

## 2. Scope

- *(S9)* In: rename, tab order, the Party status tab with the companions section, width, migration of `party.summary` layouts and the `companions` tab memory, an append-only tab registry for RS. Not in: new data, visibility changes, the Reminders / Strongholds tabs (RS), editing HP from the tab.

- Record types `handout` (header) and `handout-body`, one table; `party-item`. All campaign scope, **lazy** (OQ-PARTY-03).
- Intents `party.createHandout`, `party.updateHandout`, `party.shareHandout`, `party.deleteHandout` (DM); `party.addItem`, `party.editItem`, `party.removeItem` (DM); `party.moveItem` (DM, player); `loot.split` (DM).
- Notification kind `handout-shared` (info). Item adds reuse LOOT's `loot-received`.
- Party-loot evolves: `loot-entry` kind `item` (+ `qty`), `loot.split`, item rows in `loot.log` (OQ-PARTY-05, OQ-PARTY-16).
- Windows `party.board` "Party" (tabs Handouts, Inventory) and `party.handout` (viewer), both clients (OQ-PARTY-08).
- Fixtures + bundle `party-board`.
- All four slices are in sprint 3 (#207, G5). If the sprint runs late, cut slice 4 (party inventory + moves) first, then slice 3 (split); handouts always ship (#203's ask).
- *(S5)* Record type `handout-present` (in the snapshot, own rows only); intents `party.presentHandout`, `party.closePresent`; `party.shareHandout` gains `present`. Loot tab in `party.board`; `loot.log` window retired ([party-loot](party-loot.md) FR-LOOT-21). Editor images via the image attach control ([ASSET FR-ASSET-20–27](assets-pipeline.md#6-functional-requirements)). Fixtures `handout-attachment`, `handout-present-1`, bundle `party-s5`.
- *(S6)* **Companions** tab: every pet of the campaign by owner PC; HP for the owner and DM, band for others; DM New pet… / rename / mode / owner / release; Card button opens the companion card. *Not in:* summons in the list, player-made pets, pet inventory.
- *(S5, not in)* Presenting to the DM's own screen, a present timer, presenting unshared handouts, inline images in the body text (OQ-PARTY-21), player uploads ([OQ-ASSET-02](assets-pipeline.md#15-open-questions)).

## 3. Goals

- The DM shares a prepared handout with one player in ≤ 3 clicks; the player sees a toast and can open it ≤ 1 s after commit.
- No leak: a socket of a player the handout isn't shared with never carries its ID, title, text or image asset IDs: snapshot, events, load results, notifications; before and after reconnect. *(S5)* Also never another player's `handout-present` row.
- *(S5)* The DM presents a shared handout to one player in ≤ 3 clicks; it is on that player's screen ≤ 1 s after commit, or right after their next connect.
- Items and coin move between the party and characters in ≤ 10 s, each move logged, conserved and crash-safe (one transaction).
- CON-44 (#208): PARTY adds +1,100 B to the heavy DM snapshot and to every player snapshot (seams S2 budget). Tests assert the ceilings (DM 1 MiB, **1.5 MiB since #256**; player 512 KiB) plus PARTY's own bound: the lazy types add 0 B (§12).

## 4. Non-goals

- PDF handouts (OQ-PARTY-02), rich text / markdown, handout folders, DM reordering, handouts authored by players.
- Player pins, annotations, comments; shared party notes (tier B, OQ-PARTY-07).
- Item entities / compendium links on items (OQ-PARTY-13), weight, item value, selling helpers.
- Coin conversion ("making change"), player-initiated splits (OQ-PARTY-06).
- Undo (combat only, [ADR-0016](../architecture/adr/0016-domain-events-pending-actions.md)): corrections are edits, unshares and reverse moves.

## 5. User stories

**DM**
- As the DM, I want to prepare the mayor's letter before the session and share it with everyone when they open it, so nobody waits for me to paste it into Miro.
- As the DM, I want to give the rogue alone a thieves'-guild map, and unshare it if I shared it by mistake.
- As the DM, I want to put 10 torches and 2 potions into the party inventory and split 30 gp between the PCs in one step.
- *(S5)* As the DM, I want to throw the ransom note up on the rogue's screen when they find it, not hope they open their Party window.
- *(S5)* As the DM, I want to paste a screenshot straight into a handout, without saving it to a file first.

**Player**
- As a player, I want a toast and a list of every handout I've been given, marked New until I read it, and still there after a reload.
- As a player, I want to take a potion from the party inventory onto my sheet, or give my spare bolts back, without asking the DM.
- *(S5)* As a player, I want the party's coin under the same Party window as its items.
- *(S9)* As a player, I want one Party Manager that opens on everyone's HP and AC with our pets under their owners, so I don't juggle two party windows.
- *(S9)* As the DM, I want to make and release pets right next to the PC they belong to.

## 6. Functional requirements

`env` = `CommandEnv`; campaign = `env.actor.campaignId`; IDs and time from `env.ctx` ([ADR-0022](../architecture/adr/0022-deterministic-seams.md)). "Clean text" = trimmed, control characters removed (body keeps `\n` and `\t`; `\r\n` → `\n`). Every command is one transaction with its event-log row and notifications ([ADR-0027](../architecture/adr/0027-notification-creation.md)). Terms per seams S9: **Share / Unshare** for handouts; "reveal" stays fog's word.

### 6.1 Handouts

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-01 | Table `handout` (§8). Two record types read from it: `handout` (header: no body) and `handout-body` (`{id = handoutId, campaignId, body, rev, sharedWith}`). Both campaign scope, **lazy**: never in a snapshot, loaded with `sync.load` ([ADR-0045](../architecture/adr/0045-lazy-record-types.md)): `handout` lazy `"all"`, `handout-body` lazy `"ids"`. ≤ 200 handouts per campaign; the 201st create → `conflict` "Handout limit reached (200)". | OQ-PARTY-03 |
| FR-PARTY-02 | Handout input (strict zod, create and update): `title` clean, 1–80 chars; `body` clean, 0–10 000 chars; `imageAssetIds` 0–10, unique, each checked with `assets.require` (other campaign / unknown → `not_found`). | ADR-0023 |
| FR-PARTY-03 | `party.createHandout {title, body, imageAssetIds}` (DM): row with `sharedWith {mode: none, playerIds: []}`, `rev` 1, `sharedAt` null. Emits `HandoutCreated` (changes: header, body). Result `{handoutId}`. No notification. | |
| FR-PARTY-04 | `party.updateHandout {handoutId, title, body, imageAssetIds}` (DM): full replacement. Unknown / other campaign → `not_found`. Same values → `ack`, no write, no event. Else `rev` + 1, `updatedAt`; emits `HandoutUpdated` (changes: header; body only if `body` changed). No notification; clients mark it Updated (FR-PARTY-13). | |
| FR-PARTY-05 | `party.shareHandout {handoutId, sharedWith}` (DM; share and unshare). `sharedWith = {mode: none \| all \| players, playerIds}`; `players` needs 1–20 unique ids, each a player of the campaign (else `not_found`); `none` / `all` need `[]` (else `invalid`). `mode: none` = **unshare**. Same as stored → `ack`, no event. Else update; `sharedAt` = now iff some player newly gains access (FR-PARTY-06); emits `HandoutShared {handoutId, before, after}` (changes: header, body). `all` covers players added later. *(S5: optional `present: boolean`, FR-PARTY-33; losers' present rows closed, FR-PARTY-35.)* | OQ-PARTY-01 |
| FR-PARTY-06 | Notification `handout-shared` (owner PARTY, info, no action, payload `{handoutId}`, text "New handout: ‹title›", cut to 280). Gainers G = players who see it after and not before (`all` = every player of the campaign at commit). `none` → `all`: one notification, audience `all`. Otherwise one per player in G, audience `player`. G empty → none. Unshare, update, delete → none. *(S5: unchanged with `present`; the player client hides this toast while the present popup shows the same handout, FR-PARTY-36.)* | [FR-NOTE-02/04](notifications.md#6-functional-requirements) |
| FR-PARTY-07 | Visibility `handout` and `handout-body`: DM full. Player **hidden** unless `sharedWith.mode = all` or their id ∈ `sharedWith.playerIds`. Visible header is **redacted**: `sharedWith` → `{mode: all \| players}` (no ids). Visible body drops `sharedWith`. So a share change is an upsert to gainers and a delete to losers (record-change rule). | [ADR-0021](../architecture/adr/0021-sync-protocol-conventions.md) B, OQ-PARTY-10 |
| FR-PARTY-08 | `party.deleteHandout {handoutId}` (DM): deletes the row; emits `HandoutDeleted` (changes: header, body → null). Its notifications stay. `not_found` as FR-PARTY-04. | |
| FR-PARTY-09 | Unshare / delete on an open view: the delete arrives, the row leaves the list, an open viewer shows "No longer shared" (`party-handout-gone`), no error toast. A notification's "Open" whose body load (FR-PARTY-10) comes back without the id opens the viewer on the same message. Unshare does **not** revoke images already seen: under ADR-0023 the image **asset IDs** stay valid capabilities (and fetched bytes stay cached); only the handout's rows leave the player. The Share dialog says so (FR-PARTY-16). | ADR-0023 |
| FR-PARTY-10 | Client loading: opening `party.board` loads `handout` (all visible) via `useLazyRecords`; opening a handout loads its `handout-body` by id unless the id is in the type's **loaded set** (`isLoaded`, [FR-SYNC-35](live-sync.md)); presence in the store never counts (live upserts don't mark loaded; a snapshot purges lazy rows, FR-SYNC-37). A load that comes back without the id → FR-PARTY-09's message. After any snapshot (reconnect, resync) an open board / viewer reloads. While loading: skeleton rows; load reject → inline "Couldn't load — Retry". | ADR-0045; FR-SYNC-35–37 |

### 6.2 Party window and viewer

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-11 | Window `party.board` "Party", both clients, closed by default, anchor `top-left` (dx 56, clear of the tool rail, as `loot.log`), 440×560, min 340×360, `minOpenH` 400, launcher "Party". Tabs **Handouts**, **Inventory** *(S5: + **Loot**, FR-PARTY-29)*; tab choice per browser with the layout *(#421: closing the window puts it back on the default tab, [FR-SHELL-200](play-shell.md#6-functional-requirements))*. ~~A "Coin: open Party loot" link opens `loot.log`.~~ *(S5: removed, FR-PARTY-29.)* Launcher `activity` dot ([FR-SHELL-38](play-shell.md#6-functional-requirements)) when a handout arrives or is updated while minimised. Passes the registry-driven layout tests (seams S8): fits at 1280×720, opens at an edge clear of the default-open windows at 1280×720 / 1440×900 / 1600×900. | OQ-PARTY-08 |
| FR-PARTY-12 | DM Handouts tab: "New handout" Button; list of every handout, newest `seq` first. Row: thumb of the first image (if any), title, share Badge ("Not shared" muted / "Everyone" / player names), Updated time. Click → opens `party.handout` on it. Row menu: Edit, Share…, **Unshare** (while shared; = `sharedWith {mode: none}`), Delete (inline confirm). Empty: "No handouts yet". | |
| FR-PARTY-13 | Player Handouts tab: visible handouts, newest `sharedAt` first. Row: thumb, title, "Shared with you" / "Everyone", **New** Badge while `rev` > the browser's seen rev. Opening it marks it seen. Seen map: `localStorage` `pp.party.v1.<campaignId>.<playerId>` = `{seen: {handoutId: rev}}` (zod, ≤ 500 entries, oldest dropped); invalid / unavailable → memory only, console warning (as FR-SHELL-17). Empty: "No handouts yet". | OQ-PARTY-09 |
| FR-PARTY-14 | Window `party.handout` "Handout", both clients, closed by default, anchor `top-right`, 640×560, min 360×320, `minOpenH` 400 (opens on top rather than shrinking to a slot; images need the room), no launcher: the selected handout (client state, never sent; cleared on close, #421). Title, images in order (`display` derivative, fit to width; click toggles 100 %), then the body as plain text with line breaks kept (never HTML). Once dice-extras' `DiceText` (`src/client/common/features/dice-extras/DiceText.tsx`, D1) is on `main`, the body's text runs render through it (clickable notation) with roll context `{label: ‹handout title›, category: other}` and no actor (the roller is whoever clicks); until then plain text. PARTY adds no parser (seams S7). DM extras: share Badge, Edit, Share…, Unshare Buttons. Same layout tests as FR-PARTY-11. | OQ-PARTY-12 |
| FR-PARTY-15 | DM editor (in `party.handout`, Edit or New): title Input, body Textarea with a counter, images strip (add via the asset picker, [FR-ASSET-17](assets-pipeline.md#6-functional-requirements); *(S5: and upload, drop, paste, FR-PARTY-39)*; remove; move left / right), Save / Cancel. Save disabled while invalid (FR-PARTY-02 mirrored), unchanged, not `live` or in flight. `reject` → inline message, values kept. Lost intent → Toast "Connection lost — check the handout before saving again". A remote change to the open handout keeps the draft and shows "Changed in another tab". | as FR-LOOT-17 |
| FR-PARTY-16 | DM Share… dialog: radio **Not shared / Everyone / Chosen players**, a checkbox per player (name, online dot) under Chosen; "Share" disabled while Chosen has none ticked, unchanged, not `live` or in flight. Hint under the radios (`party-share-hint`): "Unsharing hides the handout, but players keep images they've already seen" (FR-PARTY-09). A one-click **Share with everyone** Button sits next to it in the viewer. | |

### 6.3 Party inventory

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-17 | Table `party-item` (§8), record type `party-item` campaign scope, **lazy** `"all"`, visibility: DM full, player full (own campaign, scope gate), as LOOT-10. ≤ 60 rows per campaign. | OQ-PARTY-04 |
| FR-PARTY-18 | Item input (strict zod): `name` clean 1–60, `qty` int 1–9 999, `notes` clean 0–120 (same bounds as the sheet's `items`, [CHARX §8](character-sheet-full.md#8-data-model)). **Merge key** = (`name` trimmed, case-insensitive; `notes` exact). | |
| FR-PARTY-19 | `party.addItem {name, qty, notes}` (DM): merge into the party row with the same key (qty sum > 9 999 → `conflict`) or insert (61st row → `conflict` "Party inventory is full (60)"). Writes a `loot-entry` kind `item` `world → party` (FR-PARTY-23) and a `loot-received` notification "Party loot: ‹name› ×‹qty›" (all). Emits `PartyItemAdded` (changes: party-item, loot-entry). Result `{itemId}`. | amends FR-LOOT-13 |
| FR-PARTY-20 | `party.editItem {itemId, name, qty, notes}` (DM): full replacement, no log row, no notification; a key clash with another row → `conflict` "Same item exists — move or remove one". Same values → `ack`, no event. Emits `PartyItemEdited {itemId, before, after}`. | |
| FR-PARTY-21 | `party.removeItem {itemId, qty}` (DM; sold / used up): `qty` ≥ 1; more than the row holds → `conflict` "Only ‹n› left"; row qty − `qty`, row deleted at 0. Writes `loot-entry` kind `item` `party → world`. Emits `PartyItemRemoved`. | |
| FR-PARTY-22 | `party.moveItem {from, to, qty, itemId?, rowId?}` (strict). Ends `party` \| `character` (+ `characterId`, a character of the campaign, else `not_found`), `from ≠ to`. From `party` needs `itemId`; from a character needs `rowId` of that sheet's `items` (else `not_found` "Item is gone"). `qty` ≥ 1; more than the source holds at commit → `conflict` "Only ‹n› left". The source row is reduced (deleted at 0, incl. an equipped sheet row); the target merges by key or appends (sheet: `equipped: false`). Caps: party 60 rows, sheet 80 rows ([FR-CHARX-16](character-sheet-full.md#6-functional-requirements)), qty 9 999 → `conflict` naming the full side. Writes `loot-entry` kind `item`. Emits `ItemMoved {entryId, from, to, name, qty}` (changes: party-item, each changed `creature-sheet`, loot-entry). Sheet writes go through CHARX's `sheet-items.ts` helper and touch only the sheet's `items` (seams S8). | OQ-PARTY-17 |
| FR-PARTY-23 | Authorization (as [FR-LOOT-07](party-loot.md#6-functional-requirements)): DM any move. Player: own character → `party` or another character; `party` → own character. Else `forbidden`. Own = `ownerPlayerId` at commit. **Sheet lock and draft status don't block** a move. | OQ-PARTY-11 |
| FR-PARTY-24 | Inventory tab: rows sorted by name: name, qty, notes. Everyone: **Take** (to one of the viewer's own characters; picker if > 1; qty Input) and **Give…** (source = one of the viewer's own characters' sheet items; target = Party or another character). DM: Add form (name, qty, notes; Enter submits), row Edit, Remove (qty), and Move to any character. Locks, reject and lost-intent rules as FR-LOOT-16. Player with no character → Take / Give hidden. Empty: "Party inventory is empty". *(Sprint 10 H4, 2026-10-24, BL-96: Take / Move… also into a usable Stores, [FR-LOOT-34](party-loot.md#6-functional-requirements).)* **Amended 2026-12-22 ([#491](../decisions-log.md)):** a row also names the session its item was awarded in ([session-timeline](session-timeline.md#6-functional-requirements) FR-TLINE-21). | |

### 6.4 Gold ledger (party-loot evolved)

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-25 | `loot-entry` gains kind `item`: `text` = item name (1–60), `qty` 1–9 999 (null on other kinds, on the wire only when set), coins all 0, ends as FR-PARTY-19/21/22. Pot and wallet sums are unaffected (coins 0). `loot.edit` on an item row → `conflict` "Item moves can't be edited — move it back". `loot.log` renders "‹from› → ‹to›: ‹name› ×‹qty›" ("Party", "Outside the party"). | OQ-PARTY-05 |
| FR-PARTY-26 | `loot.split {characterIds, cp?, sp?, ep?, gp?, pp?}` (DM; player → `forbidden`): 1–10 unique characters of the campaign (`not_found`); each coin int 0…999 999. Share per coin = ⌊coin / n⌋, the remainder stays in the pot; all shares 0 → `invalid` "Nothing to split". One `move` row `party → character` (text "Split") per character, in list order. No balance check (#150). Emits `CoinSplit {entryIds, characterIds, shares}` (changes: entries, `party-pot`, each `wallet`). No notification. | OQ-PARTY-06 |
| FR-PARTY-27 | `loot.log` *(S5: the Loot tab, FR-PARTY-29)* DM "Split…" Button: coin Inputs prefilled with the pot's positive coins; a checkbox per character (approved characters ticked); preview "Each gets ‹coins›, ‹coins› stays in the pot"; Split disabled while invalid, not `live` or in flight. | |

### 6.5 Fixtures

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-28 | Fixtures `handout-images`, `handouts-1`, `party-items-1`, `party-second` and bundle `party-board` (§13). Units are **patches** (seams S10): they add PARTY rows and change shared characters only through `party.moveItem` (one `items` row on Thorn); never replace a sheet or touch another field. `fixtures:reset-load party-board` works from empty and is deterministic ([FR-FIX-08](fixtures-adapters.md#6-functional-requirements)); the units also load on `session-sim` with the other sprint-3 units (`session-sim-7`, orchestrator). | ADR-0017 |

### 6.6 Sprint 5: Loot tab, present, uploads

"Can see" = FR-PARTY-07's rule at commit. **Present** = open a shared handout on players' screens (term: OQ-PARTY-23).

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-29 | **Loot tab** [4]: `party.board` tabs are **Handouts, Inventory, Loot**, in that order. Loot renders party-loot's body unchanged (pot, wallets, DM add form, Move form, DM Split…, log; [FR-LOOT-21](party-loot.md#6-functional-requirements)) in the tab's scroll area. The "Coin: open Party loot" button (`party-loot-link`) is **removed**. Tab memory (FR-PARTY-11) accepts `loot`; an unknown stored value → Handouts. Window default stays **440×560** (seams S4: ≤ 440 wide so Compendium + Party sit side by side at 1440×900); no new window. | Amends FR-PARTY-11, -27 |
| FR-PARTY-30 | Client helper `openPartyTab(tab)` (`@ui/features/party-board`): stores the tab (as a click would), then opens, restores or focuses `party.board` as a feature open (`by: "feature"`, FR-SHELL-40). Callers: LOOT's `loot-received` "Open" and the sheet's wallet link ([FR-LOOT-22, -23](party-loot.md#6-functional-requirements)). | |
| FR-PARTY-31 | Table `handout_present` (§8), record type `handout-present` `{id, campaignId, handoutId, playerId, presentedAt}`, campaign scope, **in the snapshot** (not lazy: it must reach a player who never opens the board). **At most one row per player** (unique `(campaignId, playerId)`), so ≤ 20 per campaign. Visibility: DM full; player full iff `playerId` = the viewer's, else **hidden**. | OQ-PARTY-20; §12 |
| FR-PARTY-32 | `party.presentHandout {handoutId, to}` (DM; strict), `to = {mode: all} \| {mode: players, playerIds}` (1–20 unique). Handout of the campaign, else `not_found`. Targets T: `all` = every player who can see it; `players` = the ids, each a player of the campaign (`not_found`) who can see it, else `conflict` "‹name› can't see this handout — share it first". T empty → `conflict` "Share it first". Per target: delete their current row (any handout), insert a new row (new id from `ctx.ids`, `presentedAt` = now). Emits `HandoutPresented {handoutId, playerIds}` (changes: deletes + upserts). No notification (the popup is the alert). Result `{presentIds}`. | [5] |
| FR-PARTY-33 | **Share and present in one step**: `party.shareHandout` gains optional `present: boolean` (default false). `true`: after the share, same transaction, FR-PARTY-32 for the **gainers only** (G, FR-PARTY-06: players who see it after and not before), so a player who already had it and closed it is never popped again (review #23). G empty (incl. an unchanged share) → no present, no event; re-showing to anyone is "Open on screens…" (FR-PARTY-38 b). `mode: none` + `present` → `invalid`. Event order: `HandoutShared` (if the share changed), notifications (FR-PARTY-06), `HandoutPresented`. | Amends FR-PARTY-05 |
| FR-PARTY-34 | `party.closePresent {presentId} \| {handoutId}` (strict). `presentId`: player → own row only (other → `not_found`); DM → any row of the campaign. `handoutId`: DM only ("Close on all screens"; player → `forbidden`), every row of that handout. Nothing left to close → `ack`, no event (two devices closing at once). Else delete; emits `HandoutPresentClosed {handoutId, playerIds, by: dm \| player}`. | |
| FR-PARTY-35 | **Access loss closes presents**: `party.shareHandout` deletes the rows of players who lose access, and `party.deleteHandout` every row of the handout, in the same transaction (changes ride on `HandoutShared` / `HandoutDeleted`). Invariant (tested after every command): a `handout-present` row exists only for a player who can see its handout. So a player never holds a present for a handout they can't see, before or after a reconnect. | No leak |
| FR-PARTY-36 | **Player popup** [5] (player client, mounted by one line in the player client root, not a window; granted by seams S4): while the store holds the viewer's own `handout-present` row (from a live event, or from the snapshot of a page load / reconnect), a **modal Dialog over every window** shows that handout: title; images (`display`, fit inside 90 vw × 75 vh; > 1 image → Prev / Next + "‹n› / ‹N›"); then the body (FR-PARTY-14 rendering, `DiceText`) in a scroll area; text-only → title + body. Content loads through FR-PARTY-10 (header + body by id); skeleton while loading; reject → "Couldn't load — Retry"; load without the id → closes silently. Opening marks the handout seen (FR-PARTY-13). While it shows, the client hides a `handout-shared` toast for the same handout ([FR-NOTE-26](notifications.md#6-functional-requirements) `hideToast`). It sits in [FR-SHELL-01](play-shell.md#6-functional-requirements)'s dialog layer (over windows, chrome and toasts); only the dice layer (topmost, no input) is above it. A new row (re-present, another handout) swaps the content; the row's delete closes it. A player who is typing gets a Toast with Open instead, which stays (2026-12-22, [FR-SHELL-227](play-shell.md#6-functional-requirements)). | OQ-PARTY-18, -19 |
| FR-PARTY-37 | **Closing** (player): **Close**, Esc or a click outside → hides at once and sends `party.closePresent {presentId}`. **Open in Party** → opens `party.handout` on it (FR-PARTY-14), then the same close. Not `live` or intent lost → hidden for this page until the next snapshot; if the row is still there, it shows again (the close never reached the server). Close is per player, all their tabs / devices (the row is gone). | OQ-PARTY-19 |
| FR-PARTY-38 | **DM controls**: (a) Share… dialog (FR-PARTY-16) checkbox **"Also open it on the screens of players who newly get it"** (`party-share-present`, unticked by default; hidden for Not shared), with the gainers named under it ("Opens on: Thorn"; "Nobody new" disables it; `party-share-present-names`) → `present: true`. (b) Row menu and viewer **Open on screens…** (shared handouts only) → dialog: radio **Everyone it's shared with** (default) / **Chosen players**, a checkbox per player who can see it (name, online dot), **Open** disabled while Chosen has none ticked, not `live` or in flight → `party.presentHandout`. (c) Badge **"On screen: ‹n›"** on the row and in the viewer while n > 0 (Tooltip: player names). (d) Viewer **Close on all screens** (n > 0) → `party.closePresent {handoutId}`. The DM's own client never pops anything. Reject → inline; lost intent → Toast "Connection lost — check the handout before trying again". | OQ-PARTY-20 |
| FR-PARTY-39 | **Editor uploads** [11] [12]: the editor's images strip hosts ASSET's **image attach control** ([FR-ASSET-20–27](assets-pipeline.md#6-functional-requirements)) with `max = 10`, `count` = images in the draft, `owner = "party-editor"`, paste target = the whole editor (title Input and body Textarea included), drop target = the editor. Upload, drop and paste add **attachments** (FR-ASSET-24) to the end of the strip, in order; "From library" keeps the picker. Save unchanged (`assets.require` per id, FR-PARTY-02). A pasted image never changes the text (OQ-PARTY-21). Dedupe is the caller's (seams S5): an id already in the strip (same bytes → same id) is not added again (handout ids stay unique, FR-PARTY-02); hint "Already in this handout" (`party-editor-duplicate`). | Amends FR-PARTY-15 |
| FR-PARTY-40 | Fixtures `handout-attachment` (an attachment-only image in a new unshared handout h6) and `handout-present-1` (h2 presented to player-1), bundle **`party-s5`** (§13). Patches only (seams S10); `fixtures:reset-load party-s5` works from empty and is deterministic. | ADR-0017 |

### 6.7 Sprint 6: Companions tab

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-41 | **Companions tab** (#252: pets "listed in the Party window"): `party.board` tabs are **Handouts, Inventory, Loot, Companions** (OQ-PARTY-24; Loot stays right of Inventory, FR-PARTY-29). Tab memory (FR-PARTY-11) accepts `companions`. Lists every pet the viewer receives ([FR-ENT-37](entities.md#6-functional-requirements): the DM and the owner every pet; **other players only present pets** (in a running fight, or with an unhidden token on the active scene), redacted; OQ-PARTY-26), grouped by owner PC (header: PC name + the owner player's colour dot, [FR-CAMP-29](campaign-management.md#6-functional-requirements)), groups by PC name, rows by name. | #252 |
| FR-PARTY-42 | **Row**: portrait / token art / initials, name, turn mode icon (as [FR-CBT-118](combat-tracker.md#6-functional-requirements)), "In combat" Badge while it's an active combatant. **Health:** owner and DM "45 / 59" with the HP bar (from the combatant while in a fight, else the pet row); other players the band Badge (healthy / bloodied / down; from the redacted pet, or the combatant's band in a fight) (OQ-CBT-80). **Card** button (owner, DM) → opens `charx.companion` on it ([FR-CHARX-59](character-sheet-full.md#6-functional-requirements)). DM also sees the base ("Owlbear", muted, from `derivedFromId`). | |
| FR-PARTY-43 | **DM**: header **New pet…** → entities' dialog ([FR-ENT-32](entities.md#6-functional-requirements)); row menu **Rename**, **Turn mode ▸** (three radio items), **Owner…** (PC Select), **Open NPC sheet** (FR-CHARX-31), **Release…** (AlertDialog "Owlbear becomes a plain creature. Mira loses its card." → `PUT` with `companionOf: null`, [FR-ENT-33](entities.md#6-functional-requirements)). Rename, mode and owner send entities' `PUT` with the loaded fields (whole replace). While the pet is in a fight: Owner… and Release… disabled with Tooltip "Dismiss it from the fight first". Reject → inline; lost request → Toast "Connection lost — check the pet before trying again". | |
| FR-PARTY-44 | **Empty and other states**: no pets → "No companions yet" (players: "… — your DM can give you one"); a muted footer "Summons show in Initiative" while a fight runs; disconnected: last list, actions disabled; a pet released or reassigned while shown → the row moves group or leaves (live upsert / delete). | |
| FR-PARTY-45 | **No new data**: the tab reads `entity` (pets) and `combatant` rows already in the snapshot (not lazy, unlike handouts); no record type, intent or event of PARTY's. Visibility is entities' (FR-ENT-37) and combat's (FR-CBT-116). | 0 B |
| FR-PARTY-46 | **Layout**: window size unchanged (440×560, min 340×360, FR-PARTY-29's seams S4 width); the four tabs keep their full labels; where they don't fit (the min width, 340 px) the strip scrolls horizontally, never cutting a label (seams S7); rows wrap their badges, never cut a name (as W4's rule). | Seams S4, S7 |
### 6.8 Sprint 6: image search in the editor (track IM)

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-47 | **Editor picker searches and tags.** The editor's `ImageAttach` (FR-PARTY-39; `src/client/dm/features/party-board/Editor.tsx`) gets `context="handout"` ([FR-ASSET-48](assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im)): **From library** opens the picker with the search field, tag filter and tag editor (FR-ASSET-44–47); Upload / drop / paste attachments are tagged **Handouts** server-side (FR-ASSET-41; attachments stay out of the library, #256); an upload made inside From library's picker is listed and tagged Handouts. Draft, dedupe ("Already in this handout"), `max` 10, Save and `assets.require` unchanged. | Amends FR-PARTY-39 |
| FR-PARTY-48 | **Images above the fold** (BL-48, session-sim-9): the editor's order becomes title → **Images** (label with count, strip, attach control, duplicate hint) → body Textarea (+ counter). At `party.handout`'s default size and 1280 × 720 the attach row (Upload, From library) is visible without scrolling, for New and for Edit with 10 images (the strip wraps; the body keeps ≥ 4 visible rows; the editor's ScrollArea scrolls the rest). Paste / drop targets unchanged (the whole editor). The player view's order (images, then text) is unchanged. | OQ-PARTY-28 |

### 6.9 Sprint 7: BL-48 copy and tabs (track FU)

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-49 | **The inventory toast says inventory** (BL-48: "Party loot: Potion of healing ×2" for an item; amends FR-PARTY-19's text and [FR-CMP-41](compendium.md#6-functional-requirements)'s quote): `party.addItem`'s `loot-received` notification text becomes **"Party inventory: ‹name› ×‹qty›"** (`itemAddedText`, `@shared/party-board/format.ts`); coin and loot entries keep [FR-LOOT-13](party-loot.md#6-functional-requirements)'s "Party loot: …". Same kind, audience and payload; old notifications keep their stored text. The tests that pin the old string (`party-board.test.ts`, `e2e/cmp-add-to-party.e2e.ts`) change with it. | BL-48 |
| FR-PARTY-50 | **Tabs keep their state** (BL-48: a half-typed Loot Move form is lost on a tab switch; amends FR-PARTY-11, -29): while `party.board` is open, its tabs (Handouts, Inventory, Loot, Companions) stay **mounted**, the hidden ones `hidden` (as FR-SHELL-36 does for minimised windows), so drafts (Loot add / Move forms, the Inventory Add form, a handout list's scroll) survive switching tabs; closing the window drops them (as today). Hidden tabs take no pointer or key events and aren't focusable. Outcome: type 5 gp and Mira → Party in Loot's Move form, switch to Inventory and back → the draft is still there ([FR-LOOT-29](party-loot.md#6-functional-requirements)). | BL-48 |

- **BL-48 items dropped here, with the reason:** (1) the handout editor's Images picker below the fold: **fixed** in sprint 6 by FR-PARTY-48 (sim-10 d09: "From library" at y 211, visible without scrolling); the walkthrough re-checks it. (12) clipboard paste untested in Firefox / Edge: **dropped as a test change**: the e2e runs Chromium only (adding browsers is a tooling change outside this track), Edge is Chromium (the paste path is the same `ClipboardEvent` code), Firefox gets an optional manual step in the FU walkthrough's U17 instead ([play-shell §13](play-shell.md#13-test-plan); rulings-b #20).

### 6.10 Sprint 8: party summary (track CB)

DM #334 (not open): each PC's HP / AC for players, companions per ADR-0056, monsters never. The window's registration and placement: [play-shell FR-SHELL-140–143](play-shell.md#6-functional-requirements). Content lives in party-board's folder (`Summary.tsx`).

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-51 | **Rows** (`party.summary`, both clients): one row per **player character** the viewer receives (`entity` kind `character`; drafts out, [FR-CHARX-11](character-sheet-full.md#6-functional-requirements); only PCs count, #318). Order: the viewer's own PCs first, then by name (DM: by name); companions are listed after all PC rows, grouped under each owner (integrator, CB3: so 6 PC rows fit the useful 280 × 236). Drafts can only be left out where the viewer holds the draft flag (DM, owner); other players see a draft PC (BL-79). Row (`party-summary-row` + `data-record-id`): portrait / initials, name, the owner's colour dot ([FR-CAMP-29](campaign-management.md#6-functional-requirements)), **HP** "cur / max" + a thin bar in band tone (`hp.full` / `hp.bloodied` / `hp.down`), **temp HP** "+5" when > 0, **AC** (shield icon + number), the death / Down badge as on the token ([FR-CBTX-30](combat-extras.md#6-functional-requirements), [FR-CBT-49](combat-tracker.md#6-functional-requirements)), condition icons from the active effects the viewer already receives (≤ 4 + "+N", FR-CBTX-29's icons; secret ones never), and a turn marker while it is that PC's turn (the viewer's turn field, as [FR-CBT-167](combat-tracker.md#66-sprint-8-order-turn-and-highlight)). **Companions** under their owner PC, indented (`party-summary-companion`): present pets ([FR-ENT-37](entities.md#6-functional-requirements)) and companion combatants of the started encounter the viewer receives; owner and DM see HP "45 / 59" + bar and AC (pet row or `card`), other players the **band** only (ADR-0056 unchanged). **Never** a row for a monster, an NPC ally without an owner, a hidden or `ownerHidden` companion: rows are built from character entities and owned creatures only. **"Monsters never" (#334) reads as: no unowned or hostile creature**; a companion built from a monster definition (Mira's charmed Goblin 2, a summoned Fire Elemental) is listed under its owner per ADR-0056 (band to other players); a creature that turns hostile or loses its owner leaves at once (review-b #24; the DM confirms this reading at the gate, OQ-PARTY-29). | #334 |
| FR-PARTY-52 | **What other players get** (decided #335, [OQ-PARTY-30](#15-open-questions) **A**; [ADR party HP, accepted #335](../architecture/adr/0063-party-hp-visibility.md), **amends #178 G6 / ADR-0036's "No HP, AC"**; docs CB3's merge updates: protocol `entity` rows, data-model §372, FR-ENT-15 / OQ-ENT-15, FR-CHARX-35): entities' other-player character redaction gains **`hpCurrent`, `hpMax`, `tempHp`, `ac`** (`ac` = the sheet's stored AC, `statBlock.ac`, [OQ-PARTY-32](#15-open-questions) **A**). Own PC and the DM: full record, as today. Option B instead adds `band` + `ac`; option C `band` only (the row then shows a band Badge in place of numbers). The leak tests (CHARX / CBTX / CBT scans) switch to the new list. Companion and monster fns unchanged. | ADR-0036, ADR-0024 |
| FR-PARTY-53 | **DM view** (decided #335, [OQ-PARTY-29](#15-open-questions) **A**): the same window in the DM client, from full records; a PC hidden from players (its active combatant hidden, #141) carries the eye-off icon; drafts out. | |
| FR-PARTY-54 | **Click**: a player's own row, or any row for the DM, opens that character's sheet (the sheet's existing open helper; the DM's NPC / character sheet window); other rows have no action, only a Tooltip with the row's figures ("Thorn · HP 10 / 10 + 5 temp · AC 15 · Poisoned"). Keyboard: rows are one tab stop (roving focus inside), Enter opens. | FR-SHELL-84 |
| FR-PARTY-55 | **Live, no new data path**: rows re-render from `entity`, `effect`, `combatant`, `encounter` upserts already sent (damage, heal, sheet edits, temp HP, effects, turns); no PARTY record type, intent, event or signal. A temp HP set now reaches other players as an `entity` upsert (it changed nothing they received before). | 0 intents |
| FR-PARTY-56 | **States**: no PCs → "No player characters yet"; disconnected → last values, figures muted (live-sync banner); reconnect / reload → from the snapshot; a PC deleted or its owner changed → the row leaves or moves (live delete / upsert). | |
| FR-PARTY-57 | **CON-44** (measured, §12): other players' character redactions + 49 B each → **players +343 B** on the heavy harness (7 other PCs), DM 0 B; per HP change other players get the same `entity` upsert as today + 49 B. | measured |
| FR-PARTY-58 | **Layout**: one line per row at the default width (name, HP, temp, AC; conditions on the line if they fit, else a second line); names wrap, never cut (W4 rule); numbers never cut; at the min width (240 px) the bar goes under the name. Checked in a browser, not `bun test` (no layout engine there; review-b #3): `e2e/useful-size.e2e.ts` on `wf-frame-e2e` opens `party.summary` at its useful size (FR-SHELL-141) with fixture **`cb-party-six`** (6 PCs, worst-width figures) and asserts `scrollHeight ≤ clientHeight` and every PC row visible, names and figures whole. | |

### 6.11 Sprint 9: Party Manager (track PM)

DM #338 (not open). The window's registration, size row and the layout migration are play-shell's ([FR-SHELL-155–157](play-shell.md#6-functional-requirements)); window memory applies to it like any window. Retired here (IDs kept): FR-PARTY-41's **Companions tab** (its rows, actions and visibility move into the Party status tab, FR-PARTY-61, -62); the **`party.summary` window** of FR-PARTY-51–58 (its rows and rules move into the tab unchanged; FR-PARTY-58's check moves with them, FR-PARTY-63).

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-59 | **Renamed "Party Manager"** (both clients): window title and launcher label (FR-SHELL-156). Kind `party.board`, test IDs (`party-board`, `party-tab`, …), `openPartyTab` and the tab-memory key stay. Copy that names the window changes with it: the present popup's "Open in Party" → **"Open in Party Manager"** (FR-PARTY-36, `party-present-open-board`); the viewer's empty text → "Open a handout from Party Manager."; combat's DM pet-owner hint "Change a pet's owner in the Party window" → "… in Party Manager" (`companion-menu.tsx`, one string, assigned to PM2); any other user-visible "Party window" / "Party board" string the build finds (grep, listed in the PR). | #338 |
| FR-PARTY-60 | **Tabs** (decided #339, OQ-PARTY-33 **A**): **Party status · Handouts · Inventory · Loot**, then RS's tabs (OQ-PARTY-37). Labels exactly so. **Tab memory** (FR-PARTY-11, key `pp.party.tab.v1.<campaignId>.<dm \| playerId>` unchanged): no entry → `status` (the landing tab); stored `companions` → `status`; unknown / invalid → `status` (amends FR-PARTY-29's "unknown → Handouts"); the stored value is checked against the tabs registered for this client (FR-PARTY-67). A remembered tab that is registered but **not visible** for this viewer right now (`visible?(viewer)` false, e.g. RS's Strongholds for a player who sees no stronghold, seams S1) shows Party status instead; the stored value is kept, so the tab comes back once it is visible again. A launcher open shows the remembered tab (decided #339, OQ-PARTY-34 **A**); `openPartyTab(tab)` (FR-PARTY-30) switches as today and accepts `status`. | #338; amends FR-PARTY-11, -29, -41 |
| FR-PARTY-61 | **Party status tab** (`party-summary` list and test IDs kept). PC rows exactly as FR-PARTY-51–56 (order: own PCs first, then by name; DM by name; drafts per FR-PARTY-51; figures per FR-PARTY-52 / ADR-0063; DM eye-off on a hidden PC; click opens the sheet; live from existing upserts). **Companions section** (decided #339, OQ-PARTY-35 **A**): each PC row is followed, indented, by its companions (by name), in the Companions tab's row form (FR-PARTY-42: portrait, name, turn-mode icon, "In combat" Badge, health: owner and DM "45 / 59" + bar, others the band; DM: the base name; **Card** for owner and DM). Which companions: pets per [FR-ENT-37](entities.md#6-functional-requirements) (DM and owner every pet, a hidden one with eye-off on the DM; other players present pets only, redacted) and summons while they are combatants (FR-CBT-116), as Party status lists them today. A companion whose owner PC has no row for this viewer (a draft left out, owner deleted) is listed last under a muted "Other companions". **A pet hidden while present** (its token hidden, ADR-0056): other players don't get it (no row); its owner sees it with numbers and **no** eye-off; the DM sees it with eye-off. This fixes sim-12's "the DM's own Party status drops a hidden companion" (the DM now reads every pet, as the Companions tab did). *(Sprint 10 H2, 2026-10-24, BL-104 ruling, leak-safe.)* A pet whose combatant the DM hid in a fight keeps **In combat** (and the eye-off) for the DM only; its owner still lists it with the pet row's numbers but **no In combat**: ADR-0056 sends a hidden combatant to no player, the owner included, so the owner's client can't know and FR-PARTY-65 adds no data (test `FR-PARTY-61 BL-104 a pet hidden in the fight`). *(Sprint 10 T2, BL-114, DM #343: other players' clients no longer even hold the hidden pet's redacted `entity` row: it is deleted on hide and comes back on show, FR-ENT-37; no change to the rows shown.)* | #338; ADR-0056, ADR-0063 |
| FR-PARTY-62 | **Companion actions in the tab** (moved from FR-PARTY-43, -44): DM: a **New pet…** Button in the tab's header row (`party-companion-new`) → FR-ENT-32's dialog; the pet row menu (Rename, Turn mode ▸, Owner…, Open NPC sheet, Release…) unchanged, also its in-fight disabling and rejects; summons get no menu (Initiative owns them). Owner and DM: Card → `charx.companion`. Disconnected: last list, actions disabled. No companions → nothing under the PCs (no empty line); no PCs → "No player characters yet" (FR-PARTY-56). The "Summons show in Initiative" footer goes (summons are listed). | #338 |
| FR-PARTY-63 | **Size and layout** (FR-SHELL-156; decided #339, OQ-SHELL-78 **A**): default **550 × 560** (band-capped), useful **440 × 400**, min **340 × 360**. *(Sprint 10 H2, 2026-10-24, BL-106, DM #341: default **600 × 560**, band-capped; useful and min unchanged; the DM opens it at 600 at its band height (BL-104, FR-SHELL-97's L1 note) and a second window beside it shrinks it to 440 rather than putting it away (L3s).)* At ≥ 440 px a PC row is one line (FR-PARTY-58) and a companion row one line (name, mode icon, health, Card); at the min width rows wrap per FR-PARTY-58 and the tab strip scrolls sideways per FR-PARTY-46. FR-PARTY-58's browser check moves to the tab: `useful-size.e2e.ts`'s `party.board` case at its useful size on `wf-frame-e2e` + `cb-party-six` (Party status tab: **every PC row and its companion rows whole**; labels Party status, Handouts, Inventory, Loot whole). PM2 measures it on `wf-frame-e2e` (whose pets sit between the PC rows) and raises the useful height, band permitting, if they don't fit (review-b ruling 16). | #338 |
| FR-PARTY-64 | **`party.summary` goes** (FR-SHELL-157): its `defineWindow` (`window.ts`), its line in each `windows.ts`, its launcher button. `Summary.tsx` becomes the tab body (`StatusTab.tsx`, no window wrapper). `party.board` declares `absorbs: ["party.summary"]` with `onAbsorb` choosing `status` (FR-SHELL-155): a browser that had Party status open or minimised finds Party Manager in that state on the Party status tab after its next load. `openPartyTab("status")` is the entry point for others (SP's palette). | #338 |
| FR-PARTY-65 | **No new data, intent, event or visibility** (decided #339, OQ-PARTY-36 **A**): each tab shows exactly what it shows today (table in §7). The tab reads `entity`, `effect`, `combatant`, `encounter` rows already sent; the leak scans of CB3 (`FR-PARTY-52 party summary per player`, `… monsters never`) and the Companions tab (FR-PARTY-42's band for others) run against the tab. 0 B. | 0 B |
| FR-PARTY-66 | **Tabs stay mounted** (FR-PARTY-50) for the new list; Party status mounts first. Outcome: a Loot Move draft survives Loot → Party status → Loot. | FR-PARTY-50 |
| FR-PARTY-67 | **Tab registry** (seams S1; OQ-PARTY-37 settled): new `src/client/common/features/party-board/party-tabs.ts`, **append-only** (AGENTS §9.9 row at integration), created by PM2. Entry = **`{ id, label, order, visible?(viewer), render }`**: `visible` (absent = always) hides a tab for a viewer (client role, player id, the store) and is re-read on store changes; `render(parts)` gets the client's parts (each board window passes its own: DM handout list, DM companion menu; RS adds its own keys). Rendered in `order`, visible ones only. PM2 registers `status` (10), `handouts` (20), `inventory` (30), `loot` (40); RS appends `reminders` (50), `strongholds` (60). Tab memory accepts any registered id; an invisible one falls back to Party status (FR-PARTY-60). Six labels at 550 px: the strip scrolls (FR-PARTY-46). **Amended 2026-12-22 ([#491](../decisions-log.md)):** **Sessions** joins at order 45, right after Loot, and the board tells each tab whether it is in view ([session-timeline](session-timeline.md#6-functional-requirements) FR-TLINE-04, -05). | seams S1 |

### 6.11 Sprint 9: Reminders and Strongholds tabs (track RS)

BL-73 (decided): the Party Manager has a **Reminders** tab and a **Strongholds** tab. PM owns the window, its name, size and the tabs before these (Party status first, then Handouts, Inventory, Loot; Companions inside Party status); RS **appends** two entries to PM2's `party-tabs.ts` registry once PM1 and PM2 merge (seams S1).

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-71 | **Two tabs appended** (seams S1) to PM's append-only tab registry `src/client/common/features/party-board/party-tabs.ts` (created by PM2; entry `{id, label, order, visible?(viewer), render}`; PM's tabs Party status 10, Handouts 20, Inventory 30, Loot 40): **Reminders `order: 50`** (RS1) and **Strongholds `order: 60`** (RS2), one line each. Resulting list: Party status, Handouts, Inventory, Loot, Reminders, Strongholds. Last-used tab memory (PM's) accepts `reminders` and `strongholds`; a stored id that is unknown or currently not visible → **Party status** (S1). Tabs stay mounted while the window is open (FR-PARTY-50), so a half-typed reminder editor survives a tab switch. | BL-73; S1 |
| FR-PARTY-72 | **Strongholds tab per viewer** (OQ-HOLD-07 A, DM #339; S1): the entry's `visible?(viewer)` is true for the DM always and for a player **only while they receive ≥ 1 `stronghold-index` row** (the snapshot's small index, [FR-HOLD-01](strongholds.md#6-functional-requirements), review ruling 6; live upserts / deletes keep it current, no load needed). A stored `strongholds` tab with none visible → Party status (S1). There is no Strongholds launcher window ([FR-SHELL-172](play-shell.md#6-functional-requirements)). | DM #339 |
| FR-PARTY-73 | **Hosted content**: Reminders = REM's `RemindersTab` ([FR-REM-17–26](reminders.md#6-functional-requirements)); Strongholds = HOLD's list ([FR-HOLD-22](strongholds.md#6-functional-requirements)). PARTY adds no record type, intent or event for them. | |
| FR-PARTY-74 | **Loading** (ADR-0045): opening the Party Manager loads **nothing** for RS (FR-PARTY-72 reads `stronghold-index` from the snapshot); mounting Strongholds loads `stronghold` (realistic ≈ 9 KB, ≤ 378 KB at the caps); mounting Reminders loads `reminder`. Once per snapshot generation; after a reconnect / resync the open window reloads both (FR-SYNC-37). Skeleton while loading; reject → inline Retry. | 0 B snapshot |
| FR-PARTY-75 | `openPartyTab(tab)` ([FR-PARTY-30](#66-sprint-5-loot-tab-present-uploads)) accepts `reminders` and `strongholds`. Callers: the sheet's Reminders section "Open in Party Manager" ([FR-CHARX-103](character-sheet-full.md#6-functional-requirements)) and the Stronghold window's "All strongholds" link ([FR-HOLD-24](strongholds.md#6-functional-requirements)). | |
| FR-PARTY-76 | **Layout at 550 px** (PM's default width; seams S1): the six tab labels keep their full text (≈ 540 px by estimate at 14 px with 12 px padding each); whenever they don't fit (550 px included if the estimate is short, the min width, a user-narrowed window), the strip **scrolls** horizontally and never cuts or abbreviates a label (FR-PARTY-46's rule). Checked in a browser (no layout engine in `bun test`): an e2e on `rs-e2e` opens the Party Manager at its default size and at its min width (DM, and a player with a visible stronghold) and asserts every label whole (no ellipsis, `scrollWidth` of each label ≤ its box) and the Strongholds tab reachable by scrolling the strip; it records the strip's measured width at 550 px in the report. **Amended 2026-12-22 ([#491](../decisions-log.md)):** seven tabs with Sessions; the strip still scrolls and never cuts a label, with the character sheet's ‹ › arrows where tabs are out of view ([session-timeline](session-timeline.md#6-functional-requirements) FR-TLINE-05). | S1 |
| FR-PARTY-77 | **Inventory = the party's rows only**: the Inventory tab lists `party-item` rows without `strongholdId`; Stores rows show only in their Stronghold window ([FR-LOOT-36](party-loot.md#6-functional-requirements)). Take / Give… and caps unchanged for the party. **Amended 2026-12-22 ([#491](../decisions-log.md)):** Stores rows in the Stronghold window name their session too ([session-timeline](session-timeline.md#6-functional-requirements) FR-TLINE-21). | |
| FR-PARTY-78 | **Test IDs**: `party-tab` `data-value="reminders"` / `"strongholds"`; tab content uses REM's `rem-*` and HOLD's `hold-*` IDs. | AGENTS §9.5 |

**Rest the party (DM request 2026-10-29)**

| ID | Requirement | Notes |
|---|---|---|
| FR-PARTY-79 | **Rest the party…** (DM only): a small header button on the Party status tab, before New pet…, disabled while disconnected. Opens a Dialog "Rest the party": **Short rest · Long rest** (CHARX's segmented choice, Short selected), the reset line and the encounter warning ([FR-CHARX-123](character-sheet-full.md#6-functional-requirements)), a **checklist of the campaign's characters** by name, all ticked (a character added while open is ticked), Cancel and the confirm (label = the kind; disabled with none ticked). Confirm → **one** `char.rest {characterIds: ticked, kind}` ([FR-CHARX-121](character-sheet-full.md#6-functional-requirements)); success closes the Dialog (no one rested → Toast "Nothing to reset"); a reject keeps it open with a Toast. Players see the results through normal sync (their sheet, Party status HP). Test IDs: `party-rest-open`, `party-rest-dialog`, `party-rest-kind` (+ `data-value`), `party-rest-text`, `party-rest-warning`, `party-rest-character` (+ `data-record-id`, `data-state` checked / unchecked), `party-rest-cancel`, `party-rest-confirm`. | No new record, field or event of PARTY |

## 7. UI/UX notes

Per [visual-direction](../design/visual-direction.md): shadcn Tabs, Input, Textarea, Button, Badge, Dialog, RadioGroup, Checkbox, ScrollArea, Toast, Skeleton. Dark only. No custom styling.

- **States:** empty texts per FR-PARTY-12/13/24; loading = Skeleton rows (FR-PARTY-10); load error = inline Retry; disconnected = last view + reconnect banner, every form and action disabled; unshared = "No longer shared".
- **DM view:** every handout incl. unshared prep; editor, Share…, Unshare, Delete; inventory with Add / Edit / Remove / Move; `loot.log` gains Split… and item rows. The DM's own `all` notifications toast (as loot).
- **Player view:** only handouts shared with them, New / Updated marks, read-only viewer; inventory with Take / Give…; `loot.log` shows item rows. Toast per handout shared with them, none on unshare or edit.
- **Test IDs** (AGENTS §9.5, prefix `party-`): `party-board`, `party-tab` + `data-value`, `party-loot-link`, `party-handout-list`, `party-handout-empty`, `party-handout-row` + `data-record-id` + `data-shared` (`none|all|players`) + `data-new`, `party-handout-new`, `party-handout-menu`, `party-handout-unshare`, `party-handout-delete`, `party-handout-delete-confirm`, `party-handout-view` + `data-record-id`, `party-handout-title`, `party-handout-body`, `party-handout-image` + `data-record-id` (asset id), `party-handout-gone`, `party-handout-loading`, `party-handout-retry`, `party-handout-edit`, `party-editor-title`, `party-editor-body`, `party-editor-add-image`, `party-editor-image` + `data-record-id`, `party-editor-save`, `party-editor-cancel`, `party-editor-error`, `party-share-open`, `party-share-everyone`, `party-share-mode` + `data-value`, `party-share-player` + `data-record-id`, `party-share-submit`, `party-share-error`, `party-share-hint`, `party-item-list`, `party-item-empty`, `party-item-row` + `data-record-id`, `party-item-take`, `party-item-give`, `party-item-qty`, `party-item-target` + `data-value`, `party-item-source` + `data-record-id`, `party-item-submit`, `party-item-error`, `party-item-add-name`, `party-item-add-qty`, `party-item-add-notes`, `party-item-add-submit`, `party-item-edit`, `party-item-remove`, `party-item-target-option`, `party-item-cancel`, `party-item-add-error`, `party-item-edit-name` / `-qty` / `-notes`, `party-item-name`, `party-item-count`, `data-character-id` on sources (P4 build, #234); in `loot.log`: `loot-split-open`, `loot-split-coin` + `data-value`, `loot-split-character` + `data-record-id`, `loot-split-preview`, `loot-split-submit`, `loot-split-error`; `loot-entry` gains `data-kind="item"`.
- *(S5)* **Loot tab:** `party-tab` `data-value="loot"`; LOOT's `loot-*` IDs inside it, unchanged; `party-loot-link` gone (a test asserts its absence).
- *(S5)* **Present, DM:** Share dialog checkbox; "Open on screens…" in the row menu and viewer; "On screen: 2" Badge (muted while 0 is never shown); "Close on all screens". **Player:** the popup is a shadcn Dialog (modal, centred, max 90 vw × 90 vh), title in the header, Close focused, "Open in Party" secondary. No popup on the DM client.
- *(S5)* **Editor:** the attach control sits at the end of the images strip ("Upload", "From library", hint "or drop / paste an image"); progress and errors under the strip (ASSET §7). States as FR-PARTY-15.
- *(S6)* **Companions tab:** **DM view:** every pet with HP numbers, New pet…, row menu; **player view:** every pet, own with HP + Card, others with a band. **Test IDs:** `party-tab` `data-value="companions"`, `party-companions`, `party-companions-empty`, `party-companion-group` (+ `data-record-id` = PC id), `party-companion-row` (+ `data-record-id` = pet id, `data-in-combat`), `party-companion-hp` (+ `data-value`), `party-companion-band` (+ `data-value`), `party-companion-card`, `party-companion-new`, `party-companion-menu`, `party-companion-rename`, `party-companion-mode` (+ `data-value`), `party-companion-owner`, `party-companion-release`, `party-companion-release-confirm`, `party-companion-npc-sheet`.
- *(S6)* **Editor:** Images block directly under the title, body below it (FR-PARTY-48); From library opens ASSET's picker with search + tag chips (ASSET §7). Test IDs unchanged (`party-editor-*`, `asset-attach*` with `data-owner="party-editor"`; the picker's `asset-picker` gains `data-context="handout"`).
- *(S5)* **Test IDs:** `party-share-present`, `party-share-present-names`, `party-present-open` (row menu / viewer) + `data-record-id`, `party-present-dialog`, `party-present-mode` + `data-value` (`all|players`), `party-present-player` + `data-record-id`, `party-present-submit`, `party-present-error`, `party-present-count` + `data-value` (n), `party-present-close-all`; player popup `party-present-popup` + `data-record-id` (handout id) + `data-present-id`, `party-present-title`, `party-present-image` + `data-record-id` (asset id), `party-present-prev`, `party-present-next`, `party-present-page`, `party-present-body`, `party-present-loading`, `party-present-retry`, `party-present-close`, `party-present-open-board`. Editor: ASSET's `asset-attach*` with `data-owner="party-editor"`, plus `party-editor-duplicate` (seams S5).
- *(S9)* **Reminders tab:** **DM view:** Party group, then every character (empty ones collapsed), DM-only rows with eye-off, Add everywhere; **player view:** Party + own characters, each with its read-only effects line ([REM §7](reminders.md#7-uiux-notes)). **Strongholds tab:** DM: every stronghold, "DM only" Badges, New stronghold; players: shown strongholds only, the tab absent while there are none ([HOLD §7](strongholds.md#7-uiux-notes)).
- *(S8)* **Party status** (`party.summary`): a dense list, one line per PC (portrait, name + colour dot, HP "38 / 52" with a thin band-tone bar, "+5" temp, shield "15", death / Down Badge, condition icons), companions indented under their owner in muted type. **Player view:** own PCs on top in full; other PCs with the figures OQ-PARTY-30 picks; companions per ADR-0056 (own numbers, others a band). **DM view:** every PC, hidden ones with eye-off. A small turn marker on the PC whose turn it is. No editing in the window (HP stays on the sheet / Initiative / token). Test IDs: `party-summary` (list), `party-summary-row` (+ `data-record-id`), `party-summary-hp` (`data-value` = "cur/max" or band), `party-summary-temp`, `party-summary-ac`, `party-summary-companion` (+ `data-record-id`), `party-summary-empty`.
- *(S9)* **Party Manager** (no new styling; shadcn Tabs, as today): title "Party Manager"; tab strip **Party status · Handouts · Inventory · Loot**. Party status tab: a header row (DM: "Rest the party…" and "New pet…" at the right, FR-PARTY-79), then the PC list; under each PC row its companions, indented one step, in muted type (the Companions tab's row form); "Other companions" last if any. At 550 px everything is one line per row. **Per-tab views** (unchanged, FR-PARTY-65):

| Tab | DM | Player |
|---|---|---|
| Party status | every PC (hidden ones eye-off, drafts out), full figures; every pet incl. hidden (eye-off), summons in a fight; New pet…, row menus, Card | own PCs first, then other PCs with HP / temp HP / AC (ADR-0063); own pets + summons with numbers and Card; other players' present pets and summons with a band; never a monster |
| Handouts | every handout, editor, Share…, present (FR-PARTY-12) | handouts shared with them, New / Updated (FR-PARTY-13) |
| Inventory | Add / Edit / Remove / Move | Take / Give… |
| Loot | party-loot's DM body (add, Split…, log) | party-loot's player body |

- *(S9)* **Test IDs:** `party-tab` `data-value="status"` (new), `"companions"` retired; inside the tab the `party-summary-*` IDs (FR-PARTY-51) and, per companion row, the Companions tab's `party-companion-row` (+ `data-record-id`, `data-in-combat`), `party-companion-hp`, `party-companion-band`, `party-companion-card`, `party-companion-menu` … (FR-PARTY-41's list), grouped by `party-companion-group` (+ `data-record-id` = PC id; the group wraps the PC row and its companions); `party-companion-other` (the "Other companions" group); `party-companion-new` in the header. `party-summary-companion` retires (the companion rows carry `party-companion-row`).

## 8. Data model

> **Amended 2026-12-22 ([#491](../decisions-log.md)):** `party_item` and its record gain `awardedAt` ([session-timeline](session-timeline.md#8-data-model)).

| Entity | Field | Type | Notes |
|---|---|---|---|
| Handout (`handout`) | id, campaignId, seq | ID, ID → Campaign, int | `env.ctx.ids`; seq = DB order |
| | title | text 1–80 | Plain text |
| | body | text 0–10 000 | Only in `handout-body` |
| | imageAssetIds | **JSON leaf**, 0–10 asset IDs | Each via `assets.require` |
| | sharedWith | **JSON leaf** `{mode: none \| all \| players, playerIds: ID[] ≤ 20}` | The only visibility input (FR-PARTY-07); `none` = unshared |
| | rev | int ≥ 1 | +1 per content update (New / Updated marks) |
| | createdAt, updatedAt, sharedAt | timestamp ×2, timestamp \| null | `sharedAt` set when someone gains access |
| Party item (`party-item`) | id, campaignId, seq | ID, ID, int | ≤ 60 per campaign |
| | name, qty, notes | text 1–60, int 1–9 999, text 0–120 | Merge key (name ci, notes) |
| | createdAt, updatedAt | timestamp ×2 | |
| Loot entry (`loot-entry`, LOOT-owned) | kind | + `item` | FR-PARTY-25 |
| | qty | int 1–9 999 \| null | New column; item rows only |
| *(S5)* Handout present (`handout-present`) | id, campaignId | ID (`env.ctx.ids`, new per present), ID → Campaign | FR-PARTY-31 |
| | handoutId | ID → Handout (cascade delete) | Can see it, FR-PARTY-35 |
| | playerId | ID → Player | **Unique `(campaignId, playerId)`**: one open present per player |
| | presentedAt | timestamp | `env.ctx.clock`; order of the DM's "On screen" names |

- **Relations:** campaign 1–n handout, 1–n party item. Handout → assets by ID (no FK, assets have no delete). `sharedWith.playerIds` → players (no delete in MVP, OQ-CAMP-08). A move's sheet side lives in CHARX's `creature-sheet.items` JSON leaf.
- **Derived values:** player share label, New / Updated marks (client, localStorage seen revs), split shares and preview, item-row text (`@shared/party-board`).
- **Persisted runtime state:** none beyond rows. Seen revs are browser-only (never sent). Indexes: `handout (campaignId, seq)`, `party_item (campaignId, seq)`.
- **Later (additive):** `party_item.itemRef` (OQ-PARTY-13), `handout.folder`, player pins.
- *(S5)* **Relations:** handout 1–n present (≤ 1 per player); player 1–0..1 present. **Derived:** "On screen: n" and names (DM client, from the rows); the player popup's content (lazy handout loads). **Persisted runtime state:** present rows until closed (by the player, the DM, or access loss). Index: unique `handout_present (campaignId, playerId)`, plus `(handoutId)`. Attachments are `asset` rows with `listed = false` ([ASSET §8](assets-pipeline.md#8-data-model)); handouts reference them like any asset.
- *(S8)* **No new table, column or record type.** The party summary reads `entity` (characters, pets), `effect`, `combatant`, `encounter`. Changed: entities' **other-player character redaction** gains `hpCurrent`, `hpMax`, `tempHp`, `ac` (FR-PARTY-52, option A; B: `band`, `ac`; C: `band`). Derived (client): row order, band tone and bar fraction, the turn marker. Browser-only: the window's geometry (shell).

- *(S9)* **No new table, column or record type.** Tab memory values change (`status` new, `companions` retired; FR-PARTY-60); the `party.summary` layout entry is absorbed by `party.board` (browser only, FR-SHELL-155). Tab registry entries are client code (FR-PARTY-67), never sent or stored.

## 9. API & events

**REST:** none (images upload through the existing DM asset upload). *(S6: the Companions tab calls entities' `POST /api/pets` and `PUT /api/entities/:id`; PARTY adds no route, intent, record type or event, FR-PARTY-45.)*

**Record types** (campaign scope)

| Type | Data | DM | Player | Snapshot |
|---|---|---|---|---|
| `handout` | `{id, campaignId, seq, title, imageAssetIds, sharedWith, rev, createdAt, updatedAt, sharedAt}` | full | FR-PARTY-07: hidden, or redacted `sharedWith {mode}` | **lazy `"all"`**; `sync.load` |
| `handout-body` | `{id, campaignId, body, rev, sharedWith}` | full | hidden, or full minus `sharedWith` | **lazy `"ids"`**; `sync.load {ids}` |
| `party-item` | `{id, campaignId, seq, name, qty, notes, createdAt, updatedAt}` | full | full | **lazy `"all"`**; `sync.load` |
| `loot-entry` (LOOT) | + kind `item`, `qty` | full | full | unchanged window 100 |
| *(S5)* `handout-present` | `{id, campaignId, handoutId, playerId, presentedAt}` | full | own row only (FR-PARTY-31) | **yes** (≤ 20 DM, ≤ 1 player) |

**WS intents** (none optimistic)

| Intent | Who | Validation / ownership | Result |
|---|---|---|---|
| `party.createHandout {title, body, imageAssetIds}` | DM | FR-PARTY-02; cap → `conflict` | `{handoutId}` |
| `party.updateHandout {handoutId, title, body, imageAssetIds}` | DM | FR-PARTY-02; `not_found` | — |
| `party.shareHandout {handoutId, sharedWith}` | DM | FR-PARTY-05 (share and unshare) | — |
| `party.deleteHandout {handoutId}` | DM | `not_found` | — |
| `party.addItem {name, qty, notes}` | DM | FR-PARTY-18; caps → `conflict` | `{itemId}` |
| `party.editItem {itemId, name, qty, notes}` | DM | FR-PARTY-18, 20 | — |
| `party.removeItem {itemId, qty}` | DM | FR-PARTY-21 | `{entryId}` |
| `party.moveItem {from, to, qty, itemId?, rowId?}` | DM, player | FR-PARTY-22, 23 | `{entryId}` |
| `loot.split {characterIds, cp?…pp?}` | DM | FR-PARTY-26 | `{entryIds}` |
| `sync.load {type, ids?}` (ADR-0045) | DM, player | lazy types only; `invalid` / `forbidden` per [FR-SYNC-31](live-sync.md) | `{records}` |
| *(S5)* `party.shareHandout {…, present?}` | DM | FR-PARTY-33 | — |
| *(S5)* `party.presentHandout {handoutId, to}` | DM | FR-PARTY-32 | `{presentIds}` |
| *(S5)* `party.closePresent {presentId} \| {handoutId}` | player (own `presentId`), DM | FR-PARTY-34 | — |

Players sending a DM-only intent → `forbidden`, no change.

**WS events** (domain events; generic record changes; all logged; none undoable or transient)

| Event | Payload | Changes | Visibility rule |
|---|---|---|---|
| `HandoutCreated` | `{handoutId}` | handout, handout-body | FR-PARTY-07: DM only (unshared) |
| `HandoutUpdated` | `{handoutId, rev}` | handout; handout-body if body changed | FR-PARTY-07: DM + players it is shared with |
| `HandoutShared` | `{handoutId, before, after}` (`sharedWith` values; also on unshare) | handout, handout-body | FR-PARTY-07 per side: gainers upsert, losers delete, others nothing. Payload reaches clients only as filtered record changes |
| `HandoutDeleted` | `{handoutId}` | handout, handout-body → null | DM + players it was shared with (delete) |
| `NotificationCreated` (`handout-shared`) | per NOTE | notification | FR-NOTE-06: audience `all` or the gainer only |
| `PartyItemAdded` / `PartyItemEdited` / `PartyItemRemoved` | `{itemId, …}` | party-item; loot-entry (add, remove) | DM + every player of the campaign |
| `NotificationCreated` (`loot-received`, item add) | per NOTE | notification | all |
| `ItemMoved` | `{entryId, from, to, name, qty}` | party-item, creature-sheet(s), loot-entry | party-item, loot-entry: everyone; creature-sheet: CHARX's fn (owner + DM full; others summary) |
| `CoinSplit` | `{entryIds, characterIds, shares}` | loot-entries, party-pot, wallets | everyone (LOOT-10) |
| *(S5)* `HandoutPresented` | `{handoutId, playerIds}` | handout-present (each target's old row deleted, new row upserted) | FR-PARTY-31: DM all; each target only their own rows; other players at most an empty-change frame (cause name only, as every event; payload never on the wire) |
| *(S5)* `HandoutPresentClosed` | `{handoutId, playerIds, by}` | handout-present → null | DM; each closed player their own delete |
| *(S5)* `HandoutShared` / `HandoutDeleted` | unchanged | + handout-present deletes for losers (FR-PARTY-35) | as above, per row |

- Each event is its own `event` frame, before the sender's `ack` ([FR-SYNC-14](live-sync.md#6-functional-requirements)). Notifications follow their command's event in the same transaction.
- *(S9)* **Reminders / Strongholds tabs: no PARTY record type, intent or event.** They read REM's `reminder` and HOLD's `stronghold` (both lazy; visibility FR-REM-13, FR-HOLD-08). `party-item` gains `strongholdId?` and `party.addItem` an optional `holder` ([LOOT FR-LOOT-36, -37](party-loot.md#6-functional-requirements)); player redaction hides Stores rows of a DM-only stronghold (FR-LOOT-32).
- *(S8)* **Party summary: no REST route, intent, event or signal.** Visibility rule per field it reads: `entity` character, DM full, owner full, **other players the whitelist + `hpCurrent`, `hpMax`, `tempHp`, `ac`** (option A; [ADR-0063](../architecture/adr/0063-party-hp-visibility.md)); pet entity and companion `combatant` per ADR-0056 (owner numbers, others band, hidden / `ownerHidden` → nothing); monster `combatant` per FR-CBT-37 (band, never shown in this window); `effect` per FR-CBTX-31. Existing events that now carry the new keys to other players: `AttackApplied`, `HpApplied`, `CharacterHpAdjusted`, `CombatEntryUndone`, `TempHpSet`, `DeathSaveRolled` (heal at 20), `EntityUpdated` / sheet edits of `hpMax` / `ac`.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Create / edit / share / unshare / delete handout | ✓ | ✗ | role (`forbidden`); campaign (`not_found`) |
| See a handout (list, body, images) | all | `all` or listed | FR-PARTY-07, every path |
| Add / edit / remove party item; split pot | ✓ | ✗ | role |
| Move item: own character → party / other character; party → own | ✓ | ✓ | FR-PARTY-23 at commit |
| Move item: any other | ✓ | ✗ | `forbidden` |
| See party inventory, item log | all | own campaign | scope gate |
| *(S5)* Present a handout / close all its presents | ✓ | ✗ | role (`forbidden`); targets can see it (`conflict`) |
| *(S5)* Close a present | any | own row only | `not_found` for another player's row |
| *(S5)* See presents | all rows | own row only | FR-PARTY-31 |
| *(S5)* Upload / paste handout images | ✓ | ✗ (no editor) | DM upload route ([FR-ASSET-01](assets-pipeline.md#6-functional-requirements)); `assets.require` at save |

*(S6)* Companions tab: see pets — DM all with HP, players all (own with HP, others a band); New pet…, rename, mode, owner, release — DM only (entities' REST, DM secret); Card — DM any, owner own.

*(S9)* Reminders / Strongholds tabs: see — per [REM §10](reminders.md#10-permissions) and [HOLD §10](strongholds.md#10-permissions); the Strongholds tab itself — DM always, a player while they see ≥ 1 stronghold (FR-PARTY-72).

*(S8)* Party status: see every PC's figures — DM full; players own full, others per OQ-PARTY-30 (A: HP, temp HP, AC); open a sheet from a row — DM any, player own; no edits in the window.

*(S9)* Party Manager: no permission change; each tab keeps its rules (Party status as FR-PARTY-52–54, companions as FR-PARTY-42, -43: only the DM makes, edits and releases pets; Card for owner and DM).

## 11. Edge cases & failure modes

- *(S9)* **Reminders / Strongholds tabs.** *Reconnect:* the snapshot purges `reminder` / `stronghold` rows; the open window reloads both (FR-PARTY-74), drafts in mounted editors kept. *A stronghold hidden while a player is on the Strongholds tab:* its row leaves; the last one → the tab disappears and the window falls back to the first tab. *DM disconnect / crash:* as REM §11 / HOLD §11 (every change is one command). *Leaks:* none new in PARTY (it hosts REM / HOLD content only).
- *(S8)* **Party summary.** *Player disconnect / reconnect:* last figures, muted; the snapshot rebuilds every row. *DM disconnect:* nothing changes (no DM action). *Server crash:* nothing of its own; every figure comes from a command's committed rows. *Concurrent:* two HP changes in a row arrive as two upserts; the row shows the latest. *Hidden PC (#141):* under OQ-PARTY-31 A its figures still reach other players (as `down` and `deathState` do today); B hides them with a server-written copy flag. *Leak:* a monster's or another player's companion's numbers never reach a player (fns unchanged; leak scan per player). *Owner change:* the row moves to the new owner's "own" group on the next upsert. *A PC in no fight:* row without a turn marker; companions only while present (pets) or in the fight (summons).

- *(S6)* **Companions tab:** *player disconnect / reconnect:* the list rebuilds from the snapshot's `entity` / `combatant` rows; *DM disconnect:* REST independent, a lost `PUT` → Toast (FR-PARTY-43); *crash:* every pet change is one entities transaction; *concurrency:* two DM tabs renaming → last `PUT` wins (whole replace, FR-ENT-11), a name clash → inline `conflict`; a pet joining a fight while its menu is open → Release disables on the combatant upsert; the server refuses anyway (FR-ENT-33). *Leaks:* none new: the tab shows only what entities and combat already send.

- **Player disconnect / reconnect:** lazy rows aren't in the snapshot, and the snapshot purges any lazy rows still in the store (FR-SYNC-37); an open board / viewer reloads (FR-PARTY-10) and gets only what is visible now: a handout unshared while away is simply absent (no delete needed), and a notification's Open for it shows "No longer shared". Missed shares show on the bell (`handout-shared`), no per-item toasts. Seen marks are local and survive.
- **DM disconnect / reconnect:** players unaffected, can keep moving items. DM forms disabled; a lost intent → toast (FR-PARTY-15/24); the reconnect load shows whether it committed.
- **Server crash mid-action:** each command commits with its event-log row, loot entry and notifications or not at all; a move's party row and sheet row change together. After a restart, loads equal the pre-crash state (digest identical).
- **Unshare while open:** delete arrives → "No longer shared" (FR-PARTY-09). Image asset IDs the player already received stay valid (ADR-0023); the Share dialog tells the DM. Unshare racing a body load: the load runs in frame order, so it either predates the unshare (then the delete follows) or omits the id.
- **Concurrency:** commands serialise. Two players taking the last potion → the second gets `not_found` "Item is gone" (row deleted at 0), or `conflict` "Only ‹n› left" if some remain (FR-PARTY-22). DM edits a party row while a player takes from it → whichever commits first; the other rechecks at commit. A sheet row deleted by its owner before a give → `not_found` "Item is gone". Two DM tabs editing a handout → last write wins, the other tab's editor keeps its draft with a hint.
- **Share edge:** sharing with `players` that equals every current player is still `players` (a player added later doesn't get it); the dialog says so. Share to `all` from `players` notifies only the new gainers.
- **Notifications after unshare:** a recipient's history row keeps "New handout: ‹title›" (already seen; OQ-PARTY-15); its Open shows "No longer shared".
- **Campaign switch:** `4409`; the next snapshot and loads are the new campaign's only.
- *(S5)* **Present, player offline / joining later:** the row waits; the popup opens right after their next connect's snapshot, on whichever device connects first, until they close it (OQ-PARTY-19). A player added to the campaign after the present has no row (presents target players at commit). Closing on one device closes it on all (row deleted).
- *(S5)* **Present vs unshare / delete / re-share:** losers' rows go in the same transaction (FR-PARTY-35), so the popup closes with the handout rows; nothing reopens after a reconnect. Present racing an unshare: commands serialise; whichever commits second sees the other's state (`conflict` "share it first", or the row deleted).
- *(S5)* **Present while the popup shows another handout:** one row per player, so the new present replaces the old (FR-PARTY-32); the popup swaps content. Two DM tabs presenting at once: last write wins.
- *(S5)* **Present, crash:** the row commits with its event-log row or not at all; after a restart the snapshot carries the open rows and the popups reopen.
- *(S5)* **Upload, crash or disconnect mid-upload:** ASSET FR-ASSET-07 / -26 (no row without files; the editor keeps its draft; a finished upload adds its image even if the WS dropped meanwhile; Save waits for `live`). An uploaded image that is never saved stays as an unreferenced attachment (no delete, [OQ-ASSET-05](assets-pipeline.md#15-open-questions)).
- **Invalid / malicious input:** over-long fields, control characters, foreign or unknown asset / player / character ids, `rowId` of another sheet, qty 0 / negative / fractional, strict-key violations → `invalid` / `not_found`. Body rendered as text, never HTML (`DiceText` renders text runs only). Inbound frames > 64 KB closed by live-sync: a 10 000-char body is ≤ 30 KB even at 3 B per char.

- *(S9)* **Party Manager.** *Player / DM disconnect:* every tab shows its last view (figures muted, actions disabled, live-sync banner); *reconnect / reload:* rows rebuild from the snapshot, the remembered tab shows (`status` by default); mounted tabs keep drafts across a reconnect (FR-PARTY-66). *Server crash:* nothing of its own; pet actions keep FR-PARTY-43's crash rule. *Old browser state:* stored tab `companions` → Party status; an old layout with `party.summary` open → Party Manager open on Party status, once (FR-PARTY-64). *A pet whose owner PC isn't listed* (draft left out, owner deleted): under "Other companions". *A PC hidden from players:* as FR-PARTY-53 (eye-off on the DM; still listed for others, ADR-0063 (a)). *At 1280×720* Party Manager may open at ≥ 440 px (the ladder) unless the user resized it (window memory).

## 12. Performance & bandwidth

- *(S9)* The two tabs add **0 B** to every snapshot (lazy types). Their loads and events are measured in [REM §12](reminders.md#12-performance--bandwidth) (realistic DM load 17,873 B) and [HOLD §12](strongholds.md#12-performance--bandwidth) (realistic 9,474 B); Stores rows in the `party-item` load: [LOOT §12](party-loot.md#12-performance--bandwidth).
- *(S6, measured with CP's heavy-harness probe, [CBT §12](combat-tracker.md#12-performance--bandwidth))*: the Companions tab adds **0 B** (no record type; it reads `entity` / `combatant` rows); the pet rows themselves are entities' (2,896 B full, 285 B redacted; worst 18 pets, all present: DM +52 KB, a player +13 KB; a pet that isn't present costs other players 0 B).

**CON-44, measured** (throwaway probe on the realistic-heavy harness, `session-sim` + `buildRealisticHeavy`, max-length ASCII; frame bytes as `snapshotSizes`; probe deleted). Board: 30 handouts (20 text, 10 with 3 images; 20 shared with all, 5 with player-1, 5 unshared), 60–100 party items.

| Variant | Heavy DM (base 676,050 B) | Player-1 (25 visible) | Other players (20 visible) |
|---|---|---|---|
| **Lazy (decided, #207)**: handout, handout-body, party-item off the snapshot; `loot-entry.qty` | **+1,100 B** (100 item rows, worst) → 677,150 B, 371,426 B under the 1 MiB ceiling (#208) | +1,100 B | +1,100 B |
| Headers in snapshot (3 images) | +12,932 | +9,912 | +7,632 |
| Headers in snapshot (10 images) | +14,682 | +10,787 | +7,632 |
| + bodies inline at 2,000 / 4,000 / 10,000 chars | +73,322 / +133,322 / +313,352 | +60,237 / +110,237 / +260,262 | +47,892 / +87,892 / +207,912 |
| + 100 max party items in snapshot | +39,915 | +39,915 | +39,915 |

- Seams pass: **no re-measure needed** for PARTY. The rulings change no snapshot byte of ours (lazy types stay off the snapshot; `loot-entry.qty` unchanged). Seams S2 books PARTY at +1,100 B. Gate 1 (#208): ceilings DM **1 MiB** (1,048,576 B), player **512 KiB**; the "≥ 100 KiB DM headroom" guard is dropped. Sprint 3 with every pick measures 712,310 B heavy DM (336,266 B left). PARTY's CON-44 tests assert both ceilings plus PARTY's own bound: `handout`, `handout-body`, `party-item` absent from every snapshot and `loot-entry` growth ≤ 1,100 B at the 100-row window. Putting `name` + `qty` in a nested object instead of reusing `text` cost +9,000 B; rejected.
- **Load results** (`sync.load` ack, DM view; measured before the rename, plus 4 B per row for `reveal` → `sharedWith`, computed): 30 headers 16,832 B; 100 headers 55,962 B; 200 (cap) ≈ 112 KB; 60 items (cap) 24,005 B. One body ≤ 10,111 B ASCII, ≤ 30,111 B worst UTF-8. All far below the 4 MiB frame limit.
- Tunnel: a share sends one header (~450 B) + body (≤ 30 KB) per gainer; images are fetched by players as `display` derivatives (1–3 MB each, cached forever). 6 players × 3 images at 10 Mbit/s ≈ 5–15 s for the first view, as a map.
- Rates: human-paced (a few shares / moves per session). Grouped `SUM` for pot / wallets unchanged.

**Sprint 5, measured** (throwaway probe: `session-sim-8` on Goblin Ambush + `buildRealisticHeavy`, max-length ASCII, IDs at full length; frame bytes as `snapshotSizes`; probe deleted). Base: DM **678,650 B**, players 279,699–285,721 B. Sprint-4 worst DM (rules data, 3-byte names) 863 KB.

| What | DM snapshot | Each player snapshot | Per event |
|---|---|---|---|
| `handout-present`, 6 players each with an open row | **+1,517 B** | **+267 B** (own row; 0 B with none) | `HandoutPresented`: 462 B to a target, 2,157 B to the DM for 6 targets; `HandoutPresentClosed`: 210 B |
| `handout-present` at the 20-row cap | +5,017 B | +267 B | — |
| Loot tab (FR-PARTY-29), Add to party ([CMP FR-CMP-40](compendium.md#6-functional-requirements)) | 0 B (same records) | 0 B | unchanged (`party.addItem`) |
| Attachments (uploads / pastes, [FR-ASSET-24](assets-pipeline.md#6-functional-requirements)) | 0 B | 0 B | upload response 341 B, DM only |

- Worst case with every S5 PARTY row: 863 KB + 5 KB ≈ 868 KB DM; all sprint-5 tracks together ≈ 940 KB of the DM ceiling (1.5 MiB since #256, ≈ 630 KB left), players ≈ 357 KB of 512 KiB (seams S14; P's share unchanged); players + 267 B. Images never in a snapshot; the popup fetches the `display` derivative as the viewer does (§12 above). CON-44 tests assert `handout-present` ≤ 1 row per player frame and the DM growth ≤ 5,100 B at the cap.
- *(S8)* **Party summary (measured** with a throwaway probe on `session-sim` + `buildRealisticHeavy` + `writeWorstPresents`, deleted before commit): worst-width keys (`"hpCurrent":999,"hpMax":999,"ac":30,"tempHp":999` = +49 B) on every other player's character → **players +343 B** (7 other PCs; 286,026 → 286,369 B; worst player 289,326 → 289,620 B of 512 KiB), DM 0 B. A redacted character row is ≈ 237 B today, ≈ 286 B after. Per event: an HP change sends other players the same `entity` upsert + 49 B; a temp HP set now sends them one ≈ 286 B upsert (none before).
- *(S9)* **CON-44: 0 B.** Party Manager adds no record type, field, intent or event; the Party status tab and its companion rows read records every client already receives (sprint 8's +343 B per player stays the only cost); the tab memory and layout migration are browser-only. No probe needed. Render: ≤ 8 PC rows + ≤ ~24 companion rows, as the two lists it merges.

## 13. Test plan

Isolated per worktree ([ADR-0008](../architecture/adr/0008-parallel-dev-isolation.md)); loop per [ADR-0017](../architecture/adr/0017-agent-verification-fixture-library.md). `bun test` on `:memory:`, port 0. Tests named after FRs.

**Fixtures** (`fixtures/units/party-board/`; setups as DM through PARTY commands, fixed clock; patches only, seams S10)

| Key | Requires | Contents | Side effects |
|---|---|---|---|
| `handout-images` | `campaign` | Ingests committed SVGs `fixtures/assets/handouts/thieves-map.svg`, `wanted-poster.svg` (assets used by no scene or token) | 2 assets |
| `handouts-1` | `handout-images`, `player-2`, `images` | h1 "Mayor's Letter" (text, 3 lines) → all. h2 "PARTY-P1-ONLY Thieves' Map" (thieves-map + text) → players [player-1]. h3 "Secret Orders" body "PARTY-SECRET-3" → unshared. h4 "Old Bounty" body "PARTY-UNSHARED-4" → all, then unshared. h5 "Ship Manifest" body "PARTY-PREP-5" → unshared. `wanted-poster` stays unused (walkthrough step 3) | 3 `handout-shared`: h1 all, h2 player-1, h4 all (row and h4's id stay after the unshare, OQ-PARTY-15) |
| `party-items-1` | `char-mira-full`, `char-thorn`, `loot-wallets` | add Potion of healing ×2, Torch ×10, Rope (50 ft) ×1; move Torch ×2 party → Thorn (appends one row to Thorn's `items`; no other sheet field) | 3 `loot-received`; 4 item log rows |
| `party-second` | `campaign-second` | Activate Second; "SECOND-CAMPAIGN-HANDOUT" → all; item "SECOND-CAMPAIGN-ITEM"; re-activate Fixture Campaign | notifications in Second |

- **Bundle `party-board`** = `base` + `player-2` + `images` + `char-mira` + `char-thorn` + `char-mira-full` + `campaign-second` + `loot-1` + `loot-wallets` + `handout-images` + `handouts-1` + `party-items-1` + `party-second`. Pot 5 pp, 30 gp (LOOT).

| Level | What | Fixtures |
|---|---|---|
| Unit | zod: title / body clean + bounds, 10 001 chars, 11 images, duplicate ids, `sharedWith` shapes (`none` with ids, `players` empty, 21 ids) → `invalid`; item bounds, merge key (case, notes); split shares + remainder, "Nothing to split". Visibility fns: `FR-PARTY-07` DM full / gainer redacted / not shared → hidden for both types, `all` covers a later player. Gainers set G for every transition (none→all, none→players, players→all, all→players, →none). Notification text cut. Client: list order DM / player, New / Updated from seen revs (bad storage → memory), share label, item-row text, split preview, Take / Give options per role, form locks, lost-intent toasts. **Layout** (seams S8): `party.board` and `party.handout` pass the existing registry-driven tests in both `windows.test.ts` (FR-SHELL-08 fit at 1280×720 / 1600×900; #162 edge + clear of default-open windows, or `minOpenH`) | in-code |
| Integration | Commands: each FR-PARTY-03…08, 19…23, 26 incl. no-op `ack`, `not_found` across campaigns, caps (`conflict`), events before `ack`, notification in the same tx (`notify` forced to throw → nothing written). **Leak tests** (`FR-PARTY-07 leak`): player-2's frames (snapshot, every event, `sync.load` acks for `handout`, `handout-body` by h2/h3 ids) never contain "PARTY-P1-ONLY", "PARTY-SECRET-3", "PARTY-UNSHARED-4", "PARTY-PREP-5", h2 / h3 / h5 ids or the thieves-map / wanted-poster asset ids (h4's id and title do reach them, in the pre-unshare notification) — **before and after a reconnect**, and after share-to-player-1 → share-all → unshare (player-2 got upsert then delete; a fresh reconnect + load has nothing). Second-campaign strings never in Fixture Campaign frames. Unshare: player-1 receives deletes for header and body. Moves: authorization matrix, merge both ways, row deleted at 0 incl. equipped, caps per side, sheet + party + log in one tx (crash hook `party.moveItem:before-commit` → nothing changed), conservation of item qty (Σ party + Σ sheets + Σ world ends). **Compose** (S10): PARTY units loaded on `session-sim` change only Thorn's `items` among sheet fields (every other `creature-sheet` field byte-identical). Convergence with the loaded set (FR-SYNC-38 helper). **CON-44** (#208, heavy harness + `party-board` units): DM ≤ 1 MiB, every player ≤ 512 KiB; `handout`, `handout-body`, `party-item` absent from every snapshot; `loot-entry` growth ≤ 1,100 B. **Stale store** (`FR-PARTY-10 loaded set`): player-1 loads h2's body, disconnects; DM unshares h2; on reconnect the store holds no `handout-body` h2 (FR-SYNC-37) and a notification Open for h2 loads and shows "No longer shared". Restart on the same DB → identical loads. Two loads → identical IDs | `party-board` |
| E2E (thin) | DM shares h5 "Ship Manifest" with player-1 → player-1 toast + opens it; player-2's board has no h5; player-1 takes a potion → Mira's Inventory tab shows it | `party-board` |

**Browser walkthrough** — `PP_TEST_MODE=1`; `bun run build`; `fixtures:reset-load party-board --profile verify`; `start --profile verify` in the test agent's pane. Contexts **A** DM (`pw-dm`), **B** `player-1` / Mira (`pw-player-1`), **C** `player-2` / Thorn (`pw-player-2`). Every change ≤ 1 s. Leak scan = search C's WS frames and DOM for the listed strings / ids.

| # | DM (A) | Players (B, C) | Expected |
|---|---|---|---|
| 1 | Open Party | — | Handouts h5, h4, h3, h2, h1 with shares Not shared, Not shared, Not shared, Player 1, Everyone. Inventory: Potion ×2, Rope ×1, Torch ×8. Board at the left edge, clear of Initiative and the log (when Initiative is minimised, a full-size free slot at the right edge wins, shared placement rule #193; #229) |
| 2 | — | B, C open Party | B: h2, h1 (New). C: h1 only. Leak scan C: "PARTY-P1-ONLY", "PARTY-SECRET-3", "PARTY-UNSHARED-4", "PARTY-PREP-5", thieves-map and wanted-poster ids absent |
| 3 | New handout "Wanted Poster", add image wanted-poster, text "Reward 50 gp", Save | — | Row "Not shared" in A only; nothing in B, C (frames) |
| 4 | Share… → Chosen: Player 1 | B | B: toast "New handout: Wanted Poster", row New; open → viewer shows image + text. C: no toast, no row; leak scan C clean (title, id, asset id) |
| 5 | Share with everyone | C | C: toast + row. B: no second toast |
| 6 | Share… shows the hint "players keep images they've already seen"; Cancel. Unshare (row menu) while B and C have the viewer open on it | B, C | Both viewers "No longer shared"; rows gone. Bell history rows stay. Their Open → "No longer shared" |
| 7 | Inventory: Add "Healer's kit" ×1 | — | Row in A, B, C; toast "Party loot: Healer's kit ×1"; `loot.log` row "Outside the party → Party: Healer's kit ×1" |
| 8 | — | B: Take Potion ×1 to Mira | Party Potion ×1; Mira's sheet Inventory shows Potion of healing ×1; log row |
| 9 | — | B: Give… Bolts ×5 from Mira → Party; C: Take shows Thorn only, Give lists only Thorn's items | Party gains Bolts ×5; Mira's Bolts ×15 |
| 10 | Party loot → Split… Mira + Thorn, prefilled 5 pp, 30 gp | — | Preview "Each gets 2 pp, 15 gp; 1 pp stays"; after Split: pot 1 pp; Mira +2 pp 15 gp; Thorn +2 pp 15 gp |
| 11 | — | B reloads with Party open | Skeleton, then the same lists; New marks as before reload |
| 12 | Hard-kill + restart the server | — | All rejoin; open boards reload; lists, inventory, log, pot identical to step 11; leak scan C again clean; no console errors |
| 13 | Switch to Second Campaign, then back | B, C rejoin | A: only "SECOND-CAMPAIGN-HANDOUT" / "SECOND-CAMPAIGN-ITEM"; then step-12 state |

Teardown: stop the server, then `fixtures:reset --profile verify`.

### Sprint 6 tests (track CP)

Fixtures (`pet-owlbear`, `pet-drake`), bundles `companions-prep` / `companions` and the walkthrough (C1, C7, C10) are in [CBT §13.3](combat-tracker.md#133-sprint-6-track-cp-cbt-ent-charx-party-map). PARTY's named tests: `FR-PARTY-41 companions tab` (client: tab order Handouts, Inventory, Loot, Companions; stored `companions` restores; groups by PC with the colour dot); `FR-PARTY-42 band for other players` (client + leak: `player-2` sees the Owlbear's band "Bloodied" at 24 / 59, no numbers, no Card; `player-1` sees "24 / 59" and Card; in a fight both read the combatant; **a pet without a token on the active scene and not in a fight isn't in `player-2`'s list or frames**, and appears when its token is placed); `FR-PARTY-43 release` (client: Release confirm sends `PUT` with `companionOf: null`; disabled in a fight; reject inline); `FR-PARTY-44 empty states`; `FR-PARTY-46 tabs fit at min width` (seams S7: at 340 px every tab label is whole, the strip scrolls to Companions; the registry-driven layout tests at 1280×720 / 1440×900 pass with four tabs).

### 13.1 Sprint 5 (track P: PARTY, LOOT, ASSET, CMP)

**Fixtures** (patches, seams S10)

| Key | Requires | Contents | Side effects |
|---|---|---|---|
| `handout-attachment` | `handouts-1` | Ingests `fixtures/assets/handouts/ransom-note.svg` as an **attachment** (`listed: false`, [FR-ASSET-24](assets-pipeline.md#6-functional-requirements)); creates h6 "Ransom Note" body "PARTY-ATTACH-6" with that image, **unshared** | 1 unlisted asset; no notification |
| `handout-present-1` | `handouts-1` | Presents h2 "Thieves' Map" to player-1 (`party.presentHandout`, players [player-1]) | 1 `handout-present` row (player-1) |

- **Bundle `party-s5`** (P0) = `party-board` + `cmp-srd-mini` (SRD Potion of Healing, Bag of Holding, Longsword) + `handout-attachment` + `handout-present-1`. Also added to `session-sim-9` by the orchestrator.
- **Bundle `party-cmp`** (P4; existing units only, so P4 doesn't wait on P0, review #19) = `party-board` + `cmp-srd-mini`.

| Level | Named tests | Fixtures |
|---|---|---|
| Unit | `FR-PARTY-29 Loot tab right of Inventory` (tab order Handouts, Inventory, Loot; stored `loot` restored; unknown value → Handouts); `FR-PARTY-29 no Coin button` (`party-loot-link` absent in both clients); `FR-PARTY-30 open on a tab` (closed / minimised / open board → open, tab Loot, `by: "feature"`); zod for `presentHandout` / `closePresent` / `present` flag (`none` + present → invalid, 21 ids, both keys); popup logic: row → load → show; row replaced → swap; row deleted → close; load without id → close + intent; local hide until next snapshot; `hideToast` called for the matching `handout-shared` | in-code |
| Integration | `FR-PARTY-32 present to one player` (row for player-1 only; player-2's frame: no `handout-present` row, no `handout-present` row and no h2 handout records (its own "New handout" notification keeps the id, OQ-PARTY-15)); `FR-PARTY-32 present to all` (`all` = players who can see it: h2 → player-1 only; h1 → every player); not shared with a target → `conflict`, nothing written; second present replaces the first (delete + upsert, one row per player); `FR-PARTY-33 share and present` (one tx, event order; gainers only: player-1 has h2 and closed it, share h2 → player-1 + player-2 with `present` → a row for player-2 only; unchanged share + present → no row, no event); `FR-PARTY-34 close` (own / other player's `not_found` / DM any / by handout / twice → `ack` no event); **`FR-PARTY-35 leak`**: share h5 with player-1 + present, then share h5 → all + present, then unshare: player-2's frames (snapshot, events, loads) never hold player-1's row, and after the unshare nobody holds a row; the invariant holds after every command in the suite; **`FR-PARTY-35 reconnect`**: player-1 disconnects, DM presents h2 to player-1 → on reconnect the snapshot holds the row; DM unshares h2 while player-1 is offline → the reconnect snapshot has no row and no `handout-present` row and no h2 handout records (its own "New handout" notification keeps the id, OQ-PARTY-15); player-2 before and after reconnect: no h2 / h3 / h5 / h6 ids, no "PARTY-ATTACH-6", no attachment asset id; crash hook `party.presentHandout:after-commit` → restart → row present, popup data loads; `FR-PARTY-39 paste adds an image` (DOM test: paste event with a PNG File into the body Textarea → one upload, strip +1, text unchanged; text + image on the clipboard → text pasted, no upload; pasting an image already in the strip → same id, not added, "Already in this handout"); **CON-44** (`party-s5` + heavy): DM ≤ 1.5 MiB (#256), players ≤ 512 KiB, `handout-present` ≤ 1 row per player frame, DM growth ≤ 5,100 B at 20 rows | `party-s5` |
| E2E (thin) | DM opens on screens h1 for player-1 → player-1's popup over the map, Close → gone; player-2 no popup; Party → Loot tab shows the pot | `party-s5` |

**Browser walkthrough S5** — `PP_TEST_MODE=1`; `bun run build`; `fixtures:reset-load party-s5 --profile verify`; `start --profile verify` in the test agent's pane. Contexts **A** DM (`pw-dm`), **B** `player-1` / Mira, **C** `player-2` / Thorn, at 1280×720. Paste = a synthetic `paste` event carrying a PNG `File` (helper in `e2e/support/`; clipboard reads are blocked in the harness). Leak scan = C's WS frames + DOM. **Real-clipboard check (P1, review #18):** in Chrome, Firefox and Edge on the DM machine (real OS clipboard, not the synthetic event): "Copy image" on a web page, paste into the body → the image is attached and no URL lands in the text; record the result per browser in the report (a browser that can't be run is listed as not checked).

| # | DM (A) | Players (B, C) | Expected |
|---|---|---|---|
| S5-1 | Log in, open Party | B opens link | B: popup "Thieves' Map" over every window at once (`handout-present-1`, a present waiting for a later connect); A: h2 row Badge "On screen: 1". B: Close → popup gone; A: Badge gone |
| S5-2 | New handout "Smuggler's Route"; in the editor click **Upload**, choose a PNG (the step-1 screenshot); then drop `fixtures/assets/handouts/wanted-poster.svg` on the editor | — | Progress, "Processing…", strip 1 image; **From library** does not list the PNG (attachment). The dropped poster is already in the library: same asset id, strip 2 |
| S5-3 | Paste a PNG into the body Textarea; type "Meet at the docks" | — | Strip 3 images, text exactly "Meet at the docks"; paste text-only → text, no upload; drop an `.txt` file → "Unsupported file type", nothing added. Save |
| S5-4 | Share… → Chosen: Player 1, tick **Also open it on the screens of players who newly get it** ("Opens on: Player 1"), Share | B, C | B: popup "Smuggler's Route" over the map and windows, 3 images (Next / Prev, "1 / 3"), text below; no extra toast. C: nothing (no toast, no row); leak scan C clean (title, handout id, all three asset ids) |
| S5-5 | — | B: **Open in Party** | Popup closes; `party.handout` viewer opens on it; A: no "On screen" Badge |
| S5-6 | Viewer: **Open on screens…** → Everyone it's shared with → Open; then **Close on all screens** | B | B: popup appears, then closes with the DM's click |
| S5-7 | Open on screens… again (B) | B reloads before closing it | After reload the popup is there again; Close; reload → no popup |
| S5-8 | Party → **Loot** tab | B, C open Party → Loot | Tabs Handouts, Inventory, Loot (Loot rightmost); pot 5 pp, 30 gp; no "Coin: open Party loot" button; no `loot.log` window kind and no launcher entry for it (whatever its label); DM Add "Silver dagger" 50 gp → toast "Open" opens Party on Loot |
| S5-9 | Compendium → Items → Potion of Healing → **Add to party**, qty 2 (P4 walks this step on its own bundle `party-cmp`, review #19) | — | Toast "Party loot: Potion of Healing ×2" in A, B, C; Inventory: Potion of healing ×4 (merged, case-insensitive); Loot tab row "Outside the party → Party: Potion of Healing ×2". B, C: no Add to party button |
| S5-10 | Hard-kill + restart; reload A | B, C reload | Strip images, inventory, loot as before; no popup (all closed); leak scan C clean; no console errors |

Teardown: stop the server, then `fixtures:reset --profile verify`.

### 13.3 Sprint 6 (track IM, image search)

Bundle **`image-search`** ([ASSET §13.1](assets-pipeline.md#131-sprint-6-image-search-and-tags-track-im)); isolated per worktree as above.

| Level | Named tests |
|---|---|
| Unit (DOM) | **`FR-PARTY-47 editor picker searches and tags`** (the editor's `asset-attach` passes `context="handout"`; From library → `asset-picker` with `data-context="handout"` and the search field; "Gob el" → 2 items; a paste sends `tags=["Handouts"]` with `listed=false`; Select still appends to the strip; dedupe hint unchanged); **`FR-PARTY-48 images above the fold`** (DOM order: title, Images block, body; the DOM test can't measure layout, so the visibility check is walkthrough IM5 at 1280 × 720: `asset-attach-library` in view without scrolling, for New and for a handout with 10 images) |
| Integration | none new (handout records, events and visibility unchanged; the leak property for tags is ASSET's `FR-ASSET-50`, which covers player handout frames) |

Walkthrough: [ASSET IM5, IM7](assets-pipeline.md#131-sprint-6-image-search-and-tags-track-im). Disconnect / reconnect / crash: as FR-PARTY-15 / -39; the picker per [ASSET §11](assets-pipeline.md#11-edge-cases--failure-modes).

### 13.5 Sprint 9 (track RS, Reminders and Strongholds tabs)

Bundle `reminders-strongholds` / `rs-e2e` ([REM §13](reminders.md#13-test-plan)). Named tests: `FR-PARTY-71 tabs after PM's list` (client, registry: `party-tabs.ts` orders 10…60 render Party status, Handouts, Inventory, Loot, Reminders, Strongholds; stored `reminders` restores; unknown → Party status), `FR-PARTY-72 strongholds tab per viewer` (`visible?`: DM always; player-1 with Greystone shown → tab; after the DM hides it (live delete) → tab gone, stored `strongholds` falls back to Party status), `FR-PARTY-74 tabs load once per snapshot` (one `sync.load` per type per generation; reload after a resync), `FR-PARTY-75 open on a tab`, `FR-PARTY-76 six tabs fit` (e2e, 550 px and min width: labels whole, strip scrolls), `FR-PARTY-77 inventory without Stores rows`. Walkthroughs: [REM §13](reminders.md#13-test-plan) RS-R, [HOLD §13](strongholds.md#13-test-plan) RS-H.

### 13.4 Sprint 8 (track CB, party summary)

Bundle `combat-polish` (Thorn temp HP 5, Mira poisoned, Brakka hurt; companions in every mode), e2e `cb-party.e2e.ts` on `cb-party-e2e`, walkthrough CB10–CB13: [combat-extras §13.1](combat-extras.md#131-sprint-8-track-cb-reorder-turn-highlight-party-summary). Named tests here: `FR-PARTY-51 rows` (DOM per viewer: own first, by name, companions under owners, drafts out, no monster / NPC ally row; DM case with a hidden PC's eye-off; a hostile or released companion leaves; markup only, layout in the e2e below), `FR-PARTY-52 party summary per player` and `FR-PARTY-52 monsters never` (integration + leak scan P1, P2: each other's PC with the new keys; never a monster's or another player's companion's numbers; a pet's `statBlock` never), `FR-PARTY-57 CON-44 combat polish` (committed into the heavy suite: players +343 B, DM 0 B, ceilings hold). Layout (FR-PARTY-58, FR-SHELL-141's criterion): `e2e/useful-size.e2e.ts` on `wf-frame-e2e` with `cb-party-six`.

### 13.5 Sprint 9 (track PM, Party Manager)

Isolated per worktree (ADR-0008, ADR-0017). No new fixture unit. Bundles: **`pm-memory`** (walkthrough, alias of `session-sim-12`: Mira + Brakka with Owlbear / Drake / Fire Elementals, Thorn, a hidden companion), **`pm-memory-e2e`** (e2e alias), `wf-frame-e2e` + `cb-party-six` (useful size), `cb-party-e2e` (CB3's spec, moved to the tab). Walkthrough: [play-shell §13 sprint 9](play-shell.md#13-test-plan) M0–M2, M11, M13 (one PM walkthrough).

| Level | Named tests |
|---|---|
| Unit (DOM, per viewer) | `FR-PARTY-59 renamed` (title, launcher label, "Open in Party Manager", the pet-owner hint); `FR-PARTY-60 tabs order and memory` (order Party status, Handouts, Inventory, Loot; no entry → `status`; `companions` → `status`; unknown → `status`; `openPartyTab("status")`); `FR-PARTY-61 companions under owners` (DM: every pet incl. hidden with eye-off, summons in a fight; player 1: own pets with numbers + Card under Mira / Brakka; player 2: player 1's present pets with a band only, a prepared pet absent, **player 1's hidden-while-present pet absent** (owner: shown, no eye-off; DM: eye-off); "Other companions" for an orphan); `FR-PARTY-62 DM companion actions` (New pet…, row menu, in-fight disabling; none on players; none on summons); `FR-PARTY-64 no party status window` (no `party.summary` def or launcher button, both clients); `FR-PARTY-50 tabs keep state` (updated list); `FR-PARTY-67 tab registry` (order, `visible?(viewer)` hides a tab, ids unique, tab memory accepts registered ids only; a remembered tab that turns invisible shows Party status and comes back once visible, seams S1) |
| Integration + leak | `FR-PARTY-65 leak`: CB3's `FR-PARTY-52 party summary per player` / `… monsters never` and the Companions tab's band checks run against the tab (P1, P2 frames unchanged: 0 new keys) |
| Unit (shell) | `FR-SHELL-155 party.summary layout migrated`, `FR-SHELL-156 Party Manager registered` ([play-shell §13](play-shell.md#13-test-plan)) |
| E2E | `party-manager.e2e.ts` (`pm-memory-e2e`): launcher "Party Manager", opens on Party status, 550 wide where it fits, companions under owners, an old `party.summary` layout migrates; `cb-party.e2e.ts` (moved to the tab); `useful-size.e2e.ts` `party.board` at its useful size on `wf-frame-e2e` + `cb-party-six` (every PC row and its companion rows whole) |

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [ADR-0045](../architecture/adr/0045-lazy-record-types.md) lazy record types | `lazy` flag (`"all"` / `"ids"`), `sync.load`, `useLazyRecords` / `isLoaded`, snapshot purge, loaded-set convergence + leak scan: [live-sync FR-SYNC-30–38](live-sync.md) (revision block, ruling L2) | accepted (#207); built by `fix/lazy-records` |
| [party-loot](party-loot.md) | kind `item` + `qty`, `loot.split`, item rows, `loot-received` from `party.addItem` | complete; evolved here by assignment (seams S8) |
| [character-sheet-full](character-sheet-full.md) | `sheet-items.ts` helper for `creature-sheet.items` writes from moves; CHARX visibility on the sheet change | complete; helper accepted (seams S8) |
| dice-extras (D1) | `DiceText` for handout bodies | sprint 3; optional, plain text until on `main` (seams S7) |
| [assets-pipeline](assets-pipeline.md), [notifications](notifications.md), [play-shell](play-shell.md), [live-sync](live-sync.md), [fixtures-adapters](fixtures-adapters.md) | `assets.require`, picker, `display`/`thumb`; `notify`, kind + view registries; window registry, `activity`, `minOpenH`; record changes upsert/delete on visibility flips; bundles | complete |
| *(S5)* [assets-pipeline](assets-pipeline.md) FR-ASSET-20–27 | Image attach control, attachments (`listed = false`) | this track (P1, P0) |
| *(S5)* [party-loot](party-loot.md) FR-LOOT-21–24 | Loot body as a tab; `loot.log` retired | this track (P3) |
| *(S5)* [play-shell](play-shell.md) (track W) | Popup mount line in the player client root; popup in the dialog layer (FR-SHELL-01, W lists it), under the dice layer; `loot.log` removed from both registries by P3; Party window stays 440×560 | settled by seams S4 |
| *(S5)* [notifications](notifications.md) | `hideToast` (FR-NOTE-26, built) | complete; no NOTE change |
| New npm dependency | none (*S5*: Clipboard, File, DataTransfer and drag-and-drop are browser APIs; `sharp` already rasterises) | — |
| *(S9)* [play-shell](play-shell.md) (PM1) | `absorbs` / `onAbsorb` (FR-SHELL-155), window memory, the size row (FR-SHELL-156) | this track (PM1 → PM2) |
| *(S9)* [entities](entities.md), [combat-tracker](combat-tracker.md) | FR-ENT-37 pet visibility, FR-CBT-116 combatant visibility, `companion-menu.tsx` (one hint string) | complete; no change but the string (assigned to PM2) |
| *(S9)* RS (new `reminders` / `strongholds` specs) | Their Party Manager tabs append to `party-tabs.ts` after PM2 (OQ-PARTY-37) | open (seams) |
| *(S9)* New npm dependency | none | — |

### 14.1 Build split (AGENTS §9.9 shared files per slice)

Sprint locks (seams S3, gate 1 build plan): ws / protocol / common store V0 → `fix/lazy-records`; schema V0 → R0 → **P core** → C1 → D2; character-sheet folder V5 → R3 → R6 → C2 → D4 → **P4** / C4 (P4 and C4 in arrival order). Order inside P: core → handouts ∥ gold → inventory.

| # | Branch | Contents | Shared files touched |
|---|---|---|---|
| 0 | `fix/lazy-records` (ADR-0045; after V0, before P core and C2) | FR-SYNC-30–38: `lazy` flag (`"all"` / `"ids"`, campaign + global scope), `sync.load`, client loaded set + `useLazyRecords` / `isLoaded`, snapshot purge, convergence / leak-scan helpers | `src/server/ws/`, `src/shared/protocol/`, existing `src/client/common/` store files, `src/server/ws/testing/`; protocol docs |
| 1 | `build/party-core` (schema lock after R0, before C1) | Tables `handout`, `party_item`; `loot_entry.qty` + kind `item`; events; `@shared/party-board` zod + pure fns; record-type registrations; fixtures units + bundle; CON-44 re-measure in the heavy harness | `src/server/db/`, `src/shared/events/party-board.ts` + `party-loot.ts` (`CoinSplit`, kind), record-type registry lines, `src/server/features/index.ts` line, `fixtures/bundles/index.ts` line; data-model + protocol docs |
| 2 | `build/party-handouts` (∥ 3) | Handout commands, `handout-shared` kind + views, `party.board` (Handouts tab) + `party.handout` windows; `DiceText` import if D1 is on `main` | `kinds.ts` line, both `notification-views.ts` lines, both `windows.ts` lines |
| 3 | `build/party-gold` (∥ 2) | `loot.split`, Split… dialog, item-row rendering in `loot.log`, `loot.edit` item `conflict` | party-loot server + client folders (LOOT-owned; by assignment, seams S8) |
| 4 | `build/party-inventory` (after 3; char-sheet folder lock after D4, arrival order with C4; first to cut if late, G5) | Item commands, CHARX `sheet-items.ts`, Inventory tab | new file in `src/server/features/character-sheet/` (CHARX-owned), party-loot `add` helper for item rows |

### Sprint 6 dependencies and build (track CP)

- **Depends on** [entities](entities.md) FR-ENT-31–37 (pets, REST, visibility; CP0 / CP1), [combat-tracker](combat-tracker.md) FR-CBT-116 (combatant HP / band in a fight), [character-sheet-full](character-sheet-full.md) FR-CHARX-59 (Card opens the window: until CP4 merges the button is hidden), [campaign-management](campaign-management.md) colour dot (built; PF may change the colour storage: PARTY reads `colorOf`, unchanged API).
- **Slice:** the tab ships in **CP1** `build/cp-pets` ([CBT §14.3](combat-tracker.md#143-build-split-sprint-6-track-cp)): `src/client/common/features/party-board/{Board.tsx (tab), Companions.tsx (new), logic.ts (`PARTY_TABS`, tab memory)}`; feature-owned files (#154), no shared file. IM-3 edits only the handout `Editor.tsx` (FR-PARTY-48): no overlap (seams S7).

### 14.2 Sprint 5 build split

Schema order (seams S1): two lanes run in parallel, lane 1 **P0** → C5 core (`fix/cmpimg-core`), lane 2 R0 → K0; **merge order P0 → R0 → C5 core → K core** (a later merger rebases schema lines and docs). P0 owns only `handout_present` and `asset.listed`. P3 and P4 touch no schema and start at once in Phase B.

```mermaid
flowchart LR
  P0[P0 party-s5-core<br/>schema lock] --> P1[P1 image-attach]
  P0 --> P2[P2 party-present]
  P0 --> C5[C5 core]
  P1 --> C[C5 UI]
  C5 --> C
  P3[P3 party-loot-tab] -. parallel .- P0
  P4[P4 cmp-add-to-party] -. parallel .- P0
  P4 --> C
```

| # | Branch | Contents | Shared files touched (AGENTS §9.9) |
|---|---|---|---|
| P0 | `build/party-s5-core` (lane 1, merges first, S1) | Table `handout_present`; column `asset.listed` (default true); events `HandoutPresented`, `HandoutPresentClosed`, `AssetListed`, `AssetIngested.listed`; `@shared/party-board` + `@shared/assets-pipeline` zod; record type `handout-present`; `asset` provider listed-only; commands FR-PARTY-32–35, FR-ASSET-24–26 (upload route `listed` field, fixture `ingestStep` option); fixtures + bundle `party-s5`; leak, reconnect, crash, CON-44 tests; its rows added to `snapshot-size.test.ts`'s worst case (S14). The upload `listed` field stays inside the assets feature route; no `app.ts` line (if one is ever needed, after D12, S11) | `src/server/db/` (schema), `src/shared/events/party-board.ts`, `src/shared/events/assets-pipeline.ts`, record-type registry line, `fixtures/bundles/index.ts` line; data-model + protocol docs (integrator assigns) |
| P1 | `build/image-attach` (after P0; **C5 UI starts after P1, P4 and C5 core**, S5) | ASSET FR-ASSET-20–23, -27: `ImageAttach`, paste / drop, uploader context; `AssetPicker` + `upload.ts` move from `@dm` to `@ui/features/assets-pipeline/` (feature-owned); `asset.test` hosts the control; PARTY FR-PARTY-39 in the editor | New files in `src/client/common/features/assets-pipeline/` (feature-owned); **DM client root: one provider line** (granted, append-style, S4; not a W1 frame file, so no wait on W1; rebase if W1 merged first) |
| P2 | `build/party-present` (after P0; ∥ P1, P3, P4) | FR-PARTY-36–38: player popup + mount, DM Share checkbox, Open on screens…, badges, Close on all screens; e2e + walkthrough S5-1, S5-4–S5-7 | **Player client root: one mount line** (granted as P1's, S4); party-board client folders |
| P3 | `build/party-loot-tab` (no schema; starts at once) | FR-PARTY-29, -30; LOOT FR-LOOT-21–24: Loot tab, Coin button gone, `openPartyTab`, `loot-received` Open, sheet wallet link | **Both `windows.ts`: delete LOOT's own `loot.log` line** (S4: the owning feature may delete its own line from an append-only registry; integrator records the rule in AGENTS §9.9); `src/client/common/features/character-sheet/MoreTabs.tsx` one call (granted, S4); **docs** (written at merge by whoever the integrator assigns, AGENTS §9.9, review #20): protocol §18 default-layout list (`loot.log` mention), §23 `loot-received` Open, §29 window paragraph + registry lines, §50 `party.board` row ("as `loot.log`"), §55 client heading; data-model §41 item-rows note |
| P4 | `build/cmp-add-to-party` (no schema; starts at once; **merges before C5 UI**, S5) | CMP FR-CMP-40–42; bundle `party-cmp` (`party-board` + `cmp-srd-mini`, existing units; no dependency on P0, review #19), its tests and walkthrough step S5-9 | DM compendium entry actions (`EntryActions.tsx` + new `AddToParty.tsx`; C5 UI next, one holder at a time) |

- Walkthrough S5 runs once P0–P4 are on `main` (each slice walks its own steps first: P1 S5-2–S5-3, P2 S5-1, S5-4–S5-7, P3 S5-8, P4 S5-9).

### 14.4 Sprint 6 build split (track IM)

Full split: [ASSET §14.1](assets-pipeline.md#141-sprint-6-build-split). PARTY part: **IM-3 `build/im-wiring`** (after IM-2): `Editor.tsx` (one `context` prop; the Images block moves above the body, FR-PARTY-48) + DOM tests. No schema, event, §9.9 shared file or dependency. CP1's **Companions** tab (after Loot, OQ-PARTY-24) touches other Party files: no overlap with IM-3 (settled by seams S7). The FR-PARTY-48 item of BL-48 is done by IM-3 (the integrator updates the backlog row).

### 14.5 Sprint 8 build split (track CB)

Full split: [combat-extras §14](combat-extras.md#shared-changes--sprint-8-track-cb). PARTY part: **CB3** `build/cb-party`: (1) server first, once the DM answers the party-HP ADR / OQ-PARTY-30 (its only wait, seams S12): entities' other-player whitelist (`src/server/features/entities/records.ts`, `src/shared/entities/schemas.ts` `RedactedCharacter` / `REDACTED_CHARACTER_KEYS`; ENT-owned, **assigned to CB3's server part**, S12) and the leak tests that pin the list; (2) the window after **WF1** (FR-SHELL-112 (1)): `src/client/common/features/party-board/Summary.tsx` (new), party-board `window.ts` (a second def), one append line per client in `windows.ts`, the values of the pending rows WF1 adds to the append-only size table ([FR-SHELL-141](play-shell.md#6-functional-requirements)), goldens and harness sets P1 / P3 / D3 (review-b #14); fixture `cb-party-six` and the `party.summary` case in `e2e/useful-size.e2e.ts`; the ADR's doc rows at merge. Wave 3. Depends on nothing of CB0 / CB2 (reads the turn field as it is).

### 14.6 Sprint 9 build split (track PM)

Full split: [play-shell §14 sprint 9](play-shell.md#14-dependencies). PARTY part: **PM2** `build/party-manager` (one builder, starts with PM1): `src/client/common/features/party-board/` `window.ts` (rename, 550, `absorbs`, `partySummaryWindow` removed), `Board.tsx`, `logic.ts`, `seen.ts` (tab memory), `Summary.tsx` → `StatusTab.tsx`, `summary-logic.ts`, `Companions.tsx` (row form reused, tab removed), `open-tab.ts`, new `party-tabs.ts` (★ append-only registry once integrated); DM / player `features/party-board/board-window.tsx`, player `present-popup.tsx` (button copy), `Viewer.tsx` (copy); DM `combat-tracker/companion-menu.tsx` (one string, assigned); ★ both `windows.ts` (delete the own `party.summary` line); ★ `size-table.ts`, replay sets, goldens (after PM1 merges, regenerated); e2e `party-manager.e2e.ts`, `cb-party.e2e.ts`, `useful-size.e2e.ts`. **RS waits on PM2** for its tabs (append to `party-tabs.ts`, seams S1); **FX's BL-79** (draft PC rows) goes after PM2 (OQ-PARTY-39). SP's "Party status" palette command (`openPartyTab("status")`): one `commands.ts` line added by whichever of **SP1 / PM2 merges second** (seams S3). No schema lane (S10). Dependency: none.

### 14.6 Sprint 9 build split (track RS)

Full split: [HOLD §14](strongholds.md#14-dependencies). PARTY part, all **after PM1 + PM2** (seams build plan wave 4; PM2 holds `Board.tsx`, the window and creates the append-only `party-tabs.ts` registry first, S1): **RS1** `build/rem-ui` appends the Reminders entry (`order: 50`); **RS2** `build/hold-ui` appends the Strongholds entry (`order: 60`, with FR-PARTY-72's `visible?`) (second of RS1 / RS2 to merge rebases one line); **RS3** `build/hold-stores` changes `Inventory.tsx` (FR-PARTY-77) and the item commands (server part in RS0, by assignment). Feature-owned files (#154); no shared file of AGENTS §9.9 beyond those listed in HOLD §14. No dependency.

## 15. Open questions

DM gate 1 decided every DM question (#207, 2026-10-16; gate rows G4, G5, G26–G29 and the P bulk-accept). Rejected options kept for the record. Seam / integrator rows stay as settled. *(S5)* OQ-PARTY-18–21 decided at sprint-5 DM gate 1 (#256): every pick accepted.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-PARTY-24 *(S6)* | Where pets live in the Party window | **A Companions tab after Loot** (Loot keeps its place right of Inventory, #268) / a section at the end of Inventory (no new tab; a pet isn't an item) / their own window | no · owner: CP1 | play-shell |
| OQ-PARTY-25 *(S6)* | List summons too? | **No: pets only** (#252; summons live in Initiative and the card; a footer points there) / yes, under "In this fight" | no · owner: CP1 | combat-tracker |
| OQ-PARTY-26 *(S6; review 1)* | Which pets do other players see? | **Decided (#288): present pets only.** Options were: **Present pets only** (in a running fight, or with an unhidden token on the active scene): name, owner, band; a pet the DM prepares stays secret until it shows up / every pet always (leak: a prepared pet's name and existence reach the table the moment it is created) / own pets only (the party can't see a companion it is fighting beside) | — | entities |
| OQ-PARTY-27 *(S6)* | **campaign-management (PF):** the group header's owner colour dot reads `colorOf(player)`; PF's free colour picker may change the stored value but not that helper | **Settled by seams S8:** `colorOf(player)` keeps its signature and returns a CSS colour string after PF0 (`#rrggbb`); the group header and the companion marker call `colorOf` only, never switching on palette keys. Rejected: ~~PARTY waits for PF's colour core~~ | no (settled) | campaign-management |
| OQ-PARTY-01 | Handout share model vs entity visibility | **Decided (#207, G26):** handout-own `sharedWith` {none / all / chosen players} + its own visibility fn; shape exported from `@shared` for later reuse (world-builder NPCs). Terms Share / Unshare per seams S9. Rejected: reuse entity visibility (fixed per kind; needs a share field on entities and a handout entity kind), `hidden` boolean like tokens (no chosen players) | — | entities, post-mvp/world-builder |
| OQ-PARTY-02 | Content types; where files live | **Decided (#207, G26):** text + 0–10 images via the assets pipeline (capability IDs, ADR-0023); PDF out (DM exports pages as images). Rejected: PDF served as an original with the browser viewer (breaks "originals never served", script risk), PDF rasterised at ingest (new dependency) | — | assets-pipeline |
| OQ-PARTY-03 | Snapshot cost (CON-44, measured §12) | **Decided (#207, G4): lazy types + `sync.load`** ([ADR-0045](../architecture/adr/0045-lazy-record-types.md), the one on-demand path, also for C `imported-entity` and R `rule-trigger`); +1.1 KB DM. Ceilings per #208 (§12). Rejected: headers + items in the snapshot with bodies on demand (+37–80 KB DM), feature `party.load` command (re-implements the filter; ruled out by S1) | — | live-sync, compendium, effect-modifiers |
| OQ-PARTY-04 | Party inventory vs per-character inventory; transfer | **Decided (#207, G27): in.** Own `party-item` rows; moves write the sheet's `items` in the same tx, merge by name + notes, logged as loot entries. Slice 4 is first in the sprint cut order if late (G5). Rejected: items only as loot-log text, wait for item entities, out of sprint 3 | — | character-sheet-full, party-loot |
| OQ-PARTY-05 | Gold ledger vs party-loot | **Decided (#207, G28): evolve party-loot** (same log + kind `item` + DM `loot.split`). Slice 3 is second in the cut order (G5); if cut, item-row rendering and the `loot.edit` item conflict (FR-PARTY-25) move into slice 4. Rejected: separate ledger table (two sources of truth), out of sprint 3 | — | party-loot |
| OQ-PARTY-06 | Split rules | **Decided (#207, G28):** DM only; ⌊coin / n⌋ per denomination, remainder stays in the pot; no conversion. Rejected: players may split (breaks FR-LOOT-07), convert to gp first (making change is a LOOT non-goal) | — | party-loot |
| OQ-PARTY-07 | Shared party notes (tier B) | **Decided (#207, G29): out of sprint 3.** Rejected: one player-editable plain-text doc, last write wins (+1 slice) | — | — |
| OQ-PARTY-08 | Where it opens | **Decided (#207, P bulk-accept):** `party.board` (Handouts, Inventory; 440×560, left edge) + viewer `party.handout` (640×560, right edge, opens on top), both clients; `loot.log` stays. Rejected: board absorbs loot as a third tab, one window per part | — | play-shell, party-loot |
| OQ-PARTY-09 | What players can do | **Decided (#207, P bulk-accept):** read only + per-browser New / Updated marks; DM order (newest shared first). Rejected: per-player pins (server record), annotations (→ party notes, tier B) | — | — |
| OQ-PARTY-10 | Do recipients of a chosen-players handout see who else got it? | **Decided (#207, P bulk-accept):** no ("Shared with you"). Rejected: yes, names | — | — |
| OQ-PARTY-11 | Do sheet lock / draft block item moves? | **No: a move is a logged game action, as coin** / lock blocks player moves in and out | no · owner: spec-party-board | character-sheet-full |
| OQ-PARTY-12 | dice-extras: clickable notation in handout bodies | Settled by seams S7: body text runs render through D1's `DiceText` once it is on `main`, plain text until then; PARTY adds no parser; context `{label: handout title, category: other}`, no actor (FR-PARTY-14, ruling P2) | no · settled | dice-extras |
| OQ-PARTY-13 | compendium: items referencing compendium entries | **Later: nullable `party_item.itemRef` (additive)** / now (needs C's item data first) | no · owner: spec-compendium | compendium, post-mvp/world-builder |
| OQ-PARTY-14 | Glossary | **Add Party board, Handout, Share / Unshare (handouts; "reveal" stays fog's, seams S9), Party inventory, Item move, Split; amend Party loot (item rows)** | no · owner: integrator | glossary |
| OQ-PARTY-15 | Notification title after unshare | **Decided (#207, P bulk-accept):** keep "New handout: ‹title›" in the recipient's history (already seen); unshare doesn't revoke images a player already saw (the Share dialog says so). Rejected: generic "New handout" text | — | notifications |
| OQ-PARTY-16 | party-loot owns the table, `loot.log` and FR-LOOT-07/13 | Settled by seams S8: P slices edit party-loot's folders by orchestrator assignment; integrator adds a revision note to party-loot at merge | no · settled | party-loot |
| OQ-PARTY-17 | character-sheet-full: who writes `items` on a move | Settled by seams S8: CHARX helper `sheet-items.ts` (validate, merge, caps), built under the char-sheet lock (S3: after D4, arrival order with C4); no sheet UI change in sprint 3 | no · settled | character-sheet-full |
| OQ-PARTY-18 | *(S5)* "Force open" [5]: what appears on the player's screen? | **Decided (#256): a popup over every window (image large, title, text below; Close / Open in Party)** (FR-PARTY-36). Rejected: ~~B open the `party.handout` window on it, in front (can land beside other windows and be missed)~~ | — | play-shell |
| OQ-PARTY-19 | *(S5)* Who closes it; players who are offline or reconnect | **Decided (#256): each player closes their own (Close, Esc, click outside); it waits for an offline player and opens at their next connect until closed; the DM can "Close on all screens"** (FR-PARTY-34, -37). Rejected: ~~B live only (offline players just get the toast and bell)~~, ~~C A plus auto-close after 30 s~~ | — | — |
| OQ-PARTY-20 | *(S5)* Targeting: how the DM picks who gets it | **Decided (#256): "Also open it on the screens of players who newly get it" tick in Share… (gainers only, named in the dialog), plus "Open on screens…" on a shared handout: everyone it's shared with, or ticked players** (FR-PARTY-33, -38). Rejected: ~~B only the Share… tick~~, ~~C always everyone it's shared with~~. *Mechanism (not a DM choice):* own `handout-present` rows, one per player, in the snapshot (measured +267 B per player, +1,517 B DM at 6); rejected a notification kind and a handout column | — | notifications |
| OQ-PARTY-21 | *(S5)* Pasting an image into the handout text [12] | **Decided (#256): the image joins the handout's images (end of the strip); the text is unchanged** (FR-PARTY-39, FR-ASSET-22). Rejected: ~~B an inline image at the cursor (`![](asset:…)` in the body)~~, ~~C an attachment chip in the text~~. Same decision for the compendium homebrew text ([OQ-ASSET-13](assets-pipeline.md#15-open-questions)) | — | assets-pipeline, compendium |
| OQ-PARTY-22 | *(S5)* **play-shell (track W)**: (a) one mount line for the player popup and one provider line for the DM uploader in the client roots; (b) the popup is a modal Dialog in FR-SHELL-01's dialog layer (over windows, chrome, toasts), under the dice layer; (c) removing `loot.log` from both window registries (append-only); (d) Party window default size with the Loot tab (440×560 today; the loot body was 440×472) | **Settled by seams S4:** (a) P1 and P2 each add one line to their client root, granted append-style, no wait on W1; (b) dialog layer, above windows and toasts, under the dice layer (W lists it in FR-SHELL-01); (c) the owning feature deletes its own line: P3 removes `loot.log` from both `windows.ts`; (d) Party stays 440×560 | no · settled | play-shell |
| OQ-PARTY-23 | Glossary | **Add "Present (handout)": open a shared handout on chosen players' screens until each closes it ("show" stays the scenes' word, "Show to players"); amend "Party board" (+ Loot tab)**. Settled by seams S12 (integrator adds Present, Attachment, Asset library at the gate merge) | no · settled | glossary |
| OQ-PARTY-28 | *(S6, BL-48)* How does the editor's Images row get above the fold? | **Decided (#288): A: Images block under the title, body below.** Options were: **A Images block under the title, body below** (always visible, any window size; the DM writes text after picking images) / B body Textarea down to 4 rows, Images stay last (keeps text-first order; a long strip still pushes it down) / C `party.handout` opens taller (WF's default sizes: a cross-track change that still fails on small screens) | — · decided (#288) | play-shell (C only) |

**Sprint 8, track CB** (owner spec-cb). Decided before the spec (#334): the summary exists, shows each PC's HP / AC, companions per ADR-0056, monsters never. **Bold** = suggested pick.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-PARTY-29 | **Strip or window; where by default; the DM's view** (also confirm: "monsters never" = no unowned or hostile creature; companions listed under owners per ADR-0056, FR-PARTY-51) | **Decided (#335): A (and the reading: no unowned or hostile creature; companions per ADR-0056).** **A. A small launcher window "Party status" in both clients (the DM sees the same rows), loads closed, placed by WF's one placer like Stats; the player opens it once and the shell remembers it: no new frame region, PCs stay clear by WF's rule** / B. A fixed strip (under the top bar, right of the tool rail; players only): always in view, but a new frame region and keep-out for WF's placer and the Fit, and it can't step off a PC / C. A tab in the Party window: no frame work, but hidden behind tabs during a fight | no (decided #335) | play-shell (WF), FR-PARTY-51, -53, FR-SHELL-140 |
| OQ-PARTY-30 | **What players see of other PCs** (A and B **amend #178 G6 / ADR-0036's "No HP, AC"**: a decision reversal) | **Decided (#335): A.** **A. HP numbers (cur / max), temp HP and AC, plus the conditions and death state they already get: what a table says aloud anyway; +343 B a player** / B. A band (healthy / bloodied / down) and AC: HP stays private, still a glance / C. A band only, no AC: closest to today (ADR-0036) | no (decided #335) | entities, ADR-0036 (proposed ADR), FR-PARTY-52 |
| OQ-PARTY-31 | **A PC hidden from players (#141)** in the summary | **Decided (#335): A.** **A. Accepted: its row and figures still show to other players (as Down and death state already do); hidden PCs are rare and DM-run** / B. Hide its figures while its combatant is hidden: a server-written copy flag on the character (one column, ADR-0039 pattern) | no (decided #335) | entities, FR-PARTY-52 |
| OQ-PARTY-41 | *(S9, RS ↔ PM seam)* Party Manager tab order with Reminders and Strongholds | **Closed per seams S1 + the DM's pick on PM's OQ-PARTY-33:** Party status 10, Handouts 20, Inventory 30, Loot 40, **Reminders 50, Strongholds 60** in PM's `party-tabs.ts` registry (FR-PARTY-71). Rejected: ~~Reminders right after Party status~~ | — · closed (S1) | PM (party-board) |
| OQ-PARTY-42 | *(S9, RS ↔ PM seam)* Six tabs at 550 px | **Closed per seams S1 + OQ-HOLD-07 A (DM #339):** full labels, the strip scrolls whenever they don't fit (FR-PARTY-46, FR-PARTY-76). Rejected: ~~shorter labels~~, ~~two rows of tabs~~ | — · closed (S1) | PM |
| OQ-PARTY-32 | **Which AC** | **Decided (#335): A.** **A. The sheet's stored AC (`statBlock.ac`): one plain field, same for every viewer** / B. Effective AC with active modifiers (Shield of Faith +2, FR-MOD-24): truer in a fight, but others never get modifiers, so it needs a server-written copy column refreshed by every effect change | no (decided #335) | effect-modifiers, FR-PARTY-52 |
| OQ-PARTY-47 | *(Sprint 9, track FX, BL-79)* Other players see a draft PC, with its HP and AC, in Party status. The draft flag lives on the owner-only sheet, so FR-PARTY-51's "drafts out" can't apply for them. The CB3 ruling (#336) allowed it; the BL asks whether a draft PC's existence is private. | **Decided (DM #339): A.** Keep: other players see a draft PC in Party status; BL-79 closed as by design (a draft behaves as ready, token included, FR-CHARX-11). | no (decided) | PARTY, ENT, CHARX |

**Sprint 9, track PM** (owner spec-pm). Decided before the spec (#338): the rename, Party status first, `party.summary` gone, Companions as a section of the Party status tab (owners' companions under their PC), 550 px. Decided at DM gate 1 (#339): every bold pick below.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-PARTY-33 | **Tab order after Party status** | **Decided (DM #339): A.** Party status · Handouts · Inventory · Loot, then RS's Reminders · Strongholds: today's order kept, new tabs at the end | no (decided) | FR-PARTY-60 |
| OQ-PARTY-34 | **Which tab a launcher open shows** | **Decided (DM #339): A.** The tab you used last (Party status the first time and after the migration): as today, no surprise switch | no (decided) | FR-PARTY-60 |
| OQ-PARTY-35 | **Where companions sit in the Party status tab** (#338: "a section … each owner's companions under their PC") | **Decided (DM #339): A.** Directly under each PC's row, indented: one list, owner and pets read together, no PC named twice | no (decided) | FR-PARTY-61 |
| OQ-PARTY-36 | **What players see per tab** | **Decided (DM #339): A.** Exactly today's views (§7 table): Party status per ADR-0063 (other PCs' HP / temp HP / AC), other players' pets only while present, with a band; Handouts only those shared with them; Inventory Take / Give; Loot their body: no visibility change | no (decided) | FR-PARTY-61, -65 |
| OQ-PARTY-37 | **Seam with RS** (new `reminders` / `strongholds` specs): Reminders and Strongholds as Party Manager tabs register through `party-tabs.ts` (FR-PARTY-67) after PM2. At 550 px the six labels (≈ 600 px) don't all fit: the strip scrolls sideways (FR-PARTY-46), or the last tabs go into a "⋯" menu, or Strongholds is a launcher window of its own | **Resolved (integrator, sprint-9 seams S1, S2):** registry entry `{id, label, order, visible?(viewer), render}`; PM 10–40, RS Reminders 50, Strongholds 60; the strip scrolls (FR-PARTY-46); an invisible remembered tab falls back to Party status (FR-PARTY-60); Strongholds is a tab opening RS's `hold.stronghold` window (no launcher unless the DM picks OQ-HOLD-07 B). Rejected: ~~a "⋯" overflow menu~~ | no · settled | RS, FR-PARTY-67 |
| OQ-PARTY-38 | Glossary | **Add "Party Manager: the party window (Party status, Handouts, Inventory, Loot …), opened from the launcher"; "Party board" and "Party window" retire as synonyms of it; "Party status" → "the Party Manager tab with each PC's HP, temp HP and AC and their companions"; "Pet: … listed in Party Manager"** | no · integrator | glossary |
| OQ-PARTY-39 | **Seam with FX** (BL-79: other players see a draft PC in Party status; FX's fix pack): the fix lands in the Party status row list, which PM2 moves into `StatusTab.tsx` | **Resolved (integrator, review-b ruling 19):** per FX's OQ-PARTY-47 (DM pick). Option A is FX's `summary-logic.ts` row filter after PM2; option B (a server-written draft flag) needs an entity column and a whitelist line and rides **RS0's lane**. PM2 keeps the filter in `summary-logic.ts` | no · settled | FX, FR-PARTY-61 |

## 16. Out of scope

- *(S9)* Editing HP / AC or pets' stats from Party status beyond the existing pet menu; a party portrait strip; per-tab windows (a tab torn off into its own window); RS's Reminders / Strongholds content; player-made pets.

- *(S8)* Editing HP / AC from Party status; NPC allies or monsters in it (never, #334); a portrait strip (BG2 style, [theme-system](post-mvp/theme-system.md)); effective AC (OQ-PARTY-32 B); spell slots, hit dice or other sheet figures.

- *(S6)* Summons in the Party window (OQ-PARTY-25); pet inventory or gear; player-made pets; a pet's notes for its owner (FR-CHARX-70 keeps them DM-only).

- See §4. PDF (OQ-PARTY-02), party notes (OQ-PARTY-07), player pins / annotations (OQ-PARTY-09), item references (OQ-PARTY-13), a "Give" button on the sheet's own Inventory tab (later, via CHARX), handout folders and reordering, load-older for the loot log (LOOT).
- *(S5)* Presenting to the DM's own screen or to players who can't see the handout; a present queue (one per player, the newest wins); inline images in text (OQ-PARTY-21 B / C); player uploads.
