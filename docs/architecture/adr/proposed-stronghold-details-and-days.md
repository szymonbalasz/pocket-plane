# Proposed — Stronghold details beside the record, days through the calendar

- Status: proposed
- Date: 2026-12-23
- Extends: [ADR-0065](0065-reminder-stronghold-records.md) (one record per stronghold), [ADR-0045](0045-lazy-record-types.md) (lazy types), [ADR-0016](0016-domain-events-pending-actions.md)
- Affects: [stronghold-reports](../../specs/stronghold-reports.md), [strongholds](../../specs/strongholds.md), [calendar](../../specs/calendar.md)

## Context

- Rooms need long text, a picture, an income multiplier, a bonus and days of work done; staff need longer notes.
- The `stronghold` record is one JSON record, tested at ≤ 48 KB and measured at 47,425 B at the caps; all eight load in 377,790 B of an allowed 380 KB ([HOLD §12](../../specs/strongholds.md#12-performance--bandwidth)). There is no room for even one more number per facility.

## Decision 1: where the new fields live

| Option | Pros | Cons |
|---|---|---|
| **A. A detail record per room or staff member, lazy `"ids"`, beside the unchanged stronghold record** | Bounds and old rows untouched; a long text is sent only when edited; the same split as a handout and its body | A `hidden` copy to keep in step; two loads to draw the list |
| B. New fields inside the record, higher bounds | One load, no copy | At the caps several times the size, resent on every edit |
| C. One record per room and staff member (ADR-0065's option B) | Small frames | Moves every stored stronghold; more copies |

**Pick A.** The copy is rewritten in the transaction of every `dmOnly` flip, as reminders' `linkHidden`.

## Decision 2: how days reach strongholds

**Dropped** ([#503](../../decisions-log.md), DM, 2026-12-24): nothing counts days, so no hook in `cal.move` or `char.rest`.

## Consequences

- Three new tables, four lazy record types; no snapshot growth.
