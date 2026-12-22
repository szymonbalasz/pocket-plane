---
title: In-game calendar
prefix: CAL
status: complete
owner: spec-calendar
phase: post-mvp
---

# In-game calendar

> Five-minute read. The DM put the calendar in the top tier ([#413](../decisions-log.md)) and approved building it ([#489](../decisions-log.md)) without describing it. Complete 2026-12-22 ([#493](../decisions-log.md)): the orchestrator's picks, for the DM's review (§15). "Event" below means a **calendar event**, never a domain event.

## 1. Summary

- One date for the whole table. The DM moves it on; everyone sees it in a **Calendar** window, with a month grid and what's coming up.
- The DM puts events on days, shared or **DM only**. When the date reaches one, the Game log says so.
- Off by default. Months, their lengths and the weekdays are the DM's own.

## 2. Scope

- The campaign feature, the window on both clients, events, own months with two presets, one Game log line per date change.

## 3. Goals

- "Three days pass" takes the DM two clicks, and every player sees the new date within a second.
- No player ever receives anything about a DM-only event.
- A campaign without it pays nothing: no button, no data.

## 4. Non-goals

- Moon phases, weather, time of day, leap years; days passing by themselves (long rests); reminders or strongholds tied to dates; players adding events.
- A published setting's calendar (licence). The DM can type one in.

## 5. User stories

- **DM:** I press +1 week; the log tells everyone the date and that the Harvest fair is today. Only I see that the cult strikes on the 20th.
- **Player:** I look up how many days are left until the duke's wedding.

## 6. Functional requirements

**Feature and window**

| ID | Requirement |
|---|---|
| FR-CAL-01 | Campaign feature **`calendar`** "In-game calendar" ([ADR-0058](../architecture/adr/0058-feature-switches.md)), off by default: "One date for the whole table, with a month view and coming events. You move it on, players read along." Turning it off asks "Hide the calendar? Dates and events are kept and come back when you turn it on". Records and log lines carry the feature's tag: while it is off nobody receives them, the DM included, and every command is refused. |
| FR-CAL-02 | Window **`cal.calendar`** "Calendar", both clients, launcher order 61 (after Notes), there only while the feature is on. 400 × 560, useful 400 × 400, min 320 × 280, closed by default. The search finds it like any window. Closing it, or a campaign switch, resets it: today's month, no day picked, no form open. The body is keyed by campaign ID: no form saves into another campaign. *Note (built):* beside other windows and tokens the placer may open it smaller than 400 × 400, never under its minimum. |
| FR-CAL-03 | **Header:** weekday and date, "Tuesday 14 Deepfrost 1492". A month of one day (a festival) reads without its number: "Lantern Night 1492". |
| FR-CAL-04 | **Month grid:** one column per weekday, today marked, a dot on days with an event (DM-only ones in the usual hidden styling). ‹ › change the month, **Today** comes back. A click on a day lists its events under the grid, headed by its date and "in 12 days" or "12 days ago". |
| FR-CAL-05 | **Coming up**, while no day is picked: the next 10 events the viewer has, today's first, each with its date and "today", "tomorrow" or "in 12 days". A click shows its day. **Show all** lists every event the viewer has, past ones too, in date order (a yearly one on its next day), from the first coming one, rendered as you scroll. Dots and lists use only the records this client holds. *Note (built):* Show all takes the grid's place and its button then reads **Back**; "yesterday" too; the DM's empty list adds "Pick a day to add an event." A cut title shows whole on hover. A DM-only title is muted text with the crossed-out eye. |

**The date (DM)**

| ID | Requirement |
|---|---|
| FR-CAL-06 | **+1 day**, **+1 week** (as many days as there are weekdays), **Set date…** (day, month, year; and **Pass days**: a number from 1 to 9,999 with **Pass** and **Go back**), and on a picked day **Move to this day** / **Go back to this day**. |
| FR-CAL-07 | `cal.move {by}` or `{to, rev}`: the new date, one log line and one domain event in one transaction. Same day → ack, nothing written. Outside the years −99,999 to 99,999 → `invalid`. |
| FR-CAL-08 | **Log line** (kind `cal.move`), always public, whatever "Rolls players see" says: "3 days pass. It is 14 Deepfrost 1492." or "The date goes back 3 days. It is …". Its payload holds the finished texts, so later changes to the months never rewrite an old line. *Note (built):* an event from another year than the new date names its year; one day back reads "The date goes back a day." The line wraps in the Game log instead of being cut, in both clients. |
| FR-CAL-09 | Moving **on** names the shared events after the old date up to and including the new one, by date then title: at most 5, then "+2 more"; one before the new date has its date in brackets; a yearly one is named once, on the latest day reached, and sorts by it. The DM's line adds "DM only: …" with its own 5 and its own "more", from `dmPayload`, which players never get. Copying the line, from the row menu or by selecting it, copies the public part, for the DM too. Moving back names nothing. **Amended after the walkthrough (2026-12-22):** the new date's own events come first, then the others by date and title; the most and "+2 more" stay. |
| FR-CAL-10 | **A date change isn't play.** `cal.move` lines never start, lengthen or bridge a session, nor lengthen a fight left running. So downtime moved midweek makes no empty session in Stats, Recap or loot (OQ-CAL-05). |

**Events (DM)**

| ID | Requirement |
|---|---|
| FR-CAL-11 | Title (1–60), day, optional plain text (≤ 500), **Every year** tick (from its own year on), **Shown to players** switch, **off** for a new event, as on DM map notes. The form has day, month and year, filled in from the picked day, within FR-CAL-07's years; it also edits, moves and deletes. At most 300 per campaign → `conflict` "Event limit reached (300)". **Added after the walkthrough (2026-12-22):** an edit sends the event as its form was opened on it (`was`); if another tab changed it since, nothing is saved, so an old form can't share a hidden event again: `conflict` "This event changed. Close this form and open it again." The form says so at once and Save is off. A new day number after a month change isn't a change. |
| FR-CAL-12 | A player's record has no `dmOnly`; no viewer's record has a creation time or a counter. Showing an event sends it to players; hiding it removes it from them at once. A line already in the log keeps its name; the DM can hide the line itself ([FR-DICE-99](dice-roll-log.md#6-functional-requirements)). |
| FR-CAL-13 | No notifications, and single events aren't in the search. Nothing players see counts or hints at hidden events. |

**The calendar itself (DM)**

| ID | Requirement |
|---|---|
| FR-CAL-14 | First open with the feature on: the DM gets the **set-up form**, players "The DM hasn't set up the calendar yet". The form: preset, months (name ≤ 30, 1–100 days; add, remove, move up or down; 1–24, no two alike), weekdays (1–10 names ≤ 20), the year's suffix (≤ 12, may be empty), today's date and weekday. Later **Edit calendar…** opens it again, without today's date; the weekday is then that of the day the form was opened on, so a date moved meanwhile shifts nothing. Saving writes no log line. *Note (built):* today's date stands above the months; the form opens filled in with Simple, on the first day of year 1. A stale one reads "The calendar changed. Close this form and open it again."; for a date move or an event the older "Try again" stays, since that works there. |
| FR-CAL-15 | **Presets** fill the form: **Simple** (Early Spring, Mid Spring … Late Winter, 12 × 30 days; Ploughday, Millday, Forgeday, Roadday, Bellday, Lampday, Hearthday) and **Like ours** (January to December, February always 28; Monday to Sunday). A preset renames the first months in place and keeps their IDs, so events stay by position. |
| FR-CAL-16 | Changing the months keeps every date by the table below, today's included. Above Save the form lists what will move, today first: "Today: 30 → 28 Deepfrost. Moves 2 events: Harvest fair, 31 → 30 Deepfrost …". The server works it out again and answers with the list, to the DM alone. *Note (built):* the answer holds finished texts, and a toast says what moved. |

| Change | A date in that month |
|---|---|
| Renamed, moved up or down, made longer | Same day of the same month: not "moved" |
| Made shorter | Same day, or the month's new last day |
| Removed | Last day of the nearest kept month before it (old order), same year; none before → first day of the year |

## 7. UI/UX notes

[Visual-direction](../design/visual-direction.md) and the kit only: Button, Popover, Select, Input, Checkbox, Switch, Skeleton, ScrollArea, Tooltip. The grid is kit Buttons: no date-picker library.

```text
┌ Calendar ──────────────────────────── – × ┐
│ Tuesday 14 Deepfrost 1492                 │
│ [+1 day] [+1 week] [Set date…]        [⋯] │  DM only
│ ‹  Deepfrost 1492  ›              [Today] │
│  Mon   Tue   Wed   Thu   Fri   Sat   Sun  │
│                1     2     3     4     5  │
│    6     7     8     9    10    11    12  │
│   13   [14]   15    16•   17    18    19  │
│ Coming up                      [Show all] │
│  16 Deepfrost   Harvest fair     in 2 days│
│  20 Deepfrost   The cult strikes  DM only │
└───────────────────────────────────────────┘
```

- Weekday names are cut to three letters, the full name in the Tooltip. Arrow keys move over the days, Enter picks one.
- **States:** skeleton; "Couldn't load the calendar" with Retry; "Nothing coming up"; offline: readable, the DM's controls disabled.
- **DM view:** as drawn; ⋯ holds Edit calendar…. **Player view:** without the button row and DM-only events.
- **Settings → Campaign:** the switch is the feature's own row. While it is on, a section **Calendar** (`cal.calendar`, order 25) has one button, **Edit calendar…**, and the line "The in-game date, months and weekdays. Everyone sees the date; only you change it."
- **Test IDs:** `cal-*` (AGENTS §9.5), among them `cal-date`, `cal-day` + `data-day`, `cal-event` + `data-record-id`, `cal-moves` (the form's list), `cal-show-all`, `cal-pass-days`.

## 8. Data model

Two new tables; nothing else changes (AGENTS §3).

| Entity | Field | Type | Notes |
|---|---|---|---|
| Calendar | id | text | The campaign's ID: one row each, made by the first save |
| | rev | integer | +1 per saved change of the calendar itself |
| | months | JSON leaf | `[{id, name, days}]`, IDs from `ctx.ids`, kept through renames |
| | weekdays, suffix | JSON leaf, text | |
| | weekOffset | integer | The weekday of day 0, set from `weekdayOf` (§9) |
| | today | integer | Day number |
| Calendar event | id, campaignId | text | |
| | day | integer | Day number; a yearly event's first one |
| | title, text | text | |
| | yearly, dmOnly | boolean | `dmOnly` never on a player's record |

- **Day number:** 0 = first day of year 0; year length = the sum of the months, the same every year. So `day = year × length + day of the year`, also for negative years, and a yearly event falls on every later day with the same remainder.
- **Pure functions** in `src/shared/calendar/dates.ts`: number ↔ date, weekday, next occurrence, events reached, `remap(old, new, day)` → day + moved (FR-CAL-16).
- **Derived:** the date's text and weekday, an event's next day, Coming up. **Relations:** both belong to a campaign. **Runtime state:** none.

## 9. API & events

No REST. All four intents are DM only.

| Intent | Validation | Result |
|---|---|---|
| `cal.save {rev \| null, months: [{id?, name, days}], weekdays, weekdayOf: {day, weekday}, suffix, today?}` | FR-CAL-14. No month `id` = new; unknown or repeated → `invalid`. `weekdayOf.day` counts in the stored months (first save: the new ones) and is remapped before it is pinned. `today` with the first save only. Another `rev` → `conflict` "The calendar changed. Close this form and open it again." | `{moved: [{title, from, to}], today?: {from, to}}` |
| `cal.move {by}` / `{to, rev}` | FR-CAL-07; not set up → `conflict` | — |
| `cal.saveEvent {id?, was?, rev, day, title, text, yearly, dmOnly}` | FR-CAL-11; no `id` = new. With an `id`, `was` = the fields the form was opened on; the stored event is another → `conflict` | `{eventId}` |
| `cal.deleteEvent {id}` | Unknown → `not_found` | — |

| Domain event (logged, not undoable) | Changes | Visibility |
|---|---|---|
| `CalendarSaved` | `calendar`, each `calendar-event` whose number changed | Calendar: everyone. Events: DM all, players the shared ones |
| `CalendarMoved` | `calendar`, `game-log-entry` | Everyone; the line without `dmPayload` for players |
| `CalendarEventSaved`, `CalendarEventDeleted` | `calendar-event` | A DM-only event sends players no frame |

- `calendar` and `calendar-event` are campaign scope, [lazy](../architecture/adr/0045-lazy-record-types.md) `"all"`, like `reminder`.
- A log kind may say it isn't play (`offSession`, FR-CAL-10); the one reader sessions come from, `logTimeline`, skips such lines, and so does `lastEntryAt`, the end of a running fight. A kind may also say its copied text leaves out `dmPayload` (`copyPublic`, FR-CAL-09).

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| See the date, months, shared events | Yes | Yes | Feature on |
| See DM-only events | Yes | Never | Visibility rule, `dmPayload` stripped |
| Change anything | Yes | `forbidden` | Role, then feature |

## 11. Edge cases & failure modes

- **Player or DM disconnect / reconnect:** the window loads again after the snapshot; an unsaved form stays while it is open. **Campaign switch:** FR-CAL-02.
- **Server crash:** date and line are one transaction, both or neither.
- **Two DM tabs:** +1 day in both adds up. A date or event sent against older months is refused by `rev`.
- **A very long jump:** no loop over days.
- **Feature off and on:** everything comes back, old lines too. Each campaign has its own calendar and switch.
- **Invalid input:** strict zod; another campaign's event → `not_found`.

## 12. Performance & bandwidth

Estimates; slice 1 measures them.

- **Snapshot:** 0 B for the records. On: `"calendar"` in the feature list, and the lines among the newest 100 (≈ 200 B each, at most ≈ 900 B). Re-run the CON-44 tests.
- **Load when the window opens:** calendar ≈ 1 KB, events ≈ 200 B each: 10 KB at 50, 290 KB measured at 300 with full texts. Changing the months sends it all again in one frame: nearly every day number changes.

## 13. Test plan

**Bundle `calendar`** (on `base`, + `player-2`, `campaign-second`): feature on, preset Simple, today 14 Early Winter 1492. Shared "Harvest fair" on the 16th; DM-only "CAL-SECRET cult strikes" on the 15th; yearly shared "Founding day" on 30 Early Winter. E2E alias `calendar-e2e`.

| Level | What |
|---|---|
| Unit | `FR-CAL-07 dates`: there and back for negative years, both limits, one-day months. `FR-CAL-08 line`. `FR-CAL-09 reached`: old day out, new day in; yearly over several years = the latest, sorted by it. `FR-CAL-15 presets`: valid, weekdays differ in three letters, month IDs kept. `FR-CAL-16 remap`: every table row, several at once, yearly, today |
| Integration | `FR-CAL-01 off`: no record, line or load; commands refused. `FR-CAL-07 move`: with its line in one transaction, crash before commit → neither. `FR-CAL-08 public` with "Other" unticked. `FR-CAL-10 not play`: a midweek move adds no session, bridges none, a running fight keeps its length. `FR-CAL-11 events`: cap, years. `FR-CAL-12 show and hide`. `FR-CAL-13 quiet`: no notification. `FR-CAL-14 save`: stale `rev`, month IDs, weekday right after a move in another tab. `FR-CAL-16 reply` names today. `upgrade:check` |
| Client | `FR-CAL-02 window`: a campaign switch resets it, open form included; size table, both golden lists, replay sets of its own (as Notes), label thresholds; **launcher fit at 1280 px with the feature on** (FR-SHELL-43; that test skips unavailable windows). `FR-CAL-03 header`. `FR-CAL-04 grid`: 1 and 10 weekdays at 320 px, a 100-day and a one-day month. `FR-CAL-05 lists`, Show all too, from a player's records. `FR-CAL-06 pass days`. `FR-CAL-09 copy` without the DM's part. `FR-CAL-13 search`: no event |
| **Leak check** | Raw frames, acks, snapshot and loads of a player: no "CAL-SECRET", `dmOnly` or `dmPayload`. A move that reaches only the DM-only event sends players **the same frame, IDs and times aside,** as one that reaches nothing. Adding, editing, deleting it, or moving it by a month change: no frame for it. Hidden after being shown: a delete, then nothing |
| E2E | `calendar.e2e.ts` at 1280 × 720: the button is in the launcher or its ⋯ menu; grid and first Coming up row show at 400 × 400; +1 week → header and line on both clients; an event shown, then hidden |

**Walkthrough** (DM A, player B; bundle `calendar`, 1280 × 720):

1. A, B: open Calendar → "14 Early Winter 1492", today marked; Show all lists the same events. A sees three events coming, B two; no dot on the 15th for B.
2. A: +1 day → both read the 15th. Log for B: "A day passes. It is 15 Early Winter 1492." A's line adds the DM-only name.
3. A: +1 day → the 16th; the line names Harvest fair for both.
4. A: pick the 14th → Go back to this day → "The date goes back 2 days. …", no names. Set date… → Pass days 11 → the 25th; Go back 11.
5. A: add "Duke's wedding" on the 20th, Shown to players → B sees it within a second, "in 6 days". Switch it off → gone for B. Move it to the 22nd, delete it.
6. A: Edit calendar…, Early Winter to 28 days → the form lists Founding day, 30 → 28. Save → B sees it on the 28th; the old log lines don't change.
7. A: Set date to year 1500 → at once; Founding day is named once.
8. Hard kill and restart → same date and events. A: feature off in Settings → button, window and lines gone for both; on → everything back.
9. A: switch to the second campaign, feature on → the set-up form; save "Like ours".

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [settings](settings.md) | One more line in `campaign-sections.ts`; **amends** §6's section table (order 25, only while the feature is on) | complete, built |
| [dice-roll-log](dice-roll-log.md) | **Amends FR-DICE-18** (a kind may be `offSession`, `copyPublic`), **FR-DICE-73** (`logTimeline`, `lastEntryAt` leave the first out) and **FR-DICE-103** (Copy text) | complete |
| [stats](stats.md) | **Amends FR-STATS-13**: a session is made of entries that are play | complete |
| [play-shell](play-shell.md) | **Amends** the size table in §7: one row | complete |

**Build slices** (branch `build/calendar`; 1 and 2 merge together, so the switch never turns on nothing)

| # | Slice | Files | Shared files |
|---|---|---|---|
| 1 | **Server:** dates, records, commands, log kind, bundle | New `src/shared/calendar/`, `src/server/features/calendar/`, `fixtures/units/calendar/`; `dice-roll-log/stats-read.ts` | `schema.ts` (two tables), `src/shared/events/{calendar,index}.ts`, `features.ts`, `kinds.ts`, `kind-types.ts` (two flags), `src/server/features/index.ts`, `fixtures/bundles/index.ts`, protocol §222, data model §170 |
| 2 | **Window, Settings section.** Settings S1 is built | New `src/client/common/features/calendar/`, `src/client/dm/features/calendar/`, `e2e/calendar.e2e.ts`; `dice-roll-log/{GameLog,entry-menu}.tsx` (copy); its product update | Both `windows.ts`, `campaign-sections.ts`, `size-table.ts`, `replay.ts`, both golden lists and label thresholds |

## 15. Open questions

Every row is **decided ([#493](../decisions-log.md))**: orchestrator pick under #489, for the DM's review. Bold = the pick; none blocks.

| ID | Question | Options, and why | Affects |
|---|---|---|---|
| OQ-CAL-01 | The [sprint plan's picks](../agents/sprint-16.md#picks) | **As listed there** | all |
| OQ-CAL-02 | A new event starts | **DM only** · Shared. Forgetting the switch then spoils nothing | FR-11 |
| OQ-CAL-03 | Leap years | **None; February has 28 days** · A rule per calendar. Equal years keep dates and yearly events simple | FR-15 |
| OQ-CAL-04 | Festival days outside any month | **A month of one day** · A kind of their own. The week runs on through them | FR-03 |
| OQ-CAL-05 | Does moving the date count as play? | **No** · Yes, like any line: a midweek move would make an empty session | FR-10 |
| OQ-CAL-06 | The first date, or changed months | **No log line** · A line. Nothing happened in the story | FR-14 |
| OQ-CAL-07 | A shared event hidden later | **Its old log line stays; the DM can hide that line** · Rewrite the log | FR-12 |
| OQ-CAL-08 | A session's in-game dates in the Sessions tab and recap | **Later** · Now. The log lines keep every date | §16 |
| OQ-CAL-09 | Glossary | **Add "Calendar", "Calendar event" and "In-game date"** · Neither; "Event" alone already means a WS event | glossary |

## 16. Out of scope

- Later: a session's in-game dates in the Sessions tab and its recap, read from the `cal.move` lines (OQ-CAL-08).
- If missed: §4's first line, importing a calendar from a file, MCP tools ([agent-api](agent-api.md)).
