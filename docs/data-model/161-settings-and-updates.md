# Data model: campaign reference folder, product updates

Part of the [data model](README.md): the section index and how to add one are there.

## 161. Campaign reference folder (build/campaign-reference)

From [campaign-management](../specs/campaign-management.md) FR-CAMP-52–56. One nullable column (drizzle push, no index); `upgrade:check` has nothing to move. No new record type.

| Table / field | Change | Rule | Visibility | Source |
|---|---|---|---|---|
| `campaign.reference_dir` | + text, nullable | an absolute path on the server's machine (Windows, UNC or POSIX), trimmed, one pair of surrounding quotes dropped, ≤ 1024 chars; null = none; written only by `campaign.setReferenceDir` | **DM only, REST only**: never on the `campaign` record (players get that in full), never in an event payload | FR-CAMP-52, -53 |

- **Wire**: none. The DM's `GET /api/campaigns` rows carry `referenceDir` and `referenceFound`, only when set.
- **Derived** (never stored): `referenceFound` = the path is a folder the server can stat, checked on every list read, async with a 1.5 s cap (FR-CAMP-54).
- **Snapshot size** (CON-44): 0 B (on no record).

## 168. Product updates (build/product-updates)

From [product-updates](../specs/product-updates.md#8-data-model) (#490). One **new table**, server-wide (no campaign); nothing renamed or dropped, so `upgrade:check` has nothing to move (a DB without it starts, and its first start counts each update from 06:00 the morning after its own date). Wire shapes and rules: [protocol §220](../protocol/208-settings-and-updates.md#220-product-updates-buildproduct-updates).

| Table | Column | Type | Rule | Source |
|---|---|---|---|---|
| `product_update_run` | `update_id` | text, primary key | The file's name in `updates/` without `.json`. No file any more → the row stays and is ignored | FR-UPD-06 |
| `product_update_run` | `first_run_at` | ISO | When this server first ran it; never changed | FR-UPD-06, -07 |
| `db_meta` | key `product-updates` | ISO | Set by the first start with this feature: from then on a new id counts from the start that finds it | FR-UPD-07 |

- **Visibility-relevant:** none; not a record. Players get only what a `product-updates` notification holds.
- **Derived (never stored):** the last session, the ranges, the ticks. **Not stored:** titles and texts (the files are the source), which updates were already shown (OQ-UPD-06).
- **State digest:** `product_update_run` is left out, as `db_meta`: the first start writes it at the wall clock.
- **Snapshot size** (CON-44): 0 B; a Show is one `notification` row of at most ≈ 6 KB.
