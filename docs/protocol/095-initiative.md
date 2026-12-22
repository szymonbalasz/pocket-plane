# Protocol: Initiative window, turn order, sides

Part of the [protocol](README.md): the section index and how to add one are there.

## 95. Sprint 5: Initiative trigger chips, Effect… source, one Invisible (W4)

From [combat-extras](../specs/combat-extras.md) FR-CBTX-54–56 (OQ-CBTX-27 B, -28 A, -29 A, #256; seams S9) and [fog-of-war](../specs/fog-of-war.md) FR-FOG-59. **Built by `fix/init-chips-effect`**: client only; no record type, intent, event, signal or wire field (CON-44: 0 B). Amends [§51](040-rule-triggers.md#51-sprint-3-rule-trigger-sheet-ui-r6)'s "Initiative trigger chips" row (FR-CBTX-52: triggers no longer go into "+N"). Data model: [§74](../data-model/074-initiative.md#74-sprint-5-initiative-trigger-chips-effect-source-one-invisible-w4).

| Piece | Contract | Source |
|---|---|---|
| `fitChipRow(effects, triggers, room, gap) → {n, tier, icons, wrap}` (`@ui/features/combat-extras/logic`) | Pure, over measured natural widths (effects `{full, short}` per BL-08 tier; triggers `full` = with name, `short` = icon-only). In order: (1) effect chips tighten (`fitChipTiers`) beside full trigger chips; (2) trigger chips icon-only; (3) effect chips fold into "+N", last first (`n` counts effect chips only); (4) `wrap`: the icon-only triggers don't fit even with every effect folded. No triggers → BL-08's rule unchanged | FR-CBTX-54 |
| `EffectChips` compact rows (`parts.tsx`; DM `row.tsx` and the player Initiative row) | Order: shown effect chips, "+N" (in flow), trigger chips. Folded effects leave the flow (measured on the hidden copy, `data-chip-measure="effect"` / `"trigger"`). `wrap` (`data-wrap="true"` on `data-chip-row`): the chip line takes its own line under the name (flex-basis 100 %, last; the name line wraps only meanwhile), held until the name line widens or the chips change. "+N" Tooltip / list: effects only (`cbtx-trigger-chip-more-item` retired) | FR-CBTX-54 |
| Icon trigger chip `cbtx-trigger-chip` | `data-compact` `true` \| `false`; icon-only = `Zap` + uses ("⚡2", `hp.down` below zero) + check when muted, the name `sr-only`; Tooltip "‹name› — ‹state›" (`triggerLine`). Full chips: name, at most 96 px (no tier cut); *(sprint 6, WF4)* no cap: whole or icon-only ([§111](#111-sprint-6-initiative-rows--whole-names-whole-trigger-chips-nothing-below--n-more-wf4), FR-CBTX-58) | FR-CBTX-54 |
| Effect… source (`dialogs.tsx`, `effect-source.ts` `defaultEffectSource`) | Default = turn combatant if not hidden and not removed (`data-default="turn"` on `cbtx-effect-source`); else the first target's own active combatant in the started encounter (`target`); else none (`none`). Hidden combatants listed with an eye-off icon. `sourceCombatantId` sent as chosen | FR-CBTX-55 |
| Token menu Conditions ▸ (`cbtx-token-menu-conditions`) | 14 options: `ConditionsMenu omit` = `TOKEN_MENU_OMIT` (`invisible`). The Initiative row's `cbtx-init-row-conditions` keeps 15 | FR-CBTX-56 |
| `fog-token-menu-invisible` | The menu's only "Invisible"; Tooltip "Players don't see it unless they see invisible" (`INVISIBLE_TIP`). Intent unchanged (`fog.setInvisible`) | FR-FOG-59 |

- **Fixtures:** none new (W4 adds no record); e2e bundle `init-chips-effect` = `windows-s5` under its own name (own e2e server).

## 101. Sprint 5: ally side client (R4)

From [combat-tracker](../specs/combat-tracker.md#63-sprint-5-ally-side) FR-CBT-98–104 (#252; OQ-CBT-71 A, -72 C, -73 A, -74 A, #256; seams S9). **Built by `build/combat-sides`** on R0's server core ([§83](066-combat-damage.md#83-sprint-5-combat-core-r0): `cbt.setSide`, `CombatantSideChanged`, the redaction, the `cbt.side` kind). **No wire change**: no new intent, event, record type, signal or field (CON-44: 0 B beyond §83's measured rows). Data model: [§79](../data-model/074-initiative.md#79-sprint-5-ally-side-client-r4).

| Piece | Contract | Source |
|---|---|---|
| `sideChip(c)` (`@ui/features/combat-tracker/side`) | `{side, secret}` or null. DM (row carries `publicSide`): `sideOf(c)` when it differs from the kind's default **or** players see another side (`secret` = `sideOf ≠ publicSideOf`, dashed); players: their `side` (= `publicSideOf`) when it differs from the kind's default, never secret | FR-CBT-104 |
| Initiative row chip `cbt-init-row-ally` (both clients) | `data-value` `ally` \| `enemy`, `data-secret`; lucide `handshake` "Ally" / `swords` "Enemy", `badge` look, dashed while secret (Tooltip "Secret: players see …"). In the name line before the effect chips, never folds (FR-CBTX-54) | FR-CBT-104 |
| Token badge `cbt-token-side` (overlay `cbt`) | The chip's rule as a `TokenBadge` (`icon` `handshake` \| `swords`, `neutral`, label "Ally" / "Enemy"); not on removed tokens (Out) | FR-CBT-104 |
| DM row menu `cbt-init-row-side` / token menu `cbt-token-menu-side` (entry `cbt.side`, order 70.5) | Submenu trigger "Set as ‹other side›" (`data-value` = that side); items `-secret` (tick, `data-value` `true` \| `false`, keeps the menu open) and `-apply` → `cbt.setSide {combatantId, side, secret}`; while secret, a top-level `-reveal` "Set as ‹true side› (show players)" → `cbt.setSide {side: sideOf, secret: false}` | FR-CBT-99, -104 |
| Likely targets (`placementTokenIds`, DM popup / card toast) | The other **side** (`sideOf`), read at open | FR-CBT-101 |
| Builder entry `cbt-enc-entry-friendly` (Switch, `data-value` = entry side; entry row `data-side`) | Sets the entry's `side` in the whole-replace PUT (§83's `side?`); a pick adds to the creature's enemy entry; switching onto a side the creature already has merges the two entries (the server's merge, per definition + side) | FR-CBT-98, -104 |
| Difficulty card (`rateEncounter`, `@shared/combat-tracker/difficulty`) | Rates enemy entries only; total CR of enemy entries; `cbt-enc-friendly` "Friendly: Goblin ×1 (CR 1/4)" when any entry is friendly; all friendly → rating "—". Reads the entries, never the combatants (planning-only) | FR-CBT-102 |

- **`DomainEvent.quietWhenUnchanged?: true`** (`src/server/events/types.ts`; transport hint, never in the event log, which stores type and payload only): `hub.deliver` sends a connection **no** frame when the event's surviving changes for it were all identical upserts (FR-SYNC-19's empty frame otherwise). Acks are separate frames, so the sender loses nothing; `seq` stays continuous (it counts frames sent). Set only on `CombatantSideChanged`: a secret side change (or an open one players already see) sends players nothing (FR-CBT-100; walkthrough R4 leak fix).
- **Fixtures:** unit `enc-friendly` (planned "Escort to the Ford": Goblin ×2 enemy + Goblin ×1 friendly, party null), appended to bundles `late-damage` and `session-sim-9`.

## 111. Sprint 6: Initiative rows — whole names, whole trigger chips, nothing below "↓ N more" (WF4)

From [combat-extras](../specs/combat-extras.md) FR-CBTX-57, -58 and [combat-tracker](../specs/combat-tracker.md) FR-CBT-125 (BL-43, sim-9 c03 / c10, #286). **Built by `fix/init-rows-s6`**: client only; no record type, intent, event, signal or wire field (CON-44: 0 B). Amends [§95](#95-sprint-5-initiative-trigger-chips-effect-source-one-invisible-w4) (full trigger chips: no 96-px cap) and the `cbt.initiative` row of the window table (footer no longer sticky). Data model: [§88](../data-model/074-initiative.md#88-sprint-6-initiative-rows-wf4).

| Piece | Contract | FR |
|---|---|---|
| `fitNameLine(widths, gap = 4) → {nameWrap, split, room}` (`@ui/features/combat-extras/logic`) | Pure, over natural widths `{line, name, marks[], side, end, chips}`. `room` = line − name − marks − side chip − Moved − gaps (what `fitChipRow` runs against). `split`: name + marks + side + Moved don't fit, or < `MORE_W` left for chips → the side chip and the chips take a second line (marks stay beside the name; chips get the line after the side chip, and after Moved when the name wraps). `nameWrap`: name + marks wider than the line → the name wraps onto two lines | FR-CBTX-57 |
| `NameLine` (`parts.tsx`; DM and player Initiative rows) | `data-name-line` (`data-split`), always `flex-wrap`: `data-name-head` (`RowName` + `data-name-marks`: eye-off, skip), `data-name-side` (side chip), the chips, `end` (DM Moved, `data-name-end`). Measures a hidden copy of the name (`data-name-measure`), on every render and on resize; gives `EffectChips` its `room` (context). `RowName` (`cbt-init-row-name`, `data-wrap`) has no truncation and no native `title`: one line, or wrapped (`wrap-anywhere`), never "…" | FR-CBTX-57 |
| Trigger chip `cbtx-trigger-chip` | Full chip: Zap + name + uses (+ check), `whitespace-nowrap`, **no max-width, no `truncate`**; its measuring copy likewise, so a chip that would be cut goes icon-only (FR-CBTX-54 (2)). Icon-only unchanged | FR-CBTX-58 |
| List viewport `cbt-init-list` (DM: the rows' scroll box; player: the `ul`) | The rows' own clipping viewport (`overflow-y: auto`); `cbt-init-more` sits **under** it (not sticky, not over the rows), absent while N = 0. While the window grows (FR-SHELL-39) the body (`cbt-init`) gets `max-height` = the height the window would have for the uncapped content (`windowRect` with the measured natural height, the window's growth caps) − title bar, borders, body padding, so the window body never scrolls and no row paints in its padding. `listClip(natural, avail)` (`below-fold.tsx`): cap iff natural > avail + 1 px. N = rows not wholly above the list's bottom (FR-CBT-77). DM Pending: its own 3-row scroll, unchanged | FR-CBT-125 |
| Tests | `parts.test.tsx` (`FR-CBTX-57 hidden ally name whole` ×4, `FR-CBTX-58 trigger label never cut` ×3), `below-fold.test.ts` (`FR-CBT-125 nothing below N more` ×2), `chips-fit.test.tsx` (FR-CBTX-54, markup updated); e2e `init-rows-s6.e2e.ts` (session-sim-9, PLAY §13 F10: DM 400 / 320, player-1 280 / 240) | |
| CON-44 | 0 B: no record, field or frame | |

## 136. Sprint 8: combat polish core — `cbtx.moveCombatant`, tie order (CB0)

From [combat-extras](../specs/combat-extras.md#6-functional-requirements) FR-CBTX-64–69 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-162–164, -168 (#334, #335; OQ-CBTX-31 A′, -32 A, -33 A, OQ-CBT-99 A, -100 A; review-b #16, #23). **Built by `fix/cb-core`**. Data side: [data model §107](../data-model/021-combat-extras-and-damage.md#107-sprint-8-combat-polish-core-cb0). Schema lane: merged after TT0.

**Intents**

| Intent | Who | Errors (one code per case) | Result | Source |
|---|---|---|---|---|
| `cbtx.moveCombatant {encounterId, combatantId, afterId: ID \| null}` (`CBTX_INTENTS.moveCombatant`, strict; `afterId` null = top) | DM; player → `forbidden` | ids of no / another campaign or encounter → `not_found`; encounter not `started` → `conflict` "Combat is not running"; combatant inactive → `conflict` "Goblin is not in combat", removed → `conflict` "Restore Goblin first", riding its owner (`after-owner` / `in-owner-turn` with the owner in the fight) → `conflict` "Goblin 2 moves with Mira"; `afterId` itself, inactive, removed, riding its owner or without initiative → `invalid` "Drop below a row with initiative"; no other row has initiative → `conflict` "Roll initiative first"; a PC without a number and no PC number around → `conflict` "Set a number first". Same order as today → `ack`, no write, no event | none | FR-CBTX-64 |

**Rule** (`planMove(rows, movedId, afterId)` in `@shared/combat-tracker/rules`, pure; the server and CB1's DM number hint run it). `rows` = movable rows (active, not removed, not riding the owner) by `position`. **(a)** a private moved row (not a PC) takes the anchor's number (top: the first other numbered row's). **(b)** a PC (hidden ones too: a reveal never shows a monster's number on a PC) keeps its number, lowered to the nearest PC above the drop spot and raised to the nearest PC below; private rows above it with a lower number, or below it with a higher one, take that number. Changed numbers null `initRollId`; no roll, no log line. Then `tieOrder` 1…k on every movable row with the arranged number, in the dropped order (others keep theirs; removed rows keep theirs), then `rerank`. Order everywhere: `compareOrder` = initiative desc → `tieOrder` asc (null after any number) → init bonus → PC → `seq`; riding companions follow their owner (FR-CBT-162).

**Tie order cleared** (FR-CBT-163 (c)): `cbt.setInitiative` and `cbt.rollInitiative` (and Start / add rolls) write `tieOrder: null` on the row; `rerank` clears it on any row riding its owner (turn mode or owner change onto attached). Remove / restore, hide / reveal, death keep it; Next / Prev never re-sort; new combatants start null.

**Events and visibility**

| Event | Changes | DM | Players | Undoable |
|---|---|---|---|---|
| `CombatantMoved {encounterId, combatantId, afterId \| null, initiativeBefore \| null, initiativeAfter}` (new, `src/shared/events/combat-extras.ts`; logged) | `combatant` upserts: the moved row (`initiative`, `initRollId`, `tieOrder`), rewritten tie rows, reranked rows (`position`, `playerPosition`). No `encounter` change (the turn never moves, FR-CBT-164) | full | each changed visible row's redaction (no `tieOrder`, never a monster's number); unchanged redactions dropped; **`quietWhenUnchanged`**: a move players can't see (hidden, fog-hidden, `ownerHidden` row) sends them **no frame** (FR-CBTX-67) | no (drag back) |

- No `TurnChanged`, turn alert, `turnChanged` rule hook, `movedFt` reset or expiry on a move (FR-CBT-164).
- **Server registration:** `combatPolish` feature line (`src/server/features/combat-extras/move.ts`) in the server feature list.
- **Fixtures:** units `cb-ties`, `cb-fog-goblin`, `cb-party` (join `session-sim-12`, sim-11-safe); bundle `combat-polish` (= `session-sim-11` + the three); e2e aliases `cb-reorder-e2e` (`e2e/cb-core.e2e.ts`), `cb-turn-ring-e2e`, `cb-party-e2e`.
- **CON-44** (heavy harness, `con44-cb.test.ts`): `tieOrder` on 46 DM combatant rows → DM +736 B (null) / +635 B (all set), 691,492 B of 1.5 MiB; players 0 B (byte-identical, worst 289,088 B of 512 KiB).

## 138. Sprint 8: drag to reorder initiative — DM client (CB1)

No wire change: the drag and Move up / down send `cbtx.moveCombatant` ([§136](#136-sprint-8-combat-polish-core--cbtxmovecombatant-tie-order-cb0)); records, events and visibility as there. CON-44: 0 B (nothing stored).

| Part | Behaviour | Test IDs | FR |
|---|---|---|---|
| Grip | lucide `GripVertical` at the left of every movable row (active, not removed, not riding its owner; hidden rows too); none on an attached companion. It sits in the 8 px gutter left of the turn marker, so the name line keeps its width. `tabIndex -1` (no new tab stop). Disabled while a move is in flight or not live; no movable row with a number → disabled, Tooltip "Roll initiative first" | `cbtx-init-row-grip` + `data-record-id` | FR-CBTX-62 |
| Drag | primary press + 4 px → the row's block (row + rows riding it) lifts and follows the pointer inside the list; autoscroll within 24 px of the list's edges; pointer capture, no library. Esc, pointer cancel, lost capture, the start spot, a disconnect → nothing sent. Drop → one intent, not optimistic | — | FR-CBTX-62, -69 |
| Drop line | between blocks only, never below the last numbered row, not at the start spot; `data-after` = anchor id or `top`. "→ n" when the drop changes the row's number, the rewritten rows ("Wolf → 17") in a tooltip under the line; both from `planMove` (pure, shared with the server) | `cbtx-init-drop`, `cbtx-init-drop-number`, `cbtx-init-drop-tip` | FR-CBTX-62, -65 |
| Move up / down | first entries of the DM row menu; one block per step (up: anchor = the block two above, top when one above; down: the block below); disabled at the ends, on attached companions, below the last numbered row, in flight / not live | `cbtx-init-row-move-up`, `cbtx-init-row-move-down` + `data-record-id` | FR-CBTX-63 |
| Crossing hint | after the move's ack, round ≥ 1, from the order before and after (client only): crossed the turn row upwards "Goblin now acts before Mira: no turn for it this round", downwards "… acts after Mira: it acts again this round", the moved block holds the turn "Mira's turn goes on; next: Goblin 2" (Next's row, skipping as Next does). Silent info toast | `cbt-init-move-hint` | FR-CBT-165 |
| Players | unchanged: no grip, no items; rows re-sort by `playerPosition` | — | FR-CBTX-68 |

- **Code:** `src/client/dm/features/combat-tracker/{reorder.ts (pure), reorder-drag.tsx, initiative-window.tsx}`, `src/client/dm/features/combat-extras/row.tsx` (`RowMoveItems`). E2E `e2e/cb-reorder.e2e.ts` on `cb-reorder-e2e` (after `cb-core.e2e.ts`, same server).

## 147. Sprint 8: current-turn token highlight — turn ring (CB2)

From [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-108–112 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-166 (#334, #335: OQ-MAP-67 A, OQ-MAP-68 A; seams S1). **Built by `build/cb-turn-ring`**: client only, derived from `turnCombatantId` / `playerTurnCombatantId` and `combatant.tokenId`, already in every snapshot. No record type, field, intent, event, signal, frame or Konva layer (CON-44: 0 B). Amends §26's token overlays row. Data side: [data model §117](../data-model/074-initiative.md#117-sprint-8-current-turn-token-highlight-cb2).

| Seam | Contract | FR |
|---|---|---|
| Token overlay result (`token-overlays.ts`, type only; registry order unchanged) | + `turn {id, hidden?}`; merge (`decorations.ts`): first non-null wins | FR-MAP-108 |
| Mark (`layers/TokensLayer.tsx` `TurnRingMark`, geometry `token-decor.ts` `turnRingGeometry`) | One Konva `Shape` per ringed token, inside its `map-token` group right after the hit area, under the body (moves with a drag and drag previews; dims with the group). `name` = `id`, `id` = token id, attr `hidden` `"true"` \| `"false"`, `listening` false. A ring hugging the shape (circle / square, FR-MAP-26) just outside the selection / target outline: 3 px `accent.success` (`--success`) over FR-MAP-72's casing + a 10 px soft glow; `hidden` → dashed, no glow; cells < 48 px → 2 px, no glow. Static (no animation frame); memoised on its inputs | FR-MAP-109, -111 |
| Combat's `cbt` line (`combat-tracker/token-overlay.ts` `actsThisTurn`) | `turn` on a token bound to the viewer's turn combatant (DM `turnCombatantId`, players `playerTurnCombatantId`) and its `in-owner-turn` companions without a rank of their own (the owner's turn); constant marks `TURN_MARK` / `TURN_MARK_HIDDEN` (`hidden` = the combatant's `hidden` or `ownerHidden`, DM records only; a fog-hidden combatant's `hidden` copy is set, FR-FOG-14). None in round 0, without a started encounter, after End, on a removed or token-less turn | FR-CBT-166, FR-MAP-110 |
| Players | Never a hidden, fog-hidden or `ownerHidden` combatant's ring: its token and its turn id never reach them (FR-CBT-31, ADR-0039) | FR-MAP-110 |
| Canvas query (`e2e/support/canvas.ts` `turnRings(page)`) | `cbt-token-turn` nodes: `id`, `hidden`, `dashed`, `glow`, `listening`, parent group + index, centre and footprint centre | FR-MAP-112 |

- **Tests:** `scenes-map/turn-ring.test.tsx` (`FR-MAP-108 turn mark`: merge, drawn before the body in the token group via a server render, drag preview, `hidden` → dashed, `listening` false, geometry; `FR-MAP-109 small cells`), `combat-tracker/turn-ring.test.ts` (`FR-CBT-166 turn ring per viewer` × DM / P1 / P2: visible, hidden, fog-hidden, `ownerHidden`, in-owner-turn companions, removed, token-less, round 0, after End), server `combat-tracker/turn-ring-sync.test.ts` over real sockets on `cb-turn-ring-e2e` (a whole round of Next incl. the healed fog-hidden Goblin; reconnect; End; leak scans per player); E2E `e2e/cb-turn-ring.e2e.ts` on `cb-turn-ring-e2e`.
- **CON-44:** 0 B.
