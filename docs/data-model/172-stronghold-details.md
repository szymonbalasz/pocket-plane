# Data model: stronghold details

Part of the [data model](README.md): the section index and how to add one are there.

## 172. Stronghold details (build/stronghold-details)

From [stronghold-reports](../specs/stronghold-reports.md#8-data-model), slice 1. One **new table**; nothing renamed or dropped, the `stronghold` table and record as they were. Wire shapes and rules: [protocol §227](../protocol/227-stronghold-details.md).

**`stronghold_detail`**: one row per room or staff member with details, and one per stronghold with defences; the defaults delete the row. Indexes on `stronghold_id`, `image_asset_id`, `creature_id`.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id` | text, key | The room's or staff member's ID, or for `hold` the stronghold's (a JSON leaf of `stronghold`, so no FK) | FR-HREP-01, -02 |
| `campaign_id`, `stronghold_id` | text, FK | | |
| `kind` | `facility` \| `staff` \| `hold` | Which of the columns below count; the others hold defaults | |
| `description`, `rules`, `requirements`, `staffing` | text ≤ 600, 2,000, 400, 300 | Rooms | FR-HREP-01 |
| `image_asset_id` | text \| null | Rooms; an asset of the campaign, counted as in use | FR-HREP-01 |
| `income_times`, `income_days` | int 1–999, default 1 and 30 | Rooms | FR-HREP-04 |
| `bonus` | JSON `{percent 1–200, facilityId \| null}` \| null | Rooms; emptied when its room is removed | FR-HREP-05 |
| `days_done` | int \| null | Rooms; days of building work done. Unused since [#503](../decisions-log.md): kept, shown nowhere. Added in slice 2, nullable | FR-HREP-10, -13 |
| `head_count` | int 1–999 \| null | Staff; how many people the row stands for, null = 1. Added in slice 2, nullable | FR-HREP-44 |
| `fights` | bool \| null | Staff; they can fight, null = no. Added in slice 2b, nullable | FR-HREP-49 |
| `defences` | JSON `[{id, name, count, stats, notes, better: {facilityId, stats} \| null, dmOnly, betterHidden}]` ≤ 8 \| null | `hold`; `betterHidden` is a copy like `bonus_hidden`; `better` is emptied when its room is removed, and moves with an upgrade. Added in slice 2b, nullable | FR-HREP-48, -50 |
| `about` | text ≤ 2,000 | Staff | FR-HREP-02 |
| `creature_id` | text \| null | Staff; a custom creature, DM only, emptied when it is deleted | FR-HREP-02 |
| `hidden`, `bonus_hidden` | bool | Copies, rewritten with every HOLD command: the stronghold or the row is DM only; the bonus's room is | FR-HREP-35, -37 |

**`stronghold_plan`** (slice 3): a stronghold's report settings, DM only; no row = none.

| Column | Type | Rule | Source |
|---|---|---|---|
| `id` | text, key, FK `stronghold` | | FR-HREP-21 |
| `campaign_id` | text, FK | | |
| `steward_id`, `roller_id` | text \| null | A staff member (JSON leaf, no FK), a character; one that is gone counts as nobody | FR-HREP-21 |
| `share_percent` | int 0–50 | | FR-HREP-21 |
| `costs` | JSON `[{label, gp \| null, dice \| null, everyDays}]` ≤ 10 | Exactly one of `gp`, `dice` | FR-HREP-21 |

**`stronghold_report`** (slice 3): at most 120 a stronghold; unique (`stronghold_id`, `number`).

| Column | Type | Rule | Source |
|---|---|---|---|
| `id` | text, key | | |
| `campaign_id`, `stronghold_id` | text, FK | | |
| `number` | int | Highest + 1, so a discarded draft's is used again | FR-HREP-23 |
| `state` | `draft` \| `rolling` \| `approved` | One that isn't approved per stronghold | FR-HREP-23 |
| `days`, `when_text` | int 1–999, text ≤ 60 | | FR-HREP-23 |
| `roller_id` | text \| null | The character asked | FR-HREP-26 |
| `share_percent`, `steward_id`, `steward` | int, text \| null, text | `steward` = the name then; "" = nobody named | FR-HREP-29 |
| `lines` | JSON ≤ 120 | [Protocol §227](../protocol/227-stronghold-details.md#reports-slice-3-buildstronghold-report) | FR-HREP-24 |
| `text` | text ≤ 4,000 | | FR-HREP-30 |
| `income`, `costs`, `share` | int \| null | Written at approval | FR-HREP-32 |
| `hidden` | bool | Copy: the stronghold is DM only | FR-HREP-35 |

Both go with their stronghold.
