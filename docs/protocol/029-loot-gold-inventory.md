# Protocol: party loot, gold, inventory, loot by session

Part of the [protocol](README.md): the section index and how to add one are there.

## 29. Reward: party loot

Built by `build/party-loot` from [party-loot](../specs/party-loot.md) (LOOT, #146, #150, #152). Data side: [data model §19](../data-model/019-loot-gold-inventory.md#19-reward-loot-entry-party-pot-wallet).

**Record types** (scope `campaign`; DM full; player **full** for their own campaign, no redacted form; [FR-LOOT-10](../specs/party-loot.md#6-functional-requirements))

| Type | Wire fields | Snapshot provider / window | Source |
|---|---|---|---|
| `loot-entry` | `{id, campaignId, seq, kind, from, to, text, cp, sp, ep, gp, pp, createdAt, editedAt}`; endpoint `{kind: party \| world \| character, characterId?}` | campaign's entries; `window {orderBy: seq, size: 100}`, no pin | [FR-LOOT-01](../specs/party-loot.md#6-functional-requirements), [FR-LOOT-11](../specs/party-loot.md#6-functional-requirements) |
| `party-pot` | `{id (= campaignId), campaignId, cp…pp}` signed, unbounded | one computed row (zeros if no entries); not windowed | [FR-LOOT-09](../specs/party-loot.md#6-functional-requirements) |
| `wallet` | `{id (= characterId), campaignId, characterId, cp…pp}` signed, unbounded | one computed row per character with ≥ 1 move; not windowed | FR-LOOT-09 |

**WS intents** (strict zod, none optimistic; no REST)

| Intent | Roles | Payload | Checks | Result | Source |
|---|---|---|---|---|---|
| `loot.add` | DM | `{text?, cp?, sp?, ep?, gp?, pp?}` | FR-LOOT-02 (`invalid`); player → `forbidden` | `{entryId}` | [FR-LOOT-03](../specs/party-loot.md#6-functional-requirements) |
| `loot.edit` | DM | `{entryId, text, cp, sp, ep, gp, pp}` (all required) | FR-LOOT-02; not in campaign → `not_found`; a move → `conflict`; unchanged → `ack`, no event | — | [FR-LOOT-04](../specs/party-loot.md#6-functional-requirements) |
| `loot.move` | DM, player | `{from, to, cp?…pp?, text?}` | Coins 0…999 999, one > 0; `from ≠ to`; `world` only opposite a character (`invalid`); unknown / other-campaign character → `not_found`; player: own → pot / other PC, or pot → own, else `forbidden` (checked at commit). No balance check | `{entryId}` | [FR-LOOT-06](../specs/party-loot.md#6-functional-requirements), [FR-LOOT-07](../specs/party-loot.md#6-functional-requirements) |

- Lost in-flight intent (FR-SYNC-05) → Toast "Connection lost — check the loot log before adding / moving again" or "… check the entry before saving again" (FR-LOOT-16–18).

**Internal API:** `partyLoot.add(env, input) → {entryId}` (import `{ partyLoot }` from `@server/features/party-loot`): in the caller's transaction; inserts the row, emits `LootAdded`, then `notify`s `loot-received` iff no coin < 0. Bad input → `invalid`. Pure `formatCoins`, `gpValue`, `lootNotificationText`, `notifiesLoot` in `@shared/party-loot/format`.

**Domain events** (all logged; none undoable or transient; no listeners, no signals)

| Event | Emitted by | Payload | Changes |
|---|---|---|---|
| `LootAdded` (+ `NotificationCreated` iff no coin < 0) | `partyLoot.add` (`loot.add`) | `{entryId, text, cp…pp}` | `loot-entry` (before null); `party-pot` iff its value changed |
| `LootEdited` | `loot.edit` | `{entryId, before {text, cp…pp}, after {text, cp…pp}}` | `loot-entry`; `party-pot` iff its value changed |
| `CoinMoved` | `loot.move` | `{entryId, from, to, text, cp…pp}` | `loot-entry` (before null); `party-pot` iff an end is `party`; `wallet` per character end (before null on its first move) |

**Window** `loot.log` "Party loot" *(S5: **retired**, window type and launcher entry removed from both registries; the same body is the Party window's Loot tab, [FR-LOOT-21](../specs/party-loot.md#6-functional-requirements), [§93](#93-sprint-5-loot-tab-p3))*: both clients, closed by default, `center` 440×560, min 320×320; launcher "Loot" (coins icon, order 60). Body: pot strip, wallets, DM add form, Move form, log newest first ([FR-LOOT-15](../specs/party-loot.md#6-functional-requirements)).

*(Sprint 6, built, build/prefs-window: PF3)* **Add form Subtract** ([FR-LOOT-25–28](../specs/party-loot.md#6-functional-requirements)), client only: any coin < 0 → title "Subtract from the pot" (`loot-add-title` `data-mode` = `add` | `subtract`), button "Subtract" (`loot-add-submit` `data-mode`); hint `loot-add-hint` "Enter a negative amount to subtract." under the coin Inputs (also in an edited row); Add / Subtract disabled unless some coin is a non-zero integer ("", 0, "-", text alone). `loot.add` and the server rule FR-LOOT-02 unchanged; 0 B on the wire. E2E bundle `loot-subtract-e2e` (= `party-loot`).

**Snapshot budget:** ≤ 100 × 471 B (measured, 200-char text, #163) + pot + ≤ 10 wallets ≈ 50 KB worst, same for DM and players (LOOT §12, CON-44).

**Registry lines:** server feature `partyLootFeature`; record types `loot-entry`, `party-pot`, `wallet`; notification kind `loot-received` (server + both client views); window `loot.log` (both) *(S5: both lines removed by its owner, FR-LOOT-21)*; bundle `party-loot`; fixture units `loot-1`, `loot-wallets`, `loot-second` ([data model §19](../data-model/019-loot-gold-inventory.md#19-reward-loot-entry-party-pot-wallet)).

## 55. Sprint 3: party board gold (P3)

From [party-board](../specs/party-board.md#64-gold-ledger-party-loot-evolved) (PARTY slice 3; #207 G28, #221). **Built by `build/party-gold`** in party-loot's folders (seams S8): `loot.split`, the `loot.edit` item conflict, the Split… dialog and item rows in `loot.log`. No new record type; `CoinSplit` is [§44](044-party-board.md#44-sprint-3-party-board-core-p-core)'s. Data side: [data model §41](../data-model/019-loot-gold-inventory.md#41-sprint-3-party-board-gold-p3).

**Intents** (party-loot feature; extend the [§29](#29-reward-party-loot) table)

| Intent | Who | Payload | Validation | Result | Source |
|---|---|---|---|---|---|
| `loot.split` | DM | `LootSplitIntent {characterIds, cp?, sp?, ep?, gp?, pp?}` (`@shared/party-board/schemas`, strict) | 1–10 unique ids; each coin int 0…999 999; every share (⌊coin / n⌋) 0 → `invalid` "Nothing to split"; each id a `character` of the actor's campaign, else `not_found`; player → `forbidden`. No balance check (#150) | `{entryIds}` (list order) | [FR-PARTY-26](../specs/party-board.md#64-gold-ledger-party-loot-evolved) |
| `loot.edit` (amended) | DM | as §29 | + entry of kind `item` → `conflict` "Item moves can't be edited — move it back" (`ITEM_EDIT_MESSAGE`) | — | [FR-PARTY-25](../specs/party-board.md#64-gold-ledger-party-loot-evolved) |

**Event** `CoinSplit {entryIds, characterIds, shares}` (logged, not undoable; no notification): changes = one `loot-entry` per character (before null; `move`, `party → character`, text "Split", coins = `shares`), then `party-pot`, then one `wallet` per character in list order (before null on that character's first coin). Visibility as LOOT-10: the DM and every player of the campaign; other campaigns never (scope gate). One `event` frame before the DM's `ack` (FR-SYNC-14). Crash seams `PP_TEST_CRASH=loot.split:before-commit` / `:after-commit`.

**Client** (`loot.log` *(S5: the Party window's Loot tab, FR-LOOT-21)*, `@ui/features/party-loot/LootLog`)

- DM **Split…** Button by the pot (`loot-split-open`, disabled while not `live`) → Dialog `loot-split-dialog`: five coin Inputs pp → cp (`loot-split-coin` + `data-value`), prefilled with the pot's positive coins; a Checkbox per character by name (`loot-split-character` + `data-record-id`; approved = sheet not `draft` ticked); preview `loot-split-preview` ("Each gets 2 pp, 15 gp; 1 pp stays in the pot", or the validation message with `data-valid="false"`); Split `loot-split-submit` disabled while invalid, not `live` or in flight; reject → `loot-split-error`; ack → closes; lost intent → Toast "Connection lost — check the loot log before splitting again". Players have no Split….
- **Item rows:** `loot-entry` `data-kind="item"`, line "‹from› → ‹to›: ‹name› ×‹qty›" ("Party", "Outside the party"), no coin Badges, no Edit.

## 56. Sprint 3: party inventory (P4)

From [party-board](../specs/party-board.md#63-party-inventory) (PARTY slice 4; #207 G27, #221). **Built by `build/party-inventory`**: the item intents beyond `party.addItem` ([§44](044-party-board.md#44-sprint-3-party-board-core-p-core)), CHARX's `sheet-items.ts` helper, party-loot's item-row helper, and the Inventory tab. Events `PartyItemEdited`, `PartyItemRemoved`, `ItemMoved` are §44's, now emitted. No new record type. Data side: [data model §42](../data-model/019-loot-gold-inventory.md#42-sprint-3-party-inventory-p4).

**Intents** (`src/server/features/party-board/item-commands.ts`; none optimistic)

| Intent | Who | Payload | Validation | Result | Source |
|---|---|---|---|---|---|
| `party.editItem` | DM | `EditItemIntent {itemId, name, qty, notes}` (strict; bounds as `addItem`) | unknown / other campaign → `not_found` "Item is gone"; same values → `ack`, no event; another row with the new merge key → `conflict` "Same item exists — move or remove one" | — | [FR-PARTY-20](../specs/party-board.md#63-party-inventory) |
| `party.removeItem` | DM | `RemoveItemIntent {itemId, qty}` (qty int 1–9 999) | `not_found` as edit; qty > row → `conflict` "Only ‹n› left"; row deleted at 0 | `{entryId}` | FR-PARTY-21 |
| `party.moveItem` | DM, player | `MoveItemIntent {from, to, qty, itemId?, rowId?}` (strict; ends `{kind: party}` / `{kind: character, characterId}`; `from ≠ to`; from party ⇒ `itemId` only, from a character ⇒ `rowId` only, else `invalid`) | In order: each character end a `character` of the campaign (`not_found` "Character not found"); FR-PARTY-23 (player: own → party / other character, party → own; own = entity `ownerPlayerId` at commit; else `forbidden` "You can't move that item"; sheet lock and draft status never block); source row (`not_found` "Item is gone": party row gone, or `rowId` not on that sheet); qty > held → `conflict` "Only ‹n› left"; target caps → `conflict`: party 61st row "Party inventory is full (60)", sheet 81st row "‹name›'s inventory is full (80)", merged qty > 9 999 "‹Party / name› can't hold more than 9999 of this item" | `{entryId}` | FR-PARTY-22, -23 |

- **Move semantics:** source reduced, deleted at 0 (an equipped sheet row too); target merges by key (name trimmed + case-insensitive, notes exact; the target row keeps its name, `equipped` and place) or appends (party: new row; sheet: `{equipped: false}`, id from `ctx.ids`). A sheet row's name / notes going to the party are cleaned (PARTY clean text). A character without a `creature-sheet` row gets one (CHARX defaults) on its first incoming move. Party row, sheet row(s) and loot row: one transaction; crash seams `PP_TEST_CRASH=party.moveItem:before-commit` / `:after-commit`.
- **Log rows:** every remove / move writes `loot-entry {kind: item, text: name, qty, coins 0}` (`party → world`, or the move's ends) through `insertItemEntry` (`src/server/features/party-loot/item-entries.ts`, also used by `addItem`). No notification on edit, remove or move (`loot-received` stays `addItem`'s).

**Events** (logged, not undoable; one `event` frame before the sender's `ack`)

| Event | Payload | Changes (order) | Visibility |
|---|---|---|---|
| `PartyItemEdited` | `{itemId, before, after}` (`{name, qty, notes}`) | `party-item` | DM + every player of the campaign |
| `PartyItemRemoved` | `{itemId, entryId, name, qty}` | `party-item` (delete at 0), `loot-entry` | same |
| `ItemMoved` | `{entryId, from, to, name, qty}` | `party-item` (if a party end), then each changed `creature-sheet` (from, then to), then `loot-entry` | `party-item`, `loot-entry`: everyone of the campaign; `creature-sheet`: CHARX's fn (DM + owner full, others hidden). A player's give to another character reaches the other owner as their own sheet + the log row only |

**CHARX helper** `src/server/features/character-sheet/sheet-items.ts` (seams S8): `readSheetItems`, `decrementSheetItem` (gone / short / ok), `addSheetItem` (merge or append; caps 80 rows, 9 999), `writeSheetItems` (only `items` changes; the whole row validated by `writeSheet`, 48 KB cap). No event, no authorization: the caller's.

**Client** (`party.board` Inventory tab, `@ui/features/party-board/Inventory`; pure rules `inventory-logic.ts`)

- Rows by name (`party-item-row` + `data-record-id`; `party-item-name`, `party-item-count` "×‹qty›"). Empty `party-item-empty` "Party inventory is empty"; loading `party-item-loading`.
- **Take** (`party-item-take`; label "Move…" for the DM) opens a row form: target `party-item-target` + `data-value` (`character:<id>`; a Select with `party-item-target-option` options when > 1 character, else the one name as text), `party-item-qty` (default 1; client mirror: 1–9 999 and ≤ held → "Only ‹n› left"), `party-item-submit`, `party-item-cancel`. Targets: a player's own characters; the DM's every character.
- **Give…** (`party-item-give`) opens `party-item-give-form`: sources `party-item-source` + `data-record-id` (sheet row id) + `data-character-id`, one per sheet item with qty ≥ 1 of the viewer's characters (DM: every character); target Party or another character (`party-item-target`); qty; submit.
- **DM:** Add form `party-item-add` (`party-item-add-name`, `-qty`, `-notes`, `-submit`; Enter submits; ack clears; errors `party-item-add-error`), row **Edit** (`party-item-edit` → `party-item-edit-name` / `-qty` / `-notes`, Save `party-item-submit` disabled while unchanged), **Remove** (`party-item-remove` → qty, `party-item-submit`).
- Every form: submit disabled while invalid, not `live` or in flight; reject → `party-item-error` inline; lost intent → Toast "Connection lost — check the party inventory before adding / saving / removing / moving again". A player with no character sees no Take / Give…. Esc closes a row form; a campaign switch closes it.

## 93. Sprint 5: Loot tab (P3)

From [party-board](../specs/party-board.md#66-sprint-5-loot-tab-present-uploads) FR-PARTY-29, -30 and [party-loot](../specs/party-loot.md#6-functional-requirements) FR-LOOT-21–24 (DM gate #256, OQ-LOOT-17; seams S4; rulings P #20, #21). **Built by `build/party-loot-tab`**: client only; no record type, intent, event, notification or snapshot byte (0 B, PARTY §12). No data-model change.

| Piece | Contract |
|---|---|
| `party.board` tabs (`@ui/features/party-board/Board.tsx`) | `PARTY_TABS` = `handouts`, `inventory`, `loot` (that order). Loot renders `LootLog` (party-loot's body, its own scroll area; test IDs unchanged, `loot-log` now inside `party-board`). "Coin: open Party loot" (`party-loot-link`) removed. Window geometry unchanged (440×560, §50) |
| Tab memory (`seen.ts`) | Stored as before (`pp.party.tab.v1.<campaignId>.<dm \| playerId>` = `{tab}`); `loot` accepted, unknown → `handouts` + warning. `createTabState` = the page's reactive tab (bound per key), so a programmatic switch shows on an open board |
| `openPartyTab(tab)` (`@ui/features/party-board/open-tab.ts`; hook `useOpenPartyTab()`) | Stores the tab for the viewer's key (as a click), then `openWindow("party.board", main, {by: "feature"})`: closed → opened (auto placed), minimised → restored, open → to front (FR-SHELL-08, -41). Callers: `loot-received` "Open" (`loot-note-open`, FR-LOOT-22), the sheet's wallet link (`charx-wallet-open`, CHARX `MoreTabs.tsx`, FR-LOOT-23) |
| Registries | `loot.log` removed from `src/client/dm/windows.ts` and `src/client/player/windows.ts` (owner deletes its own line, seams S4); `@ui/features/party-loot/window.ts` and both `loot-window.tsx` deleted. A stored layout listing `loot.log` restores without a warning; the unknown kind is not rendered and dropped at the next write (FR-SHELL-18) |
| Tests | `board.test.tsx` (FR-PARTY-29 ×3 per role), `logic.test.ts` (FR-PARTY-29 tab memory), both clients' `party-board/windows.test.ts` (FR-LOOT-21 registry + stored layout, FR-PARTY-30 closed / minimised / open); e2e `party-loot-tab.e2e.ts` (`party-s5`: FR-PARTY-29, FR-LOOT-21, -22, -23), `party-loot.e2e.ts` opens Loot through Party |
| CON-44 | 0 B (no record) |

## 218. Loot by session (build/loot-sessions)

From [session-timeline](../specs/session-timeline.md) FR-TLINE-04, -19 – -22 (#491). **Built by `build/loot-sessions` (slice 4)**: award times on items, session labels in Loot, Inventory and Stores. No intent, event, record type, signal or snapshot byte. Column: [data model §167](../data-model/019-loot-gold-inventory.md#167-loot-by-session-buildloot-sessions).

**Record `party-item`** (lazy) gains `awardedAt?`: ISO times, newest first, at most 10 and never more than `qty`, equal ones once. Absent = not awarded yet (in a DM-only Stores, or a DM-only item: the DM only), or on a row players see: from before the column. Read it with `awardTimes` (`@shared/party-board/award-times`): a party row from before → its `createdAt`, any other → none, no label. Visible as the row is.

| Command | `awardedAt` | Where |
|---|---|---|
| `party.addItem` | Gains now. Into a DM-only Stores, or as a DM-only item: **not awarded yet** (absent); a row that has times keeps them as they are | `timesOnArrival`, `putToHolder` |
| `party.moveItem`, `hold.delete` | The moved part's newest times join the target's, a DM-only Stores' too; what stays keeps its newest | `timesLeaving`, `putToHolder`, `takeFromHolder` (`party-board/holders.ts`) |
| The same, out of a DM-only Stores, or a DM-only item moved out | The moved part counts as awarded **only now**; into another DM-only Stores: not awarded yet | `timesLeaving` |
| `party.moveItem` from a character's sheet | The newest loot entry **players can see** that brought an item of that name in, else `[]` | `lastAward` (`party-loot/award-read.ts`) |
| `party.editItem` | Cut to the new quantity. `dmOnly` true → false: only now, or not awarded yet while its Stores is DM only; `createdAt` = now and a new `seq` either way | `item-commands.ts` |
| `party.removeItem` | Cut to what is left | `takeFromHolder` |
| `hold.update {dmOnly: false}` (shown) | Finding a hideout is the award. Every item of its Stores: `createdAt` = `updatedAt` = now, a new `seq`. Not awarded yet → now; a DM-only item stays not awarded; times are kept | `strongholds/flip.ts` |
| `hold.update {dmOnly: true}` (hidden) | Times are kept. A row players saw without times → `[]`, "seen, day unknown", so hiding by mistake makes no new find | `strongholds/flip.ts` |

**Stores entries of the log** (amends FR-LOOT-32's flip). An entry players could never read while its Stores was DM only (`world` / Stores ↔ Stores) stays the DM's when the stronghold is shown: it gets `itemHidden`. A hide marks what players could read (`loot_entry.seen_before_hide`, not on the wire), and a show brings exactly those back. Entries with a party side flip to the stronghold's name as before. So a found Stores can hold items and coins that no line explains to players.

**No frame tells a player when the DM stashed something**, also not once the stronghold is shown. Stashed items have no time, a show dates the rows anew, and `lastAward` reads the log through `lootEntryVisibility` / `redactLootEntry`, so neither a label nor its absence says anything. Tested on raw frames: `party-board/award-leak.test.ts`.

**Client** (rules: [§217](159-sessions-and-recap.md#217-session-timeline-buildsession-timeline)'s labels)

| Part | Does |
|---|---|
| `SessionLabelText {label, tip?}` (`session-timeline/`) | A day: a link (`tline-label` + `data-day`) to `openSession(day)`. The three texts: plain |
| Loot (`LootLog.tsx`) | `bySession` puts the rows under `loot-session` headings (+ `data-day` = the day, `since`, `before` or `earlier`). Headings are `section-label`s, larger than the rows. One flat list, so a row being edited keeps its typing when its heading changes. No clock time: the full date and time is the tooltip of `loot-entry-text`. No session list → no headings |
| Inventory and Stores (`Inventory.tsx`) | `party-item-session` (+ `data-record-id`, `data-day`): the latest session, every one in the tooltip. No times, or no session list → no line |
| `StrongholdWindow.tsx` | Provides `TabChosen`, so its Stores tab asks for sessions only while it is in view |

**Fixture:** bundle `sessions-loot-e2e` (= `sessions`, e2e only: the spec starts a new session).
