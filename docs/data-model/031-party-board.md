# Data model: party board, handouts, Party Manager

Part of the [data model](README.md): the section index and how to add one are there.

## 31. Sprint 3: party board core (P core)

From [party-board](../specs/party-board.md#8-data-model) (PARTY, `complete`; gate 1 #207, #208; seams S8, S10; build rulings #221). **Built by `build/party-core`** (schema lock 3rd, after R0): two tables, one `loot_entry` column + kind (drizzle push, push-safe). Three **lazy** record types ([ADR-0045](../architecture/adr/0045-lazy-record-types.md)): in no snapshot, loaded with `sync.load`. Protocol side: [protocol §44](../protocol/044-party-board.md#44-sprint-3-party-board-core-p-core).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `handout` (new; record types `handout` + `handout-body`, both lazy) | see below | — | DM full; a player only if `sharedWith.mode = all` or they are listed: header redacted (`sharedWith → {mode}`), body without `sharedWith`; else hidden | [FR-PARTY-01, -07](../specs/party-board.md#61-handouts) |
| `party_item` (new; record type `party-item`, lazy) | see below | — | DM + every player of the campaign, full (scope gate) | [FR-PARTY-17](../specs/party-board.md#63-party-inventory) |
| `loot_entry` | kind + `item` (`LOOT_ENTRY_KINDS`, `@shared/events/party-loot`); + `qty` (int 1–9 999 \| null; item rows only). On the wire `qty` only when set | null; old rows parse | as the row (`loot-entry`) | [FR-PARTY-25](../specs/party-board.md#64-gold-ledger-party-loot-evolved) |

### Handout (`handout`, record types `handout`, `handout-body`) — owner [party-board](../specs/party-board.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `env.ctx.ids`; `seq` DB-assigned (`handoutSeqNext`), unique. ≤ 200 per campaign (command) | FR-PARTY-01 |
| title | text 1–80 | Clean text | FR-PARTY-02 |
| body | text 0–10 000 | Clean text keeping `\n` / `\t`; only in `handout-body` | FR-PARTY-02 |
| imageAssetIds | **JSON leaf**, 0–10 unique asset IDs | Each via `assets.require` (no FK) | FR-PARTY-02 |
| sharedWith | **JSON leaf** `{mode: none \| all \| players, playerIds ≤ 20}` (`SharedWith`) | The only visibility input; `none` = unshared; ids are players of the campaign at share time | FR-PARTY-05, -07 |
| rev | int ≥ 1 | 1 at create; + 1 per content update (`party.updateHandout`); a share doesn't bump it | FR-PARTY-04 |
| bodyRev | int ≥ 1 | **Build detail:** the `rev` at which the body last changed = `handout-body.rev`, so a title / image update sends no body change (FR-PARTY-04) and a fresh load still equals the store | FR-PARTY-04 |
| createdAt, updatedAt, sharedAt | timestamp ×2, timestamp \| null | `sharedAt` = now iff some player newly gains access | FR-PARTY-05 |

Indexes unique `handout_seq`, `handout_campaign_seq` (`campaign_id`, `seq`). Header record = every field but `body` / `bodyRev`; body record = `{id, campaignId, body, rev (= bodyRev), sharedWith}`.

### Party item (`party_item`, record type `party-item`) — owner party-board

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `seq` DB-assigned (`partyItemSeqNext`); ≤ 60 rows per campaign (command) | FR-PARTY-17 |
| name, qty, notes | text 1–60, int 1–9 999, text 0–120 | Merge key (name trimmed, case-insensitive; notes exact): `party.addItem` merges into the matching row | FR-PARTY-18, -19 |
| createdAt, updatedAt | timestamp ×2 | `ctx.clock` | PARTY §8 |

Indexes unique `party_item_seq`, `party_item_campaign_seq` (`campaign_id`, `seq`).

- **Item rows in the gold ledger:** `party.addItem` writes `loot_entry {kind: item, world → party, text = name, qty, coins 0}` and a `loot-received` notification; pot and wallets unaffected (coins 0). Moves (`party ↔ character`) come with P4.
- **Snapshot size** (CON-44, #208; PARTY's `con44.test.ts`): heavy harness on `session-sim` + PARTY's units + the §12 board at max length (30 handouts, 10 with 3 images, 20 shared all / 5 player-1 / 5 unshared; 60 party items; every one of the 100 window loot rows an item row with `qty` 9 999): DM 672,902 → 674,002 B (**+1,100**, all `loot-entry.qty`; 374,574 B left of 1 MiB), every player **+1,100** (max 281,281 B of 512 KiB). `handout`, `handout-body`, `party-item` in no snapshot. Load acks (`lazyLoadSizes`): 30 headers DM 12,009 B (player max 8,658 B); worst body chunk (30 bodies at 10,000 chars) 255,340 B; 60 items 23,400 B.

## 37. Sprint 3: party board handouts (P2)

From [party-board](../specs/party-board.md#8-data-model) (PARTY slice 2). **Built by `build/party-handouts`**: no new table, column or record type. Protocol side: [protocol §50](../protocol/044-party-board.md#50-sprint-3-party-board-handouts-p2).

- **Notification rows:** kind `handout-shared` in `notification` (payload `{handoutId}`, state `info`, audience `all` or `player`; FR-PARTY-06). The row and its handout id stay after an unshare or delete (OQ-PARTY-15); the handout's records still leave the player.
- **Browser-only state (never sent):** seen revs `localStorage` `pp.party.v1.<campaignId>.<playerId>` = `{seen: {handoutId: rev}}` (zod `SeenMap`, ≤ 500 entries, oldest dropped; invalid → empty + warning, overwritten by the next mark; unavailable → memory only, one warning; FR-PARTY-13); tab choice `pp.party.tab.v1.<campaignId>.<dm | playerId>` = `{tab}` (FR-PARTY-11; sprint 9 values per [§122](#122-sprint-9-party-manager-pm2)); the viewer's selected handout + mode (page memory).
- **Derived (client, `@ui/features/party-board/logic`):** DM order newest `seq`, player order newest `sharedAt`; mark New (never opened) / Updated (`rev` > seen rev); share label (`@shared/party-board/format`); launcher activity.
- **Fixtures:** `handouts-1` now also writes 3 `handout-shared` rows through its shares: h1 `all`, h2 `player` player-1, h4 `all` (kept after h4's unshare); `party-second` 1 (`all`, Second Campaign).
- **CON-44:** no new snapshot bytes in the worst case: notifications stay within NOTE's 100-row window, and a `handout-shared` row (text ≤ 93 chars, payload ≈ 51 B) is smaller than the heavy harness's damage-card rows that fill it; PARTY's CON-44 test unchanged (+1,100 B, DM 673,998 B).

## 65. Sprint 5: party core (P0)

From [party-board](../specs/party-board.md#8-data-model) FR-PARTY-31–35, -40 and [assets-pipeline](../specs/assets-pipeline.md#8-data-model) FR-ASSET-24–26 (DM gate #256; seams S1, S5, S10, S14; rulings P #23, #26). **Built by `build/party-s5-core`** (schema lane 1, first): one table, one column (drizzle push, push-safe). Protocol side: [protocol §82](../protocol/044-party-board.md#82-sprint-5-party-core-p0).

| Table / column | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `handout_present` (new; record type `handout-present`, **in the snapshot**) | see below | — | DM full; a player only their own row (`playerId` = theirs), else hidden | [FR-PARTY-31](../specs/party-board.md#66-sprint-5-loot-tab-present-uploads) |
| `asset.listed` | bool; false = attachment | true (old rows listed) | server-only; an attachment has no `asset` record (DM included) | [FR-ASSET-24](../specs/assets-pipeline.md#61-sprint-5-image-attach-control-and-attachments) |

### Handout present (`handout_present`, record type `handout-present`) — owner [party-board](../specs/party-board.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | `env.ctx.ids`, new per present (a re-present gives a new row) | FR-PARTY-32 |
| campaignId | ID → Campaign | the handout's campaign | FR-PARTY-31 |
| handoutId | ID → Handout, **cascade delete** | a handout the player can see (FR-PARTY-35, kept by the commands; cascade = backstop) | FR-PARTY-35 |
| playerId | ID → Player | **unique `(campaignId, playerId)`**: one open present per player (≤ 20 per campaign) | FR-PARTY-31 |
| presentedAt | timestamp | `env.ctx.clock` | FR-PARTY-32 |

Indexes unique `handout_present_campaign_player` (`campaign_id`, `player_id`), `handout_present_handout` (`handout_id`). Record = every column.

- **Invariant (FR-PARTY-35, tested after every command):** a row exists only for a player of its campaign who can see its handout (`sharedWith`). `party.shareHandout` deletes the losers' rows of that handout, `party.deleteHandout` every row of it, in the same transaction.
- **Persisted runtime state:** rows stay until closed (player, DM or access loss); a crash keeps committed rows (the next snapshot reopens the popup).
- **Attachments:** handouts (and, from C5, compendium entries) reference attachments like any asset; `assets.require` ignores `listed`. A re-upload of an attachment's bytes with `listed: true` sets `listed` (FR-ASSET-26); `listed: false` never unlists. Unreferenced attachments stay (no delete, OQ-ASSET-05).
- **Fixtures:** `handout-attachment` (`ransom-note.svg` as an attachment + h6 "Ransom Note", unshared; its asset id from `r.id(key, "asset")`: since C5 core the loader records an attachment's `AssetIngested` id, [§68](068-images-and-assets.md#68-sprint-5-compendium-entry-images-c5-core)), `handout-present-1` (h2 → player-1); bundle `party-s5` = `party-board` + `cmp-srd-mini` + both; both units also in `session-sim-9`.
- **Snapshot size** (CON-44, #256; `con44-s5.test.ts`, `snapshot-size.test.ts` worst case): heavy harness + party-s5 units, a present for every player: `handout-present` DM **1,459 B** at 6 rows (heavy DM 674,871 B, 897,993 B left of 1.5 MiB), **259 B** in each player frame (players max 282,383 B); at the 20-row cap (20 players) DM **4,819 B** (bound 5,100). 50 attachments: every snapshot byte-identical.

## 72. Sprint 5: Add to party from the compendium (P4)

From [compendium](../specs/compendium.md#6-functional-requirements) FR-CMP-40–42 (DM gate #256). **Built by `build/cmp-add-to-party`**: DM client only; no table, column or record type. Protocol side: [protocol §92](../protocol/044-party-board.md#92-sprint-5-add-to-party-from-the-compendium-p4).

- **Writes:** the existing `party.addItem` ([§31](#31-sprint-3-party-board-core-p-core)): one `party_item` insert or merge, one `loot_entry {kind: item, world → party}`, one `loot-received` notification, one transaction. The party row keeps a name copy only (no link back to the entry, OQ-PARTY-13; Add to party copies no images, FR-CMP-49).
- **Fixtures:** bundle `party-cmp` = `party-board` + `cmp-srd-mini` (existing units; SRD "Potion of Healing" merges into `party-items-1`'s "Potion of healing" ×2 → ×4).
- **Snapshot size** (CON-44): no new record type or field, so +0 B per viewer at a given state; an add writes the same rows as the Inventory tab's Add (`party-item` lazy; the `loot-entry` row as PARTY §12 already budgets).

## 115. Sprint 8: Party status (CB3)

From [party-board](../specs/party-board.md#8-data-model) (sprint 8) and [ADR-0063](../architecture/adr/0063-party-hp-visibility.md) (#335). **Built by `build/cb-party`**. Protocol side: [protocol §145](../protocol/044-party-board.md#145-sprint-8-party-status--other-pcs-hp-temp-hp-ac-partysummary-window-cb3). **No table, column or record type.**

| Field | Change | Rule | Source |
|---|---|---|---|
| Other-player character redaction (`RedactedCharacter`, [§372 row](009-scenes.md#11-scenes-entity)) | + `hpCurrent`, `hpMax`, `tempHp`, `ac` | copies of `entity.hp_current`, `statBlock.hpMax`, `entity.temp_hp`, `statBlock.ac` in the visibility fn; never the death counters | FR-PARTY-52 |

- **Derived (client, not stored):** row order, band tone and bar fraction, the turn marker, which companions list (present pets, owned combatants of the started encounter).
- **Fixtures:** `cb-party-six` (3 PCs, worst-width figures; `wf-frame-e2e` only).
- **CON-44** (heavy harness, measured): players +343 B, DM 0 B.

## 122. Sprint 9: Party Manager (PM2)

From [party-board](../specs/party-board.md#8-data-model) (sprint 9, DM #338, #339). **Built by `build/party-manager`**. Protocol side: [protocol §153](../protocol/044-party-board.md#153-sprint-9-party-manager--party-status-tab-companions-under-owners-tab-registry-pm2). **No table, column, record type or wire field.**

| Browser state | Change | Rule | Source |
|---|---|---|---|
| Tab choice `pp.party.tab.v1.<campaignId>.<dm \| playerId>` = `{tab}` | values: `status` new (the landing tab), `companions` retired; any registered id (`party-tabs.ts`) | junk → nothing stored + warning; shown tab falls back to `status` for nothing stored, `companions`, unknown or not visible now (the stored value kept) | FR-PARTY-60, -67 |
| Layout `pp.layout.v1` entry `party.summary` | absorbed by `party.board` once (state, z; its x / y if it was remembered), then dropped at the write | FR-SHELL-155, FR-PARTY-64 |

- **Derived (client, not stored):** the Party status tab's companion rows under each owner PC (`partySummary`): pets per FR-ENT-37 plus owned combatants of the started encounter; the DM's hidden mark; "Other companions". Tab registry entries are client code, never sent or stored.
- **Fixtures:** none new (bundles `pm-memory`, `pm-memory-e2e` are PM1's aliases of `session-sim-12`).

## 156. Entry present (build/item-present, DM #458)

### Entry present (`entry_present`, record type `entry-present`, **in the snapshot**) — owner [compendium](../specs/compendium.md#62-entry-present-an-awarded-item-pops-up-dm-458-2026-11-06)

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | `env.ctx.ids`, new per present | FR-CMP-79 |
| campaignId | ID → Campaign | the presenting DM's campaign | FR-CMP-78 |
| entryId | ID → Compendium entry, **cascade delete** | an entry the player may read (FR-CMP-14; kept by the commands, FR-CMP-82; cascade = backstop) | FR-CMP-82 |
| playerId | ID → Player | **unique `(campaignId, playerId)`**: one open entry present per player | FR-CMP-78 |
| presentedAt | timestamp | `env.ctx.clock` | FR-CMP-79 |

Indexes unique `entry_present_campaign_player` (`campaign_id`, `player_id`), `entry_present_entry` (`entry_id`). Record = every column. Visibility: DM every row; a player only their own, else hidden. New table only (additive); no existing column changes. Fixtures: `entry-present-1` (Moonlit Lantern for every player); bundle `item-present`.
