# Protocol: session tools (MCP)

Part of the [protocol](README.md): the section index and how to add one are there.

## 225. Session tools (build/sessions-mcp)

From [sessions §6.8](../specs/sessions.md#68-mcp) FR-SESS-24 – -26 and [ADR-0072](../architecture/adr/0072-agent-mcp-server.md) D4, over the intents of [§223](223-sessions.md#223-sessions-buildsessions) and [§197](196-linked-notes.md#197-linked-notes-co-writing-buildnotes-collab). **No new route, intent, event or record.** Code: `src/mcp/tools/sessions.ts`.

| Tool | Input | Reaches | Answer (each + `campaign`) |
|---|---|---|---|
| `sessions_list` (read) | `{q?, cursor?}` | `sync.load` `session`, `note` | `{sessions: [{id, name, date, linkedDays, upcoming, recapNoteId}], nextCursor}`, newest first, 50 a page; the first page + `notesWithoutSession: [{id, title, updatedAt}]` |
| `session_get` (read) | `{id}` | `sync.load`; `notes.open`, `notes.close` | `{session, recap: {version, text}, dmNote: {version, text}}` |
| `session_save` | `SaveSessionIntent` `{id?, name?, date?}` | `sessions.save` | `{session}` |
| `session_write` | `{id, part: recap \| dmNote, mode: append \| replace, text, version?}` | `recap`: `notes.writeRecap` when there is none, `notes.open`, `push`, `close`. `dmNote`: `sync.load`, `sessions.saveDmNote` | `{id, part, noteId?, version}` |

- **Recap:** a binned one reads as none: `recapNoteId` null, version 0, empty text. Reading it opens the note for a moment, as any editor does, so people in it may see the DM's name flash up.
- **Append:** the text becomes a paragraph of its own at the end. A stale version → read again, up to 3 times, then `conflict` "Others keep changing this text, nothing was written: try again".
- **Replace:** without `version` → `invalid`. Another version than the text's, before or at the push → `conflict` "The text changed since that version: read it again with session_get". Version 0 = there was none yet. The same text → no push.
- `\r\n` becomes `\n`. Over 32 KiB → `invalid`. An intent frame over 64 KiB isn't sent (`invalid`): the hub would close the connection, which reads as a stopped server.
- **`plan_check`:** `PlanWorld.sessions()` (`sync.load`, cached). Checks IDs, dates and names, following the plan's earlier saves; a recap of an upcoming session; a replace after an earlier write to the same text. It doesn't read versions: the real call can still answer `conflict`.
