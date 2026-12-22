# Data model: gems and Inspiration reroll

Part of the [data model](README.md): the section index and how to add one are there.

## 96. Sprint 7: gems core and campaign feature switches (GM0)

From [campaign-management](../specs/campaign-management.md#8-data-model) FR-CAMP-38 and [gems](../specs/gems.md#8-data-model) FR-GEM-04, -06 (#140, #312, #315; [ADR-0058](../architecture/adr/0058-feature-switches.md)). **Built by `fix/gems-core`**. Protocol side: [protocol §125](../protocol/125-gems.md#125-sprint-7-gems-core-and-campaign-feature-switches-gm0).

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `campaign.features` | + JSON leaf `string[]`, NOT NULL default `[]` (push-safe `ADD COLUMN`) | enabled keys of the feature registry, in registry order; written only by `camp.setFeature`. Wire: `CampaignRecord.features` only when non-empty. The campaign's first JSON leaf | FR-CAMP-38, -39 |
| `character_gems` *(new table, record type `character-gems`)* | `id` PK = FK `entity.id` (a character), `campaign_id` FK, `inspiration`, `fortune`, `combat`, `divine`, `action` int NOT NULL default 0, `updated_at`; index `character_gems_campaign` | one row per character, created on the first award; counts 0–99 (commands); kept while gems are off (OQ-GEM-04 A); no owner copy (OQ-GEM-01 A: `gem.spend` reads `entity.ownerPlayerId`); `updated_at` server-only (not on the wire) | FR-GEM-04, -06, -11 |
| `game_log_entry.superseded_by`, `roll.replaces_roll_id` | unchanged (exist since MVP) | still never written in GM0; GM1's reroll writes them (FR-DICE-62, -63) | FR-DICE-62–67 |
| Log kinds `gem.award`, `gem.spend` | new payload kinds (`kinds.ts`), tagged `gems` | `rollIds: []`, category `other`, `public: true`; removals write no line | FR-GEM-09, -12 |

- **Derived (not stored):** a viewer's `features` (read from `campaign.features` when its snapshot is built).
- **Persisted runtime state:** none beyond the column and the table.
- **Fixtures:** `gems-on`, `gems-awarded` (Mira Inspiration 2, Combat 1, Fortune 1; Brakka Combat 2, Action 3, Divine 1, Fortune 6; Thorn Inspiration 1), `gems-hidden`; bundles `gems`, `gems-hidden`, `gems-e2e`.
- **CON-44:** off 0 B (8 rows at 99 in the DB, frames byte-identical); on +20 B per viewer + 1,754 B for 8 rows at 99 (heavy harness).

## 99. Sprint 7: gems sheet block, counts and Campaign options (GM3)

From [gems](../specs/gems.md#8-data-model) FR-GEM-17, [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-71–76 and [campaign-management](../specs/campaign-management.md#8-data-model) FR-CAMP-42, -43. **Built by `build/gems-sheet`**: client only. Protocol side: [protocol §128](../protocol/125-gems.md#128-sprint-7-gems-sheet-block-counts-and-campaign-options-gm3).

| Item | Where | Rule | Source |
|---|---|---|---|
| Spend confirm (the picked choice), the DM chip Popover, the inline reject text | `GemBlock` component state | never stored or sent; the confirm resets after 4 s or when not `live` | FR-GEM-17, FR-CHARX-76 |
| Off-confirm in Campaign options | `FeatureRow` state | never stored; "Turn off" sends `camp.setFeature {on: false}` | FR-CAMP-42 |
| Sheet section `gem.counts` | `sheet-sections.ts` (append) | reads `character-gems` and `campaign.features` (GM0); no new storage | FR-CHARX-71 |

- **Derived (not stored):** counts of a character without a `character-gems` row = 0; who may spend (DM, or the entity's `ownerPlayerId`).
- **Fixtures:** bundle `gems-ui-e2e` (= `gems-hidden`, for `e2e/gems-ui.e2e.ts`); no new unit. `session-sim-11` gains none (gems off there; seams S13).

## 101. Sprint 7: Inspiration reroll (GM1)

From [gems](../specs/gems.md#8-data-model) FR-GEM-13, -19, [dice-roll-log](../specs/dice-roll-log.md#8-data-model) FR-DICE-62–64, -67 and [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-126, -127 (#140, #315). **Built by `build/gems-reroll`**. Protocol side: [protocol §130](../protocol/125-gems.md#130-sprint-7-inspiration-reroll-gm1). **No table or column change.**

| Field | Change | Rule | Source |
|---|---|---|---|
| `roll.replaces_roll_id` | now written | a reroll's new row names the row it replaced (only the d20 term's dice differ); rows stay immutable | FR-DICE-62 |
| `game_log_entry.superseded_by` | now written | set once (`null` → the reroll's new entry); the old entry is kept | FR-DICE-63 |
| `roll` payload item `replaces?` | new optional `{entryId, total}` | on the reroll's item: the old entry and its item's total ("(reroll, was 7)") | FR-DICE-64 |
| `gem.spend` payload `target?`, `dmPayload` | new optional `target {kind: "entry", id, label ≤ 60, from, to?}` (`null` = a DM-only target); new `dmPayload {target}` | the target's detail takes its audience | FR-GEM-13, -19 |
| `damage-card` payload | + optional `ruled: true` (set by `cbt.applyHit`, +13 B per ruled card) | a reroll replaces `toHit`, sets `crit`; a crit flip moves `damage` to `unusedRolls` (`damage: null`); `ruled` tells the owner a ruling exists (no targets, no outcome) | FR-CBT-88, -126, -127 |

- **Derived (not stored):** `critChanged(card)` (a to-hit card with unused rolls and no damage); `countedRollIds` (stats: entries neither undone nor superseded).
- **Deleted on a crit flip:** the card's `offered` `trigger_use` rows (server-only; the new damage roll offers again).
- **Fixtures:** `gems-rolls` in bundle `gems`; alias `gems-reroll-e2e`.
- **CON-44:** 33 superseded + 33 `replaces` in the 100-entry window → +3,564 B per viewer; 0 B with no reroll.

## 105. Sprint 7: Combat gem (GM2)

From [gems](../specs/gems.md#8-data-model) FR-GEM-25–31 and [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-128, -131, -133, -135 (#140, #315). **Built by `build/gems-combat`**. Protocol side: [protocol §134](../protocol/125-gems.md#134-sprint-7-combat-gem-gm2). **No table or column change.**

| Field | Change | Rule | Source |
|---|---|---|---|
| `roll.replaces_roll_id` | also written by a Combat gem | the maxed part's new row names the row it replaced (picked dice at their faces, every other die and the constant copied) | FR-CBT-128 |
| `damage-card` payload `damage.maxed?`, `damage.extra[i].maxed?` | new optional int[] 1–3 | indices into that part's `dice`, ascending; a gems trace | FR-CBT-128, -131 |
| `damage-card` payload `diceMaxed?` | new optional `true` | the damage was maxed once; a crit flip clears it with the moved damage (FR-CBT-127) | FR-CBT-128 |
| `cbt.attack` `dmPayload.rolls.damage.maxed?`, `rolls.extra[i].maxed?` | new optional int[] 1–3 | copied from the card at apply; the DM's chips read `max`; a gems trace | FR-CBT-131 |
| `gem.spend` payload `target?`, `dice?`, `dmPayload` | `target.kind` + `"card"` (`label` = attack name, `from` / `to` = the card's damage before / after); new `dice? [{part?, faces, from, to}]` ≤ 3; `dmPayload {target, dice?}` | the card's audience (owner's card → payload; DM-made card or hidden attacker → `dmPayload`) | FR-GEM-13, -30 |
| `hp_change.roll_ids` | lists the maxed parts' new rows | apply reads the card's current rows | FR-CBT-133 |

- **Derived (not stored):** the picker's dice faces (from the roll's log line); the level limit (`statBlock.level`: 1 / 2 / 3 dice at 1–5 / 6–11 / 12+).
- **Fixtures:** no new unit; e2e alias `gems-combat-e2e` on `gems`.
- **CON-44:** 29 B a maxed card (33 B with 3 dice); 20 pending maxed → DM +580 B, players +87…+116 B (own cards only); 0 B without a Combat gem.

## 120. Sprint 9: dice + gems lines (FX2)

From [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-91–93, [gems](../specs/gems.md#6-functional-requirements) FR-GEM-41–44, [notifications](../specs/notifications.md#6-functional-requirements) FR-NOTE-74 and [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-94–95 (#338, #339). **Built by `fix/fx-dice-lines`**: no table, column or record type. Protocol side: [protocol §150](../protocol/125-gems.md#150-sprint-9-dice--gems-lines-fx2).

| Field / store | Rule | Source |
|---|---|---|
| `gem.award` payload `count` | 1–10 (was 1–5): one line per net award of a summed `gem.adjust` | FR-GEM-43 |
| A reroll `roll` entry's `payload` / `rollIds` / `dmPayload` (combat to-hit with a pending card) | the new to-hit item + the card's **current** damage items (a maxed part's new roll row: its `rollId`, `dice`, `total` + `mods`); none once a crit flip moved the damage to "not used". `rollIds` = the new to-hit's and the kept items' rolls (their part and offered rolls); `dmPayload.items` keep the kept items' names, aligned. Any other reroll: copied as before | FR-GEM-41, FR-DICE-91 |
| DM quick-award sum | client memory per sheet block: per character + gem, the unsent sum and the sum in flight; dropped when not live or on reload | FR-GEM-43 |
| Popup hold flags | client memory per mounted card: pointer moved on it since it showed, focus inside; cleared on mount / unmount | FR-DICEX-94 |
| Macro editor touched flags | component state per editor: name, expression, Save pressed | FR-DICEX-95 |

- **Derived:** a line's text breakdown joins kept dice with " + " across dropped ones (`groupSegments`, FR-DICE-92); counted rolls (FR-DICE-67) now leave out a maxed card part's pre-max roll after a reroll.
- **Fixtures:** no new unit; bundle `fx-dice-e2e` (= `gems-reroll-e2e`, `e2e/fx-dice.e2e.ts`). `session-sim-13` lines: none needed (the walkthrough runs on `session-sim-12`).
- **Persisted runtime state:** none.
- **CON-44:** 0 B (no new record or field; a reroll line's items are as many or fewer than before).
