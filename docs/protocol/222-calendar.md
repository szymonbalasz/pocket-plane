# Protocol: in-game calendar

Part of the [protocol](README.md): the section index and how to add one are there.

## 222. In-game calendar (build/calendar)

From [calendar](../specs/calendar.md) §6, §8, §9 (FR-CAL-01–16; [ADR-0058](../architecture/adr/0058-feature-switches.md), [ADR-0045](../architecture/adr/0045-lazy-record-types.md)). Campaign feature **`calendar`**, off by default: while it is off nobody receives its records or log lines, the DM included, and all four intents are `forbidden`. "Event" here is a calendar event, never a domain event.

| Record type | Scope | DM | Player |
|---|---|---|---|
| `calendar` (id = the campaign's) | campaign, lazy `"all"` | `{id, rev, months: [{id, name, days}], weekdays, suffix, weekOffset, today}` | The same |
| `calendar-event` | campaign, lazy `"all"` | `{id, campaignId, day, title, text, yearly, dmOnly}` | Shared ones, without `dmOnly`; a DM-only one never |

`day` and `today` are **day numbers** (`@shared/calendar/dates`): 0 = the first day of year 0, every year as long as its months together, so `day = year × length + day of the year`. Lists are ordered by day, then title; no record has a creation time or a counter per event.

| Intent (DM only) | Payload → result | Rule | FR |
|---|---|---|---|
| `cal.save` | `{rev \| null, months: [{id?, name, days}], weekdays, weekdayOf: {day, weekday}, suffix, today?}` → `{moved: [{title, from, to}], today?: {from, to}}` | `rev: null` + `today` = the first save, later ones without `today`. Another `rev` → `conflict` "The calendar changed. Close this form and open it again." No month `id` = new; unknown or repeated → `invalid`. `weekday` = an index; `weekdayOf.day` counts in the stored months and is remapped before it is pinned. Every date follows `remap`; `from` → `to` are texts ("30" → "28 Deepfrost"). Nothing changed → ack. No log line | FR-CAL-14, -16 |
| `cal.move` | `{by}` or `{to, rev}` → `{}` | Not set up → `conflict`. Same day → ack, nothing written. Years −99,999 to 99,999, else `invalid`. Never changes `rev` | FR-CAL-07 |
| `cal.saveEvent` | `{id?, was?, rev, day, title, text, yearly, dmOnly}` → `{eventId}` | No `id` = new, else full replacement; same values → ack. An edit carries `was` = `{day, title, text, yearly, dmOnly}` as its form was opened on, the day in the months of `rev` (`id` without `was`, or the reverse → `invalid`); the stored event is another → `conflict` "This event changed. Close this form and open it again.", so an edit never undoes another tab's. 300 per campaign → `conflict` | FR-CAL-11 |
| `cal.deleteEvent` | `{id}` → `{}` | Unknown → `not_found` | FR-CAL-11 |

| Domain event (logged, not undoable) | Changes | Players |
|---|---|---|
| `CalendarSaved` | `calendar`, each `calendar-event` whose number changed | The calendar and the shared events; nothing about a DM-only one |
| `CalendarMoved` | `calendar`, `game-log-entry` | Both, the line without `dmPayload` |
| `CalendarEventSaved`, `CalendarEventDeleted` (`quietWhenUnchanged`) | `calendar-event` | A DM-only event: no frame. Shown → an upsert, hidden → a delete |

**Log kind `cal.move`** (feature `calendar`, category `other`, always public): `payload {text, events: string[] ≤ 5, more}`, `dmPayload {events ≤ 5, more}` or null. All texts are finished, so a later change of the months never rewrites a line. `payload` is built from the shared events alone: a move that reaches only a DM-only event is the same frame for players as one that reaches nothing. The new day's own events are named first, then the others by date.

**Log kind flags** (`LogKindDef`, amend §26; FR-DICE-18):

| Flag | Meaning | Readers |
|---|---|---|
| `offSession?: true` | Lines of the kind aren't play (FR-CAL-10) | `logTimeline` and `lastEntryAt` (`dice-roll-log/stats-read.ts`) skip them, so no session starts, grows or is bridged, and a running fight keeps its length; the page's session list (`session-timeline/sessions.ts`) doesn't ask again for one |
| `copyPublic?: true` | A copy of the line leaves out `dmPayload`, for the DM too (FR-CAL-09) | `entryCopyText` (`@shared/dice-roll-log/row`), used by Copy text and by a copied selection (the row's `data-line` element carries it as `data-copy`) |
| `wraps?: true` | The row shows the whole line, wrapped, without the room for result boxes and chips (FR-CAL-08): only for kinds that have none | `GameLog` |

**Sizes** (measured): the records add 0 B to a snapshot; a log line 0.5 KB, at the caps 1.4 KB for the DM and 0.9 KB for a player. Load: calendar 0.4 KB, 300 events with full texts 290 KB. A change of the months sends every moved event again in one frame (281 KB at the cap) and answers the DM with ≤ 10 KB.

**Window `cal.calendar`** "Calendar" (both clients, `@ui/features/calendar/window`, FR-CAL-02): `available` = the feature is on; launcher order 61; 400 × 560, useful 400 × 400, min 320 × 280, closed by default. The body is a lazy chunk and loads both record types when it mounts; it is keyed by the campaign, so month, picked day and open form are component state, gone on close and on a campaign switch. Client-only store `calendarUi` (`ui.ts`): `requestEdit(campaignId)` = open the Edit calendar form at the next `ready`, dropped for another campaign and on close.

**Settings section `cal.calendar`** (order 25, `campaign-sections.ts`, only while the feature is on): one button that calls `requestEdit` and opens the window.

| Test ID | On |
|---|---|
| `cal-date` + `data-day` | Header |
| `cal-day` + `data-day`, `data-events`; `cal-month`, `cal-month-prev`, `cal-month-next`, `cal-today`, `cal-weekday`, `cal-grid` | Grid; today has `aria-current="date"`, the picked day `aria-pressed` |
| `cal-event` + `data-record-id`; `cal-coming`, `cal-show-all`, `cal-all` + `data-count`, `cal-picked`, `cal-move-here` | Lists; `cal-all` draws only the rows in view |
| `cal-day-on`, `cal-week-on`, `cal-set-date`, `cal-pass-days`, `cal-pass`, `cal-go-back`, `cal-menu`, `cal-edit` | The DM's date row |
| `cal-event-form`, `cal-form` + `data-first`, `cal-moves` | Forms; Selects carry `data-value`, their items `<id>-option` |

**Fixtures:** units `cal-set-up` (feature on, preset Simple, 14 Early Winter 1492) and `cal-events` ("Harvest fair" on the 16th, DM-only "CAL-SECRET cult strikes" on the 15th, yearly "Founding day" on the 30th since 1480); names and dates in `fixtures/units/calendar/cal.ts`. Bundle `calendar` = `base` + `player-2`, both units, `campaign-second`; `calendar-e2e` = the same for the e2e spec.
