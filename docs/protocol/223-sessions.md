# Protocol: sessions

Part of the [protocol](README.md): the section index and how to add one are there.

## 223. Sessions (build/sessions)

From [sessions](../specs/sessions.md) §6, §8, §9 ([ADR-0084](../architecture/adr/0084-stored-sessions.md), [ADR-0045](../architecture/adr/0045-lazy-record-types.md)). Tables: [data model §171](../data-model/171-sessions.md#171-sessions-buildsessions).

| Record type | Scope | DM | Player |
|---|---|---|---|
| `session` | campaign, lazy `"all"` | `{id, name, date, recapNoteId, days: [{day, startsAt \| null}], movedLoot: ISO[], play: [{fromN, toN \| null}], upcoming?: true}` | The same without `upcoming`, clipped to what players see. An upcoming session: never |
| `session-dm-note` (id = the session's) | campaign, `audience: dm`, lazy `"ids"` | `{id, text, version}`; version 0, empty = none yet | Never; a load is `forbidden` |

- The server's record holds both views and `upcoming`; visibility reads that flag, never the clock. **`upcoming` is on the DM's wire** (only when true): the DM's page needs it for its Upcoming group and can't work it out (moved fights and public lines aren't on the record).
- `days`: the session's date, then its linked days. `startsAt` = that day's midnight on the server; null = a linked day without a line players can see: it counts for no loot, and players don't get the row. The own date of a session that was merged always has one (`session_day.known`).
- `play`: stretches (FR-SESS-04) clipped to the viewer's lines. `toN` null = the newest stretch **that viewer** sees a line in: it can still grow. A hidden roll that begins another one closes it for the DM only.
- `loot-entry` gains `sessionId`, on the wire only when set.

| Intent | Who | Payload → result | Rule | FR |
|---|---|---|---|---|
| `sessions.save` | DM | `{id?, name?, date?}` → `{sessionId}` | No `id` = new: suggested name, today. Date held by another session → `conflict` "Session 38 is already on 6 Dec"; name (ignoring case) → `conflict` "A session with that name exists". The date is taken from the session it was linked to, or from the set-aside days. An old date with a line players can see becomes a linked day. A recap note is renamed along, its links too. Same values → ack, and a recap stuck at "… (2)" gets the name if it is free by now | FR-SESS-01, -02, -09, -10, -16 |
| `sessions.saveDmNote` | DM | `{id, version, text}` → `{version}` | ≤ 32 KiB of UTF-8, else `invalid`; another version → `conflict` "This note was changed somewhere else"; the same text → ack | FR-SESS-18 |
| `sessions.relink` | DM | Exactly one of `{loot: entryId}`, `{fight: encounterId}`, `{day}`, with `sessionId \| null` → ack | Null = by date; a day: unlinked, set aside. Upcoming target, loot players can't see (undoing is allowed), a planned fight, a day without lines → `invalid`; a session's own date → `conflict` "Session 1 is already on 1 Dec". Already there → ack | FR-SESS-13 |
| `sessions.setRecap` | DM | `{id, noteId \| null}` → ack | A live Session note becomes the recap: the session's name, links follow, its old title a heading at the top unless it is only a date. The session has a live recap, the note is another's, or over 32 KiB → `conflict`. Null = Take off session | FR-SESS-17 |
| `sessions.merge` | DM | `{id, intoId}` → ack | Days, moved loot and fights, DM note and recap go to `intoId`. Two live recaps, two DM notes: joined below `## ‹name›`; the joined recap's note is binned, links to it follow. Itself, or either upcoming → `invalid`; over 32 KiB, a full bin → `conflict`, nothing changes | FR-SESS-11 |
| `sessions.delete` | DM | `{id}` → ack | Its days with lines are set aside, others free; moved loot and fights by date again; the recap stays a Session note | FR-SESS-12 |
| `sessions.days` | DM | `{}` → `{days: [{day, lines, players}], upgradeFailed?: true}` | Days with play in no session, newest first. `players` = how many have a public line; 0 = the DM only | FR-SESS-13, -19 |
| `notes.rename`, `notes.setCategory`, `notes.restore` on a recap | As in [linked-notes](../specs/linked-notes.md) | Unchanged | The DM's rename is `sessions.save` with that name; a player's → `forbidden` "The DM names sessions". Another category → `invalid`. Restored: the session's name, "… (2)" on a clash | FR-SESS-15, -16 |
| `notes.writeRecap` | DM, player | `{sessionId}` → `{noteId, created}` | The session's live recap, else a new Session note with its name. Upcoming → `not_found` "Session not found" for a player (as an unknown ID), `invalid` "‹name› hasn't been played yet" for the DM. `{playedOn}`, from before stored sessions, → `invalid` | FR-SESS-15 |

No event of these sends a player a frame that changes nothing for them (`quietWhenUnchanged`), except a moved fight.

| Domain event | Logged | Changes |
|---|---|---|
| `SessionSaved {sessionId, created}` | Yes | Every `session` whose record differs. A session that becomes visible is an upsert for players, one that hides a delete |
| `SessionDmNoteSaved {sessionId, version}` | Yes, never the text | `session-dm-note` |
| `SessionMerged {sessionId, intoId}` | Yes | `session` (the merged one removed), `loot-entry` of what was moved to it, both `session-dm-note` |
| `SessionDeleted {sessionId}` | Yes | `session`, `loot-entry`, `session-dm-note` |
| `SessionRelinked {what: "loot" \| "fight" \| "day", id, sessionId \| null}` | Yes | `session` records that differ, `loot-entry`. A moved fight always carries both sessions' records, unchanged or not: identical upserts are dropped, but everyone gets a frame with this cause, on which open stats and recaps re-ask |
| `SessionsMade {sessions}` | Yes | The first-start upgrade: every `session` of the campaign |
| `SessionsRefreshed {sessionIds}` | No (nothing stored changed) | `session` records whose derived part moved on: a stretch began or got its first public line, a stored line turned hidden or public, loot changed or was hidden with its stronghold, a feature was switched. Sent by the server-only command `sessions.refresh`; a line that leaves the newest stretch's days alone costs no build |

**On its own** (server only; no role may call these commands)

| What | When | How | FR |
|---|---|---|---|
| Detection, `sessions.detect` | After each log line, by a listener, once two players have a public line in the newest stretch and its play day has no session, link or set-aside | The earliest upcoming session takes the day, else a new one (`SessionSaved`). A failure never loses the line; at server start it runs once for the newest stretch. A fixture load doesn't detect: its units save their sessions. Nor does a campaign whose upgrade failed at this start | FR-SESS-07 |
| Midnight | Every minute (`r.everyMinute`, on the hub's timers), when the date isn't the last one handled, a clock set back too | `sessions.refresh`: `SessionsRefreshed` with `before` = what clients hold. A session saved between midnight and the job doesn't hide the others' change | FR-SESS-08 |
| Upgrade, `sessions.make` | Start hook `sessions.upgrade`, before `stats-sessions` (`r.onStart(…, {before})`), for each campaign with `sessions_made_at` null | One transaction per campaign. Failed → rolled back, logged, the server starts, `sessions.days` says `upgradeFailed`. A session the DM made by hand since stays, and takes a dated note of its date if it has no recap. Recaps with a title of their own go before those with the default one; a renamed recap keeps its "who · when" | FR-SESS-19 |

**Pure rules** (`src/shared/sessions/`)

| Module | Exports | FR |
|---|---|---|
| `names` | `suggestedName(sessions, date)`, `incremented`, `freeName` ("… (2)") | FR-SESS-02 |
| `rules` | `playDay`, `stretchesOf`, `lootAnchors` + `sessionOfTime`, `sessionOfLine`, `isUpcoming`. No clock, no time zone: only the server turns a time into a day | FR-SESS-03 – -05, -08 |

**Seams**

| Seam | Does |
|---|---|
| `plays(sources, {db, campaignId, role, today})` (`server/features/sessions/play.ts`) | Every session's play as the viewer may read it, oldest first: `{id, name, date, stretches: SessionBounds[], fightsIn, fightsOut}`, the stretches the viewer has a line in and the fights moved in and out by hand. No upcoming session for a player. Which one is the newest with play, or holds a line, is stats' `SessionsRead` |
| `sessionsOf(services).sources` (`server/features/sessions`) | `sources` for both |
| `useSessions()` (`@ui/features/sessions/store`) | `{status, sessions (newest first), byId, ofLoot(entry), ofAward(at), ofLine(n), retry}`; null = "Earlier" / in no session. Show no names until `status` is `ready` |
| `openSession(id)` / `useOpenSession()` (`@ui/features/sessions/open`) | Stores `openTarget {key, sessionId, ask}` and opens Party Manager on the Sessions tab, which reads it |

**Fixtures:** units `sess-one` (14 days ago, a fight that isn't over, recap), `sess-two` (7 days ago, the fight ends, recap, loot), `sess-prep` (3 days ago, DM-only rolls), `sess-three` (2 days ago, no line), `sess-next` ("SESS-SECRET-NEXT" on 10 Jan 2099, upcoming under the fixtures' fixed clock and the real one alike, with a DM note). Names: `fixtures/units/sessions/sess.ts`. Bundle `sessions-managed`. `sessions` and `sessions-loot-e2e` hold three stored sessions (`tline-*-session`); `sessions-old-shape` is the same play from before stored sessions (`tline-ledger-old`, `tline-old-shape`, with the fixtures-only `sessions.seedOldShape`, the one writer of `note.played_on`): a server's start upgrades it.
