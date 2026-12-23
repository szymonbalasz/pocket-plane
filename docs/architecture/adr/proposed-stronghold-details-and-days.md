# Proposed — Stronghold details beside the record, days through the calendar

- Status: proposed
- Date: 2026-12-23
- Extends: [ADR-0065](0065-reminder-stronghold-records.md) (one record per stronghold), [ADR-0045](0045-lazy-record-types.md) (lazy types), [ADR-0016](0016-domain-events-pending-actions.md)
- Affects: [stronghold-reports](../../specs/stronghold-reports.md), [strongholds](../../specs/strongholds.md), [calendar](../../specs/calendar.md)

## Context

- Rooms need long text, a picture, an income multiplier, a bonus and days of work done; staff need longer notes.
- The `stronghold` record is one JSON record, tested at ≤ 48 KB and measured at 47,425 B at the caps; all eight load in 377,790 B of an allowed 380 KB ([HOLD §12](../../specs/strongholds.md#12-performance--bandwidth)). There is no room for even one more number per facility.
- When the date moves, building work and reports must move in the same transaction, or a crash leaves them apart.

## Decision 1: where the new fields live

| Option | Pros | Cons |
|---|---|---|
| **A. A detail record per room or staff member, lazy `"ids"`, beside the unchanged stronghold record** | Bounds and old rows untouched; a long text is sent only when edited; the same split as a handout and its body | A `hidden` copy to keep in step; two loads to draw the list |
| B. New fields inside the record, higher bounds | One load, no copy | At the caps several times the size, resent on every edit |
| C. One record per room and staff member (ADR-0065's option B) | Small frames | Moves every stored stronghold; more copies |

**Pick A.** The copy is rewritten in the transaction of every `dmOnly` flip, as reminders' `linkHidden`.

## Decision 2: how days reach strongholds

| Option | Pros | Cons |
|---|---|---|
| **A. The calendar runs a list of day hooks inside `cal.move`'s transaction; strongholds register one** | One truth, all or nothing; the calendar knows nothing about strongholds | Each hook must be quick: no loop per day |
| B. Strongholds listen to `CalendarMoved` after the commit | No change to the calendar | A crash between the two loses the days |
| C. Strongholds store start dates and work out progress | No counter | Changed months renumber days; going back would unbuild rooms; nothing works without the calendar |

**Pick A**, with counters of days, not dates.

## Consequences

- Three new tables, four lazy record types, one hook list; no snapshot growth.
- `cal.move` and `char.rest` gain optional fields; old clients and tools keep working.
- Later features that need days passing (crafting, travel) register the same hook.
