# Data model: sessions

Part of the [data model](README.md): the section index and how to add one are there.

## 171. Sessions (build/sessions)

From [sessions](../specs/sessions.md#8-data-model) ([ADR-0084](../architecture/adr/0084-stored-sessions.md)). Two **new tables** and three **new nullable columns**; nothing renamed or dropped. Wire shapes and rules: [protocol §223](../protocol/223-sessions.md#223-sessions-buildsessions).

**`session`**: unique `session_campaign_name (campaign_id, name_fold)`, `session_campaign_date (campaign_id, date)`.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id`, `campaign_id`, `created_at`, `updated_at` | | `ctx.ids`, `ctx.clock` | |
| `name`, `name_fold` | text | A note title's rules; `name_fold` = `titleFold(name)` | FR-SESS-02 |
| `date` | text `YYYY-MM-DD` | Server-local, 2000–2099 | FR-SESS-01 |
| `recap_note_id` | text \| null | A live or binned Session note | FR-SESS-15 |
| `dm_note`, `dm_note_version` | text ≤ 32 KiB, int | +1 per saved change | FR-SESS-18 |

**`session_day`**: primary key `(campaign_id, day)`.

| Column | Type | Rule | Source |
|---|---|---|---|
| `day` | text `YYYY-MM-DD` | Never a session's own date | FR-SESS-11 |
| `session_id` | text \| null | The session it is linked to; null = set aside, detection leaves it alone | FR-SESS-12 |
| `known` | bool, default false | The own date of a session players could see, linked by a merge (kept by later ones): it counts for loot and is in players' records without a public line | FR-SESS-05 |

| Table | New column | Rule | Source |
|---|---|---|---|
| `loot_entry`, `encounter` | `session_id` text \| null | Moved there by hand; null = by date. No FK (an added column can't carry one) | FR-SESS-13 |
| `campaign` | `sessions_made_at` text \| null | When its sessions were made from recap notes and play days; null = not yet. Never on the `campaign` record | FR-SESS-19 |

- **Visibility-relevant:** `dm_note` (its own DM-only record type); a session that is **upcoming** (derived) never reaches a player.
- **Derived (never stored):** play days, stretches, which session loot belongs to, upcoming.
- **Server memory:** stats' boundary cache keeps each stretch's first public line by a player and up to two player IDs; the sessions feature keeps the records clients were last sent. Both are rebuilt freely.
- **Snapshot size** (CON-44): 0 B (both lazy).
- **Measured** (sessions §12; 200 log lines per session, 2026-12-23): a `session` ≈ 255 B, so a load is 10 KB at 40 sessions and 52 KB at 200. All records built: 0.2 ms / 1.2 ms. The detection check on a line: 0.04 ms. A rename: 0.6 ms / 2.7 ms.
