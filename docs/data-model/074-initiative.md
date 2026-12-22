# Data model: Initiative window, sides, turn highlight

Part of the [data model](README.md): the section index and how to add one are there.

## 74. Sprint 5: Initiative trigger chips, Effect… source, one Invisible (W4)

From [combat-extras](../specs/combat-extras.md#8-data-model) FR-CBTX-54–56 and [fog-of-war](../specs/fog-of-war.md) FR-FOG-59. **Built by `fix/init-chips-effect`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent. Protocol side: [protocol §95](../protocol/095-initiative.md#95-sprint-5-initiative-trigger-chips-effect-source-one-invisible-w4).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| Chip row fit | derived per render | `fitChipRow` → effect chips shown, tier, icon-only triggers, second line | each client its own rows (players: what FR-MOD-55 sends) | FR-CBTX-54 |
| Second-line hold | client memory, per row | the name line's width when the row wrapped | — | FR-CBTX-54 |
| Effect… default source | derived on open | `defaultEffectSource(rows, turnCombatantId, targets)` → id + `turn` \| `target` \| `none` | DM only | FR-CBTX-55 |

## 79. Sprint 5: ally side client (R4)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-98–104 (#252). **Built by `build/combat-sides`**: no table, column or record type (R0's `combatant.side` / `public_side` and `encounter_entry.side`, [§66](021-combat-extras-and-damage.md#66-sprint-5-combat-core-r0)). Protocol side: [protocol §101](../protocol/095-initiative.md#101-sprint-5-ally-side-client-r4).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| Side chip / token badge | derived per render (`sideChip`) | DM: true side, shown when ≠ the kind's default or secret (`sideOf ≠ publicSideOf`, dashed); players: their redacted `side` when ≠ the kind's default | each client what it holds | FR-CBT-104 |
| Encounter rating | derived (`rateEncounter`) | enemy entries' CRs → rating, XP, total CR; friendly entries listed; all friendly → "—" | DM only | FR-CBT-102 |
| Builder draft entry | client memory until the debounced PUT | `{definitionId, quantity, hpMode, side}`, keyed per definition + side | DM only | FR-CBT-98 |
| "Secret" tick | client memory per open menu | default off | DM only | FR-CBT-104 |

- **Fixtures:** `enc-friendly` (bundles `late-damage`, `session-sim-9`). **Snapshot size** (CON-44): +0 B (no new field; §66 measured `side` + `publicSide` on every combatant and entry).

## 88. Sprint 6: Initiative rows (WF4)

From [combat-extras](../specs/combat-extras.md#8-data-model) FR-CBTX-57, -58 and [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-125. **Built by `fix/init-rows-s6`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent. Protocol side: [protocol §111](../protocol/095-initiative.md#111-sprint-6-initiative-rows--whole-names-whole-trigger-chips-nothing-below--n-more-wf4).

| Derived (not stored) | Where | Rule | Audience | Source |
|---|---|---|---|---|
| Name-line fit | per render, per row | `fitNameLine` → chips' room, side chip + chips on a second line, name wraps | each client its own rows | FR-CBTX-57 |
| Initiative body cap | per render | `listClip(natural, avail)`, `avail` from `windowRect` for the uncapped content | each client | FR-CBT-125 |

- **Fixtures:** none new (session-sim-9: Goblin Ambush running, "Escort to the Ford" planned, Mira's Searing trigger).

## 117. Sprint 8: current-turn token highlight (CB2)

From [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-108–112 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-166. **Built by `build/cb-turn-ring`**: no table, column, record type or payload change. Protocol side: [protocol §147](../protocol/095-initiative.md#147-sprint-8-current-turn-token-highlight--turn-ring-cb2).

- **Derived (not stored):** the ringed tokens per client = the token bound to its turn combatant (DM `turnCombatantId`, players `playerTurnCombatantId`) + those of its `in-owner-turn` companions; dashed (DM) = that combatant's `hidden` / `ownerHidden`.
- **Fixtures:** no new unit; bundle `combat-polish`, e2e alias `cb-turn-ring-e2e` (CB0); `session-sim-12` unchanged.
- **Persisted runtime state:** none.
- **CON-44:** 0 B.
