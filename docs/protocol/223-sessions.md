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
- `play`: stretches (FR-SESS-04) clipped to the viewer's lines. `toN` null = the newest stretch, which can still grow.
- `loot-entry` gains `sessionId`, on the wire only when set.

| Intent | Who | Payload → result | Rule | FR |
|---|---|---|---|---|
| `sessions.save` | DM | `{id?, name?, date?}` → `{sessionId}` | No `id` = new: suggested name, today. Date held by another session → `conflict` "Session 38 is already on 6 Dec"; name (ignoring case) → `conflict` "A session with that name exists". The date is taken from the session it was linked to, or from the set-aside days. An old date with a line players can see becomes a linked day. A recap note is renamed along, its links too. Same values → ack | FR-SESS-01, -02, -09, -10, -16 |
| `sessions.saveDmNote` | DM | `{id, version, text}` → `{version}` | ≤ 32 KiB of UTF-8, else `invalid`; another version → `conflict` "This note was changed somewhere else"; the same text → ack | FR-SESS-18 |
| `sessions.relink` | DM | Exactly one of `{loot: entryId}`, `{fight: encounterId}`, `{day}`, with `sessionId \| null` → ack | Null = by date; a day: unlinked, set aside. Upcoming target, loot players can't see (undoing is allowed), a planned fight, a day without lines → `invalid`; a session's own date → `conflict` "Session 1 is already on 1 Dec". Already there → ack | FR-SESS-13 |
| `sessions.setRecap` | DM | `{id, noteId \| null}` → ack | A live Session note becomes the recap: the session's name, links follow, its old title a heading at the top unless it is only a date. The session has a live recap, the note is another's, or over 32 KiB → `conflict`. Null = Take off session | FR-SESS-17 |
| `sessions.merge` | DM | `{id, intoId}` → ack | Days, moved loot and fights, DM note and recap go to `intoId`. Two live recaps, two DM notes: joined below `## ‹name›`; the joined recap's note is binned, links to it follow. Itself, or either upcoming → `invalid`; over 32 KiB, a full bin → `conflict`, nothing changes | FR-SESS-11 |
| `sessions.delete` | DM | `{id}` → ack | Its days with lines are set aside, others free; moved loot and fights by date again; the recap stays a Session note | FR-SESS-12 |
| `sessions.days` | DM | `{}` → `{days: [{day, lines, players}], upgradeFailed?: true}` | Days with play in no session, newest first. `players` = how many have a public line; 0 = the DM only | FR-SESS-13, -19 |
| `notes.rename`, `notes.setCategory`, `notes.restore` on a recap | As in [linked-notes](../specs/linked-notes.md) | Unchanged | The DM's rename is `sessions.save` with that name; a player's → `forbidden` "The DM names sessions". Another category → `invalid`. Restored: the session's name, "… (2)" on a clash | FR-SESS-15, -16 |
| `notes.writeRecap` | DM, player | `{sessionId}` → `{noteId, created}` | The session's live recap, else a new Session note with its name. Upcoming → `not_found` "Session not found" for a player (as an unknown ID), `invalid` "‹name› hasn't been played yet" for the DM. `{playedOn}` ([§217](159-sessions-and-recap.md#217-session-timeline-buildsession-timeline)) keeps working until the Sessions tab has moved off it | FR-SESS-15 |

| Domain event | Logged | Changes |
|---|---|---|
| `SessionSaved {sessionId, created}` | Yes | Every `session` whose record differs. A session that becomes visible is an upsert for players, one that hides a delete |
| `SessionDmNoteSaved {sessionId, version}` | Yes, never the text | `session-dm-note` |
| `SessionMerged {sessionId, intoId}` | Yes | `session` (the merged one removed), `loot-entry` of what was moved to it, both `session-dm-note` |
| `SessionDeleted {sessionId}` | Yes | `session`, `loot-entry`, `session-dm-note` |
| `SessionRelinked {what: "loot" \| "fight" \| "day", id, sessionId \| null}` | Yes | `session` records that differ, `loot-entry`. A moved fight may change no record: stats and recap follow the event |
| `SessionsRefreshed {sessionIds}` | No (nothing stored changed) | `session` records whose derived part moved on: a stretch began or got its first public line, a line was hidden or shown, loot changed or was hidden with its stronghold, a feature was switched. Sent by the server-only command `sessions.refresh`; a line that leaves the newest stretch's days alone costs no build |

**Pure rules** (`src/shared/sessions/`)

| Module | Exports | FR |
|---|---|---|
| `names` | `suggestedName(sessions, date)`, `incremented`, `freeName` ("… (2)") | FR-SESS-02 |
| `rules` | `playDay`, `stretchesOf`, `lootAnchors` + `sessionOfTime`, `sessionOfLine`, `isUpcoming`. No clock, no time zone: only the server turns a time into a day | FR-SESS-03 – -05, -08 |

**Seams**

| Seam | Does |
|---|---|
| `sessionPlay(sources, {db, campaignId, role, today}, sessionId?)` (`server/features/sessions/play.ts`) | `{id, name, date, stretches: SessionBounds[], fightsIn, fightsOut}`: the stretches the viewer has a line in, and the fights moved in and out by hand. No ID = the newest session with play they see, or null. Unknown, or upcoming for a player → the same `not_found` |
| `sessionPlayAt(sources, reader, n)` | The session holding log line `n` (old notifications' `fromN`), or null |
| `sessionsOf(services).sources` (`server/features/sessions`) | `sources` for both |
| `useSessions()` (`@ui/features/sessions/store`) | `{status, sessions (newest first), byId, ofLoot(entry), ofAward(at), ofLine(n), retry}`; null = "Earlier" / in no session. Show no names until `status` is `ready` |
| `openSession(id)` / `useOpenSession()` (`@ui/features/sessions/open`) | Stores `openTarget {key, sessionId, ask}` and opens Party Manager on the Sessions tab, which reads it |

**Fixtures:** units `sess-one` (14 days ago, a fight that isn't over, recap), `sess-two` (7 days ago, the fight ends, recap, loot), `sess-prep` (3 days ago, DM-only rolls), `sess-three` (2 days ago, no line), `sess-next` ("SESS-SECRET-NEXT" on 10 Jan 2099, upcoming under the fixtures' fixed clock and the real one alike, with a DM note). Names: `fixtures/units/sessions/sess.ts`. Bundle `sessions-managed`.
