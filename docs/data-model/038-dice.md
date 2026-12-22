# Data model: dice, roll popup, tray, tray attacks

Part of the [data model](README.md): the section index and how to add one are there.

## 38. Sprint 3: dice looks (D2)

From [dice-extras](../specs/dice-extras.md#8-data-model) (DICEX, `complete`; #207 G17). **Built by `fix/dicex-look-core`** (schema lock 5th, after C1): one table (drizzle push, push-safe). Protocol side: [protocol §52](../protocol/052-dice.md#52-sprint-3-dice-looks-d2).

### Dice look (`dice_look`, record type `dice-look`) — owner [dice-extras](../specs/dice-extras.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | `ctx.ids`; kept when the look changes | DICEX §8 |
| campaignId | ID → Campaign | | DICEX §8 |
| ownerKey | text | `"dm"` or the player id; unique with `campaignId` | FR-DICEX-24 |
| ownerPlayerId | ID \| null | null = the DM; plain id, no FK (as DICE §8) | DICEX §8 |
| style | `ivory` \| `obsidian` \| `crimson` \| `sapphire` \| `emerald` \| `amethyst` \| `gold` \| `bone` | Named style | FR-DICEX-24 |
| body, pips | text `#rrggbb` | zod `HexColour` | FR-DICEX-24 |
| material | `plastic` \| `metal` \| `glass` \| `stone` | | FR-DICEX-24 |
| updatedAt | timestamp | `ctx.clock` | DICEX §8 |

Index: unique `dice_look_campaign_owner` (`campaign_id`, `owner_key`).

- **Derived:** no row → the default look (DM Obsidian; players by sorted player `id`: Crimson, Sapphire, Emerald, Amethyst, Gold, Bone, Ivory, …), never stored. `lookOf(owner, rows, playerIds)` in `@shared/dice-extras/looks`.
- **Fixtures:** `dicex-looks` writes only `dice-look` rows (DM, player-1).
- **Snapshot size** (CON-44): every snapshot carries the campaign's rows (not lazy): 7 max-length rows = 2,157 B DM, the same bytes in each player frame; heavy DM 674,580 B ([protocol §52](../protocol/052-dice.md#52-sprint-3-dice-looks-d2)).

## 47. Sprint 4: die shapes and log dice (D5)

From [dice-roll-log](../specs/dice-roll-log.md#8-data-model) (FR-DICE-35–37) and [dice-extras](../specs/dice-extras.md#8-data-model) (FR-DICEX-42). **Built by `build/dice-shapes`**: no table, column, record type or payload change. Protocol side: [protocol §62](../protocol/052-dice.md#62-sprint-4-die-shapes-and-log-dice-d5).

- **Derived (never stored):** a log line's `die` segments (`{faces, value, kept, offered?, label?}`, one per die) from the entry's `payload` (every viewer) or `dmPayload` (DM client only), on render; rows written before sprint 4 render chips too. Faces: `roll` items from their `DieResult.faces`; other kinds' `RollBreakdown` dice from the expression's term order (else unknown → round chip).
- **Client memory only:** the focused log entry (`focusLogEntry`, 2 s).
- **CON-44:** 0 B; no new record shape.

## 50. Sprint 4: full-screen dice layer (D6)

From [dice-extras](../specs/dice-extras.md#8-data-model) (FR-DICEX-15, -17, -32–38, -43–45; [ADR-0048](../architecture/adr/0048-dice-display.md)). **Built by `build/dice-screen`**: no table, column, record type, event, intent or payload change. Protocol side: [protocol §65](../protocol/052-dice.md#65-sprint-4-full-screen-dice-layer-d6).

- **Browser storage:** `pp.dicex.v2.<campaignId>.<dm | playerId>` = `{display, others, popup}` (Not in the DB table above; v1 migrated once on read).
- **Client memory only:** the running / leaving throw `{t, seq, plan {arena: screen | zone, draw: 3d | flat, caption, handoff}, phase: moving | rest | handoff | fading, looks}`; timeline constants in `dice-extras/timing.ts` (settle ≤ 2.5 s, rest 1 s / 1.5 s with popups off, hand-off 0.4 s, fade 0.3 s). Gone on reload.
- **Derived (never stored):** the big throw = the frame's `public` entries (and only own ones with "Show others' rolls" off); `seedId` = first public entry id (else the first); arena from the rect rounded to 50 px, `screen` from the box 20 % in from every viewport edge (#417) (`dice-extras/arena.ts`: die size 7 % of the viewport's short side, 40–96 px); effective display (reduced motion / no WebGL → `flat`).
- **CON-44:** 0 B; no new record shape, no wire field (throws read the `roll` entries already sent).

## 58. Sprint 4: roll popup (D7)

From [dice-extras](../specs/dice-extras.md#8-data-model) (FR-DICEX-09, -38–41; [ADR-0048](../architecture/adr/0048-dice-display.md)). **Built by `build/roll-popup`**: no table, column, record type, event, intent or payload change. Protocol side: [protocol §75](../protocol/052-dice.md#75-sprint-4-roll-popup-d7).

- **Client memory only** (`dice-extras/popups.ts`): roll popups `{id (first entry id), seq, entries (the frame's received roll entries), t (throwDice of them), looks, hidden, bigId, parts {handoff?, play? : {ids, state: moving | rest, chips}}, stills {handoff?, play? : 2D canvas}, state: rolling | rest | closing, hovered}`, ≤ 3; timers (6 s after rest, hover pauses). Never stored or sent; gone on reload (a reload, reconnect or snapshot pops nothing).
- **Derived (never stored):** rows (`popupRows`: one per entry, `payload` only), PiP mode (`handoff` / `play` / `chips`), the miniature's arena and clip, the stack's place in the toast region.
- **Browser storage:** unchanged (`pp.dicex.v2.*`, `popup` switch). *(#247)* The effective display no longer turns `flat` under the OS reduced-motion preference (ignored); only no WebGL / a failed chunk does.
- **CON-44:** 0 B.

## 70. Sprint 5: dice landing (D8)

From [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-49, -50 and [dice-roll-log](../specs/dice-roll-log.md#8-data-model) FR-DICE-40. **Built by `build/dice-landing`**: no table, column, record type or payload change. Protocol side: [protocol §90](../protocol/052-dice.md#90-sprint-5-dice-landing-d8).

| State | Where | Rule | Source |
|---|---|---|---|
| Holding map | client memory (`dice-extras/landing.ts`) | held entry id → deadline (arrival + 6 s); filled only by the live-throw path; never stored or sent; a reload starts empty, so every snapshot entry is shown | [FR-DICEX-49](../specs/dice-extras.md#6-functional-requirements) |
| Staged tray request after a result | client memory (`diceExtras.request`) | an edit after a result replaces it with a fresh `free` request (expression only, `other`, no label / actor) | [FR-DICEX-50](../specs/dice-extras.md#6-functional-requirements) |

- **Fixtures:** no new unit. Bundle `dice-polish` = `dice-display` + `char-brakka` + `weapon-flame-tongue` (Brakka, `player-1`, Flame Tongue `1d20+8`, `2d6+5` slashing + `2d6` fire); `session-sim-9` needs nothing extra (sim-8 has both units).
- **Snapshot size** (CON-44): 0 B added; `dice-polish` DM 21,098 B, players ≤ 13,882 B.

## 78. Sprint 5: popup line (D11)

From [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-46, -47. **Built by `build/popup-line`**: client only; no table, column, record type, event, intent or payload change. Protocol side: [protocol §100](../protocol/052-dice.md#100-sprint-5-popup-line-d11).

- **Client memory** (`dice-extras/popups.ts`): a popup's `stills` are now per die key (`{[dieKey]: 2D canvas}`, the hand-off's upright copies; was per part). The cell registry (`registerPopupCell`) maps popup id → die key / "+N" → element. Never stored or sent.
- **Derived (never stored):** the line (`popupLine`: cells, lines, "+N" with its entry), the card height (`popupHeight`), how many popups fit (`popupsThatFit`), each die's upright turn (`uprightTurn`).
- **Fixtures:** none new (no record type; DICEX §13 walks on `dice-polish`). **Snapshot size** (CON-44): +0 B.

## 80. Sprint 5: tray preview (D10)

From [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-48. **Built by `build/dice-tray-3d`**: no table, column, record type or payload change. Protocol side: [protocol §102](../protocol/052-dice.md#102-sprint-5-tray-preview-d10).

| State | Where | Rule | Source |
|---|---|---|---|
| Tray preview still | client memory: the tray's own 2D canvas (`dicex-tray-preview`) | redrawn from the staged request and the viewer's look on every change; never stored or sent | [FR-DICEX-48](../specs/dice-extras.md#6-functional-requirements) |
| Waiting still | client memory (`renderer.ts` stage `stills`, keyed by tray canvas) | at most one per tray, only while a throw's loop runs; emptied by the loop's next frame or the tray's unmount | FR-DICEX-48 |

- **Fixtures:** no new unit. Walkthrough step 29 walks on `dice-polish` (player-1 Crimson metal, `dicex-looks`); `session-sim-9` needs nothing extra.
- **Snapshot size** (CON-44): 0 B added.

## 83. Sprint 5: roll-button hints and slot labels (D9)

From [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-51 and [dice-roll-log](../specs/dice-roll-log.md#8-data-model) FR-DICE-41. **Built by `fix/dice-roll-buttons`**: no table, column, record type or payload change. Protocol side: [protocol §105](../protocol/052-dice.md#105-sprint-5-roll-button-hints-and-slot-labels-d9).

| State | Where | Rule | Source |
|---|---|---|---|
| Slot labels | caller props (`RollControlOptions.slotLabels`), derived from `CharacterRollSpec` (`slotLabelsOf`) | client only, never sent; staged verbatim with the control in the tray | [FR-DICE-41](../specs/dice-roll-log.md#6-functional-requirements) |

- **Fixtures:** no new unit. Walkthrough steps 34 and 36 walk on `dice-polish` (Brakka's Flame Tongue, "Ambush at the Ford"); `session-sim-9` needs nothing extra.

## 147. Tray attacks core (fix/tray-core)

From [ADR-0073](../architecture/adr/0073-tray-attacks.md) and DM [#385](../decisions-log.md): [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-94, -96, [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-128–130, [combat-tracker](../specs/combat-tracker.md#68-sprint-15-attacks-through-the-tray) FR-CBT-170–176. **Built by `fix/tray-core`** (slice S1). **No new table, column or record type**; JSON leaves only, old rows parse. Protocol side: [protocol §185](../protocol/185-tray-attacks.md#185-tray-attacks-core-fixtray-core).

| Table / record | Change | Notes |
|---|---|---|
| `game_log_entry.payload` (kind `roll`), each item | + `purpose?` `attack` \| `damage` (absent = plain); `part {type, extra}` now on **every** damage item (single-part rolls too; healing items carry `purpose` only); + `edited?: true` | Player-safe (FR-DICE-15: the item's audience). Written by `dice.roll`, `char.roll`, `cbt.attack`, `cbt.rollDamage` on new entries |
| `game_log_entry.dmPayload` (kind `roll`) | + `usedByCardId?` (card id); an entry without a `dmPayload` gets `{items: [{mods: []} per item], usedByCardId}` | DM only. Set once by `gameLog.markUsed` (`cbt.useRoll`), never cleared; a reroll copies it (the old `dmPayload` is copied) |
| `notification.payload` (kind `damage-card`) | `damage.extra[].dice` cap 12 → **40** (`CARD_EXTRA_DICE_MAX` = 2 × 20 staged dice) | No other card change. A card from `cbt.useRoll` or a rowless roll has no `attackId` / `spellId` |

- **Derived (never stored):** `isUsedRoll(entry)` (`@shared/dice-roll-log/schemas`) = `encounterId` set **or** `dmPayload.usedByCardId` set (players' copy: `encounterId` only). Staged specs (`stagedSpecs`, `rowlessSpecs`, `@shared/character-sheet/logic`) and the item fields (`specItemFields`): from the intent, at roll time.
- **Fixtures:** unit `tray-log-rolls` (three plain lines: the DM's hidden "2d6", Player 1's "1d20+5" as Mira and "1d8+1d6" as themselves), bundle `tray-attacks` = `rules-effects` + `kit-mira-spells` + `tray-log-rolls`.
- **CON-44 (measured, heavy harness, every roll item at its widest tags and every roll entry stamped):** item tags DM +5,240 B, players +2,160 B; `usedByCardId` DM +5,470 B, players +0 B; heavy DM 706,680 B, players ≤ 267,388 B (protocol §184).

## 151. Send to game log (build/log-share)

From [log-share](../specs/log-share.md#8-data-model) (#415). **No new table, column or record type.** Protocol side: [protocol §191](../protocol/052-dice.md#191-send-to-game-log-buildlog-share).

- **`game_log_entry.payload`, kind `share.entry`:** `{title 1–80, line 0–120, text 0–16,000 (markdown-lite), cut?: true, folded?: true}`; `rollIds` empty, `category` `other`, `public` true at creation. The text is a copy: the entry or row isn't referenced.
- **Fold (FR-SHARE-08):** the window's shares keep ≤ 64,000 chars of text, newest first; an older one gets `text: ""`, `folded: true` in the same transaction.
- **Fixtures:** `share-mira-rows` (Mira: Fireball, Hedge Whisper, Moonblade Shard); bundle `log-share`.
- **Snapshot size** (CON-44, `FR-SHARE-08 CON-44`): 100 shares of the longest text: at most +109,235 B per viewer on `log-share`, about 45 KB of it the rows themselves. 0 B while no share exists.
