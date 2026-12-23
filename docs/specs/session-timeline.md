---
title: Session timeline
prefix: TLINE
status: complete
owner: spec-session-timeline
phase: post-mvp
---

# Session timeline

> Two features in one spec: the tab and loot by session. Asked for by the DM, 2026-12-22 ([#489](../decisions-log.md)): "a session timeline would be nice, with party facing recaps", stats beside them, "all this can be under party manager", and loot linked to "the session we're currently playing" instead of a clock time. The DM saw the tab's layout and left the open points to the orchestrator; every pick is in §15. Complete 2026-12-22 ([#491](../decisions-log.md)): the orchestrator's picks under #489, for the DM's review.

> **Amended 2026-12-23 ([#496](../decisions-log.md)):** sessions are now stored: a name and a date the DM manages. [Sessions](sessions.md) replaces FR-TLINE-01 to -03, -06, -07 and -11 to -19, a note's own date (`playedOn`, `notes.setPlayedOn`) and the day grouping; [its §14](sessions.md#14-dependencies) lists what stays.

## 1. Summary

- A **Sessions** tab in Party Manager: one row per day of play, newest first, with the party's own recap text and that session's stats.
- A recap is a **recap note**: a Session note with a date. It's written together, like any note, and also shows in Notes.
- The Loot tab groups its log by session, and Inventory and Stores rows name the session an item was awarded in. Loot handed out shortly before the first roll counts for that session, not last week's.

## 2. Scope

- The tab, Write recap, a note's date, and one note open in Notes and in the tab at once.
- Session labels in Loot, Inventory and Stores, on one loot rule shared with the [Session recap](session-recap.md).

## 3. Goals

- Last week's recap, stats and loot in two clicks from the launcher.
- The DM, every player and the recap agree on which session a piece of loot belongs to.
- No date or label tells a player about a DM-only roll, Stores or item.

## 4. Non-goals

- A stored session, or a Start / End session button ([ADR-0013](../architecture/adr/0013-session-journal-scope.md) holds).
- Generated recap text; private recaps; MCP tools; moving loot to another session by hand.

## 5. User stories

- **Player:** the day after, I press Write recap and type what I remember while Thorn's player fixes the names.
- **Player:** I see a Moonblade in the inventory and click "The burnt ledger · 12 Dec" to read how we got it.
- **DM:** I hand out loot while people are still sitting down, and it shows under tonight.

## 6. Functional requirements

**Sessions and days**

| ID | Requirement |
|---|---|
| FR-TLINE-01 | **Table session** = a session ([FR-STATS-13](stats.md#6-functional-requirements)) as the players list it: from its first to its last line players see. The DM gets the same times here, so rows, days and loot match on every screen. A session of DM-only lines (a prep night) is not a table session. |
| FR-TLINE-02 | `stats.query {scope: "sessions"}` rows gain **`table {day, from, to} \| null`**: `day` = the server's local date of `from` (`YYYY-MM-DD`), null when it is not a table session (DM only; players never get such a row). Everyone gets the same newest 200 table sessions; the DM also gets the newest 100 DM-only ones. If older table sessions were cut, the answer has **`olderTo`**: when the newest of those ended. The other fields don't change. |
| FR-TLINE-03 | A page keeps **one session list** for the tab, Loot and Inventory. It asks when one of them is first in view, after each snapshot, and when a public log line or a loot entry falls outside every loot range it knows (FR-TLINE-16). While the Sessions tab is in view, any public log line asks too, at most once a minute. *Note (2026-12-22, [calendar](calendar.md#6-functional-requirements) FR-CAL-10):* a line that isn't play never asks. |
| FR-TLINE-04 | "In view" = the window isn't minimised and the tab is the chosen one. The board tells each tab, since hidden tabs stay mounted ([FR-PARTY-50](party-board.md#69-sprint-7-bl-48-copy-and-tabs-track-fu)). The Stronghold window does the same for its Stores tab. |

**The tab**

| ID | Requirement |
|---|---|
| FR-TLINE-05 | Seventh tab **Sessions**, id `sessions`, order 45 (right after Loot), both clients, always visible. One column, newest day first. Tabs that don't fit get the character sheet's ‹ › arrows. The whole tab is a lazy chunk. |
| FR-TLINE-06 | **Rows:** one per dated recap note, and one "No recap yet" per day that has a table session of at least an hour and no recap note. A shorter session gets a row only while a loot label has it open. Two recap notes on one date are two rows, by title. |
| FR-TLINE-07 | A row shows its date ("12 Dec", with the year when it isn't this year) and title. A title that is only the default for its own date isn't repeated: "Recap" in grey. |
| FR-TLINE-08 | **One row is open at a time.** Its header, with who is here, the status and the banners, stays in view while a long text scrolls. It shows the live editor at full width, as tall as its text, plus Rename, Date and Open in Notes. **Date** offers the days that read "No recap yet" (the newest 8) as one-click choices, and a date field. The newest recap opens the first time the tab is in view. Closing Party Manager resets this. A new date keeps the open recap open; one binned while open keeps its row, with Restore. |
| FR-TLINE-09 | An open editor stays open while its tab is hidden, as Notes does when minimised. Leaving a row or closing the window sends unsent typing first, then closes the editor. Offline, the editor's session lives on in page memory, off screen; it sends at reconnect, then closes. Opening that note again on the page picks it up. If the text can't be sent by then (the note is gone or full), a toast names the note and offers Copy my text. Notes gets the same, since it shares the pane. |
| FR-TLINE-10 | **Stats** is a fold under the text, closed at first: "Stats · 3 fights". Open, it adds downs and net gold to that line and shows the Recap window's sections for that viewer (`RecapSections`), loot included. Downs = everyone in the fights' Downs lists, allies too *(2026-12-22: it counted characters only, "0 downs" above a list that named one)*, or the party table's if that is more: a character can go down outside a fight. `recap.query` runs only while the tab is in view and the fold is open; it asks again when that session's loot range changes, or loot falls in it. |
| FR-TLINE-11 | Stats attach by date. With several table sessions that day, the longest one's show (a tie: the later), with "2 sessions this day. Stats are from the longest, 18:02–23:40". No table session that day: "No session was played on this date"; a day older than the list: "Stats go back 200 sessions". |
| FR-TLINE-12 | **Write recap** shows on the newest day with a table session of at least an hour and no recap note, and on any other day without one once its row is open. Anyone may press it. `notes.writeRecap {playedOn}` creates the Session note "Session 12 Dec 2026", or returns the one that date already has; it then opens with the cursor in the text. |
| FR-TLINE-13 | `notes.setPlayedOn {noteId, playedOn \| null}` sets or clears the date of a live Session note, for anyone. Another category → `invalid`; binned → `not_found`; same value → ack, no write. A new date moves "who · when", as a category does; it doesn't refresh backlinks. Both commands add nothing to the game log or event log, and reach everyone ≤ 1 s. |
| FR-TLINE-14 | Session notes without a date sit at the bottom as **No date**, by title, each with **Set date** (the same popover as Date, FR-TLINE-08). |
| FR-TLINE-15 | `writeRecap` in detail: several notes on that date → the oldest. Title taken by an undated Session note → that note gets the date. Title taken by any other live note → "Session 12 Dec 2026 (2)", then (3). 1,000 live notes → refused as [FR-NOTES-03](linked-notes.md#6-functional-requirements). |

**Which session loot belongs to**

| ID | Requirement |
|---|---|
| FR-TLINE-16 | One pure shared function gives each table session its **loot range**, without a clock. For table session N after P, it starts at the later of `P.to + 6 h` and `N.from − 6 h` and ends where the next one starts. The newest ends at `to + 6 h`; the first starts at `from − 6 h`. Where the list was cut, `olderTo` stands in for `P.to`, so a page gets the same ranges as the server. Start included, end not. |
| FR-TLINE-17 | The server's recap and both tabs use this function. Nothing is stored on a loot entry. |

| Loot given | Belongs to |
|---|---|
| During P, or less than 6 h after it ended | P |
| 6 h or more after P, and N's first line comes within 6 h | N |
| 6 h or more after P, and N's first line comes later than that | P |
| 6 h or more after the newest session, nothing played since | **Since last session**; in no recap yet |
| More than 6 h before the first session, or no session yet | **Before the first session**; in no recap |
| Before the oldest session in a list that was cut (`olderTo`) | **Earlier**; in its own session's recap |

| ID | Requirement |
|---|---|
| FR-TLINE-18 | The recap's Loot section uses the loot range instead of `[from, next from)`. For a DM-only session it is empty. The recap memo's loot stamp also counts the rows in range, so a range that grows is never answered from an old memo. |

**Loot tab, Inventory and Stores**

| ID | Requirement |
|---|---|
| FR-TLINE-19 | **Label** of a day: "The burnt ledger · 12 Dec" with a recap note (the first by title), else, or when its title is only the default, "12 Dec". A click opens Party Manager on Sessions with that day's row open and in view. The three texts in bold above aren't links. |
| FR-TLINE-20 | **Loot tab:** the log's rows sit under label headings, newest first, moves included. Two sessions on one day share a heading. Rows lose their clock time; the row's tooltip has the full date and time. If the session list can't load, the log shows without headings. |
| FR-TLINE-21 | **Inventory and Stores rows** carry the label of the latest session the stack was awarded in. The tooltip lists every session, newest first. |
| FR-TLINE-22 | A `party_item` row keeps **`awardedAt`**: the times its units were awarded, at most the newest 10 and never more than its quantity. Equal times are kept once. Labels come from these times through FR-TLINE-16. |

| What happens to the item | `awardedAt` |
|---|---|
| Added by the DM (typed, or from the compendium), new row or merged | Gains now. Into a DM-only Stores, or as a DM-only item: nothing, it isn't awarded yet |
| Leaves a DM-only Stores (`hold.delete` too), or stops being a DM-only item, so players see it (DM only switched off in a still hidden Stores: not yet, the show awards it) | **Only now**; the older times are dropped. Wins over the next row. A row that stays in place gets `createdAt` = now too, so no frame carries the time it was stashed |
| Moved between two DM-only Stores | Nothing: still not awarded |
| Moved between the party and Stores; `hold.delete` | The moved part takes the newest times, up to its quantity, and joins the target row's |
| A DM-only stronghold is shown to players | **Finding it is the award:** an item the DM had put there reads **now**; one that has times keeps them. Every row gets `createdAt` and `updatedAt` = now and a new `seq`. The entries that stocked it stay the DM's ([FR-LOOT-32](party-loot.md#6-functional-requirements)), so no frame tells when anything was stashed |
| A shown stronghold is hidden | Unchanged (none on a row from before this build → an empty list, "seen, day unknown"), so hiding it by mistake and showing it again changes no label |
| Part taken, moved or removed | What stays keeps the newest, up to the quantity left |
| Edited | Kept, cut to the new quantity |
| Comes back from a character's sheet | The time of the newest loot entry players can see that first brought an item of that name (folded) to them: from `world`, out of a DM-only stronghold's Stores, or out of a shown Stores they never saw it go into. None → an empty list, no label. Only entries players can see are read, so neither a label nor its absence gives anything away |
| Row from before this build (null) | A party row reads as its `createdAt`. A Stores row has no label: its `createdAt` may be when the DM stashed it |

**The same note open twice**

| ID | Requirement |
|---|---|
| FR-TLINE-23 | The server keeps an editor per **connection and editor ID**. Opening a note a second time on a connection adds an editor; it no longer replaces the first. The limit of 8 counts editors. An editor ID open on another connection of the same person still moves here; anyone else's is still refused. |
| FR-TLINE-24 | `notes.close` gains `clientId?` and closes that editor; without it (an older page), all of that connection's editors of the note. A push goes by the editor ID of its updates. Each server signal goes once per connection. `here` keeps one entry per editor (carets need it); the name chips show a person once, as today. Your other editor on the same page shows no caret; its typing appears as usual. |
| FR-TLINE-25 | **A refused push never loops.** On "Not this connection's editor", or a refusal without a rule of its own, the client re-opens from its version and pushes once more. Refused again → it reloads the note, with Copy my text. |
| FR-TLINE-26 | **No editor is left behind.** One closed before its open was answered is closed on the server too. A refused open (the limit of 8) shows its reason with Retry, not a skeleton. |

## 7. UI/UX notes

Kit and [visual-direction](../design/visual-direction.md) only: Collapsible, Button, Popover, Input, Tooltip, Skeleton.

```text
┌─ Party Manager ──────────────────────────────────────────────────────┐
│ Party status   Handouts   Inventory   Loot   Sessions   …            │
├──────────────────────────────────────────────────────────────────────┤
│   19 Dec   No recap yet                                [Write recap] │
│ ▼ 12 Dec   The burnt ledger              (M)(DM) Saved  [✎][Date][↗] │
│   We broke into the Duke's office and found the ledger. …            │
│   ▼ Stats   3 fights · 1 down · +420 gp                              │
│             Dealt   Kills   Down   Healed   20s   1s                 │
│     Mira       84       2      1       12     2    0                 │
│ ► 28 Nov   Into the harbour                                          │
│ ► No date  The first job                                  [Set date] │
└──────────────────────────────────────────────────────────────────────┘
┌ Loot, log ───────────────────────────┐  ┌ Inventory ─────────────────┐
│ Since last session                   │  │ Moonblade ×1        [Take] │
│   Outside the party → Party: Rope ×1 │  │   Since last session       │
│ The burnt ledger · 12 Dec            │  │ Potion of healing ×3       │
│   Duke's strongbox           400 gp  │  │   The burnt ledger · 12 Dec│
└──────────────────────────────────────┘  └────────────────────────────┘
```

- Works at the useful width (440 px): a row's actions wrap under its title. The Date popover: the days (FR-TLINE-08), then a date field with Save and Clear.
- **States:** empty "No sessions yet"; loading skeleton; "Couldn't load the sessions" with Retry; offline: the last rows, typing carries on, Write recap, Rename and Date disabled.
- **DM view:** as players', with their own Stats (hidden rolls, names) and DM-only Stores rows. **Player view:** the same rows, days and labels.
- **Test IDs:** `tline-tab`, `tline-row` (+ `data-record-id` = note ID, `data-day`), `tline-write`, `tline-set-date`, `tline-date-day` (+ `data-day`), `tline-date-input`, `tline-date-save`, `tline-date-clear`, `tline-rename`, `tline-open-notes`, `tline-stats`, `tline-stats-note`, `tline-label` (+ `data-day`), `tline-row-toggle`, `tline-loading`, `tline-empty`, `tline-retry`, `tline-stats-loading`, `tline-stats-retry`, `notes-open-retry`, `loot-session` (+ `data-day`, or `since` / `before` / `earlier`), `party-item-session`.

## 8. Data model

New nullable columns only. No table and no record type.

| Entity | Field | Type | Notes |
|---|---|---|---|
| Note | playedOn | `YYYY-MM-DD` \| null | A real date, 2000–2099. On the `note` record for everyone. Kept but ignored while the category isn't Session; kept through the Recycle bin |
| Party item | awardedAt | JSON leaf, ISO[] \| null | FR-TLINE-22. On the `party-item` record when set, visible as the row is |

- **Derived:** table sessions, days, loot ranges, labels, which note is a day's recap.
- **Relations:** a recap note ↔ a day, by date only.
- **Runtime state:** the open row and fold in page memory; editors per connection in server memory.

## 9. API & events

| Intent | Who | Validation | Result |
|---|---|---|---|
| `notes.writeRecap {playedOn}` | DM, player | FR-TLINE-12, -15 | `{noteId, created}` |
| `notes.setPlayedOn {noteId, playedOn}` | DM, player | FR-TLINE-13 | — |
| `notes.close {noteId, clientId?}` | DM, player | FR-TLINE-24 | — |
| `stats.query {scope: "sessions"}` | DM, player | As today | Rows + `table`; `olderTo?` |

| Event | Changes | Visibility |
|---|---|---|
| `NoteChanged` (`created`, new `dated`; not logged) | `note` upsert | The campaign's DM and players |
| Item events (unchanged names) | `party-item` with `awardedAt` | As the row: never for a DM-only Stores or item |

`stats.query {scope: "session"}`, the recap acks and `loot-entry` don't change shape. No REST.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Write a recap, set a date, rename, edit | Yes | Yes | The note's campaign |
| See Stats | All facts | Public facts | The recap's own rules |
| See a DM-only session's row | In Stats and Recap, as today; not in this tab | No | `table` null; not listed |

## 11. Edge cases & failure modes

- **Player or DM disconnect / reconnect:** open editors re-open from their version ([FR-NOTES-18](linked-notes.md#6-functional-requirements)); the session list and an open Stats ask again. A page reload loses typing that was never sent, as in Notes today.
- **Server crash:** each command is one transaction. Everything derived comes back the same.
- **Two people at once:** both Write recaps land in the same note; of two dates, the last one wins.
- **Recap note deleted:** its day reads "No recap yet"; restored, it comes back with its date.
- **A session past midnight** keeps the day it started on.
- **Undo, or a line hidden or shown,** can move a table session's times; days, loot and labels follow on the next ask.
- **The DM's computer changes time zone:** old days can shift by one and lose their recap; set the note's date.
- **Invalid input:** strict zod; 30 February → `invalid`; another campaign's note → `not_found`.

## 12. Performance & bandwidth

Estimates; slice 1 measures them.

- **Snapshot:** 0 B (`note` and `party-item` are lazy).
- **Session list:** ≈ 200 B a row, 10 KB at 50 sessions, 41 KB at the cap of 200 (the DM, with 100 DM-only ones too: 53 KB, under the 64 KB of [FR-STATS-25](stats.md#6-functional-requirements)). Memoised per role, as today.
- **Titles for labels:** the `note` rows load once per snapshot, when Loot or Inventory is first in view: ≈ 250 B each, no bodies.
- **`awardedAt`:** 40 B a row with one time, ≈ 300 B with ten.
- **Editor:** stays in its own chunk ([NOTES §12](linked-notes.md#12-performance--bandwidth)). Party Manager loads it when a row first opens; the bundle size test covers it.

## 13. Test plan

**Fixture clock.** Today a whole load runs at one instant, so no bundle can hold two sessions. A fixture gains **`agoMinutes`** (its clock = the load's instant − that), and step inputs can read that instant as a day (`refs.day()`). The loader refuses a fixture that writes a log line or loot entry older than the newest one. Without `agoMinutes` nothing changes. No existing recap test or e2e should move.

**Bundle `sessions`** (on `base`; + `player-2`, `char-mira`, `char-thorn`), oldest first; each session is an opening and a closing fixture 3 h apart:

| When | What |
|---|---|
| 14 days ago | Session, no recap. Loot: Potion of healing ×2. Item "Crown" into the DM-only Stores of a hidden stronghold |
| 7 days ago | Session with a fight (a kill, a down), +420 gp, Potion of healing ×1. Recap note "The burnt ledger", dated |
| 3 days ago | One hidden DM roll (a prep night) |
| 1 day ago | Session of 3 h, no recap |
| Now | Undated Session note "The first job" |

| Level | What |
|---|---|
| Unit | `FR-TLINE-16`: every row of the loot table, both 6 h edges, an empty list, a cut list. `FR-TLINE-02 day` across midnight, with `TZ` pinned to two zones. `FR-TLINE-06`, `-07`, `-11`, `-12`, `-19`, `-21`: rows, titles, longest, Write recap, labels |
| Integration | `FR-TLINE-02`: past 200, the DM and players hold the same table sessions. `FR-TLINE-12`, `-13`, `-15`: two callers, clash, bin, no log row. `FR-TLINE-18` adds cases to `FR-RECAP-14`; midweek loot recomputes the older recap. `FR-TLINE-22`: every row of the `awardedAt` table, incl. both Stores ways back from a sheet. `FR-TLINE-09`: typing left offline arrives after the window closed. `FR-TLINE-23` to `-26`: two editors, close one, limit, one signal per connection, a refused push stops, 10 opens closed before their answers leave 0 editors. `upgrade:check` |
| **Leak check** | Raw player frames and acks: no row, time or day from the prep night; `table` times equal the player's own `from` / `to`; nothing from "Crown" while hidden. After it moves to the party, or a DM-only item in a shown Stores is made visible: only that moment's time, `createdAt` included |
| E2E | `session-timeline.e2e.ts` (bundle `sessions`): Write recap → both clients type in it → open Stats. `loot-sessions.e2e.ts` (alias `sessions-loot-e2e`, so its own server): headings, then "Since last session" turns into today |

**Walkthrough** (DM A, players B = Mira, C = Thorn; bundle `sessions`, 1440×900, step 2 also at 440 px wide):

1. A, B: Party Manager → Sessions. The newest day has Write recap, "The burnt ledger" is open, the 14-day-old day has no button, "The first job" is under No date. No prep night.
2. B: Stats → 1 fight, 1 down, +420 gp, no hidden name. A: the same with the DM's extras.
3. B, C: Write recap together → one note, both cursors. The button moves to the 14-day-old day.
4. B: the same note in Notes too, typing in each → both agree, B listed once. Close Notes → the tab still saves.
5. B: offline, type, close Party Manager, back online → C sees the text.
6. C: Set date on "The first job", pick the 14-day-old day → it is that day's recap for everyone. Clear → back to No date.
7. A: add "Moonblade" → "Since last session" in Loot and Inventory. B: a public roll → ≤ 2 s it reads today for everyone, and the Recap window lists it.
8. B: Potion of healing ×3 reads "The burnt ledger · …", its tooltip lists both days. Click the label → that row opens.
9. A: move "Crown" to the party → B reads today, never 14 days ago.
10. Hard kill and restart → the same rows, texts, labels and stats.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [stats](stats.md) | **Amends FR-STATS-13, -25, §9:** `sessions` rows gain `table`, the answer `olderTo`, and the cap counts table (200) and DM-only sessions (100) apart. `SessionAwards` and the recap picker's hand-built rows keep the old shape | complete |
| [session-recap](session-recap.md) | **Amends FR-RECAP-14** (range and test), **-29** (memo stamp), **§11** "Loot between sessions". Reuses `RecapSections`, `useRecapQuery` | complete |
| [linked-notes](linked-notes.md) | **Amends FR-NOTES-13** (8 editors, not notes), **-14** (editor per connection and ID), **-24** (a new column, not only new tables), **-25** (Write recap picks Session by itself), **§8–9**, **§12** (`note` rows also load for Loot and Inventory) | complete |
| [ADR-0078](../architecture/adr/0078-note-co-writing.md) | **Amends** "per subscriber its bound `clientId`" and `notes.open` / `push` / `close`: a connection may hold several editors of one note, and a closed one may send what was typed offline | accepted |
| [party-board](party-board.md) | **Amends FR-PARTY-24, -77** (row label), **-67** (order 45, tabs told whether they're in view), **-76** (seven tabs), **§8** (`awardedAt`) | complete |
| [party-loot](party-loot.md) | **Amends FR-LOOT-15, -21, -35** (headings, time in the tooltip), **-36 to -38** (`awardedAt` with Stores; `createdAt` moves when an item stops being DM only) | complete |
| [fixtures-adapters](fixtures-adapters.md) | **Amends FR-FIX-08, -29** and [ADR-0068](../architecture/adr/0068-fixture-load-clock.md)'s "one instant for the whole load": `agoMinutes` | complete |
| product-updates (in review, branch `spec/settings`) | Nothing; it takes its "last session" (FR-UPD-09) from the shared function below | in review |
| Libraries | None | — |

**Shared function.** Slice 1 exports one pure function from `src/shared/session-timeline/`: the derived sessions and the features that are on → the **table sessions**, each with `day`, `from`, `to` and `hour` (it lasted at least an hour). This spec's list, loot ranges and Write recap call it, and so does [product updates](../agents/sprint-16.md#work) for "last session"; neither keeps its own copy of the rule.

**Build slices.** Slice 1 lands first, alone. Then 2 → 3 run side by side with 4.

| # | Slice | Files | Shared files |
|---|---|---|---|
| 1 | **Server part and seams** (`build/session-timeline`): the shared function above, `table`, loot rule, recap, `playedOn` + two commands, fixture clock, bundle; client session list, labels, `openSession(day)`, tabs told when in view | New `src/shared/session-timeline/`, `src/client/common/features/session-timeline/{sessions,labels,open}.ts`; `stats/{schemas,compute}.ts`; `session-recap/{compose,commands}.ts`, `party-loot/recap-read.ts`; `linked-notes/{schemas,events}.ts`, `{commands,rows,index}.ts`; `party-board/Board.tsx`; `fixtures-adapters/{fixture-types,loader}.ts`; `fixtures/units/session-timeline/` | `schema.ts` (`note.played_on`), `fixtures/bundles/index.ts`, protocol §217, data model §166 |
| 2 | **A note open twice**, and the note pane reusable at its text's height (same branch) | `linked-notes/{collab,collab-commands,signals}.ts`, `@shared/linked-notes/collab.ts`; client `session.ts`, `NoteEditor.tsx`, `NotesWindow.tsx` → new `NotePane.tsx`, a lazy chunk | Protocol §217 (`notes.close`) |
| 3 | **Sessions tab** (same branch) | `session-timeline/SessionsTab.tsx` and parts; `session-recap/use-recap.ts` (an in-view input); `e2e/session-timeline.e2e.ts`; its product update says how to give old recaps their date | `party-tabs.ts` (one line); **screenshot baselines**: run the screenshots workflow on the branch |
| 4 | **Loot by session** (`build/loot-sessions`) | `party-board/{holders,commands,item-commands,rows}.ts`, `@shared/party-board/schemas.ts`, `strongholds/commands.ts`; new `party-loot/award-read.ts`; `LootLog.tsx`, `Inventory.tsx`, `StrongholdWindow.tsx`, `StoresTab.tsx`; `e2e/loot-sessions.e2e.ts` | `schema.ts` (`party_item.awarded_at`), `fixtures/bundles/index.ts` (the alias), protocol §218, data model §167 |

## 15. Open questions

Every row: **Decided: orchestrator pick under [#489](../decisions-log.md), for the DM's review.** Bold = the pick. None is blocking.

| ID | Question | Options, and why | Affects |
|---|---|---|---|
| OQ-TLINE-01 | The [sprint plan's picks](../agents/sprint-16.md#picks) | **As listed there** | FR-11, -12, -16 |
| OQ-TLINE-02 | Whose view decides sessions, days and loot | **What players see, for everyone** · All log lines. No hidden time leaks | FR-01 |
| OQ-TLINE-03 | Days without a recap | **A row each, from an hour up; Write recap on the newest, and on any row you open** · Only the newest. Old sessions keep their stats | FR-06, -12 |
| OQ-TLINE-04 | The closed Stats line | **Fights only** · Downs and gold too: up to 11 KB a row | FR-10 |
| OQ-TLINE-05 | Date when the category changes | **Kept, ignored until it's Session again** · Cleared | §8 |
| OQ-TLINE-06 | Title already taken | **Adopt an undated Session note, else add (2)** · Refuse | FR-15 |
| OQ-TLINE-07 | How an item knows its session | **Times on the item row** · From the loot log, which mixes equal names | FR-22 |
| OQ-TLINE-08 | Item from a DM-only Stores | **Awarded when players get it** · When stashed, which gives the stash away | FR-22 |
| OQ-TLINE-09 | Item back from a sheet | **The last award of that name players saw, else no label** · Times on sheets too | FR-22 |
| OQ-TLINE-10 | Two sessions in one bundle | **`agoMinutes` per fixture** · Only tests with a moving clock | §13 |
| OQ-TLINE-11 | Glossary | **Add "Recap note"** (a Session note with the date it was played) **and "Table session"** (a session as players see it) · Neither | glossary |

## 16. Out of scope

- An in-game date on a recap note or session: later ([calendar](calendar.md#16-out-of-scope), OQ-CAL-08, [#493](../decisions-log.md)).
- Dates and rename from Notes itself, sorting Notes by date, a palette command: later, if missed.
- MCP tools for recaps: [agent-api](agent-api.md).
