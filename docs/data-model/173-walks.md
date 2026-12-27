# Data model: walks

Part of the [data model](README.md): the section index and how to add one are there.

## 173. Walks (build/token-walk)

From [walks](../specs/walks.md). One **new table**; nothing renamed or dropped. Wire shapes and rules: [protocol §228](../protocol/228-walks.md).

**`walk`**: index `walk_campaign`. A row lives as long as its walk.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id`, `campaign_id` | | `ctx.ids` | |
| `scene_id` | text | An overview's or a battle scene's; no FK, since it may be either. Deleted scene → the walk is deleted | FR-WALK-12 |
| `kind` | `overview` \| `map` | | |
| `member_ids` | JSON list | Overview items or tokens, the lead first | FR-WALK-04 |
| `at`, `path` | JSON | Written with every leg, in the move's transaction | FR-WALK-05 |
| `speed`, `side` | real | `side` = the lead's, for the pace | FR-WALK-03 |
| `state` | `walking` \| `paused` | All `paused` at server start | FR-WALK-13 |

- **Visibility-relevant:** all of it; the whole record is the DM's.
