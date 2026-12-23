# Protocol: session recap and timeline

Part of the [protocol](README.md): the section index and how to add one are there.

## 159. Sprint 9: session recap — `recap.query`, `recap.share`, `session-recap` kind (SP3)

> **Sessions are stored now** ([§224](224-sessions-in-stats-and-recap.md#224-sessions-in-stats-and-recap-buildsessions-stats)): `sessionId` replaces `n` / `fromN`, the picker lists the `session` records, over the rate only a current answer is given.

From [session-recap](../specs/session-recap.md#6-functional-requirements) FR-RECAP-01–29 and [stats](../specs/stats.md#62-sprint-9-recap-reads-track-sp) FR-STATS-78–80 (#338, #339; review-a rulings 4, 5, 16, 20; seams S6–S8, S10). **Built by `build/sp-recap`**. Data side: [data model §127](../data-model/127-sessions-and-recap.md#127-sprint-9-session-recap-sp3). No record type, event, signal or snapshot field.

**Intents** (none optimistic)

| Intent | Who | Rules | Result |
|---|---|---|---|
| `recap.query {n?}` | DM, player | read-only (no write, event, log row or `seq`; answered in this connection's frame order); `n` in a session the viewer can list (stats' rule, absent = the newest; else `not_found`); **per actor ≤ 2 computed answers / s**: an over-limit query with a memo gets it (coalesced), with none → `conflict` "Too many recap queries, try again in a moment" (the client re-asks once after 1 s); never counts against `stats.query`'s budget | `{recap: {fromN, toN, from, to, label, fightsMore?, shared {note, omit, at} \| null, fights[≤ 12], party[], loot {rows[≤ 60], more?, totals {coins, items[]}}, rolls {rows[≤ 12], more?}, awards[9]} \| null}` per role (below) |
| `recap.share {fromN, note?, omit?}` | DM (player → `forbidden`) | `fromN` a session key (else `not_found`); `note` cleaned (control characters removed, trimmed), clipped to 280 code points; `omit` ⊆ {`party`, `loot`, `rolls`, `awards`} (else `invalid`); one transaction: a `session-recap` notification + its log row (crash seam `recap.share:before-commit` / `:after-commit`) | `{notificationId}` |

- **Per role** (`@shared/session-recap/schemas`: `DmRecap`, `PlayerRecap`, strict): players get public facts only, every player the same recap; fight `label` = stats' neutral "Fight N · ‹date›"; kills / downs never name a hidden side; no `hidden`, `standing`, `overkill`, HP, AC, `dm-dice` or hidden roll; the sections the newest share of the session omits are **absent**. The DM: encounter names, `hidden` marks (fell lists, rolls), overkill amounts, `standing` per fight, DM dice nat 20s / 1s; every section always (`shared.omit` marks the ones players don't see).
- **Sections:** fight `{key, label, status, rounds, duration (ms; null = running), mvp, kills, downed, standing (DM)}` (stats' Highlights over the whole fight); party row `{characterId, name, playerId, dealt, kills, downed, healed, nat20, nat1, avg}` (companions rolled into the owner, by Dealt); loot row `{id, kind: coins \| item, holder: party \| {character, characterId, name}, text, coins (signed: + gained, − spent), qty? (signed)}`: `world ↔ party / character` ledger rows with `from ≤ createdAt <` the next session's `from` (the newest: up to now); party ↔ character moves and **any row with a Stores end** left out (for the DM too); same for every viewer; roll row `{id (listing entry), name, natural: 20 \| 1, label, hidden (DM)}`; awards = stats' session awards.
- **Memo** (server memory, never persisted, LRU 32): key (session `fromN`, role, enabled features), all players one entry; fresh while (fact version, loot high-water) match. Fact version: bumped after a commit changing an `hp-change`, `combatant`, `encounter`, `entity`, `campaign`, a token's owner, an existing `game-log-entry` (undo, supersede) or adding a line with rolls (a line with no roll never bumps it). Loot high-water: max `seq` + max `editedAt` of the session's recap rows. Header and `shared` are read per query outside it.

| Notification kind | Rules | Source |
|---|---|---|
| `session-recap` *(new; `notifications/kinds.ts`)* | audience `all`, info, no action, `payloadMaxBytes` 2,048; payload `{fromN, toN, from, to, label, note?, omit}` (players' clipped times, "Tue 20 Oct", as `stats-awards`); text "Session recap: ‹label›"; made only by `recap.share`; the newest row of a session wins on view | FR-RECAP-20–23 |

- **Client** (both): window `recap.session` "Recap" (no launcher; 440 × 560, 1280×720 440 × 412, min 340 × 320, useful 400 × 360; replay sets D3 / P1 untouched). A live `session-recap` notification opens it `by: "feature"` on that session (players; paused: at resume; the DM only toasts) and re-queries an open Recap on that session at once; history **Open** the same; palette command `recap.open` "Session recap" (`by: "user"`, the newest session). Live refresh: a `game-log-entry` / `loot-entry` upsert re-queries the newest session 2 s later; a `conflict` is asked again once after 1 s, quietly. DM: Share dialog (`recap-share` → `recap-share-dialog`), Copy as Markdown; players: Copy as Markdown.
- **Session picker** (RC5): stats' `{scope: "sessions"}` list, plus the shown session while the list predates it; a recap answer the list doesn't cover (a missing session, a grown `toN`) asks the list again; a pick is kept by its `fromN` (never "the newest").
- **Stats seam** (FR-STATS-78, -79): `stats/compute.ts` exports `sessionFights(r, s, facts?, fights?)` and `sessionFactsOf(r, s)`; the Session tab's `stats-session-recap` "Recap" (both roles; DM after Show awards) opens `recap.session` `by: "user"` on the picked session, shown only while the Recap runtime (the window's companion) is mounted. Bench `recap.bench.ts` in `bun run bench` on `stats/testing.ts`'s `history`.
- **Fixtures:** units `recap-loot-haul` (`sp-s9` only), `recap-share-note`; bundles `sp-s9`, `sp-s9-shared`, `sp-s9-e2e`, `sp-s9-shared-e2e`.
- **CON-44** (`src/server/features/session-recap/con44.test.ts`, heavy harness): one max share (280 × 4-byte note, all sections omitted) +1,020 B per viewer; worst, every closed row of the notification window a max share: DM 793,503 B (+101,901), players ≤ 390,462 B (+101,901), both under the ceilings. Acks (FR-RECAP-18, bench at 100 sessions): DM ≈ 7.3 KB, player ≈ 6.5 KB; compute DM 23 ms / player 31 ms; memo hit < 1 ms.

## 217. Session timeline (build/session-timeline)

> **Sessions are stored now** ([§224](224-sessions-in-stats-and-recap.md#224-sessions-in-stats-and-recap-buildsessions-stats)): `stats.query {scope: "sessions"}` with `table` and `olderTo`, and `recap.query {n}`, are gone.

From [session-timeline](../specs/session-timeline.md) FR-TLINE-01 – -04, -12, -13, -15 – -19 (#491). **Built by `build/session-timeline` slice 1: server part and client seams; no UI.** Two intents, one changed answer, one new `NoteChanged` value; no record type, event, signal or snapshot byte. Column: [data model §166](../data-model/127-sessions-and-recap.md#166-session-timeline-buildsession-timeline).

**Shared rules** (`src/shared/session-timeline/`, pure): the one place each is written.

| Module | Export | Rule | FR |
|---|---|---|---|
| `table-sessions` | `tableSessions(sessions, features) → [{fromN, day, from, to, hour}]` | Stats' derived sessions (ascending) and the features that are on → the **table sessions**, oldest first: the players' first and last line, the server's local date of the first, `hour` = it lasted at least an hour. Product updates' "last session" reads it too | FR-TLINE-01 |
| `loot-ranges` | `lootRanges(tables, olderTo?)`, `lootPlace(ranges, at, cut)` | Oldest first. N after P: from the later of `P.to + 6 h` and `N.from − 6 h` to where the next starts; the newest to `to + 6 h`; the first from `from − 6 h`. `olderTo` stands in for the first one's `P.to`. A time's place: `session`, `since`, `before`, `earlier`. Start included, end not | FR-TLINE-16 |
| `days` | `Day`, `isDay`, `dayOf`, `dayText`, `dayWithYear`, `recapTitle` | `YYYY-MM-DD`, a real date 2000–2099. Only the server calls `dayOf` (its local zone); every text comes from the day's own parts | FR-TLINE-02, -07 |

**`stats.query {scope: "sessions"}`** (amends §132): `{sessions: [{fromN, toN, from, to, fights, table}], olderTo?}`, newest first.

| Field | DM | Player |
|---|---|---|
| `table` | `{day, from, to}`: the times players see; null for a session of DM-only lines | Always set, equal to the row's `from` / `to` |
| Rows | The newest 200 table sessions + the newest 100 DM-only ones | The same 200 table sessions |
| `olderTo` | Older table sessions were cut: when the newest of those ended | The same |

`PlayerSessionsResult` (strict, no null `table`) for players, `SessionsResult` for the DM; the shared windows parse both with the latter. `SessionSummary`, `SessionAwards` and `scope: "session"` keep their shape. Measured at the caps: 50,645 B for the DM, 39,245 B for a player (limit 64 KB).

**`recap.query`** (amends §159): the Loot section reads the session's loot range over every table session, and is empty for a DM-only session. The memo's loot stamp = highest `seq`, newest `editedAt` **and the number of rows** in range. Shape unchanged.

| Intent (DM and players) | Payload → result | Rule | FR |
|---|---|---|---|
| `notes.setPlayedOn` | `{noteId, playedOn: day \| null}` | A live Session note. Another category → `invalid` "Only Session notes have a date"; binned or another campaign's → `not_found`; the same date → ack, no event. Moves `updatedAt` / `updatedBy` | FR-TLINE-13 |
| `notes.writeRecap` | `{playedOn: day}` → `{noteId, created}` | The oldest live Session note of that date (`created: false`, no event); else a new Session note "Session 12 Dec 2026". Title held by an undated Session note → that note gets the date (`created: false`); by any other live note → "… (2)", "(3)". 1,000 live notes → `conflict` as `notes.create`, only when one would be made | FR-TLINE-12, -15 |

- **Record `note`** gains `playedOn` (day or null), for everyone; meaningless while the category isn't Session (`recapDay`). **`NoteChanged`** gains `dated` (not logged; no backlinks refresh).
- **Fixtures** ([ADR-0068](../architecture/adr/0068-fixture-load-clock.md), amended): `agoMinutes` on a fixture = its clock is the load's instant − that; `refs.day()` = that instant as a day. A fixture that writes a log line or loot entry older than its campaign's newest is refused (by the fixtures' clocks: loot's stored times are always pushed forward). The cache's entry key holds the time zone. Bundle `sessions` ([spec §13](../specs/session-timeline.md#13-test-plan)): units `tline-first-open` / `-close` (14 days ago; "Potion of healing" ×2, "Crown" in a DM-only Stores), `tline-ledger-open` / `-close` (7 days ago; one fight, 420 gp, potion ×1, recap note "The burnt ledger"), `tline-prep` (3 days ago, one hidden roll), `tline-last-open` / `-close` (1 day ago), `tline-first-job` (undated Session note). Names and times: `tline.ts`.

**Client seams** (`src/client/common/features/session-timeline/`, for the Sessions tab, Loot, Inventory and Stores)

| Seam | Does |
|---|---|
| `useInView()` (`party-board/in-view.ts`) | The surrounding tab is the chosen one and the window isn't minimised. Board provides `TabChosen`; another tabbed window wraps its tabs in `TabChosen.Provider` |
| `useSessionList({inView, tab?})` | The page's one session list: `{status, sessions (oldest first, null until the first answer), olderTo, ranges, retry}`. Asks when a consumer is first in view, after each snapshot, and when a public line or loot entry falls outside every range; with `tab` in view any public line asks, at most once a minute |
| `useSessionLabels({inView})` | `{ready, at(time), of(times)}` → `{key, text, day}`: `key` = the day or `since` / `before` / `earlier`, `day` null = not a link; `of` = each session once, newest first. Loads the `note` rows (no bodies) once in view. Not `ready` → show no labels |
| `useOpenSession()` → `(day)` | Stores the target day (`sessionTarget`), then opens Party Manager on tab `sessions`. |

**A note open twice (slice 2, amends [§197](196-linked-notes.md#197-linked-notes-co-writing-buildnotes-collab)).** No new intent, signal or record.

| Intent | Change | FR |
|---|---|---|
| `notes.open` | Adds an **editor** (`clientId`) to the connection; its other editors of the note stay. ≤ 8 **editors** per connection over all notes, a re-opened one counted once. An editor ID on another connection of the same person moves here, alone; anyone else's → `invalid` as before | FR-TLINE-23 |
| `notes.push` | Goes by the editor ID of its updates: one of this connection's editors, all updates from that one. No editor of the note here → "Open the note first"; another ID, or two at once → "Not this connection's editor" | FR-TLINE-24 |
| `notes.close` | `{noteId, clientId?}`: that editor; without `clientId` (a page from before this) all of the connection's editors of the note. Someone else's or an unknown ID → ack, nothing changes | FR-TLINE-24 |

- **Signals** `notes.updates` / `here` / `backlinks` / `closed` go once per **connection**, whatever its number of editors; the page hands them to each. `here` keeps one entry per editor. `notes.cursor` never comes back to the page that sent it, so your other editor shows no caret.
- **Client rules** (`linked-notes/session.ts`): a refused push re-opens from its version and pushes once more; refused again, the note reloads with Copy my text (FR-TLINE-25). A refused open shows its reason with Retry (`notes-open-retry`). A closed editor always sends `notes.close`, even before its open was answered: the server takes both in order (FR-TLINE-26).
- **Leaving with unsent typing** (`leaving.ts`, `page-notes.ts`; FR-TLINE-09): the session stays in page memory, pushes at once or after the next snapshot, then closes. The same note opened again on the page picks it up, undo included. Gone, full or refused by then → a toast with Copy my text.
- **`NotePane`** (default export, holds CodeMirror; outside the Notes window load it with `lazyChunk`): `{noteId, note, gone, live, fit: "window" | "text", heading?, actions?, headSlot?, bannerSlot?, coveredTop?, autoFocus?, backlinks?, openNote}`. `headSlot` / `bannerSlot`: elements of the host's own (pinned) header for who is here + status, and the banner; `coveredTop()` = the pixels it covers, so the caret stays below.
