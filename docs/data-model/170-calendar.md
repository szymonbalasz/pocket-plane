# Data model: in-game calendar

Part of the [data model](README.md): the section index and how to add one are there.

## 170. In-game calendar (build/calendar)

From [calendar](../specs/calendar.md#8-data-model) (#493). Two **new tables**; nothing renamed or dropped, so `upgrade:check` has nothing to move (an old campaign has no calendar and the feature is off). Wire shapes and rules: [protocol §222](../protocol/222-calendar.md#222-in-game-calendar-buildcalendar).

**`calendar`**: one row per campaign, made by the first save.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id` | PK → `campaign.id` | The campaign's ID | CAL §8 |
| `rev` | int | +1 per saved change of the calendar itself; never for a date or an event | FR-CAL-14 |
| `months` | **JSON leaf** | `[{id, name, days}]`, 1–24 in order, 1–100 days, names ≤ 30 and never alike; IDs from `ctx.ids`, kept through renames | FR-CAL-14 |
| `weekdays` | **JSON leaf** | 1–10 names ≤ 20 | FR-CAL-14 |
| `suffix` | text ≤ 12 | May be empty | FR-CAL-14 |
| `week_offset` | int | The weekday (index) of day 0, from `weekdayOf` | FR-CAL-14 |
| `today` | int | Day number | FR-CAL-07 |

**`calendar_event`**: index `calendar_event_campaign_day`.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id` | PK | `ctx.ids` | |
| `campaign_id` | FK → `campaign` | ≤ 300 rows each | FR-CAL-11 |
| `day` | int | Day number; a yearly event's first one | FR-CAL-11 |
| `title`, `text` | text | 1–60, ≤ 500 characters | FR-CAL-11 |
| `yearly`, `dm_only` | bool | | FR-CAL-11, -12 |

- **Visibility-relevant:** `dm_only`: the row never reaches a player, and no player's record has the field.
- **Derived (never stored):** a date's text and weekday, an event's next day, Coming up, what a move reaches.
- **Rewritten together:** a change of the months writes `calendar` and every event whose number changes in one transaction (`remap`, FR-CAL-16).
- **Not stored:** creation times and counters (FR-CAL-12), the month shown, the open form.
- **Snapshot size** (CON-44): 0 B (both lazy).
