# Data model: player colours

Part of the [data model](README.md): the section index and how to add one are there.

## 71. Sprint 5: player colours core (K0)

From [campaign-management](../specs/campaign-management.md#8-data-model) FR-CAMP-23–26, -28, -29 and [notifications](../specs/notifications.md#8-data-model) FR-NOTE-38 ([ADR-0055](../architecture/adr/0055-player-colour.md): stored once, derived everywhere; DM gate #256; seams S1, S14, S15). **Built by `fix/colours-core`** (schema lane 2, after R0): drizzle push, push-safe (nullable or defaulted columns, one boot, no table rebuild). Protocol side: [protocol §91](../protocol/091-player-colours.md#91-sprint-5-player-colours-core-k0).

| Table / column | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `player.color` | palette key (`PLAYER_COLOR_KEYS`, `@shared/campaign-management/colors.ts`) | **null** (a NOT NULL add without a default can't be pushed onto a populated table); filled by the boot backfill before the server listens | every connection of the campaign (`player` record, non-null on the wire) | [FR-CAMP-23](../specs/campaign-management.md#6-functional-requirements) |
| `campaign.dm_color` | palette key, not null | `amber` (old rows and new campaigns) | every connection of the campaign (`campaign` record) | FR-CAMP-24 |
| `notification.by_role`, `notification.by_player_id` | `dm` \| `player` \| null, ID \| null: who **caused** the row | null (old rows: no stripe, no backfill) | the row's (FR-NOTE-06 unchanged) | [FR-NOTE-38](../specs/notifications.md#6-functional-requirements) |

- **Palette** (code data; only the key is stored): `amber`, `jade`, `sky`, `rose`, `yellow`, `blue`, `vermillion`, `bronze` (default order); hex values in [CAMP §7](../specs/campaign-management.md#7-uiux-notes) and visual-direction `player.<key>`.
- **Writes:** `player.color` at `player.add` (the default, same transaction) and by `camp.setColor`; `campaign.dm_color` only by `camp.setColor {playerId: null}`; the backfill (system: no event, no log row). `by_role` / `by_player_id` only by `notify`, from `env.actor` (DM → `dm` / null; player → `player` / id; system → null / null); immutable after (update, resolve, dismiss, reopen never touch them).
- **Rules:** a **pick** must be free among the DM colour and the other players' colours of the campaign (checked in the command's transaction, FR-CAMP-26); defaults may repeat once all 8 are taken, so there is **no unique index**. `by_player_id` has **no FK**: drizzle push adds one to an existing table only through a second-boot table rebuild; the value is server-written (a player of the row's campaign). A system-actor close (`resolveNotification`, dismiss) leaves `closed_by_role` / `closed_by_player_id` null.
- **Derived (client only, never stored elsewhere):** a person's hex = `colorOf(store, {role, playerId})` (`src/client/common/features/campaign-management/colors.ts`): the key's `--player-<key>` token (fallback: the palette hex); unknown player or key → role accent; system → none. Default = `defaultColor(taken)`: first free key in palette order; all 8 taken → least used, ties in palette order.
- **Boot backfill** (start hook `campaign-management.color-backfill`, one transaction): per campaign, null colours in `createdAt`, then `rowid` order, each seeing the defaults before it; rerun = no-op.
- **Fixtures:** `pc-colours` (as DM, `player-2` picks blue; `player-1` keeps jade, the DM amber; no ids or tokens); bundle **`player-colours`** = `map-tools` + `pc-colours`; the unit also in `session-sim-9`.
- **Snapshot size** (CON-44, `snapshot-size.test.ts` worst case: `vermillion` on every player + the DM, every notification stamped by a player with the longest id): colours **+149 B** in every frame (DM and each of 6 players); stamp **+8,400 B** DM (120 rows), **+7,210–7,280 B** per player. Heavy DM 650,809 B with K's rows; 707,804 B with R's worst case on top (865,060 B left of 1.5 MiB); players max 268,034 B.

## 84. Sprint 5: player colours on the map (K3)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-68–73, [scene-tools](../specs/scene-tools.md#8-data-model) FR-SCN-47 and [notifications](../specs/notifications.md#8-data-model) FR-NOTE-40 ([ADR-0055](../architecture/adr/0055-player-colour.md)). **Built by `build/map-colours`**: no table, column, record type or payload change. Protocol side: [protocol §106](../protocol/091-player-colours.md#106-sprint-5-player-colours-on-the-map-k3).

| State | Where | Rule | Source |
|---|---|---|---|
| Ping / trail sender | client memory (`pointers.ts`: `Ping.from`, `Trail.from`, `{role, playerId}`) | from the frame's server-stamped `from` (own: the own person); dropped with the mark (2 s / 1 s fade) | FR-MAP-69 |
| Ephemeral template sender | client memory (`templates.ts` `EphemeralTemplate.from`) | from the `scn.template` frame's `from`; dropped with the template | FR-SCN-47 |

- **Derived (not stored):** every mark's hex = `colorOf(store, person)` at draw time (person: the sender, the token's `ownerPlayerId` → else the DM, the template's `placedByPlayerId` → else the DM, the notification's `actionPlayerId`); the name on chips and template labels = the `player` record's name or "DM".
- **Fixtures:** none new (`player-colours`, `pc-colours` from K0).
- **Snapshot size** (CON-44): 0 B added.

## 85. Sprint 5: player colours in the Game log, roll popup and notifications (K4)

From [dice-roll-log](../specs/dice-roll-log.md#8-data-model) FR-DICE-60, -61 and [notifications](../specs/notifications.md#8-data-model) FR-NOTE-39–41. **Built by `build/log-note-colours`**: no table, column, record type or payload change. Protocol side: [protocol §107](../protocol/091-player-colours.md#107-sprint-5-player-colours-in-the-game-log-roll-popup-and-notifications-k4).

| Derived (not stored) | From | Rule | Source |
|---|---|---|---|
| A log line's name colour | `game_log_entry.kind`, `roller_role`, `roller_player_id` + `player.color` / `campaign.dm_color` | `roll` kind only; other kinds, unknown player / key → default text colour | [FR-DICE-60](../specs/dice-roll-log.md#6-functional-requirements), -61 |
| A notification's stripe | `notification.by_role`, `by_player_id` + the colours | `by_role` null (pre-sprint-5, system) or unknown player → none | [FR-NOTE-39](../specs/notifications.md#6-functional-requirements), -41 |
| "Resolved by" name colour | `notification.closed_by_role`, `closed_by_player_id` | "Closed" (null closer) → no name | [FR-NOTE-40](../specs/notifications.md#6-functional-requirements) |

- **Fixtures:** units `log-colours` (3 `roll` entries) and `note-colours` (3 notifications, test mode); bundle `log-note-colours`; `session-sim-9` + `log-colours`.
- **Snapshot size** (CON-44): 0 B on the heavy harness (no field); bundle `log-note-colours` measured DM 15,121 B, P1 7,458 B, P2 6,681 B.

## 87. Sprint 6: free player colour core (PF0)

From [campaign-management](../specs/campaign-management.md#8-data-model) FR-CAMP-30–34, -36, -37 ([ADR-0057](../architecture/adr/0057-free-player-colour.md) amends [ADR-0055](../architecture/adr/0055-player-colour.md) bullet 1; DM gate #288, OQ-CAMP-29 B + danger (a), OQ-CAMP-30 A). **Built by `fix/colour-free-core`**: **no DDL** (both columns were already `text`); `schema.ts` only drops the `enum: PLAYER_COLOR_KEYS` typing on `player.color` and `campaign.dm_color` (rulings-b 7). Protocol side: [protocol §110](../protocol/091-player-colours.md#110-sprint-6-free-player-colour-core-pf0).

| Column | Value | Default / backfill | Visibility | Source |
|---|---|---|---|---|
| `player.color` | lowercase `#rrggbb` (a palette key only in pre-sprint-6 rows, migrated at boot) | written at `player.add` (the default, below); null / invalid → the default at boot | unchanged (every connection of the campaign) | [FR-CAMP-30](../specs/campaign-management.md#6-functional-requirements), -34 |
| `campaign.dm_color` | lowercase `#rrggbb` | DB default stays `'amber'` but is **never relied on**: `campaign.create` writes `#e69f00`; a still-invalid value → `#e69f00` at boot | unchanged | FR-CAMP-24, -34 |

- **Rules** (pure, `@shared/campaign-management/colors.ts`; server and picker share them): `colorProblem(hex)` = `too-dark` (WCAG < 1.6 : 1 on `#171717`; under 4.5 : 1 names are drawn in the `readableColor` shade, #431) / `too-grey` (CIELAB C\* < 25) / `too-red` (ΔE2000 < 15 from `#ef4444` in normal vision, or < 5 from `#ef4444` or `#ff6467` in the worst of normal / deuteranopia / protanopia) / null. `colorDistance(a, b)` = min ΔE2000 over normal, deuteranopia, protanopia (Machado 2009, severity 1.0). A **pick** must be ≥ 9 from the DM colour and every other player's (`colorClash`). Thresholds in the spec only.
- **Default** (`defaultColor(taken)`, deterministic): the first palette colour (`PLAYER_COLORS`, order unchanged) at distance ≥ 9 from every colour of the campaign; none → the palette colour whose smallest distance is largest, ties in palette order. Only defaults may break the rule (no unique index, as before).
- **Boot migration** (start hook `campaign-management.color-backfill`, `migratePlayerColors`, one transaction, before the server listens; no event, no log row): **pass 1** palette key → its hex, uppercase hex → lowercase, on both columns; **pass 2** invalid `dm_color` → `#e69f00`, then per campaign the null / invalid `player.color` rows get defaults against the pass-1 colours in `createdAt`, `rowid` order, each seeing the ones before it. Rerun = no-op (`state:digest` equal).
- **Derived (never stored):** a colour's validity and distances; its palette name (`colorName`: a palette hex → "Rose", else the hex); the client's CSS colour = `colorOf` (a hex as is; an old key → its palette hex via `--player-<key>`; else the role accent; system → null).
- **Event log:** old `PlayerColorSet` rows keep their key (history); the payload schema reads a key or a lowercase hex.
- **Fixtures:** `pc-colours` now picks Blue's hex `#5b8ff0`; new `pc-colour-free` (as DM, `player-2` → lavender `#b388ff`; requires `pc-colours`; also loads on top of `session-sim-9`); bundles **`prefs-s6`** = `player-colours` + `pc-colour-free` + `loot-1`, **`prefs-s6-e2e`** = `prefs-s6`. `session-sim-10` gains `pc-colour-free` once IM-1 creates it (seams S12).
- **Snapshot size** (CON-44, `colours-size.test.ts` on the realistic heavy harness): every colour field a hex → **+128 B** DM over no colour fields (≤ 160 B per viewer); **−21 B** vs all-`vermillion` (the sprint-5 worst case, kept in `snapshot-size.test.ts` as the larger bound), **+14 B** vs all-`amber` (−3 / +2 B per field, 7 fields). Heavy DM 681,934 B (890,930 B left of 1.5 MiB); players max 286,731 B of 512 KiB.

## 92. Sprint 6: colour picker and Dice section (PF2)

From [campaign-management](../specs/campaign-management.md#8-data-model) FR-CAMP-35 and [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-57, -58. **Built by `build/colour-picker-2`**: client only. Protocol side: [protocol §119](../protocol/091-player-colours.md#119-sprint-6-colour-picker-and-dice-section-pf2).

| Item | Where | Rule | Source |
|---|---|---|---|
| Picker draft (HSV marker + exact hex, hex-field text, hovered swatch, the refused target while a drag is held) | picker component state only | never stored or sent; Apply sends `camp.setColor` with the draft hex; a reject or a matching store value resets it | FR-CAMP-35 |
| "No allowed colour at this hue" cache | picker memory, per (hue, the others' colours) | search memo only | FR-CAMP-35 |
| Preference sections `camp.color` (10), `dicex.dice` (30) | both clients' `pref-sections.ts` (append) | no new storage: `player.color` / `campaign.dmColor` (server), `pp.dicex.v2.*` (browser) and the `dice-look` record, as before | FR-SHELL-72, -76 |

- **Derived (not stored):** a colour's verdict (FR-CAMP-31 / -32), the palette row's blocks, the shading mask.
- **Fixtures:** none new (the walkthrough and e2e use `prefs-s6` / `prefs-s6-e2e`; `session-sim-10` already holds `pc-colour-free`).
- **CON-44:** 0 B.
