---
title: Product updates
prefix: UPD
status: complete
owner: spec-settings
phase: post-mvp
---

# Product updates

> Five-minute read. Asked for by the DM, 2026-12-22 ([#489](../decisions-log.md)): a place "for product updates, where i can grab product changes … then i can shortcut for changes since last session and let players know what's changed, keeping it very brief, just a title and brief description of new or changed features." The DM left the open points to the orchestrator (§15). Complete 2026-12-22 ([#490](../decisions-log.md)): the orchestrator's picks under #489, for the DM's review.

## 1. Summary

- Each change people will notice is one small **update** file in the repo: a title and one or two plain sentences.
- Settings gets a tab **What's new**: the updates since the last session, ticked and ready.
- **Show to players** opens them on every player's screen and leaves them in their notifications. **Copy as text** is for the group chat.

## 2. Scope

- The update files, their rules, the test that checks them, the agents' rule and the reminder.
- The server's memory of when it first ran each update.
- The What's new tab (DM) and the What's new window (what was shown).
- 18 updates for December 2026.

## 3. Goals

- Telling the players takes two clicks: What's new → Show to players.
- "Since last session" is right without anyone keeping a list.
- An update for the DM only never reaches a player's computer.

## 4. Non-goals

- Updating the app from the browser. Version numbers, release notes, links to commits.
- Pictures or formatting in updates. Players browsing updates that weren't shown.
- Editing an update's text in the app: the DM unticks it, or edits the copied text.

## 5. User stories

**DM**
- As the DM, I want to open one tab before the game and see what changed since we last played.
- As the DM, I want to untick what doesn't matter and show the rest to everyone at once.
- As the DM, I want the same list as text for the group chat.

**Player**
- As a player, I want to read what's new in half a minute, also when I join late.

## 6. Functional requirements

**The files**

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-01 | One file per change: **`updates/<date>-<slug>.json`** at the repo root, e.g. `updates/2026-12-20-encounter-folders.json`. The file name without `.json` is the update's **id** (at most 60 characters, kebab-case) and carries its date. | Two branches never touch the same file (OQ-UPD-01) |
| FR-UPD-02 | Content: **`{"title", "text", "kind": "new" \| "changed", "audience": "all" \| "dm"}`**, nothing else. Title: 1–60 characters, no full stop at the end. Text: 1–160 characters, one or two sentences. Both on one line, trimmed. Together at most 260 bytes as stored (UTF-8, JSON escapes counted, the quotes around each not). | So 20 always fit in a Show (FR-UPD-16) |
| FR-UPD-03 | **Plain words.** Title and text are refused when they hold: a requirement, question, ADR, backlog or contract number (`FR-CBT-12`, `ADR-0016`, `BL-7`, `CON-20`); a decision number (`#489`); code marks (backtick, `_`, `{`, `}`, `<`, `>`, `\`, `()`, `--`); a dotted name (`camp.setFeature`, `play.ts`); a camelCase word (except macOS, iPad, iPhone); one of these in capitals: API, CI, DB, MCP, REST, WS ("a long rest" is fine); or one of these words: endpoint, fixture, intent, payload, refactor, schema, slice, snapshot, websocket. | One shared check, used by the test and the server |
| FR-UPD-04 | A test reads **every** file in `updates/` and fails with the file's name and the reason (FR-UPD-01–03, a date that doesn't exist, a second file with the same title). | `scripts/lib/updates.test.ts`: tests in `src/shared/` may not read files. CI runs it; `bun run check` picks it when a file in `updates/` changed (one rule in `affected.ts`) |
| FR-UPD-05 | A file is **never renamed** once on `main` (it would count as a new update). Its text may be corrected. A deleted file leaves the list; what was already shown stays as it was shown. | Convention, in AGENTS |

**First run**

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-06 | At start the server reads `updates/` of the checkout it runs from, keeps the valid updates in memory, and stores **the time it first ran each id** (`product_update_run`, one table for the whole server, not per campaign). A known id keeps its time. | Files changed while it runs count from the next start |
| FR-UPD-07 | **The first start with this feature** (a stored mark says whether it happened): updates already there count as first run at **06:00 the morning after their own date** (server's local time), never later than now, and show their own date in the list. From then on: the time of the start. | OQ-UPD-03. After midnight a game is still running; those updates belong to that evening |
| FR-UPD-08 | **Never stops the server:** a missing folder, an unreadable or invalid file, or a failed write logs one warning and the server starts without that update. | A failing start step would otherwise refuse to start |

**Since last session**

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-09 | **Last session** = the active campaign's newest finished **table session** of at least an hour. A table session is session-timeline's (FR-TLINE-01): a session from its first to its last line **players see**. **Finished** = that last line is at least 6 h old. | One rule with the Sessions tab, one shared function. A hidden test roll while preparing isn't "last session" (OQ-UPD-02) |
| FR-UPD-10 | **Since last session** = updates first run **after the last line players saw** in it. An evening still going on doesn't move it. No such session → this choice reads "No session yet" and shows the last 30 days. | |

**What's new tab** (DM, `upd.news` in [Settings](settings.md#6-functional-requirements))

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-11 | A Select: **Since last session (14 Dec)** (default, with the day that session started, server's local time), **Last 30 days**, **All**. Both ranges go by first run. | |
| FR-UPD-12 | Rows, newest first: title, text, the day it first ran here, a badge **New** or **Changed**, and **DM only** where it applies. The Tooltip on the day gives the update's own date when it differs. | OQ-UPD-04 |
| FR-UPD-13 | A checkbox on every row for everyone, **all ticked** when the tab opens or the range changes; a DM-only row has none. Above 20, the newest 20 are ticked and the rest can't be until one is freed ("20 at most"). | |
| FR-UPD-14 | **Copy as text**: the ticked updates as below, then the Toast "Copied". A DM-only update is never in it. | Works offline |
| FR-UPD-15 | **Show to players** sends the ticked ids (FR-UPD-16), then the Toast "Shown to players". Disabled with nothing ticked or while not connected; a refusal shows inline and keeps the ticks. | |

**Show to players**

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-16 | **`upd.show {ids}`** (DM; 1–20 different ids). The server looks each one up itself: unknown → `not_found`; **DM only → `invalid`**, nothing sent. One transaction: one notification of kind **`product-updates`**, audience `all`, holding the titles, texts and kinds **as they read now**, newest first. | Never trusts text from the client |
| FR-UPD-17 | The window **`upd.shown` "What's new"** opens on every connected player's screen, as a shared recap does ([FR-RECAP-21](session-recap.md#6-functional-requirements)): only on the live event, placed clear of characters, after resume while paused, and not over a player who is typing ([FR-SHELL-227](play-shell.md#6-functional-requirements)); two shows → the newest. When it closes, a map it moved goes back (FR-MAP-125). The DM's own screen gets one Toast only. | |
| FR-UPD-18 | It stays in everyone's notifications ("What's new: 5 updates", or "What's new: ‹title›" when there is one) with **Open** (`note-product-updates-open`), so a player who was away reads it later. It counts as unread for them, except on their very first visit in a browser, where what is already there counts as seen ([FR-NOTE-18](notifications.md#6-functional-requirements)). | |
| FR-UPD-19 | **Players can open only what was shown.** No route, command or record gives a player the list. | Leak test |

**Agents**

| ID | Requirement | Notes |
|---|---|---|
| FR-UPD-20 | AGENTS §9.8 and §9.1 get the texts in §7. | The orchestrator edits AGENTS |
| FR-UPD-21 | **Reminder:** when the branch changes a file under `src/client/`, `src/server/` or `src/shared/` (tests aside) and adds none in `updates/`, `bun run check` ends with one line. It never changes the exit code. | Pure function over the changed files |

## 7. UI/UX notes

Reference [visual-direction](../design/visual-direction.md). Kit Select, Checkbox, Badge, Button, Tooltip; the window as the Recap's. No new styling.

```text
┌ Settings ───────────────────────── – × ┐
│   Campaign    You  [ What's new ]      │
│ [ Since last session (14 Dec)      ▾ ] │
│ ☑ Blind rolls            New    19 Dec │
│   The DM can ask for a roll whose …    │
│   Encounter folders  Changed DM only   │
│   Sort encounters into folders, …      │
│ ────────────────────────────────────── │
│ 4 ticked  [Copy as text] [Show to pl…] │
└────────────────────────────────────────┘
```

- **States:** loading skeleton rows; error with **Retry**; empty "Nothing new since last session." with a **Last 30 days** button; disconnected → Show disabled, the loaded list stays.
- **DM view:** the tab. The bottom row is pinned; the list scrolls.
- **Player view:** window `upd.shown`: titles, texts, badges, the day it was shown. No launcher entry, 400 × 420, min 320 × 240, not reopened by a reload.
- **Test IDs:** `upd-tab`, `upd-range`, `upd-last-30`, `upd-row` + `data-record-id` + `data-value` (`all` \| `dm`), `upd-tick`, `upd-copy`, `upd-show`, `upd-empty`, `upd-error`, `upd-retry`, `upd-window`, `upd-shown-row`, `note-product-updates-open`.

**Copied text:**

```text
What's new
• Blind rolls: The DM can ask for a roll whose result only they see.
• Notes on the map: Pin a note with a title and text to any map.
```

**Text for AGENTS §9.8** (a new line in the list):

```md
- [ ] People at the table will notice the change? One file `updates/<yyyy-mm-dd>-<slug>.json` in the same branch: `{"title", "text", "kind": "new" | "changed", "audience": "all" | "dm"}`. Title ≤ 60 characters, text ≤ 160, one or two plain sentences for a player, no numbers of requirements or decisions, no code words. `dm` = only the DM will notice. One file per change people see, not per slice; a fix nobody noticed needs none. Never rename a file that is on `main` ([product-updates](docs/specs/product-updates.md)).
```

**Row for AGENTS §9.1:** `updates/` · no alias · "Product updates, one JSON file each, read by the server at start; never imported by a client" · imports nothing.

**The reminder:**

```text
note: no product update in this branch. If people will notice the change, add updates/<date>-<slug>.json (AGENTS §9.8).
```

## 8. Data model

| Entity | Field | Type | Notes |
|---|---|---|---|
| ProductUpdateRun (new table, server-wide) | updateId | text, primary key | The file's id |
| | firstRunAt | timestamp | FR-UPD-06, -07 |
| Server fact (existing `db_meta`) | `product-updates` | text | Set on the first start with this feature |
| Notification (existing) | payload, kind `product-updates` | JSON leaf | `{updates: [{title, text, kind}]}`, at most 6 KB |

- **Relations:** none; the files are the source, the table only remembers. An id with no file is kept and ignored.
- **Derived values:** last session, the ranges, the ticks.
- **Persisted runtime state:** first runs and shown notifications. Range and ticks are page memory.

## 9. API & events

**REST**

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/updates` | DM | `{updates: [{id, title, text, kind, audience, firstRunAt, firstRunDay}], lastSession: {from, to, day} \| null}`, newest first, at most 500; the days are the server's local dates. No active campaign → `lastSession` null. Player link or no secret → 401 |

Read when the tab opens, on coming back to it (the ticks stay; an update not listed before comes ticked) and after a reconnect.

**WS intents**

| Intent | Who | Validation / ownership |
|---|---|---|
| `upd.show {ids}` → `{notificationId}` | DM; player → `forbidden` | FR-UPD-16 |

**WS events**

| Event | Payload | Visibility rule |
|---|---|---|
| `NotificationCreated` (existing), kind `product-updates` | The notification row | Audience `all`; holds updates for everyone only |

Storing first runs is a server start step (`upd.recordRuns`): not an intent, not logged, no event. `upd.show` is logged through its notification, as `recap.share`.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Read the list | Yes | No | REST, DM only |
| Show to players | Yes | No | Role |
| Read what was shown | Yes | Yes | Notification audience |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** no window opens by itself later; the notification is there, unread.
- **DM disconnect / reconnect:** the list is read again; ticks are kept for updates still listed.
- **Server crash mid-action:** Show is one transaction: nobody has it, or everybody does. A crash while storing first runs stores none; the next start does it.
- **Backup restored:** updates first run after that backup count as new at the next start, so some show twice. Better than missing one.
- **Older checkout started again:** unknown ids in the table are ignored; their time is kept for when they come back.
- **Restart in the middle of a session:** what first runs then counts as before that session's end, so it isn't in Since last session afterwards; Last 30 days has it.
- **Another campaign:** first runs are the server's, the last session is the active campaign's: each table sees what is new since it last played.
- **Concurrent:** two DM tabs both Show → two notifications; players' window shows the newest.
- **Invalid / malicious input:** strict check of ids (pattern, 1–20, no repeats). Ids never touch the file system: the server looks them up in memory. Titles and texts render as plain text.

## 12. Performance & bandwidth

- Players: 0 B until something is shown. A Show of 5 updates ≈ 1.3 KB per player, of 20 ≈ 5 KB, and the same in each snapshot while it is among the newest 100 notifications. One Show a session keeps a year under 100 KB. Only 100 full Shows in a row (≈ 500 KB) would reach the players' 512 KiB snapshot ceiling, which warns and still sends (OQ-UPD-08). Re-run the CON-44 test with ten Shows of 20.
- DM: `/api/updates` ≈ 300 B per update, only with the tab open.
- Start: about 200 small files a year, read once.

## 13. Test plan

In test mode the server reads **`fixtures/updates/`** instead of `updates/`: five updates, of which one is DM only with the marker word "Obsidian lantern". A loader-only command, `upd.seedRuns` (no route, no intent, as strongholds' fixture commands), writes first runs at the fixture's own time, and the mark: start steps don't run while fixtures load. Past times come from **`agoMinutes`**, the per-fixture clock of session-timeline's slice 1; without it a whole load is one instant. Bundle **`product-updates`** (on `base`, with `player-2`), oldest first: first runs of two updates (40 and 10 days ago) and the mark; a two-hour session three days ago with player rolls; a hidden DM roll yesterday. The other three updates first run at the server's start. E2E alias `product-updates-e2e`.

| Level | What |
|---|---|
| Unit | `FR-UPD-02 / -03 rules` (each refused pattern; 261 bytes refused, 20 updates of 260 fit the payload cap; "D&D", "5e", "long rest", "macOS" pass); `FR-UPD-04 every file in updates/`; `FR-UPD-09 last session` (still going on, under an hour, only lines players don't see, hidden lines after the last seen one, across midnight, none); `FR-UPD-10 / -11 ranges`; `FR-UPD-14 copied text`; `FR-UPD-21 reminder` |
| Integration | `FR-UPD-06 / -07 first run` (first start backdates, never into the future; second start keeps; a new file gets now); `FR-UPD-08 bad file, no folder → starts`; `FR-UPD-16 show` (one row, texts from the server, DM only → `invalid`, unknown → `not_found`, 21 → `invalid`, player → `forbidden`, crash before / after commit); `upgrade:check` |
| E2E | `product-updates.e2e.ts`: tab shows three → untick one → Show → the player's window has the right ones; a player who joins later opens it from notifications. Not the 30-day range: e2e loads at a fixed date (FR-FIX-29), so units and the walkthrough check it |

**Leak check:** "Obsidian lantern" is in no player frame, ack, snapshot or notification, not in the built player bundle, and `GET /api/updates` with a player link → 401. No client file imports from `updates/`.

**Walkthrough** (DM A, players B and C; bundle `product-updates`, B connected, C not yet; **`PP_TEST_MODE=1`** for load and start, or the server reads the real `updates/`):

1. A: gear → What's new → "Since last session" with the day three days ago (not yesterday's hidden roll); three rows, one of them DM only without a checkbox, the others ticked.
2. A: Last 30 days → four rows; All → five.
3. A: back to Since last session, Copy as text → the clipboard holds the two titles and texts, no DM-only one.
4. A: untick one → Show to players → Toast. B: the What's new window opens with one update.
5. C, who has been here before, joins → no window; the bell shows one unread; Open → the same update.
6. B: close it, reload → closed; Notifications → Open → back.
7. A: tick both again, pause, Show → B sees nothing yet; resume → the window opens.
8. A: disconnect the network → Show greys out, Copy works.
9. Restart the server → the list and days are the same.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [settings](settings.md) | The tab registry (`settings-tabs.ts`, FR-SET-02) | complete |
| [notifications](notifications.md) | A new info kind, own size cap; one line in `kinds.ts` and in both `notification-views.ts` | complete |
| [stats](stats.md) | Its session list (`SessionCache`), unchanged | complete |
| [session-recap](session-recap.md) | The Share pattern (window, pause, history) | complete |
| [play-shell](play-shell.md) | Window `upd.shown` in both `windows.ts`, size-table row, goldens | complete |
| session-timeline (`spec/session-timeline`) | From its slice 1: the table-session function (FR-TLINE-01, -02) and the fixture clock `agoMinutes`. **U2 waits for it** | in review |
| [single-executable](post-mvp/single-executable.md) | Later: the update files must ship inside the program | unclaimed |
| AGENTS §9.1, §9.8, §9.9 | **Amended** with the texts in §7; `updates/` is nobody's shared file: anyone adds their own | orchestrator |

**Build slices** (branch `build/product-updates`, in order)

| Slice | What | Files | Shared files |
|---|---|---|---|
| U1 Files | Schema and word check, the test, the backfill, the reminder. Needs nothing, can start before Settings | `updates/*.json`, `src/shared/product-updates/`, `scripts/lib/{updates.test,update-note}.ts` | `scripts/check.ts`, `scripts/lib/affected.ts`; AGENTS (orchestrator) |
| U2 Server | Table, first runs, `GET /api/updates`, `upd.show`, the kind; bundle. Needs session-timeline's slice 1 on `main` | `src/server/features/product-updates/` (`fixture-commands.ts` too), `fixtures/units/product-updates/`, `fixtures/updates/` | `db/schema.ts`, `app.ts`, `features/index.ts`, `notifications/kinds.ts`, `fixtures/bundles/index.ts`, protocol §220, data model §168 |
| U3 Clients | What's new tab, `upd.shown` window, notification views, e2e. Needs Settings S1 on `main` | `src/client/dm/features/product-updates/`, `src/client/common/features/product-updates/` | `settings-tabs.ts`, both `windows.ts` and `notification-views.ts`, `size-table.ts`, goldens |

**Backfill** (written in U1; ids are file names, wording final)

| File | Kind | For | Title | Text |
|---|---|---|---|---|
| 2026-12-04-reference-folder | New | DM | Reference folder for a campaign | Point a campaign at a folder with your notes. Your assistant reads them before it makes creatures or items. |
| 2026-12-05-bigger-maps | Changed | DM | Bigger map images | Map images can now be two and a half times as large. Players still download a lighter copy. |
| 2026-12-05-map-variants | New | DM | Day and night maps for one scene | Give a scene up to eight maps, such as day and night, and switch between them. Tokens, walls and fog stay in place. |
| 2026-12-05-players-see | New | DM | Choose what players see on a scene | Hide fog, tokens, props or walls and doors from the players, scene by scene. Your own view stays the same. |
| 2026-12-05-creature-tabs | New | DM | Tabs for players, NPCs and monsters | Tag a creature as a named or a generic NPC and find it under its own tab in the Creatures window. |
| 2026-12-05-map-wide-props | New | DM | Props as large as the map | Stretch a prop over the whole map, draw it above the tokens, like treetops, or hide it from your own view. |
| 2026-12-05-small-tokens | Changed | Everyone | Tiny and Small creatures look smaller | Their tokens are drawn at half and three quarters of a square. They still take up the whole square. |
| 2026-12-06-compendium-source | New | Everyone | Filter the Compendium by source | Show only homebrew or only imported entries, on every tab. |
| 2026-12-06-saddlebag-badge | Changed | DM | Griffon's Saddlebag items stand apart | They have their own badge and filter, and no longer count as your homebrew. |
| 2026-12-06-smoother-big-maps | Changed | Everyone | Smoother big maps | Very large maps and props load in pieces, so zooming in stays sharp with fewer hiccups. |
| 2026-12-07-backup-any-time | New | DM | Back up whenever you like | One command saves a copy of the campaign and its images, even while the game is running. |
| 2026-12-17-map-notes | New | Everyone | Notes on the map | Pin a note with a title and text to any map. Everyone sees the players' notes; the DM's stay hidden until shown. |
| 2026-12-18-saves-with-damage | New | Everyone | Saves that deal damage | When the DM asks for a save, the damage and conditions reach everyone in one go. Your resistances count. |
| 2026-12-18-traps | New | DM | Traps on the map | Give a hidden map note a save and its damage. Spring it, and the request to the players is already filled in. |
| 2026-12-19-blind-rolls | New | Everyone | Blind rolls | The DM can ask for a roll whose result only they see, for Insight and the like. You see that you rolled, not the total. |
| 2026-12-19-delete-creatures | New | DM | Delete creatures you made | Remove a creature you made by mistake. One that is still in use, or has been in a fight, is kept. |
| 2026-12-20-many-tokens | Changed | DM | Change several tokens at once | Select tokens and right-click one: size, shape, owner, hiding and deleting now apply to all of them. |
| 2026-12-20-encounter-folders | Changed | DM | Encounters in folders | Sort encounters into folders, search them, copy them and link them to a scene. Fill one from the tokens you selected. |

Checked by script against FR-UPD-01–03. Sprint 16's own changes get theirs in their branches.

## 15. Open questions

Each one: **Decided: orchestrator pick under #489, for the DM's review.** None blocks.

| ID | Question | Options (pick marked) | Reason | Affects |
|---|---|---|---|---|
| OQ-UPD-01 | Folder and format | **A. `updates/`, JSON, date in the file name** · B. Markdown with front matter · C. Under `docs/` | No parser needed; the folder sorts by date; pushes that touch only `docs/` skip CI, so a bad file there would go unseen | FR-UPD-01 |
| OQ-UPD-02 | Which evenings count as a session here | **A. A table session of at least an hour, as in the Sessions tab** · B. Any derived session · C. At least an hour, with a line by a player | One rule for both features. With B, one test roll while preparing would empty "Since last session" the next day; C needs data the session list doesn't hold | FR-UPD-09, -10 |
| OQ-UPD-03 | A date compared with a time of day | **A. 06:00 the next morning** · B. The end of that day · C. Its start | With C, an update from the day you played would be missed; with B, one after a game that ran past midnight. Seeing one twice is harmless | FR-UPD-07 |
| OQ-UPD-04 | Which day a row shows | **A. The day it first ran here** · B. The update's own date | It is what "since last session" goes by, so the list never looks wrong | FR-UPD-12 |
| OQ-UPD-05 | What a Show keeps | **A. The texts as shown** · B. Only the ids, read again on open | Later edits don't change what players were told, and players need no way to ask the server for updates | FR-UPD-16, -19 |
| OQ-UPD-06 | A mark on updates already shown | **A. None** · B. "Shown 22 Dec" per campaign | The default range moves on by itself after each session; B needs a second table | FR-UPD-12 |
| OQ-UPD-07 | Glossary | **A. Add "Product update"** (one noticeable change, title and text; not a software update) and **"First run"** · B. None | "Update" alone also means installing one | glossary |
| OQ-UPD-08 | Size of a Show | **A. 20 updates, 6 KB, the contrived worst case accepted** · B. Ids only, texts read on open · C. 10 updates | B adds a way for players to ask the server; C would cut a busy month | FR-UPD-13, -16 |

## 16. Out of scope

- An assistant tool that lists or shows updates. Translating them. A "what's new" for people without a player link.
