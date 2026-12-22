# Data model: themes and the kit rounds

Part of the [data model](README.md): the section index and how to add one are there.

## 131. Sprint 12: theme switch (T1)

From [theme-system](../specs/post-mvp/theme-system.md#8-data-model) §8 (DM #351, #353). **Built by `build/theme-switch`**. Protocol side: [protocol §167](../protocol/167-themes.md#167-sprint-12-theme-switch-t1). **No table, column, record type or wire field.**

| Browser state | Store | Rule | Source |
|---|---|---|---|
| Theme | `localStorage` `pp.theme.v1` = `{theme: "default" \| "gilt"}` (zod `ThemePref`); per browser, shared by both clients and every campaign; never sent | missing / invalid / blocked → `default` (the boot script warns once); a blocked write → page memory, one warning; the new key OQ-THEME-08 A allows (FR-SHELL-76) | FR-THEME-03 |

- **Derived (client, not stored):** `data-theme` on `<html>` (none for Default), from the entry at boot and on each pick.
- **Fixtures:** none.

## 132. Sprint 12: Gilt & Stone (T2)

From [theme-system](../specs/post-mvp/theme-system.md#8-data-model) §8 (DM #351, #353). **Built by `build/theme-gilt`**. Protocol side: [protocol §168](../protocol/167-themes.md#168-sprint-12-gilt--stone-t2). **No table, column, record type or wire field.**

- **Derived (client, not stored):** the Gilt & Stone look, from `data-theme="gilt"` on `<html>` (`@ui/themes/gilt.css`); its extra tones are `--gs-*` custom properties on `<body>` (contrast-tested).
- **Fixtures:** unit `theme-round-3` (`combat-1` stepped on two rounds with Next: round 3, Wolf's turn; steps turns, so not in `session-sim-13`); bundle `theme-gilt` = `combat` + `combat-1` + `theme-round-3` + `rolls-1` (Mira's full sheet, the Goblin and the Elite Goblin's sheets from session-sim).

## 133. Sprint 12: Gilt & Stone default, Simple Dark (T3)

From [theme-system](../specs/post-mvp/theme-system.md#6-functional-requirements) FR-THEME-01, -03 T3 notes (DM #355; amends §131). **Built by `fix/theme-default`**. Protocol side: [protocol §169](../protocol/167-themes.md#169-sprint-12-gilt--stone-default-simple-dark-t3). **No table, column, record type or wire field.**

| Browser state | Store | Rule | Source |
|---|---|---|---|
| Theme | `localStorage` `pp.theme.v1` = `{theme: "default" \| "gilt"}`, unchanged shape; `default` = Simple Dark | missing / invalid / blocked → **`gilt`** (was `default`); invalid / blocked warn once; stored values need no migration | FR-THEME-03 |

- **Derived (client, not stored):** `data-theme` on `<html>`: `gilt` with no stored choice; none for Simple Dark.

## 134. Sprint 13: kit parts (K0)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (DM #355, #356). **Built by `fix/kit-parts`**. Protocol side: [protocol §170](../protocol/167-themes.md#170-sprint-13-kit-parts-variants-as-data-dialog-title-bar-k0). **No table, column, record type or wire field.**

- **Derived (client, not stored):** `medallionOf(name, imageAssetId?, colour?)` → `{letter, imageAssetId, colour}`; `medallionInk(colour)`; `hpFill(cur, max)` (0–100 %) and `hpBarMode` (`bar` \| `band` \| none); the HP bar's band = the given band, else `healthBand(cur, max)` (FR-CBT-26).
- **Fixtures:** none.

## 135. Sprint 13: Game log rows (K1)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (DM #355, #356). **Built by `build/kit-log`**. Protocol side: [protocol §171](../protocol/171-kit-windows.md#171-sprint-13-game-log-rows-roll-popup-totals-k1). **No table, column, record type or wire field.**

- **Derived (client, not stored):** `rowAction(entry)` → `{actor, text}`, `resultOutcome(item, category)`, `rowResults(entry)` (one `{rollId, label, total, outcome}` per run), `rowBadges(segments)`, `copyText(segments)` (`@shared/dice-roll-log/row`); `rowTime(at)` "HH:MM" local (`logic.ts`).
- **Fixtures:** unit `kit-log-rolls` (player-1 rolls as Mira, physical: "Longbow attack" 1d20+9 natural 20 = 29, "Longbow damage" 2d8+4 = 16, "Healing Word" 1d4+3 seeded); bundle `kit-log` = `theme-gilt` + `kit-log-rolls`. CON-44 (measured): DM 32 142 B, P1 16 266 B, P2 14 763 B (`theme-gilt` 30 164 / 14 339 / 12 836).

## 136. Sprint 13: Initiative rows (K2)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (FR-KIT-24 – -26). **Built by `build/kit-initiative`**. Protocol side: [protocol §172](../protocol/171-kit-windows.md#172-sprint-13-initiative-rows-on-the-kit-grid-k2). **No table, column, record type or wire field.**

- **Derived (client, not stored):** `medallionColour(store, combatant)` = `CREATURE_COLORS[token.creatureType]` of the combatant's token the viewer holds, else null (muted); `tailText(ac, moved)`, `tailFolds(widths)` (DM); `pcHp(character)` = `{hpCurrent, hpMax ?? statBlock.hpMax}` from the character the player holds (own: full; others: ADR-0063's whitelist).
- **Fixtures:** bundle `kit-initiative` (existing units only).

## 137. Sprint 13: compendium, Party status, Creatures, sheet header (K4)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (DM #355, #356). **Built by `build/kit-library`**. Protocol side: [protocol §173](../protocol/171-kit-windows.md#173-sprint-13-compendium-table-stat-block-card-party-cards-creatures-sheet-header-k4). **No table, column, record type or wire field.**

- **Derived (client, not stored):** `pcLine(c)` "Level 5 Fighter · Human" (`party-board/summary-logic.ts`, from the character record or the other-player whitelist's `level` / `className` / `species`; species left out when absent) → `SummaryPc.line`; `CreatureRow.creatureType` (`creatureTypeOf`, monsters only) → the Creatures medallion colour `var(--creature-<type>, <hex>)`.
- **Fixtures:** bundle `kit-library` = `theme-gilt` + `cmp-srd-mini` + `cp-srd` + `pet-owlbear` (existing units). CON-44 (measured): DM 31 064 B, P1 15 165 B, P2 12 836 B.

## 138. Sprint 13: notices and the damage card (K3)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (FR-KIT-55 – -66). **Built by `build/kit-notices`**. Protocol side: [protocol §174](../protocol/171-kit-windows.md#174-sprint-13-notices-and-the-damage-card-on-the-kit-grid-k3). **No table, column, record type or wire field.**

- **Derived (client, not stored):** `relativeTime(createdAt, now)` and `leadName(text, playerName)` (FR-KIT-56); the toast lead from `byPlayerId` → the held `player` record's name + `colorKeyOf` colour (FR-KIT-55); `dmTurnCardFor(frame, store)` = "‹name›'s turn" of the frame's `encounter.turnCombatantId` (FR-KIT-59); `toHitOutcome(natural)` (FR-KIT-63).
- **Client memory (not stored):** `ToastState.turn` `{text, seq, remaining}`: the DM's turn card, 4 s, lost on reload (FR-KIT-59).
- **Fixtures:** units `kit-notices-applied`, `kit-notices` (existing record types); bundle `kit-notices`.
## 139. Sprint 13: stat-block window (K7)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (FR-KIT-100 – -107). **Built by `build/kit-statblock`**. Protocol side: [protocol §175](../protocol/175-kit-polish.md#175-sprint-13-stat-block-window-k7). **No table, column, record type or wire field.**

- **Client-only state:** the stat-block window's `StatBlockTarget {definitionId, combatantId?, entryId?}` in memory (`useStatBlockTarget`); lost on reload (`restoreOpen: false`).
- **Derived (client, not stored):** the binding (`boundCombatant`: the target's combatant while active, not removed, in the started encounter); the type line (`typeLine`); the plain roll expressions (`plainAttackExpressions`: to-hit, damage parts joined).
- **Fixtures:** bundle `kit-parity` = `theme-gilt` + `kit-log-rolls` (K1) + `combat-hit`, `combat-pending`, `cbtx-effects`, `cbtx-temp` (K2) + `cmp-srd-mini`, `cp-srd`, `pet-owlbear` (K4) + `kit-notices-applied`, `kit-notices` (K3); existing units only, one comment per track. CON-44 (measured): DM 51 751 B, P1 24 296 B, P2 20 519 B.
## 140. Sprint 13: kit polish (K9)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (K6 gaps 3, 4, 6, 9, 13 and the Notifications window; #360). **Built by `build/kit-polish-init`**. Protocol side: [protocol §177](../protocol/175-kit-polish.md#177-sprint-13-kit-polish-initiative-bars-and-pending-lines-medallion-fill-toasts-notifications-cards-stat-block-labels-k9). **No table, column, record type or wire field.**

- **Derived (client, not stored):** the Medallion's `data-tone="neutral"` (no colour, no portrait); the tail fold at the fixed 120-px track (`tailFolds`).
- **Fixtures:** bundle `kit-parity` appends `dicex-request-open` (K9: player-1's pending Perception prompt for the toast and Notifications walkthrough); existing unit. CON-44 (measured): DM 54 180 B, P1 25 087 B, P2 21 312 B.

## 141. Sprint 13: kit round 3, wide sheet, compendium rows, top bar (K13)

From [kit-parity](../specs/post-mvp/kit-parity.md#8-data-model) §8 (round-2 gaps 3, 4, 5, 9 and §5; DM #363). **Built by `build/kit-round3-sheet`**. Protocol side: [protocol §178](../protocol/175-kit-polish.md#178-sprint-13-kit-round-3-wide-sheet-compendium-rows-top-bar-k13). **No table, column, record type or wire field.**

- **Derived (client, not stored):** the sheet's `wide` (`isWideSheet(clientWidth, paddingX)`: the body's content width ≥ `SHEET_WIDE_PX` 560, as its `@container/sheet` query; `SheetWide` context) and the tab strip's `fadeOf({prev, next})` (`start` \| `end` \| `both`).
- **Fixtures:** unit `kit-mira-spells` (character-sheet-full; requires `char-mira-full`): Mira's spellcasting WIS with two 1st-level slots, one used (`char.useResource`), and Hunter's Mark (level 1, concentration, 1d6 force). Bundle `kit-round3` = `theme-gilt` + `kit-mira-spells` + `cbtx-effects` + `cmp-srd-mini` + `cp-srd` + `pet-owlbear` + `dicex-request-open`; bundle `kit-parity` appends `kit-mira-spells` (K13 comment). CON-44 (measured): `kit-round3` DM 38 745 B, P1 17 712 B, P2 15 070 B; `kit-parity` DM 54 495 B, P1 25 402 B, P2 21 312 B (+315 B for the DM and Mira's owner, 0 B for player-2).
