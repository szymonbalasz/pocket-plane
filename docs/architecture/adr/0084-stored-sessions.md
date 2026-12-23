# 0084 — Sessions are stored: a name and a date

- Status: accepted (DM, 2026-12-23; [#496](../../decisions-log.md))
- Date: 2026-12-23
- Supersedes: [ADR-0013](0013-session-journal-scope.md) ("No session tracking. No session entity, no session tags")
- Consistent with: [ADR-0016](0016-domain-events-pending-actions.md) (detection is a listener), [ADR-0045](0045-lazy-record-types.md) (lazy records), [ADR-0062](0062-stats-session-partials.md) (partials stay per stretch; award winners get a memo per session), [ADR-0072](0072-agent-mcp-server.md) (MCP uses the client's intents)
- Affects: [sessions](../../specs/sessions.md), [session-timeline](../../specs/session-timeline.md), [stats](../../specs/stats.md), [session-recap](../../specs/session-recap.md)

## Context

- Sessions are worked out from the Game log: a gap of 6 h starts a new one, and one of under an hour gets no row in the Sessions tab.
- The DM names sessions ("Session 37") and has nights the log can't see. The 6 December session was mostly roleplay: 55 minutes of lines, so no row.
- A derived session can't be named, merged, corrected or planned.
- For the DM the date matters and the time doesn't: never two sessions on one date.

## Options

| Option | Pros | Cons |
|---|---|---|
| A. Stay derived; a dated note carries the name | No new table | Nothing to merge, plan or correct; a player can rename or re-date a session by editing a note |
| B. Stored with start and end times | Exact | The DM must press Start and End, or fix times later; answers a question nobody asks |
| **C. Stored as a name and a date; play attaches by day** | Little to manage; past midnight just works; wrong guesses are fixed by linking a day | Two sessions on one date are impossible; loot after midnight can land a day late when sessions are on consecutive days |

## Decision

**C.**

- The log is still the truth about what happened. The session row holds only what the log can't know: name, date, recap, DM note and what the DM moved.
- Stretches are still derived by the 6 h gap. A stretch attaches to the session on the day it began.
- Detection creates the row; the DM's word always wins over it.

## Consequences

- Stats, recaps, loot labels and notifications are keyed by session ID instead of a log line number. Old notifications are resolved when read.
- An upgrade at first start makes sessions from dated recap notes and past play days. Nothing is dropped; `note.played_on` stays unused.
- Upcoming sessions and DM notes are new secrets: visibility changes with the server's date, so it needs a check at midnight and at start.
