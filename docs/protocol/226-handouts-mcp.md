# Protocol: handout tools (MCP)

Part of the [protocol](README.md): the section index and how to add one are there.

## 226. Handout tools (build/mcp-handouts)

From [agent-api](../specs/agent-api.md) FR-AGENT-50 – -54 and [ADR-0072](../architecture/adr/0072-agent-mcp-server.md) D4, over the handout intents of [party-board §9](../specs/party-board.md#9-api--events). **No new route, intent, event or record.** Code: `src/mcp/tools/handouts.ts`.

| Tool | Input | Reaches | Answer (each + `campaign`) |
|---|---|---|---|
| `handouts_list` (read) | `{q?, cursor?}` | `sync.load` `handout` | `{handouts: [{id, title, imageAssetIds, sharedWith, rev, createdAt, updatedAt, sharedAt}], nextCursor}`, newest first, 50 a page |
| `handout_get` (read) | `{handoutId}` | `sync.load` `handout`, `handout-body` | `{handout}` with `body` |
| `handout_create` | `{title, body?, imageAssetIds?}` | `party.createHandout`, `sync.load` | `{handout}` with `body`, unshared |
| `handout_edit` | `{handoutId, title?, body?, imageAssetIds?}`, at least one field | `sync.load`, `party.updateHandout` | `{handout}` with `body` |
| `handout_share` | `{handoutId, sharedWith: {mode: none \| all \| players, playerIds}}` | `party.shareHandout`, `sync.load` | `{handout}` without `body` |

- **Edit** reads the handout first and sends the fields not given as stored: the intent replaces all three. The same values write nothing.
- **Share** replaces the whole choice, notifies only players who newly get it (FR-PARTY-06) and never sends `present`.
- **`plan_check`:** `PlanWorld.handouts()` (`sync.load`, cached) and `players` (the snapshot). It doesn't check images: an unknown one fails the real call with `not_found` "Asset not found".
