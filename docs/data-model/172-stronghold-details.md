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
| `days_done` | int \| null | Rooms; days of building work done, null = 0 while building; emptied when the room isn't building. Added in slice 2, nullable | FR-HREP-10, -13 |
| `head_count` | int 1–999 \| null | Staff; how many people the row stands for, null = 1. Added in slice 2, nullable | FR-HREP-44 |
| `fights` | bool \| null | Staff; they can fight, null = no. Added in slice 2b, nullable | FR-HREP-49 |
| `defences` | JSON `[{id, name, count, stats, notes, better: {facilityId, stats} \| null, dmOnly, betterHidden}]` ≤ 8 \| null | `hold`; `betterHidden` is a copy like `bonus_hidden`; `better` is emptied when its room is removed, and moves with an upgrade. Added in slice 2b, nullable | FR-HREP-48, -50 |
| `about` | text ≤ 2,000 | Staff | FR-HREP-02 |
| `creature_id` | text \| null | Staff; a custom creature, DM only, emptied when it is deleted | FR-HREP-02 |
| `hidden`, `bonus_hidden` | bool | Copies, rewritten with every HOLD command: the stronghold or the row is DM only; the bonus's room is | FR-HREP-35, -37 |
