# Data model: macros, roll requests, alert sounds, pause

Part of the [data model](README.md): the section index and how to add one are there.

## 106. Sprint 8: table-tools core (TT0)

From [dice-extras](../specs/dice-extras.md#8-data-model) §8 sprint 8, [assets-pipeline](../specs/assets-pipeline.md#64-sprint-8-audio-assets-track-tt) FR-ASSET-54 and [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-46, -48 (#334, #335; [ADR-0061](../architecture/adr/0061-roll-requests.md)). **Built by `fix/tt-core`** (schema lane first, seams S7). Protocol side: [protocol §135](../protocol/135-table-tools.md#135-sprint-8-table-tools-core--macros-roll-requests-audio-assets-pause-and-sound-fields-tt0).

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `roll_macro` *(new table, record type `roll-macro`)* | `id` PK, `campaign_id` FK, `player_id` FK null (= DM only), `creature_id` (no FK; null = "Me" / "DM"), `name`, `expression`, `category`, `sort_order` (TS `order`), `created_by` FK player null (= the DM), `updated_at`; index `roll_macro_list (campaign_id, player_id, creature_id, sort_order)` | name 1–40, expression canonical FR-DICE-01; ≤ 24 per (`player_id`, `creature_id`), ≤ 200 per campaign (commands); a gone creature's rows stay (shown under "General"); `updated_at` server-only | FR-DICEX-64 |
| `roll_request` *(new table, record type `roll-request`)* | `id` PK, `campaign_id` FK, `seq` (unique, CON-20), `roll` (JSON leaf `{kind, key, expression}`), `label`, `dc` null, `dc_shown`, `mode`, `results` (`public` \| `hidden`), `state` (`open` \| `closed`), `targets` (JSON leaf, 1–12), `created_at`, `closed_at` null; index `roll_request_campaign_state (campaign_id, state, seq)` | target `{characterId, playerId, name (copied at send), notificationId, state (open \| rolled \| declined \| missed), entryId, total, natural, success, at}`; ≤ 5 open per campaign; no timer; never undone | FR-DICEX-73 |
| `asset.kind`, `asset.duration_ms` | + `kind` text NOT NULL default `image` (`image` \| `audio`), + `duration_ms` int null (push-safe) | old rows are images; a sound: image sizes 0, `listed` true, tags `[]`, mime `audio/mpeg` \| `audio/ogg` \| `audio/wav`, ≤ 512 KB, ≤ 5,000 ms (TT3's probe) | FR-ASSET-54 |
| `campaign.pause`, `campaign.alert_sounds` | + JSON leaves: `pause` null (= running), `alert_sounds` NOT NULL default `{}` | on the wire only when set; picks are audio asset IDs or `none`; an absent key = the default sound | FR-CAMP-46, -48 |
| `game_log_entry` (kind `roll`) | no column; payload items may carry `answer: true` | a request answer, never rerollable | FR-DICE-80 |

- **Relations:** a target → its `notification` (kind `roll-request`) and answer `game_log_entry` by id; a macro → player / creature by id. **Derived:** macro lists, "All PCs", `success` (= total ≥ dc).
- **Persisted runtime state:** the two tables and four columns.
- **Fixtures:** bundle `session-sim-12` (empty sprint-8 section); TT units `dicex-macros` (TT1), `audio-chime`, `camp-alert-sounds` (TT3) join it later.
- **CON-44:** see [protocol §135](../protocol/135-table-tools.md#135-sprint-8-table-tools-core--macros-roll-requests-audio-assets-pause-and-sound-fields-tt0) (DM +203,534 B at the caps; players ≤ +39,461 B).

## 108. Sprint 8: alert sounds (TT3)

From [assets-pipeline](../specs/assets-pipeline.md#64-sprint-8-audio-assets-track-tt) FR-ASSET-52–60 and [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-48 (#334, #335). **Built by `build/tt-sounds`**; no schema change (TT0's columns). Protocol side: [protocol §137](../protocol/135-table-tools.md#137-sprint-8-alert-sounds--audio-upload--probe-sound-picks-shell-playback-tt3).

| Field / store | Rule | Source |
|---|---|---|
| `asset` row, `kind = audio` | written by `assets.ingest` with a probed sound: `mime` sniffed, `bytes` ≤ 512 KB, `duration_ms` 1–5,000 (the probe's length, cross-checked against bytes ÷ bitrate / the pages, the larger counts beyond 20 %), `width` / `height` / `display_*` 0, `listed` true, `tags` `[]`; dedupe by (`campaign_id`, `hash`) as images; ≤ 50 per campaign, no delete | FR-ASSET-52–55, -58, -60 |
| Asset dir `<hash>/original` | a sound's only file (no derivatives); same temp-dir write, fsync, rename and start-up sweep as images (the sweep checks the files of each row's kind) | FR-ASSET-54 |
| `campaign.alert_sounds` | written only by `camp.setAlertSound`: `default` removes the key; values are audio asset IDs of the campaign or `none` | FR-CAMP-48 |
| Client decode cache | per page, per asset ID (`AudioBuffer`), filled at idle from the picks; never persisted | FR-SHELL-131 |

- **Derived:** what a key plays (pick, else turn / request ping, pause / resume silent).
- **Fixtures:** `audio-chime` (asset "Chime", 17,684 B, 400 ms), `camp-alert-sounds` (`request`, `pause` → Chime); both in `session-sim-12`.

## 114. Sprint 8: saved macros and roll requests (TT1+TT2)

From [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-64–82 (#334, #335; [ADR-0061](../architecture/adr/0061-roll-requests.md)). **Built by `build/tt-dice`**; no schema change (TT0's tables, [§106](#106-sprint-8-table-tools-core-tt0)). Protocol side: [protocol §144](../protocol/135-table-tools.md#144-sprint-8-saved-macros-and-dm-roll-requests--intents-prompt-views-requests-window-tt1tt2).

| Table / field | Written by | Rule | Source |
|---|---|---|---|
| `roll_macro` | `dicex.saveMacro` / `deleteMacro` / `moveMacro`; entities' owner-change hook | `sort_order` 0…n-1 per (`player_id`, `creature_id`); `created_by` = the making player (null = the DM); an owner change moves the PC's rows from the old owner's list to the new owner's (the old owner's `created_by` follows) | FR-DICEX-64–66 |
| `roll_request` | `dicex.request` / `answerRequest` / `declineRequest` / `closeRequest` / `rollForMissing`; the owner-change hook | `state` `closed` + `closed_at` when no target is `open` (or Close / Roll for missing); a target leaves `open` once (`rolled` with `entryId`, `total` incl. MOD parts, `natural`, `success`; `declined`; `missed`) with `at` | FR-DICEX-73–82 |
| `notification` (kind `roll-request`) | `dicex.request` (create); answer / decline (resolved by the closer); Close / Roll for missing / owner change (resolved by rule, no closer) | resolution `{outcome: rolled \| declined \| missed, total?}`; never dismissed by End | FR-NOTE-58, -62 |
| `game_log_entry` / `roll` (answers) | `dicex.answerRequest`, `dicex.rollForMissing` | kind `roll`, actor = the PC, label = the request's, items `answer: true`; `public` / `audience_player_id` from the request (hidden = the target's player; roll for missing: the current owner, else DM only) | FR-DICE-79, -80 |

- **Derived:** macro groups per viewer, a macro's roll block (not live, gone creature, not the viewer's), the prompt's expression (`characterRolls`), "All PCs" (owned, not hidden), card rows (Waiting / total ✓ ✗ / Declined / No roll).
- **Persisted runtime state:** the rows above. Client memory only: the tray's Macros popover and editor drafts, the composer form.
- **Fixtures:** `dicex-macros` (player-1: Sneak Attack 3d6 damage on Mira, Luck 1d100; DM: Bless 1d4, Inspiration 1d8 on Thorn → player-2's, Ambush 2d6 on the Elite Goblin Warrior, DM only), `dicex-request-open` (Perception to Mira + Thorn, DC 15 hidden, results hidden).

## 118. Sprint 8: pause screen (TT4)

From [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-46, -47 and [play-shell](../specs/play-shell.md#6-functional-requirements) FR-SHELL-125–129, -136 (#334, #335). **Built by `build/tt-pause`**; no schema change (TT0's `campaign.pause`). Protocol side: [protocol §148](../protocol/135-table-tools.md#148-sprint-8-pause-screen--camppause--campresume-the-card-the-dm-control-tt4).

| Field / store | Rule | Source |
|---|---|---|
| `campaign.pause` | written only by `camp.pause` (new: `startedAt` = now; update: kept; fields left out kept) and `camp.resume` (→ null), with the event in the same transaction | FR-CAMP-47 |
| DM draft `pp.pause.v1.<campaignId>` | `localStorage`: `{message, imageAssetId \| null, backInMin \| null}`; junk → empty; never sent | FR-SHELL-129 |
| Pause gate, deferred opens, suppression | client memory per page (players); rebuilt from the snapshot | FR-SHELL-127 |

- **Derived:** countdown from `backAt` on the client clock; paused = a player whose campaign row has `pause`.
- **Fixtures:** `camp-paused`; bundles `table-tools-paused`, `table-tools-paused-e2e`.
- **CON-44:** 0 B beyond TT0's measured +488 B (paused).
