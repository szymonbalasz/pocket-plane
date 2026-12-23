# Protocol: session tools (MCP)

Part of the [protocol](README.md): the section index and how to add one are there.

## 225. Session tools (build/sessions-mcp)

From [sessions §6.8](../specs/sessions.md#68-mcp) FR-SESS-24 – -26 and [ADR-0072](../architecture/adr/0072-agent-mcp-server.md) D4, over the intents of [§223](223-sessions.md#223-sessions-buildsessions) and [§197](196-linked-notes.md#197-linked-notes-co-writing-buildnotes-collab). **No new route, intent, event or record.** Code: `src/mcp/tools/sessions.ts`.

| Tool | Input | Reaches | Answer (each + `campaign`) |
|---|---|---|---|
| `sessions_list` (read) | `{q?, cursor?}` | `sync.load` `session`, `note`; `sessions.days` | `{sessions: [{id, name, date, linkedDays, upcoming, recapNoteId}], nextCursor}`, newest first, 50 a page; the first page + `notesWithoutSession: [{id, title, updatedAt}]`, `daysWithoutSession` (the newest 50 of `sessions.days`), `upgradeFailed?` |
| `session_get` (read) | `{id}` | `sync.load`; `notes.open`, `notes.close`; `recap.query` | `{session, recap: {version, text}, dmNote: {version, text}, played, fights: {rows: [{id, label, status, rounds, continued?}], more?}, loot: {rows: [{id, kind, holder, text, coins?, qty?}], more?}}`: at most 12 fights and 60 loot rows, coins only where not 0 |
| `session_save` | `SaveSessionIntent` `{id?, name?, date?}` | `sessions.save` | `{session}` |
| `session_merge` | `{id, name, intoId}` | `sync.load`, `sessions.merge` | `{merged: {id, name}, session}` (the target) |
| `session_delete` | `{id, name}` | `sync.load`, `sessions.delete` | `{deleted: {id, name}}` |
| `session_relink` | `{loot \| fight \| day \| note, sessionId \| null}`, exactly one of the four | `sessions.relink`; a note: `sessions.setRecap` (null: on the session holding it, none → nothing to do) | `{moved, session \| null}` |
| `session_write` | `{id, part: recap \| dmNote, mode: append \| replace, text, version?}` | `recap`: `notes.writeRecap` when there is none, `notes.open`, `push`, `close`. `dmNote`: `sync.load`, `sessions.saveDmNote` | `{id, part, noteId?, version}` |

- **Merge, delete:** `name` must be the session's exact name, else `invalid` and nothing is sent.
- **Recap:** a binned one reads as none: `recapNoteId` null, version 0, empty text. Reading it opens the note for a moment, as any editor does, so people in it may see the DM's name flash up.
- **Fights and loot** are the DM's recap (`recap.query {sessionId}`). The server computes 2 of those a second per person and beyond that refuses or repeats its last answer (FR-RECAP-05), so one MCP process keeps its queries 510 ms apart and asks a refused one again after 1 s, twice.
- **Append:** the text becomes a paragraph of its own at the end. A stale version → read again, up to 3 times, then `conflict` "Others keep changing this text, nothing was written: try again".
- **Replace:** without `version` → `invalid`. Another version than the text's, before or at the push → `conflict` "The text changed since that version: read it again with session_get". Version 0 = there was none yet. The same text → no push.
- `\r\n` becomes `\n`. Over 32 KiB → `invalid`. An intent frame over 64 KiB isn't sent (`invalid`): the hub would close the connection, which reads as a stopped server.
- **`plan_check`:** `PlanWorld.sessions()` and `notes()` (`sync.load`, cached), `loot` and `encounters` (the snapshot's windows). Checks IDs, dates, names, days and recaps, following the plan's earlier saves, merges, deletes and moves; upcoming sessions; hidden loot and planned fights among the newest rows; a replace after an earlier write to the same text. It reads no versions, no older loot or fights and no text sizes: the real call can still be refused.
