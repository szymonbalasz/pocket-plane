---
title: Sessions
prefix: SESS
status: complete
owner: spec-sessions
phase: post-mvp
---

# Sessions

> Asked for by the DM, 2026-12-23: name sessions ("Session 37"), manage them after the fact, see the session instead of a date everywhere, fix the Stats window's Session tab, and do all of it over MCP too. Settled in three rounds of questions; the answers are in §15. Changes [session-timeline](session-timeline.md) (§14) and rests on [ADR-0084](../architecture/adr/0084-stored-sessions.md), which supersedes [ADR-0013](../architecture/adr/0013-session-journal-scope.md).

## 1. Summary

- A **session** is a name and a date that the DM manages. One session per date.
- The app still notices play by itself and makes the next session; there is nothing to start or stop.
- Loot, stats, recaps, fights and the Game log name the session instead of a date.

## 2. Scope

- Create, rename, re-date, merge, delete; upcoming sessions; one shared recap and one DM note each.
- Moving a loot entry, a fight or a whole day to another session.
- Session names in the places of FR-SESS-20; the Stats window's Session tab fixed; MCP tools.

## 3. Goals

- A roleplay-only night, or one of 55 minutes, is a session like any other.
- The DM never has to press anything during play, and can put everything right later.
- No player learns of an upcoming session or a DM note.

## 4. Non-goals

- Start / End buttons, session times, two sessions on one date.
- A prep editor: prep stays in the DM's own vault. No import of older sessions from it.
- In-game dates on a session ([calendar](calendar.md#16-out-of-scope)); attendance; generated recap text.

## 5. User stories

- **DM:** we played and I did nothing special; the next day "Session 39" is there with its loot and stats.
- **DM:** I log a roleplay-only night by picking its date, and note for myself what I improvised.
- **DM:** I handed out a sword a week late; I move it to the session it was found in.
- **Player:** I see "Session 38" on the Moonblade and click it to read how we got it.

## 6. Functional requirements

### 6.1 What belongs to a session

| ID | Requirement |
|---|---|
| FR-SESS-01 | A session has a **name** and a **date** (server-local, 2000–2099). A date holds one session per campaign: a second → `conflict` "Session 38 is already on 6 Dec". Only a session's own date is held, not a linked day (FR-SESS-11). No cap; the tab and pickers show the newest 200, with Show older. |
| FR-SESS-02 | **Name:** free text under a note title's rules (1–100 characters, [FR-NOTES-02](linked-notes.md#6-functional-requirements)), unique in the campaign ignoring case. **Suggested name:** take the newest session whose name ends in a number that isn't part of a date; add 1 until the name is free ("Session 38" → "Session 39", "Ep. 04" → "Ep. 05"). None, or too long → the date, "10 Jan 2027", then "10 Jan 2027 (2)". |
| FR-SESS-03 | **Stretch** = the derived session of [FR-STATS-13](stats.md#6-functional-requirements): log lines without a gap of 6 h. Its **play day** is the date of its first public line by a player, else of its first public line, else of its first line. So play past midnight stays on the day it began, and no date tells of a hidden roll. |
| FR-SESS-04 | A session's **play** = the stretches whose play day is its date or a day linked to it (FR-SESS-11). A stretch without a player's line is left out when another stretch that day has one. All other stretches (the DM testing midweek) are in **no session**: they count in campaign totals, Luck's Campaign scope and Trophies, as today, but in no session's stats. |
| FR-SESS-05 | **Loot** always has a session: the latest one whose date, or linked day, is on or before the loot's date. Loot from before the first one reads "Earlier". Upcoming sessions don't count. A linked day without a line players can see adds its rolls to the DM's stats only: it isn't in players' records and doesn't count for loot, for the DM either, so labels agree. The own date of a session players could see, linked by a merge, always counts: they knew it. |
| FR-SESS-06 | A **fight** is listed in every session it has play in, from the second on marked "continued"; both go by the facts the viewer sees. Kills, downs, MVP and awards there count that session's part only; rounds and duration are the whole fight's. The Fight tab still shows the whole fight. A fight moved by hand is listed only in that session. |

### 6.2 Detection and upcoming

| ID | Requirement |
|---|---|
| FR-SESS-07 | **Detection:** when a second player's public line lands in a stretch whose play day has no session and isn't set aside (FR-SESS-12), the server makes one. The earliest **upcoming** session, if any, takes that day as its date; else a new session with the suggested name. One player alone, or the DM alone, never makes a session. |
| FR-SESS-08 | **Upcoming** = dated after today, and it has none of: a line players can see on its days, a recap (live or binned), loot, a fight or a day moved to it by hand. This one rule decides visibility everywhere. An upcoming session is DM only: no player frame, ack, label or error text shows its name, date or that it exists. On its date it becomes a session for everyone, whether anything was rolled or not, ≤ 1 minute after midnight and at server start. Postponed: the DM changes the date. |

### 6.3 Managing (DM only)

| ID | Requirement |
|---|---|
| FR-SESS-09 | **New session:** name (the suggestion, selected) and date (today). Any date, with or without play. |
| FR-SESS-10 | **Set session** (edit): name and date in one form. Play that players can see on the old date stays with the session: that day becomes a linked day. New session or Set session on a linked or set-aside day takes that day; the dialog names the session it is taken from. |
| FR-SESS-11 | **Merge into…** another session: this session's date and linked days are linked to the target, with everything moved to it by hand, and the session is gone. Its DM note is added under the target's, below a heading with its name. **Recap:** target without one → this recap becomes the target's and takes its name; both have one → its text is added the same way as one server change (as a rename's rewrite, [ADR-0078](../architecture/adr/0078-note-co-writing.md)), `[[links]]` to it follow to the target, and the note goes to the Recycle bin. A joined text over 32 KiB, or a full bin → refused, nothing changes. The dialog says what New session on that date brings back later: the day's play and its loot by date, not the texts, the name or what was moved by hand. |
| FR-SESS-12 | **Delete:** its days that have lines are **set aside**, so detection leaves them alone; a day without any is free again. Its loot falls to the session before (FR-SESS-05); loot and fights moved to it by hand go back to By date. No roll, fight or loot is deleted. Its recap stays as a Session note without a session. The dialog says that the DM note is deleted. New session on that date brings the day back. |
| FR-SESS-13 | **Move to session…** on a loot entry, a fight, or a day in no session: pick a session. **By date** undoes it; for a day it removes the link and leaves the day set aside. A moved fight takes all its facts and its rolls ([FR-STATS-32](stats.md#6-functional-requirements)) along, and its label names that session. A moved loot entry takes along the label of the items awarded with it. Only loot that players can see can be moved. |
| FR-SESS-14 | Every change reaches everyone ≤ 1 s, is in the event log, and adds no Game log line. |

### 6.4 Recap and DM note

| ID | Requirement |
|---|---|
| FR-SESS-15 | A session has at most one **recap**: a Session note, written together as today. Anyone may press Write recap on a session players can see; two at once land in one note. A binned recap reads "No recap yet": Write recap then makes a new note, and the old one, if restored, goes to No session; restored before that, it is the recap again. A recap's category can't be changed: `invalid` "This note is a session's recap". |
| FR-SESS-16 | The recap note's title **is** the session's name. Renaming the session renames the note, binned too, and its links; links are rewritten only when the session has a recap. In Notes, the DM's rename of it renames the session; a player's → `forbidden` "The DM names sessions". If another note has that title, the recap gets "Session 38 (2)". |
| FR-SESS-17 | Session notes without a session are listed under **No session**. **Set session** (DM) makes one the recap of a session that has none: it takes the session's name, links follow, and its old title is kept as a heading at the top of the text unless it is only a date (over 32 KiB → refused). The dialog says so. **Take off session** puts a recap back under No session, title unchanged. This replaces a note's own date and `notes.setPlayedOn`. |
| FR-SESS-18 | One **DM note** per session, upcoming ones too: plain text, ≤ 32 KiB, saved 1 s after typing stops, at least every 3 s while typing, and on leaving the page. A save from an older version → `conflict`, the draft is kept with Copy my text. |

### 6.5 The upgrade

| ID | Requirement |
|---|---|
| FR-SESS-19 | At the first start (a start hook, before the stats warm-up), in one transaction per campaign: (1) each live, dated note of category Session becomes the recap of a new session with its title and date; a title that is only the old default ("Session 12 Dec 2026") becomes the date, "12 Dec 2026", links included (several on one date → the first by title; the others go to No session); (2) each past play day with public lines by two players and no session gets one, named by its date; set-aside days are skipped; (3) the campaign is marked done. A name or title that is taken gets " (2)", then " (3)". A new campaign is created marked done. If a campaign's upgrade fails it is rolled back and logged, **the server starts anyway**, and the DM's Sessions tab says so; it is tried again at the next start. `note.played_on` stays, unused. |

### 6.6 Where it shows

| ID | Requirement |
|---|---|
| FR-SESS-20 | The session's name replaces the date in these places; its date is in the tooltip. A name is a link to its row in the Sessions tab, as today's labels are. |

| Place | Today | New |
|---|---|---|
| Loot headings; Inventory and Stores rows | 6 Dec / Since last session | Session 38 |
| Stats: Session and Luck pickers, dice chart | Sun 6 Dec · 15:44–16:39 · 0 fights | Session 38 · 6 Dec |
| Recap window: picker, heading, copied text, Share's notification | Sun 6 Dec | Session 38 · 6 Dec |
| Fights as players see them; the DM's fight picker | Fight 2 · Tue 20 Oct | Fight 2 · Session 37 (the one it began in; none → the date) |
| Trophies' records, award details | ‹fight› · Tue 20 Oct | ‹fight› · Session 37 |
| Game log | No day at all | A divider "Session 38 · 6 Dec" above a session's first line; above a stretch in no session, its date |
| Settings, What's new (DM) | Since last session (6 Dec) | Since Session 38: the newest session dated before today whose last line players saw is at least 6 h old, or that has none. The range starts at that line, else at the end of its date |

### 6.7 The Stats window's Session tab

| ID | Requirement |
|---|---|
| FR-SESS-21 | The picker is one line at every window width, cut with "…"; Show awards and Recap wrap under it when there isn't room for all three. It lists sessions players can see, newest first; the default is the newest with play. |
| FR-SESS-22 | Awards without a value aren't shown; none at all → "No awards this session". |
| FR-SESS-29 | The **Campaign** tab's number of sessions is those with play that the viewer sees, and its Awards won counts each session's awards as its Session tab shows them ([FR-STATS-81, -84](stats.md)). Every other campaign number stays as it is. |
| FR-SESS-23 | Above the awards, the same Fights, Party and Loot sections as the Sessions tab's Stats (`RecapSections`), so both always agree. Without play: "Nothing was rolled this session", and its loot. |

### 6.8 MCP

Seven tools over the same intents as the client ([agent-api](agent-api.md)); each write has a `plan_check` checker.

| ID | Tool | Does |
|---|---|---|
| FR-SESS-24 | `sessions_list` | Sessions incl. upcoming, the days in no session, the Session notes without one |
| | `session_get {id}` | Name, date, days, recap text and DM note with their versions, the loot rows and fights of its recap with IDs (at most 60 and 12, then `more`) |
| FR-SESS-25 | `session_save {id?, name?, date?}` | New (suggested name, today) or edit |
| | `session_merge {id, name, intoId}` | FR-SESS-11; `name` must match, as for delete |
| | `session_delete {id, name}` | FR-SESS-12; `name` must match, as in `creature_delete` |
| | `session_relink {loot \| fight \| day \| note, sessionId \| null}` | FR-SESS-13, and FR-SESS-17 for a note; null = by date |
| FR-SESS-26 | `session_write {id, part: "recap" \| "dmNote", mode: "append" \| "replace", text, version?}` | The recap goes through `notes.open` / `push` / `close` as an ordinary DM editor, the DM note through `sessions.saveDmNote`, so there is no server call only for agents ([ADR-0072](../architecture/adr/0072-agent-mcp-server.md) D4). **Append** works any time (a stale version → read again, up to 3 times); people with the recap open see it arrive like anyone's typing. No recap yet → `notes.writeRecap` first. **Replace** needs the `version` from `session_get`; the text changed since → `conflict`, nothing written. |

## 7. UI/UX notes

Kit and [visual-direction](../design/visual-direction.md) only. The tab stays in Party Manager, for both clients.

```text
┌─ Party Manager · Sessions ─────────────────────────── DM view ─┐
│ [+ New session]                                                │
│ UPCOMING (DM only)                                             │
│ ► Session 39   10 Jan                          [Set session]   │
│ PLAYED                                                         │
│ ▼ Session 38   6 Dec       (M)(DM) Saved  [Set session][↗][⋯]  │
│     Recap      Mira searched the bodies …                     │
│     DM note    …                                   (eye-off)   │
│   ► Stats      Nothing fought · 1 nat 1                        │
│ ► Session 37   1 Nov                                           │
│ NO SESSION                                                     │
│ ► The first job  (a note)                      [Set session]   │
│ ► 10 Dec         14 lines, DM only  [Make session][Add to…]    │
└────────────────────────────────────────────────────────────────┘
```

- **⋯** holds Merge into… and Delete…, each with a dialog that says what moves where.
- **DM view:** all of it. Days in no session: the newest 20, in a fold that is closed at first.
- **Player view:** played sessions, Write recap, Open in Notes, Stats, and notes without a session. No buttons to manage, no DM note.
- **States:** empty "No sessions yet"; skeleton; "Couldn't load the sessions" with Retry; offline: the last rows, managing disabled, typing in a recap carries on.
- Works at 440 px: a row's buttons wrap under its title.

## 8. Data model

New tables and nullable columns only. IDs and times from `ctx`.

| Entity | Field | Type | Notes |
|---|---|---|---|
| Session | id, campaignId, createdAt, updatedAt | | |
| | name, nameFold | text | Unique per campaign by fold |
| | date | `YYYY-MM-DD` | Unique per campaign |
| | recapNoteId | text \| null | A live or binned Session note |
| | dmNote, dmNoteVersion | text, integer | DM only |
| Session day | campaignId, day | text | Key |
| | sessionId | text \| null | Linked to that session; null = set aside |
| | known | boolean | It was a visible session's own date when merged; later merges carry it along (FR-SESS-05) |
| Loot entry, Encounter | sessionId | text \| null | Moved by hand; null = by date |
| Campaign | sessionsMadeAt | text \| null | The upgrade ran (FR-SESS-19). Never on the `campaign` record, which players get in full |

- **Derived:** play days, a session's play, which session loot belongs to, upcoming.
- **Award times:** an item's award time is from now on exactly its loot entry's `createdAt`, so a moved entry can be matched to the item (today the two can differ by a millisecond). Older pairs that differ keep their label by date.
- **Pure functions** in `src/shared/sessions/`, used by the server and both clients: next name, session of a time, upcoming. Stretches are worked out on the server only: a client holds neither old nor hidden lines.

| Record type | Scope | Holds |
|---|---|---|
| `session` | Campaign, lazy `"all"`, the Game log asks first | id, name, date, recapNoteId, `days: [{day, startsAt}]` (when each day begins on the server, so a browser in another time zone agrees), `movedLoot: ISO[]`, `play: [{fromN, toN}]`: its stretches clipped to the lines that viewer sees, `toN` null while the newest can still grow, so a new line doesn't resend the record. Server only, stripped: `upcoming` |
| `session-dm-note` | DM only, lazy by ID | text, version |

`note` loses `playedOn` on the wire. `loot-entry` gains `sessionId`.

## 9. API & events

| Intent | Who | Validation | Result |
|---|---|---|---|
| `sessions.save {id?, name?, date?}` | DM | FR-SESS-01, -02, -09, -10 | `{sessionId}` |
| `sessions.merge {id, intoId}` | DM | FR-SESS-11; the same → `invalid` | — |
| `sessions.delete {id}` | DM | FR-SESS-12 | — |
| `sessions.relink {loot \| fight \| day, sessionId \| null}` | DM | FR-SESS-13; hidden loot, or an upcoming target → `invalid` | — |
| `sessions.saveDmNote {id, version, text}` | DM | FR-SESS-18 | `{version}` |
| `sessions.days` | DM | The days in no session | `[{day, lines, players}]` |
| `sessions.setRecap {id, noteId \| null}` | DM | FR-SESS-17; the session has a recap → `conflict` | — |
| `notes.writeRecap {sessionId}` | DM, player | FR-SESS-15; upcoming → `not_found` for a player, `invalid` for the DM | `{noteId, created}` |
| `stats.query`, `recap.query`, `recap.share`, `stats.showAwards` | As today | `sessionId` instead of `n` / `fromN`. Old notifications hold `fromN`: the server resolves it (below). The `sessions` scope goes, with `table` and `olderTo`. Without `sessionId`: the newest session with play the viewer sees | As today |

| Domain event (logged, not undoable) | Changes | Visibility |
|---|---|---|
| `SessionSaved`, `SessionMerged`, `SessionDeleted`, `SessionRelinked` | `session`, `note`, `loot-entry` | Players only for sessions they can see. A session that becomes visible is an `upsert` for them, one that hides a `remove`. Event payloads never go to players |
| `SessionDmNoteSaved` | `session-dm-note` | DM |

- **Visibility** reads the record's `upcoming` flag, worked out when the record is built, never the clock.
- **Midnight:** the server's first daily job. Injected timers; it re-checks the date every minute, so a sleeping computer or a clock change can't skip it. It remembers the last date it handled and emits `SessionSaved` for each session whose flag differs, `before` and `after` carrying the two flags; also when the clock goes back.
- **Upcoming is refused** by `merge` (either side), `setRecap`, `recap.share` and `stats.showAwards`: `invalid` "Session 39 hasn't been played yet". A player naming its ID gets the same `not_found` as for an unknown one.
- **Notifications** of a share or awards hold `sessionId` and `day`. Open goes to that session, else to the one holding that day, else "That day is in no session". An old one's `fromN` gives the day. A session's share is the newest that resolves to it.
- **Game log:** a client places a line by its `n` in `play`; lines in no session get the date of the first of them on the page.
- Hiding or showing a stronghold also emits the `session` records whose `movedLoot` changes.
- The `SessionDmNoteSaved` payload is `{sessionId, version}`, never the text.
- Detection is a listener on the log-entry event, in its own command, so a failure never loses the roll.
- `movedLoot` holds times of loot players can see. Loot hidden later drops out of the record.
- **Memos:** stats and recap memos of a session are dropped when it, its days, its fights or its loot change, or a rename changes a label. Campaign partials ([ADR-0062](../architecture/adr/0062-stats-session-partials.md)) stay per stretch; award winners are kept per session in a second memo, built with the partials and dropped with that session's.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Create, name, date, merge, delete, move | Yes | `forbidden` | Role |
| See upcoming sessions, DM notes, days in no session | Yes | Never | Visibility rule |
| Write a recap | Yes | Yes | The note's campaign |
| See stats | All facts | Public facts | The recap's own rules |

## 11. Edge cases & failure modes

- **Player or DM reconnect:** sessions reload with the snapshot; open recaps as in Notes. An unsent DM note draft stays in the page.
- **Server crash:** each command is one transaction. A detection lost to a crash runs again at start for the newest stretch.
- **Server off at midnight:** due sessions become visible at start.
- **Two tabs or an agent at once:** two sessions on one date → the second is refused; the DM note and Replace check their version.
- **Lines hidden, undone or deleted later:** a session that was made stays; its stats follow.
- **Sessions on two days in a row:** loot given after midnight counts for the second day. Rolls stay with the first. Move the loot by hand.
- **The server changes time zone:** dates are stored and stay; a stretch near midnight can change its play day.
- **Invalid input:** strict zod; another campaign's session, fight or loot → `not_found`.

## 12. Performance & bandwidth

Estimates; slice 1 measures them.

- `session` ≈ 300 B: 12 KB at 40 sessions, 60 KB at 200. Nothing in the snapshot.
- Renaming a session: one ≈ 250 B record per client; labels are worked out in the browser.
- Detection: the boundary cache gains each stretch's first public player line and up to two player IDs, so no scan per roll.
- One session's stats stay within recap's 50 ms bench.

## 13. Test plan

**Bundle `sessions-managed`** (on the `sessions` bundle's players and characters), oldest first: Session 1 with a recap and a fight that isn't over; Session 2, where that fight ends, with a recap and loot; a day of DM-only rolls; Session 3 without a line; an upcoming "SESS-SECRET-NEXT" with a DM note "SESS-SECRET-NOTE". A second bundle holds the old shape (dated notes, no sessions) for the upgrade.

| Level | What |
|---|---|
| Unit | FR-SESS-02 next name (dates, a default recap title, zero padding, taken names); -03, -04 play days across midnight in two time zones; -05 loot, linked and set-aside days; -06 a fight in two sessions |
| Integration | Detection: one player, two players, DM only, a set-aside day, an upcoming session taken; merge and its undo; delete; relink; two Write recaps; rename from Notes by the DM and by a player; merge with a recap on either side only; a deleted plan, then play on that date; upgrade: twice, after a crash, both name clashes, a binned and a future dated note, delete → restart in a new campaign, one that fails; `upgrade:check` |
| **Leak check** | Raw player frames, acks and errors hold neither secret word nor the upcoming date, before, at and after midnight (manual clock), after a merge, and when a visible session is moved to the future; no time of hidden loot in `movedLoot`; a linked day of DM-only lines; every refusal of §9 |
| MCP | Tool list snapshot; each tool against a running server; append while two people type; replace refused after a change |
| E2E | `sessions.e2e.ts`: New session → both clients see it; merge; the Stats picker on one line at the smallest window width |

**Walkthrough** (DM A, players B and C, 1440×900; step 1 also at 440 px):

1. A: the list as in the bundle. B: the same without upcoming, DM notes and days in no session.
2. B and C each roll → "SESS-SECRET-NEXT" takes today's date and appears for all ≤ 1 s; the Game log shows its divider.
3. A renames it → Loot, Inventory, Stats, Recap and the note's title follow for B.
4. A adds loot, then moves it to Session 2 → heading, item label and both sessions' stats follow.
5. A merges Session 1 into 2 → one fight, not "continued"; both recaps joined. New session on the old date → split again.
6. A deletes Session 3 → nothing else is gone. Its recap, if any, is under No session.
7. MCP `session_write` appends to a recap B is typing in → both texts are there.
8. Hard kill and restart → the same list, labels and stats.

## 14. Dependencies

| On | What changes |
|---|---|
| [ADR-0084](../architecture/adr/0084-stored-sessions.md) | Supersedes [ADR-0013](../architecture/adr/0013-session-journal-scope.md): sessions are stored |
| [session-timeline](session-timeline.md) | **Replaced:** FR-TLINE-01, -02, -03, -06, -07, -11 to -19, its non-goals "a stored session" and "MCP tools". **Kept:** the tab, the live editor (-08 to -10, without its date), award times (-20 to -22, with labels by FR-SESS-05 and -20), editors (-23 to -26) |
| [stats](stats.md) | FR-STATS-13 keeps deriving stretches; -12, -15, -19, -40, -67, -81, -84 use sessions and names |
| [session-recap](session-recap.md) | FR-RECAP-02, -11, -12, -14, -20, -23: keyed by session; a fight counts its part |
| [linked-notes](linked-notes.md) | A recap note's rename and category (FR-SESS-15, -16); `playedOn` off the wire; **amends FR-NOTES-24:** MCP reads and writes recap notes only |
| [ADR-0078](../architecture/adr/0078-note-co-writing.md) | A merge and Set session change a note's text from the server, as a rename does | 
| [party-loot](party-loot.md), [party-board](party-board.md) | `sessionId`, labels, award time = entry time |
| [product-updates](product-updates.md) | FR-UPD-09's last session |
| [agent-api](agent-api.md) | Seven tools; the allow-list gains the `sessions.*` intents, `recap.query`, `notes.writeRecap`, `notes.open`, `push` and `close` |
| Glossary | Session: stored, a name and a date. New: Upcoming session, Stretch. "Table session" goes |
| Libraries | None |

**Build slices.** 1 first; then 2 and 3 side by side; then 4.

| # | Slice | Shared files |
|---|---|---|
| 1 | Tables, commands, detection, midnight, upgrade, `@shared/sessions`, stats and recap by session (their notification kinds and memos too), bundles | `schema.ts`, `services.ts`, `server.ts`, `hub.ts` (timers), protocol, data model, `fixtures/bundles/index.ts` |
| 2 | Sessions tab, Set session, merge, delete, DM note | — |
| 3 | Names everywhere (FR-SESS-20) and the Stats Session tab | Client files of `stats`, `session-recap` (window, share, openers, notification views), `dice-roll-log`, `party-loot`, `party-board`, `strongholds`, `product-updates` |
| 4 | MCP tools and the content skill's page about them | — |

## 15. Open questions

**Decided by the DM, 2026-12-23:** the name is free text, "Session N" is only the habit · only the DM manages sessions · detection stays, everything can be edited later · prep stays in the vault · players don't see upcoming sessions · one shared recap, one hidden DM note · a fight over two sessions shows in both · keep and fix the Stats Session tab · dates matter, times don't: one session per date, past midnight is the same session, no Start / End · loot always belongs to a session and can be moved · the DM's testing makes no session · MCP can do all of it, the recap included.

**Picks for the DM's review.** Bold = the pick. None is blocking.

| ID | Question | Options, and why | Affects |
|---|---|---|---|
| OQ-SESS-01 | What counts as play for detection? | **Two different players with a public line** · Any one player: a single midweek roll would make a session · An hour of lines: missed 6 December by 5 minutes. On a quiet roleplay night, or when the DM enters the rolls, it stays quiet and the DM adds the session (one click under No session) | FR-07, -19 |
| OQ-SESS-02 | Rolls of a deleted session | **In no session** · Join the session before, as its loot does: that's Merge | FR-12 |
| OQ-SESS-03 | Name of a recap note | **Always the session's, so `[[Session 38]]` works.** Players can no longer rename a recap note, as they can today · Its own title | FR-16 |
| OQ-SESS-04 | Changing the date of a session with play | **Its play stays with it** · Play stays with the date | FR-10 |
| OQ-SESS-05 | An upcoming session's date passes without play | **It counts as played; the DM re-dates it if postponed** · Ask the DM | FR-08 |
| OQ-SESS-06 | DM-only nights in the Stats picker (listed today) | **Gone; their rolls stay in Campaign** · Keep for the DM | FR-21 |

## 16. Out of scope

- Prep, planned scenes and carrying them over to the next session.
- Importing sessions or recaps from an Obsidian vault ([obsidian-importer](post-mvp/obsidian-importer.md)). MCP can write them one at a time.
- Moving single rolls. In-game days passed per session.
