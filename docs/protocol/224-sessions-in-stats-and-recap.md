# Protocol: sessions in stats, recap and What's new

Part of the [protocol](README.md): the section index and how to add one are there.

## 224. Sessions in stats and recap (build/sessions-stats)

From [sessions](../specs/sessions.md) §6.1, §6.6, §6.7, §9 ([ADR-0084](../architecture/adr/0084-stored-sessions.md)). Stored sessions and their play: [§223](223-sessions.md#223-sessions-buildsessions). Replaces the session keys (`fromN`, `n`) of [§132](132-stats.md) and [§159](159-sessions-and-recap.md). No record type, event or table.

| Intent | Who | Payload → result | Rule | FR |
|---|---|---|---|---|
| `stats.query` `session` | DM, player | `{sessionId?}` or `{notice?}` → `{session: {sessionId, played, awards} \| null}` | None named = the newest session with play the viewer sees, null = none. `played` false: `awards` without a value. Unknown, or upcoming for a player → `not_found` "Session not found" | FR-SESS-21 – -23 |
| `stats.query` `luck` | DM, player | `{sessionId?}` or `{campaign: true}` → `luck.sessionId` instead of `fromN` | As above | FR-SESS-20 |
| `stats.query` `campaign` | DM, player | Unchanged | `sessions` = stored sessions with play the viewer sees; Awards won = the winners on their cards | FR-SESS-29 |
| `recap.query` | DM, player | `{sessionId?}` or `{notice?}` → `{recap \| null}` | `recap` = `{sessionId, label, played, span: {from, to} \| null, shared, fights, party, loot, rolls, awards}`. `span` null = no play, or on several evenings. Without play: its loot, nothing else. A fight has `continued: true` in every session after the one it began in | FR-SESS-05, -06, -23 |
| `recap.share`, `stats.showAwards` | DM | `{sessionId, …}` → `{notificationId}` | Upcoming → `invalid` "‹name› hasn't been played yet" | FR-SESS-20 |

- **Gone:** `stats.query {scope: "sessions"}` with `table` and `olderTo`; clients list the `session` records.
- **Rate** (both queries): over it, an answer that is still current is given; an out-of-date one never: `conflict`. Clients keep what they show and ask once more after 1 s.
- **Label** "Session 38 · 6 Dec" (`sessionLabel`, `@shared/stats/session-ref`), the year when it isn't this one. A name that is its own date stays alone.
- **Fight labels:** players "Fight 2 · Session 37", the DM's lists "‹encounter› · Session 37": the session it began in; none → the date. In the DM's recap the plain encounter name. The page adds the session's date as a tooltip, from its `session` records (`FightText`, `@ui/features/stats/FightText`).

| Notification | Payload | Text |
|---|---|---|
| `stats-awards` | `{sessionId, day}` | "Session awards: ‹label›" |
| `session-recap` | `{sessionId, day, note?, omit}` | "Session recap: ‹label›" |

- Rows from before hold `{fromN, …}` and still parse (`StoredAwardsPayload`, `StoredRecapPayload`).
- **`notice`** `{sessionId?, day?, fromN?}` = what the notification says (`noticeOf(payload)`). The server finds that session, else the one that holds the day (of line `fromN` for old rows), by the days and lines **that viewer** has (a player who guesses a linked day of DM-only lines gets the refusal of an empty day), else `not_found` "That day is in no session", which the window toasts before it shows the default. A session's share is the newest that resolves to it.

**A session's numbers** (FR-SESS-06, -13): the facts and rolls in its stretches, without the fights moved out, plus every fact and roll of the fights moved in. A fight over two sessions counts its part in each; rounds and duration are the whole fight's.

| Memory | Dropped when |
|---|---|
| Answers (`QueryGate`, `RecapGate`) | Any `Session*` event or `session` change, as well as a fact, name or owner |
| Campaign partials | As before, per stretch ([ADR-0062](../architecture/adr/0062-stats-session-partials.md)) |
| Award winners per session | Its stretches or moved fights change (`playStamp`), or one of its partials is dropped |

| Client seam | Does |
|---|---|
| `SessionSelect`, `usePickableSessions()` (`@ui/features/stats/SessionSelect`) | The one picker: played sessions newest first, 200 and then "Show older", one line cut with "…", whole text in the tooltip |
| `RecapSections` (`@ui/features/session-recap/RecapWindow`) | A recap's sections: `only?`, `fightAction?(fight)` (`fight.key` = encounter ID), `onSession?(id)` |
| `sessionsMoved(frame)` (`@ui/features/stats/logic`) | A frame after which stats and recaps ask again: a `session` record, or cause `SessionRelinked` |

**What's new** (`GET /api/updates`, amends [§220](208-settings-and-updates.md)): `lastSession` = `{name, date, to} \| null`: the newest session dated before today whose last line players saw is at least 6 h old, or that has none; `to` = that line, else the end of its date (`sinceSession`, `@shared/product-updates/last-session`). The choice reads "Since Session 38".

**Measured** (100 sessions, 92,000 lines): recap 8 ms, fight 4 ms, session 5 ms, Campaign 6 ms, longest block of a cold build 12 ms. One share of a 100-character name and a full note: +1,083 B on a snapshot.

**Tests:** `session-recap/sessions.test.ts` (two sessions, moved, merged, deleted, refusals), `session-recap/sessions-leak.sync.test.ts` (raw player frames), `e2e/stats-sessions.e2e.ts` (pickers at the smallest widths; bundle `stats-sessions-e2e`, an alias of `sessions-managed`).
