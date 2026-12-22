# Data model: reminders and strongholds

Part of the [data model](README.md): the section index and how to add one are there.

## 119. Sprint 9: reminders + strongholds core (RS0)

From [reminders](../specs/reminders.md#8-data-model) §8, [strongholds](../specs/strongholds.md#8-data-model) §8 and [party-loot](../specs/party-loot.md#8-data-model) §8 sprint 9 (#338, #339; [ADR-0065](../architecture/adr/0065-reminder-stronghold-records.md), [ADR-0066](../architecture/adr/0066-stores-holder.md)). **Built by `fix/rs-core`** (schema / core lane first and alone, seams S10). Protocol side: [protocol §149](../protocol/149-reminders-and-strongholds.md#149-sprint-9-reminders--strongholds-core--records-intents-stores-holder-rs0).

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `reminder` *(new table, record type `reminder`, lazy)* | `id` PK, `campaign_id` FK, `seq` (unique, CON-20), `character_id` null (= party; no FK), `text`, `source`, `rolls` (JSON leaf 0–4 × `{id, label, expression, category}`), `stronghold_id` / `facility_id` null (no FK), `dm_only`, `owner_player_id` null (copy), `link_hidden` (copy), `created_by_player_id` null (= the DM), `created_at`, `updated_at`; indexes `(campaign_id, seq)`, `(campaign_id, character_id)`, `(stronghold_id)` | text 1–500 (keeps `\n`), source 0–60, rolls canonical FR-DICE-01; ≤ 200 per campaign, ≤ 30 per target (commands); `owner_player_id` = the PC's owner at write, rewritten by entities' owner-change hook; `link_hidden` = linked stronghold or facility DM-only, rewritten by HOLD commands; `created_at` strictly increasing per campaign (≥ previous + 1 ms); deleted with its facility / stronghold | FR-REM-01–07, -11 |
| `stronghold` *(new table, record type `stronghold`, lazy)* | `id` PK, `campaign_id` FK, `seq` (unique), `name`, `dm_only`, `defenders`, `defenders_dm_only`, `notes`, `notes_dm_only`, `facilities` (JSON leaf ≤ 24 × `{id, name, state, cost, buildDays, upkeep, incomeDice, effect, order, replacesId, dmOnly}`), `staff` (JSON leaf ≤ 40 × `{id, name, role, wage, notes, facilityId, dmOnly}`), `created_at`, `updated_at`; index `(campaign_id, seq)`, unique `(campaign_id, lower(name))` | ≤ 8 per campaign; new = DM-only (FR-HOLD-06); array order = the DM's order; element ids from `ctx.ids`; `created_at` strictly increasing per campaign | FR-HOLD-01–08 |
| `loot_entry` | `from_kind` / `to_kind` + `stores`; + `from_stronghold_id`, `to_stronghold_id` (null, no FK: a deleted stronghold's rows stay); + `stores_hidden`, `item_hidden` NOT NULL default false; indexes `(campaign_id, from_stronghold_id)`, `(campaign_id, to_stronghold_id)` | `stores_hidden` = some Stores end's stronghold is DM-only (written at insert, rewritten on every row by a show / hide); `item_hidden` = adds / removes a DM-only Stores item (`world ↔ stores`, or between Stores); new rows' `created_at` strictly increasing per campaign | FR-LOOT-30, -32, -36 |
| `party_item` | + `stronghold_id` (null = party inventory), `stores_hidden`, `dm_only` NOT NULL default false; index `(campaign_id, stronghold_id)` | ≤ 60 rows per holder; merge key (name ci, notes, DM-only) within the holder; `dm_only` on Stores rows only | FR-LOOT-36, -37 |

- **Relations:** campaign 1–n reminder / stronghold; stronghold 1–n reminders (by id); stronghold 1–1 Stores (ledger rows by `*_stronghold_id`, items by `stronghold_id`). **Derived:** `stronghold-index` (from `stronghold`), `stores-coin` (Σ over `loot_entry` per existing stronghold with ≥ 1 entry; `hidden` = its `dm_only`).
- **Persisted runtime state:** the two tables and seven columns. No migration (push-time defaults).
- **Fixtures:** units `rem-party`, `rem-mira-charm`, `rem-thorn-own`, `rem-thorn-secret`, `hold-greystone`, `hold-greystone-reminders`, `hold-greystone-stores`, `hold-tower-secret`, `hold-tower-move`; bundles `reminders-strongholds`, `rs-e2e`, `session-sim-13` (= `session-sim-12` + the RS units but `hold-tower-move`).
- **CON-44:** see [protocol §149](../protocol/149-reminders-and-strongholds.md#149-sprint-9-reminders--strongholds-core--records-intents-stores-holder-rs0).

## 123. Sprint 9: Reminders tab and sheet tab (RS1)

From [reminders](../specs/reminders.md#8-data-model) §8 (derived), [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-100–104 (DM #338, #339). **Built by `build/rem-ui`**. Protocol side: [protocol §155](../protocol/149-reminders-and-strongholds.md#155-sprint-9-reminders-tab-and-sheet-tab-rs1). **No table, column, record type or wire field.**

- **Derived (client, not stored):** groups (Party, then characters by name per viewer), row order (`createdAt`, then id), roll-as actor per surface, the per-character effects line (from `effect` rows already in the snapshot), the sheet tab's count (this character's loaded rows).
- **Browser state:** Party Manager tab memory may hold `reminders` (§121's key, unchanged).
- **Fixtures:** none new; bundle `rem-ui-e2e` (alias of `reminders-strongholds` for the state-changing e2e).
- **CON-44:** 0 B (no snapshot change; `reminder` stays lazy).

## 124. Sprint 9: Strongholds tab and Stronghold window (RS2)

From [strongholds](../specs/strongholds.md#8-data-model) (sprint 9, DM #339). **Built by `build/hold-ui`**. Protocol side: [protocol §156](../protocol/149-reminders-and-strongholds.md#156-sprint-9-strongholds-tab-and-stronghold-window-rs2). **No table, column, record type or wire field.**

| Browser state | Value | Rule | Source |
|---|---|---|---|
| Stronghold window selection `pp.hold.v1.<campaignId>.<dm \| playerId>` | `{strongholdId: id \| null, tab: facilities \| staff \| reminders \| notes}` | junk → default (nothing selected, Facilities) + warning; storage failing → memory only for the page; a selected id that is gone or hidden shows "This stronghold isn't available" | FR-HOLD-23, -24 |
| Party Manager tab choice `pp.party.tab.v1.…` | `strongholds` (new id) | not visible now → Party status, the stored value kept ([§122](031-party-board.md#122-sprint-9-party-manager-pm2)) | FR-PARTY-71, -72 |

- **Derived (client, not stored):** state summary, figures line, "Replaced by", staff per facility, totals ("incl. DM only" for the DM), order suggestions, reminder groups, confirm texts.
- **Fixtures:** none new; bundle `hold-ui-e2e` (alias of `reminders-strongholds`, for `e2e/hold-ui.e2e.ts`).
- **CON-44:** 0 B.

## 125. Sprint 9: Stronghold Stores tab (RS3)

From [strongholds](../specs/strongholds.md#8-data-model) and [party-loot](../specs/party-loot.md#8-data-model) (sprint 9, DM #339). **Built by `build/hold-stores`**. Protocol side: [protocol §157](../protocol/149-reminders-and-strongholds.md#157-sprint-9-stronghold-stores-tab-move-form-stores-options-inventory-filter-rs3). **No table, column, record type or wire field.**

| Browser state | Value | Rule | Source |
|---|---|---|---|
| Stronghold window selection `pp.hold.v1.<campaignId>.<dm \| playerId>` | `tab` gains `stores` (`facilities \| staff \| stores \| reminders \| notes`) | as [§124](#124-sprint-9-strongholds-tab-and-stronghold-window-rs2) | FR-HOLD-24, -28 |

- **Derived (client, not stored):** Move form Stores options per viewer (from `stronghold-index`), Stores names in the loot log ("Stores (removed)" without an index row), a Stores' item rows (`party-item` with its `strongholdId`), the party inventory's rows (no `strongholdId`, FR-PARTY-77).
- **Fixtures:** none new; bundle `hold-stores-e2e` (alias of `reminders-strongholds`, for `e2e/hold-stores.e2e.ts`).
- **CON-44:** 0 B.
