# Protocol: party board, handouts, Party Manager

Part of the [protocol](README.md): the section index and how to add one are there.

## 44. Sprint 3: party board core (P core)

From [party-board](../specs/party-board.md) (PARTY, `complete`; gate 1 #207, #208; seams S8, S10; build rulings #221). **Built by `build/party-core`**: three lazy record types, the handout intents and `party.addItem` (server only; no UI and no `handout-shared` notification yet: P2), events, and LOOT's item rows. Data side: [data model §31](../data-model/031-party-board.md#31-sprint-3-party-board-core-p-core).

| Piece | Contract |
|---|---|
| Record types (`src/server/features/party-board/records.ts`) | Campaign scope, **lazy** ([§38](005-records-intents-events.md#38-sprint-3-lazy-record-types)): `handout` `"all"`, `handout-body` `"ids"` (`byIds` provider), `party-item` `"all"`. Never in a snapshot (DM included); `sync.load` only |
| Visibility (`@shared/party-board/visibility`) | `handout` / `handout-body`: DM `full`; a player `redacted` iff `sharedWith.mode = all` or their id is listed (header: `sharedWith → {mode}`, no ids; body: no `sharedWith`), else `hidden`. A share change is therefore an upsert to gainers, a delete to losers, nothing to others (FR-SYNC-19; a body whose wire stays the same is dropped). `party-item`: `full` (scope gate) |
| `party.createHandout {title, body, imageAssetIds}` (DM) | Strict zod (FR-PARTY-02: title clean 1–80, body clean 0–10 000, 0–10 unique asset ids, each `assets.require` → `not_found`). 201st in the campaign → `conflict` "Handout limit reached (200)". Row unshared, `rev` 1. Result `{handoutId}`. Event `HandoutCreated {handoutId}`; changes `handout`, `handout-body` (before null) |
| `party.updateHandout {handoutId, title, body, imageAssetIds}` (DM) | Full replacement; unknown / other campaign → `not_found`; same values → `ack`, no event. `rev` + 1. `HandoutUpdated {handoutId, rev}`; changes `handout`, plus `handout-body` only when `body` changed (`handout-body.rev` = the body's own rev) |
| `party.shareHandout {handoutId, sharedWith}` (DM; share and unshare) | `sharedWith` strict (`players`: 1–20 unique ids, each a player of the campaign, else `not_found`; `none` / `all`: `[]`, else `invalid`). Same share (player order ignored) → `ack`, no event. `sharedAt` = now iff someone gains access. `HandoutShared {handoutId, before, after}`; changes `handout`, `handout-body`. FR-PARTY-06 notifications: P2 |
| `party.deleteHandout {handoutId}` (DM) | Deletes the row; `HandoutDeleted {handoutId}`; changes `handout`, `handout-body` → null (deletes to who saw it). `not_found` as update |
| `party.addItem {name, qty, notes}` (DM) | Strict (name clean 1–60, qty int 1–9 999, notes clean 0–120). Merge into the row with the same key (name trimmed + ci, notes exact; sum > 9 999 → `conflict`) or insert (61st → `conflict` "Party inventory is full (60)"). Writes `loot-entry {kind: item, world → party, text: name, qty, coins 0}`, then `loot-received` "Party loot: ‹name› ×‹qty›" (all) *(S7: "Party inventory: ‹name› ×‹qty›", FR-PARTY-49, §125)*, same tx. `PartyItemAdded {itemId, entryId, name, qty, notes}`; changes `party-item`, `loot-entry`. Result `{itemId}` |
| Other events (`src/shared/events/party-board.ts`, `party-loot.ts`) | Defined, emitted by later slices: `PartyItemEdited {itemId, before, after}`, `PartyItemRemoved {itemId, entryId, name, qty}`, `ItemMoved {entryId, from, to, name, qty}` (P4); `CoinSplit {entryIds, characterIds, shares}` (P3). All logged, none undoable |
| `loot-entry` (LOOT) | `kind` + `item`; `qty?` (1–9 999) on item rows only, absent otherwise. `LOOT_ENTRY_KINDS` / `LootEntryKind` in `@shared/events/party-loot` |
| Fixtures | Units `handout-images` (2 SVGs), `handouts-1` (h1–h5, shares per PARTY §13), `party-items-1` (3 adds; P4 appends the Torch ×2 move to Thorn), `party-second`; bundle `party-board`. Patches only: no sheet field changes |

## 50. Sprint 3: party board handouts (P2)

From [party-board](../specs/party-board.md) (PARTY slice 2; #207, #221, #223). **Built by `build/party-handouts`**: the `handout-shared` notification kind + both client views, and windows `party.board` (Handouts tab) + `party.handout` in both clients. No new intent, record type or event; the handout intents are [§44](#44-sprint-3-party-board-core-p-core)'s. Data side: [data model §37](../data-model/031-party-board.md#37-sprint-3-party-board-handouts-p2).

**Notification kind** (registries per [§23](023-combat-notifications-windows.md#23-combat-notification-kinds) / [§26](026-combat-registries.md#26-combat-registries-and-seams); server line `handoutSharedKind`, `src/server/features/party-board/kind.ts`)

| Kind | Owner | Audience | Action | Payload | Resolution | `genericResolve` | End rule | Source |
|---|---|---|---|---|---|---|---|---|
| `handout-shared` | PARTY | `all` for a `none` → `all` share; else `player`, one row per gainer (players who see it after and not before; `all` = every player of the campaign at commit). No gainer → none; unshare, update, delete → none | none (state `info`) | `{handoutId}`; text "New handout: ‹title›", cut to 280 (share-time title, kept after an unshare or delete, OQ-PARTY-15) | none | no | none | [FR-PARTY-06](../specs/party-board.md#61-handouts) |

- Created by `party.shareHandout` in its transaction, after `HandoutShared` (§22 event order); a failing `notify` rolls the share back. Recipients are never told who else got it (a `player` row reaches its player only, FR-NOTE-06).
- View (both clients, `@ui/features/party-board/note-view`): scroll icon, the text, "Open" (`party-note-open` + `data-record-id` = handout id) → selects the handout and opens `party.handout`; a body load without the id there shows "No longer shared" (FR-PARTY-09). Toasts per FR-NOTE-13/14 (the DM toasts `all` rows, as loot).

**Windows** (registries per [§18](018-scenes-client.md#18-scenes-client-registries) / [§24](023-combat-notifications-windows.md#24-combat-windows); one line each in `src/client/{dm,player}/windows.ts`)

| Kind | Owner | Clients | Default open | Default geometry | Launcher | Gate | Source |
|---|---|---|---|---|---|---|---|
| `party.board` | PARTY | both | no | top-left `dx` 56 (left edge), 440×560, min 340×360, `minOpenH` 400 (no full-size slot at 1280×720 → that height on top at the edge covering least). Tabs Handouts / Inventory *(S5: / Loot, FR-PARTY-29)* (choice per browser) ~~, "Coin: open Party loot" → `loot.log`~~ *(S5: removed)*. `activity` = newest `seq` / `sharedAt` / `updatedAt` of the store's `handout` rows | "Party" (scroll icon, order 58) | — | [FR-PARTY-11](../specs/party-board.md#62-party-window-and-viewer) |
| `party.handout` | PARTY | both | no | top-right, 640×560, min 360×320, `minOpenH` 400 (opens on top rather than shrinking). Shows the client-selected handout (`@ui/features/party-board/selection`, never sent); DM: also the editor (Edit / New) | none | — | [FR-PARTY-14](../specs/party-board.md#62-party-window-and-viewer) |

- **Loads** ([§38](005-records-intents-events.md#38-sprint-3-lazy-record-types)): the Handouts tab and the viewer `useLazyRecords("handout")` (whole type); the viewer `useLazyRecords("handout-body", [id])`; the Inventory tab `useLazyRecords("party-item")` (read-only list until P4). Loaded rows only (never store presence); every snapshot reloads open windows (FR-SYNC-37). Loading → Skeleton (`party-handout-loading`), reject → "Couldn't load — Retry" (`party-handout-retry`), loaded without the header or body → "No longer shared" (`party-handout-gone`).
- **DM intents from the UI:** `party.createHandout` (editor Save on New; result id → the viewer shows it), `party.updateHandout` (editor Save), `party.shareHandout` (Share… dialog, "Share with everyone" `{mode: all}`, Unshare `{mode: none}`), `party.deleteHandout` (row menu, inline confirm). One in flight per form; reject → inline; lost (disconnect) → Toast "Connection lost — check the handout(s) before saving / sharing / deleting again".
- Test IDs per PARTY §7, plus `party-handout-create` (New handout), `party-editor-counter`, `party-editor-changed`, `party-editor-image-left` / `-remove` / `-right`, `party-share-dialog`, `party-item-loading`, `party-note-open`. `party-handout-new` carries `data-value` `new` / `updated`.

## 82. Sprint 5: party core (P0)

From [party-board](../specs/party-board.md#66-sprint-5-loot-tab-present-uploads) FR-PARTY-31–35, -40 and [assets-pipeline](../specs/assets-pipeline.md#61-sprint-5-image-attach-control-and-attachments) FR-ASSET-24–26 (DM gate #256; seams S1, S5, S11, S14; rulings P #23, #26). **Built by `build/party-s5-core`**: server only (popup and DM controls: P2; attach control: P1). Data side: [data model §65](../data-model/031-party-board.md#65-sprint-5-party-core-p0).

| Piece | Contract |
|---|---|
| Record type `handout-present` (`src/server/features/party-board/records.ts`) | `{id, campaignId, handoutId, playerId, presentedAt}`; campaign scope, **not lazy** (in every snapshot). Visibility `presentVisibility` (`@shared/party-board/visibility`): DM `full`; a player `full` iff `playerId` is theirs, else `hidden` (≤ 1 row per player frame). The provider reads only the viewer's row for a player |
| `party.presentHandout {handoutId, to}` (DM) | Strict; `to = {mode: all} \| {mode: players, playerIds}` (1–20 unique). Handout of the campaign, else `not_found`. Targets: `all` = every player who can see it; `players` = each a player of the campaign (`not_found`) who can see it, else `conflict` "‹name› can't see this handout — share it first". No target → `conflict` "Share it first". Per target: their current row (any handout) deleted, a new row inserted. Result `{presentIds}` (target order). No notification |
| `party.closePresent {presentId} \| {handoutId}` (DM, player) | Strict, exactly one key. `presentId`: a player their own row only (another player's → `not_found`), the DM any row of the campaign. `handoutId`: DM only (player → `forbidden`), every row of it. Nothing left → `ack`, no event |
| `party.shareHandout {…, present?}` (DM) | `present: true` → after the share, same tx, `presentHandout` for the **gainers only** (FR-PARTY-06's G; review #23). G empty / unchanged share → no present, no event. `mode: none` + `present` → `invalid`. Event order: `HandoutShared`, `NotificationCreated` (FR-PARTY-06), `HandoutPresented`. The losers' rows of the handout ride on `HandoutShared` as `handout-present` deletes (FR-PARTY-35) |
| `party.deleteHandout` | Every row of the handout deleted, as `handout-present` deletes on `HandoutDeleted` |
| `HandoutPresented {handoutId, playerIds}` | Logged. Changes: per target the old row's delete, the new row's upsert. A target receives only their own rows; other players at most an empty-change frame |
| `HandoutPresentClosed {handoutId, playerIds, by: dm \| player}` | Logged. Changes: `handout-present` → null per row (DM; each closed player their own delete) |
| `POST /api/assets` `listed` field | Optional multipart `listed` = `"true"` \| `"false"` (absent = listed), else 400 `invalid` (path `listed`). Parsed in the assets feature route (`routes.ts`); no `app.ts` change (S11). DM only as before (player token → 401) |
| `assets.ingest` `listed?` | false = attachment: row `listed = false`; `AssetIngested {…, listed: false}` logged with **no** record change. Same bytes later with `listed: true` → `existing` + `AssetListed {assetId}` (logged; `asset` upsert, DM only). `listed: false` never unlists. Record type `asset` serves listed rows only (snapshot) |
| `AssetListed {assetId}` (`src/shared/events/assets-pipeline.ts`) | Logged, not undoable; change `asset` upsert (before null) |
| Fixtures | `ingestStep(file, {listed: false})` (ruling #26; a string option is still the name); the attachment's id via `r.id(key, "asset")` (the loader records `AssetIngested` ids since C5 core, [§86](085-images-and-assets.md#86-sprint-5-compendium-entry-images-c5-core); P0's `fixtureAttachmentId` removed). Units `handout-attachment`, `handout-present-1`; bundle `party-s5`; both units in `session-sim-9` |
| CON-44 | `handout-present` DM 1,459 B at 6 rows, 259 B per player, 4,819 B at 20 rows (bound 5,100); attachments 0 B. Ceilings DM 1.5 MiB, players 512 KiB hold |

## 87. Sprint 5: handout present client (P2)

From [party-board](../specs/party-board.md#66-sprint-5-loot-tab-present-uploads) FR-PARTY-36–38 (DM gate #256; seams S4; ruling P #23). **Built by `build/party-present`**: client only; uses §82's record type and intents unchanged (no new intent, record, event or snapshot byte). Data side: none.

| Piece | Contract |
|---|---|
| Player popup (`player/features/party-board/present-popup.tsx`) | Mounted by one line in the player play page (`PlayerPlayPage.tsx`, inside the sync and shell providers; seams S4). Shows while the store holds the viewer's own `handout-present` row (live upsert or snapshot) and this page hasn't closed it: a modal Dialog built on the Radix primitives in the feature file (its own layer; the shared `DialogContent` has a fixed z-50 overlay under the toasts; orchestrator ruling) at z `PRESENT_POPUP_Z` = 1 000 000 000 (over windows, chrome, dialogs and every toast incl. sonner's 999 999 999; under the dice layer `DICE_LAYER_Z`). Content = `handout` (whole type) + `handout-body` by id via `useLazyRecords` (FR-PARTY-10): skeleton, reject → Retry, a load without the id → closes silently and sends the close. Title; images one at a time (`display`, ≤ 90 vw × 75 vh; > 1 → Prev / Next + "‹n› / ‹N›"); body through `DiceText`. Opening marks it seen (FR-PARTY-13) and calls `hideToast` for every `handout-shared` notification of the same handout (FR-NOTE-26). A new row (another id) swaps the content; the row's delete closes it |
| Player close | Close (focused on open), Esc, click outside, **Open in Party** (opens `party.handout` on it first) → hidden at once for this snapshot generation (`lazy.generation`) and `party.closePresent {presentId}` sent; a failed or lost send leaves the row → it shows again after the next snapshot (FR-PARTY-37) |
| DM Share… (FR-PARTY-38 a) | Checkbox "Also open it on the screens of players who newly get it" (unticked on open; hidden for Not shared; disabled while the draft has no gainer) + "Opens on: ‹names›" / "Nobody new" (`shareGainers` against the stored share). Ticked with ≥ 1 gainer → `party.shareHandout {…, present: true}`; otherwise `present` is omitted |
| DM Open on screens… (b) | Row menu and viewer, shared handouts only. Dialog: Everyone it's shared with (default) → `to {mode: all}`; Chosen players → a checkbox per player who can see it (name, online dot) → `to {mode: players, playerIds}` (candidate order). Open disabled while Chosen has none ticked, nobody can see it, not `live` or in flight. Reject → inline; lost → Toast "Connection lost — check the handout before trying again" |
| DM On screen (c, d) | From the DM's `handout-present` rows: Badge "On screen: ‹n›" on the row and in the viewer while n > 0 (Tooltip: names in `presentedAt` order); viewer **Close on all screens** → `party.closePresent {handoutId}` |
| Test IDs | DM `party-share-present`, `party-share-present-names`, `party-present-open` (+ `data-record-id`), `party-present-dialog`, `party-present-mode` (+ `data-value` `all \| players`), `party-present-player` (+ `data-record-id`), `party-present-submit`, `party-present-error`, `party-present-count` (+ `data-value` n), `party-present-close-all`; player `party-present-popup` (+ `data-record-id` handout id, `data-present-id`), `party-present-title`, `party-present-image` (+ `data-record-id` asset id), `party-present-prev`, `party-present-next`, `party-present-page`, `party-present-body`, `party-present-loading`, `party-present-retry`, `party-present-close`, `party-present-open-board` |

## 92. Sprint 5: Add to party from the compendium (P4)

From [compendium](../specs/compendium.md#6-functional-requirements) FR-CMP-40–42 (OQ-CMP-34, DM gate #256; seams S5; ruling P #19). **Built by `build/cmp-add-to-party`**: DM client only. No new route, intent, event, record type or registry: the action sends party-board's `party.addItem` ([§44](#44-sprint-3-party-board-core-p-core)). Data side: [data model §72](../data-model/031-party-board.md#72-sprint-5-add-to-party-from-the-compendium-p4).

| Piece | Contract |
|---|---|
| DM entry actions (`@dm/features/compendium/AddToParty.tsx`, `add-to-party.ts`) | **Add to party** on `item` entries (imported and homebrew) only; the player client mounts no entry actions. Popover: qty Input (default 1; whole number 1–9 999, party-board's `addPayload` rules) + **Add** → `party.addItem {name: clip(entry name, 60), qty, notes: ""}` (Add to sheet's `clip`). Add disabled while qty invalid, not `live` or in flight. `ack` → closes (the `loot-received` toast confirms); `reject` → inline, qty kept; lost intent (`disconnected` / `offline`) → Toast "Connection lost — check the party inventory before adding again". Unshared homebrew → hint "Players will see ‹name› in the party inventory" |
| Wire | `party.addItem` unchanged: merge into the row with the same key, else insert; the log row and the `loot-received` text use the **party row's** name after a merge (e.g. "Potion of healing ×2" for SRD "Potion of Healing") |
| Test IDs | `cmp-add-to-party`, `cmp-add-to-party-panel`, `cmp-add-to-party-qty`, `cmp-add-to-party-submit`, `cmp-add-to-party-error`, `cmp-add-to-party-hint` |
| Fixtures | Bundle `party-cmp` = `party-board` + `cmp-srd-mini` (existing units); nothing new in `session-sim-9` (sim-7 holds both units) |
| Tests | `add-to-party.test.tsx` (FR-CMP-40 only on item views, name clip; FR-CMP-41 states, hint; FR-CMP-42 not in the player client), `party-cmp.fixtures.test.ts` (FR-CMP-40 merge ×2 → ×4 over real sockets, player → `forbidden`, leak scan live + reconnected) |
| CON-44 | No record, no snapshot bytes |

## 145. Sprint 8: Party status — other PCs' HP, temp HP, AC; `party.summary` window (CB3)

From [party-board](../specs/party-board.md#610-sprint-8-party-summary-track-cb) FR-PARTY-51–58, [play-shell](../specs/play-shell.md#6-functional-requirements) FR-SHELL-140–143 (DM #334, #335; [ADR-0063](../architecture/adr/0063-party-hp-visibility.md)). **Built by `build/cb-party`.** No intent, event, record type or signal. Data side: [data model §115](../data-model/031-party-board.md#115-sprint-8-party-status-cb3).

**Wire change**

| Item | Who | Change | Source |
|---|---|---|---|
| `entity` (character) redaction | other players | the one whitelist + `hpCurrent`, `hpMax` (`statBlock.hpMax`), `tempHp`, `ac` (stored `statBlock.ac`); a PC hidden from players still sends them (OQ-PARTY-31 A). Own PC, DM: full, unchanged. Pets, monsters, companion combatants: unchanged (ADR-0024, ADR-0056) | FR-PARTY-52 |
| Events | other players | `AttackApplied`, `HpApplied`, `CharacterHpAdjusted`, `CombatEntryUndone`, `TempHpSet`, `DeathSaveRolled`, sheet / entity edits now carry the new keys on the `entity` upsert they already got; a temp HP set sends them one upsert (it changed nothing they held before); the hub's identical-change drop still sends nothing when none changed | FR-PARTY-55 |

| Kind | Owner | Clients | Default open | Default geometry | Launcher | Gate | Source |
|---|---|---|---|---|---|---|---|
| `party.summary` *(new; `@ui/features/party-board/window` `partySummaryWindow`, one line per client registry)* | PARTY | both | no (parkable, never protected, no keep-out) | top-left `dx` 56, 280×260 `growToContent`, `usefulSize` 280×236, min 240×120; size-table row, goldens, harness sets D3 / P1 / P3 | "Party status" (lucide `HeartPulse`, order 58.5: right after Party, before Stats); no `activity` | — | FR-SHELL-140–143 |

| Piece | Contract | Source |
|---|---|---|
| Rows (`summary-logic.ts` `partySummary`, pure) | PCs the viewer holds (drafts out where the viewer holds the `creature-sheet`), own first then by name (DM by name); companions after the PC rows, grouped under the owner PC (`party-summary-group`): present pets (DM: `petPresent`; owner: always) and owned monster combatants of the started encounter (not hidden / `ownerHidden`, not released or hostile); owner and DM numbers + AC (pet row / `card`), others the band | FR-PARTY-51, -53 |
| Row (`Summary.tsx`) | `party-summary-row` + `data-record-id` (`data-own`, `data-turn`, `data-can-open`): portrait, owner dot, `party-summary-name`, `party-summary-hp` (`data-value` "cur/max" or band) + band-tone bar, `party-summary-temp` ("+n" when > 0), `party-summary-ac` (shield + number), `party-summary-death`, ≤ 4 `party-summary-effect` + "+N" (secret never), `party-summary-turn`, DM `party-summary-hidden` (eye-off); `party-summary-companion` + `data-record-id`; `party-summary-empty` | FR-PARTY-51, -58 |
| Click / keyboard | own row (player) or any row (DM) → `openSheetFor(id, "character")` + `char.sheet`; others a Tooltip only ("Thorn · HP 10 / 10 + 5 temp · AC 15 · Poisoned"); the PC list is one tab stop (`data-chip-row` roving, ↑/↓ too), Enter opens | FR-PARTY-54 |
| States | not live → `data-live="false"`, figures muted; reconnect from the snapshot; no PCs → "No player characters yet" | FR-PARTY-56 |

- **Fixtures:** unit `cb-party-six` (Pip / player-1, Rowan and "Vex Thistledown-Ashgrove of Brindlemarsh" / player-2: HP 999 / 999, temp 999, AC 30; no tokens), included in `wf-frame-e2e` (with `cb-party`). E2E `e2e/cb-party.e2e.ts` on `cb-party-e2e`; `party.summary`'s case in `e2e/useful-size.e2e.ts`.
- **CON-44** (heavy harness, worst-width figures, `snapshot-size.test.ts` `FR-PARTY-57`): players +343 B (7 other PCs × 49 B; worst player 289,969 B of 512 KiB); DM 0 B.

## 153. Sprint 9: Party Manager — Party status tab, companions under owners, tab registry (PM2)

From [party-board](../specs/party-board.md#611-sprint-9-party-manager-track-pm) FR-PARTY-59–67, [play-shell](../specs/play-shell.md#6-functional-requirements) FR-SHELL-155 (use), -156, -157, -160, -161 (DM #338, #339; seams S1, S3). **Built by `build/party-manager`**: browser only. No intent, event, record type, signal or wire field (CON-44: 0 B). Data side: [data model §122](../data-model/031-party-board.md#122-sprint-9-party-manager-pm2).

| Kind | Owner | Clients | Default open | Default geometry | Launcher | Gate | Source |
|---|---|---|---|---|---|---|---|
| `party.board` *(renamed "Party Manager"; kind, test IDs, `openPartyTab`, tab-memory key unchanged)* | PARTY | both | no | top-left `dx` 56, **550 × 560** (band-capped; *sprint 10 H2: **600 × 560**, [§160](151-window-frame.md#160-sprint-10-window-frame-and-party-manager-hardening-h2)*), `usefulSize` 440 × 400, min 340 × 360, `minOpenH` 400; `absorbs: ["party.summary"]`, `onAbsorb` → tab `status` | "Party Manager" (lucide `Scroll`, order 58) | — | FR-SHELL-155, -156 |
| ~~`party.summary`~~ | — | — | — | removed: def, both registry lines, size-table / golden / harness rows, launcher button; a stored entry is absorbed by `party.board` (FR-SHELL-155) | — | — | FR-SHELL-157, FR-PARTY-64 |

| Piece | Contract | Source |
|---|---|---|
| Tab registry (`party-tabs.ts`, ★ append-only) | `PARTY_TAB_ENTRIES`: `{id, label, order, visible?(viewer), render(parts)}`; `viewer` = `{role, playerId, store}`, re-read on store changes; rendered in `order`, visible ones only; `parts` = each board window's `PartyTabParts` (`handouts`, DM `companions`; a track adds its own keys). PM2: `status` "Party status" 10, `handouts` 20, `inventory` 30, `loot` 40; RS: `reminders` 50, `strongholds` 60 | FR-PARTY-67 |
| Tab memory (`seen.ts`) | `pp.party.tab.v1.<campaignId>.<dm \| playerId>` = `{tab}` (any id ≤ 64 chars, stored as is); shown = `shownTab(stored, visible)`: nothing stored, `companions` (retired), unknown or not visible now → `status`; the stored value is kept, so a tab that turns visible comes back. `openPartyTab(tab)` stores and opens `by: "feature"`; `openPartyTab("status")` is SP's palette entry (seams S3) | FR-PARTY-60 |
| Party status tab (`StatusTab.tsx` from `Summary.tsx`; rows `summary-logic.ts` `partySummary`) | PC rows as §145 (unchanged rules); each PC in a `party-companion-group` (+ `data-record-id` = PC id) followed by its companions in the companion row form (`Companions.tsx` `CompanionLine`): pets per FR-ENT-37 (DM and owner every pet; another player's only while that player holds a visible combatant or token for it) and owned combatants of the started encounter (not hidden / `ownerHidden`); DM `party-companion-hidden` (eye-off) on a pet hidden from players (its combatant hidden / `ownerHidden`, or out of a fight only hidden tokens on the active scene); owner + DM numbers and Card, others the band; DM menu on pets only (summons none). Owner PC not listed → `party-companion-other` "Other companions". DM header `party-companion-new` (New pet…). No companions → nothing under the PCs; the "Summons show in Initiative" footer is gone | FR-PARTY-61, -62 |
| Copy | title / launcher "Party Manager"; present popup "Open in Party Manager"; viewer "Open a handout from Party Manager."; combat's DM hint "Change a pet's owner in Party Manager" | FR-PARTY-59 |

- **Retired test IDs:** `party-tab` `data-value="companions"`, `party-companions`, `party-companions-empty`, `party-companions-footer`, `party-summary-group`, `party-summary-companion`. New: `party-tab` `data-value="status"`, `party-status` (tab body), `party-companion-other`, `party-companion-hidden`; `party-companion-menu` gains `data-locked` (in a fight).
- **Harness / goldens:** `party.summary` leaves D3, P1, P3; `party.board` (550) joins P1, P3 (stays in D1, P2); `replay.failing.json` and both goldens regenerated (FR-SHELL-160). Failing cells: DM 8 → 8 (unchanged); players 22 → 38 (4 now pass: P1 fitted @1600×900 resize, P1 moved @1280×800 resize, P1 moved @1440×900 load, P3 moved @1280×800 resize; 20 new: named exemptions approved by the orchestrator, a backlog item wins them back; `replay.failing.json` holds names only, generated, so the reasons live here): **(a) I2 "party.board on keep-out toasts"**, 14 cells, P1 and P3 `moved` @1280×720 × open, reopen, resize, load, memory, reset, reveal: the cause P2 already exempts for `party.board` (no PC-clear spot for an untouched ≥ 440 × 400 window between the player's Initiative and sheet with the camera moved; the last-resort spot overlaps the toast keep-out); **(b) I7 resize / return round trip**, 6 cells, P1 fitted @1280×720 push, P1 fitted @1280×800 resize, P2 fitted @1440×900 resize, P3 fitted @1280×720 push, @1280×800 resize, @1600×900 resize: an untouched 550-wide window re-placed after the viewport round trip comes back at a different rect (band-capped height or the L2 440 width), the class P1 / P2 / P3 already exempt at other sizes. Both are placer behaviour for untouched windows (PM1's frame); a remembered Party Manager is unaffected (I9–I12 pass).
- **E2E:** `party-manager.e2e.ts` (`pm-memory-e2e`), `cb-party.e2e.ts` (on the tab), `useful-size.e2e.ts` `party.board` case (`wf-frame-e2e` + `cb-party-six`).
## 202. Entry present (build/item-present, DM #458)

From [compendium §6.2](../specs/compendium.md#62-entry-present-an-awarded-item-pops-up-dm-458-2026-11-06) FR-CMP-78–83. A compendium entry open on players' screens, as `handout-present` (§86–87).

| Item | Shape / rule |
|---|---|
| Record type `entry-present` (`src/server/features/compendium/present.ts`) | `{id, campaignId, entryId, playerId, presentedAt}`; campaign scope, **not lazy**; DM every row, a player only their own (`entryPresentVisibility`, `@shared/compendium/present`) |
| `cmp.presentEntry {entryId}` (DM) | Every player of the campaign; `not_found` (not visible to the DM), `invalid` (monster), `conflict` "Share it to show it on players' screens" (unshared homebrew) or "No players to show it to". Result `{presentIds}` |
| `cmp.closeEntryPresent {presentId}` (DM any; player own) | Another player's row → `not_found`; gone → `ack`, no event |
| `EntryPresented {entryId, playerIds}` | Logged. Changes per target: old row delete, new row upsert. A target receives only their own rows |
| `EntryPresentClosed {entryId, playerIds, by: dm \| player}` | Logged. Changes: the row → null |
| `cmp.putEntry` (`shared: false`), `cmp.deleteEntry` | Delete the entry's `entry-present` rows; the changes ride on `CompendiumEntrySaved` / `CompendiumEntryDeleted` |
| `cmp.presentEntryByName {kind, name}` | Fixtures only (not an intent): the campaign's homebrew entry by name, then as `cmp.presentEntry` |
| Client | DM: Add to party's tick "Show it on players' screens" sends `cmp.presentEntry` after the `party.addItem` ack. Player: `player/features/compendium/entry-present-popup.tsx`, mounted next to the handout popup in `PlayerPlayPage.tsx`, same layer (`PRESENT_POPUP_Z`); a shown handout present goes first. Entry body over REST (`GET /api/compendium/entries/:id`) |
| Snapshot | ≤ 1 row (~250 B) per player; DM ≤ players rows |
