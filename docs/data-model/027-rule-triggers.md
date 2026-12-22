# Data model: rule triggers

Part of the [data model](README.md): the section index and how to add one are there.

## 27. Sprint 3: rule triggers core (R0)

From [effect-modifiers](../specs/effect-modifiers.md#82-records) sprint 3 (MOD, `complete`; gate 1 #207–#209; [ADR-0043](../architecture/adr/0043-rule-triggers.md)). **Built by `fix/rt-core`** (R0, schema lock 2nd after V0): the tables, columns and zod below (drizzle push, push-safe defaults). No command writes the trigger tables yet (R4), and `rule-trigger` is not registered (R4 registers it lazy), so **nothing new reaches any wire**. Protocol side: [protocol §40](../protocol/040-rule-triggers.md#40-sprint-3-rule-triggers-core-r0).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `rule_trigger` (new; record type `rule-trigger`, lazy) | see below | — | DM full; owner player their characters' rows, campaign preset ids redacted to `{name}`; definition rows DM only | [FR-MOD-32, -47](../specs/effect-modifiers.md#6-functional-requirements) |
| `trigger_use` (new; **server-only**, no record type) | see below | — | never sent | FR-MOD-37, -38, -42 |
| `effect_preset` | + `origin_key` (text ≤ 40 \| null, soft → built-in key). `mod.putPreset` accepts only a built-in key; absent on a replace = kept; never with `key` | null | as the row (`effect-preset`) | [FR-MOD-36](../specs/effect-modifiers.md#6-functional-requirements) |
| `hp_change` | + `trigger_parts` (**JSON leaf** ≤ 4 `{triggerId, name ≤ 40, value ≥ 0, multiplier, type \| null, forced}`) | `[]` | DM only (`hp-change` is `audience: dm`) | FR-MOD-38, -48 |
| damage card payload (`damage-card`) | `damage.triggers?` ≤ 4 `{triggerId, label ≤ 40, value, expression ≤ 20, rollId, type \| null, auto?, ask? ≤ 60, marked? ≤ 40, hurt?, untick?}` (`CardTriggerPart`); not in `total`; the to-hit part takes none | absent; old cards parse | as the card | FR-MOD-19, -37 |
| `game_log_entry.payload` (`roll` items) | `mods[]` + `dice?` (≤ 20 ints, expression order), `type?`; item + `offered?` ≤ 4 `{label \| null, value, expression ≤ 20, rollId, type \| null, auto?, dice?}` (`RollOfferedPart`), not in `total` *(S7: an untyped part takes the attack's type, FR-MOD-69, §96)* | absent | label null for a non-`public` trigger | FR-MOD-19 |
| `game_log_entry.dmPayload` (`roll`) | items + `offered? [{triggerId, label}]`; `mods[]` names an effect **or** a trigger (`{effectId \| triggerId, label}`); entry + `notes?` ≤ 4 × 80 | absent | DM only | FR-MOD-19, -34, -37 |
| `game_log_entry.payload` / `dmPayload` (`cbt.attack`) | `payload.parts?` ≤ 4 `{label \| null, value, type \| null}` (inside `damage`); `dmPayload.parts? [{triggerId, label, rolled, forced?}]`, `acMods? [{effectId, label, value}]`, `defense? {level, label}` | absent | DM facts in `dmPayload` only | FR-MOD-20, -24, -25, -48 |

### Rule trigger (`rule_trigger`, record type `rule-trigger`) — owner [effect-modifiers](../specs/effect-modifiers.md#82-records)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `seq` DB-assigned (`ruleTriggerSeqNext`), unique | MOD §8.2 |
| characterId, definitionId | ID → Entity (`ON DELETE CASCADE`) \| null, ×2 | Exactly one set: zod (`RuleTriggerRecord`) + commands, **no CHECK** (a CHECK makes drizzle-kit push rebuild the table, as `effect`) | FR-MOD-32 |
| ownerPlayerId | ID → Player \| null | Copy of the character's owner; null on definition triggers | FR-MOD-47 |
| name | text 1–40 | Part label | FR-MOD-32 |
| enabled, public | bool (default true), bool | `public` default: character on, definition off (commands) | FR-MOD-47 |
| rule | **JSON leaf** `TriggerRule` (MOD §8.4) | `@shared/effect-modifiers/triggers` | FR-MOD-33 |
| updatedAt | timestamp | `ctx.clock`; no `createdAt` | MOD §12 |

Indexes `rule_trigger_character` (`campaign_id`, `character_id`), `rule_trigger_definition` (`campaign_id`, `definition_id`). Caps 6 / character, 4 / definition, 40 / campaign: commands (R4).

### Trigger use (`trigger_use`, server-only) — owner effect-modifiers

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, encounterId, seq | ID, ID → Campaign, ID → Encounter, int | `seq` DB-assigned (`triggerUseSeqNext`) | MOD §8.2 |
| triggerId, ownerCombatantId | ID → Rule trigger (`ON DELETE CASCADE`), ID → Combatant | The owner's combatant in that encounter | FR-MOD-42 |
| window | text ≤ 48 | `t:<round>:<turnCombatantId>` \| `r:<round>` \| `e` \| `f` | FR-MOD-42 |
| state | `offered` \| `used` (`TRIGGER_USE_STATES`) | zod / commands (text enum, no CHECK) | FR-MOD-37, -38 |
| cardId, rollId, part | soft ID ×2, int \| null | Offer: card + index in `damage.triggers`; `roll` event: its roll | FR-MOD-37, -43 |
| targetId, hpChangeId, value, multiplier, forced | soft ID ×2, int \| null, text \| null, bool (default false) | Set while `used` from an apply | FR-MOD-38, -40 |
| featureId | text \| null | `every.feature` spent (refunded on undo) | FR-MOD-41 |
| createdAt, updatedAt | timestamp | `ctx.clock` | MOD §8.2 |

Indexes `trigger_use_charge` (`trigger_id`, `owner_combatant_id`, `encounter_id`, `window`, `state`), `trigger_use_card` (`card_id`), `trigger_use_hp_change` (`hp_change_id`).

- **Redaction (FR-MOD-47, fail closed):** the registry record carries server-only `presetRefs` (built with the row: per non-built-in preset ref of the rule, `{own: true}` for the trigger's own character's preset, else `{name}` of the campaign preset); `dmRedact` strips it. A player's copy keeps built-in keys and own preset ids; every other ref (incl. a deleted preset) becomes `{name}` ("Missing preset" if gone).
- **Snapshot size** (CON-44, #208; MOD's `con44.test.ts`): heavy harness + every MOD §12 R row at max length (tier-2 modifiers on 16 presets and 12 effects, `originKey` on every preset, 1 max offer with settle facts on 20 pending cards, `offered` (20 dice) + DM name on 30 attack roll entries, a typed part on the outcome lines): DM 672,416 → 710,459 B (**+38,043**; 338,117 B left of 1 MiB; bound ≤ 40 KiB), players max 293,985 B (+13,408…+13,794; bound ≤ 20 KiB). Not in MOD §12's table: `hp_change.triggerParts` with 1 max part on every applied row, DM **+5,040** (players 0). `rule-trigger` at the campaign cap (40 rows, 1 `row` filter each): in no snapshot; DM load ack 41,615 B (1,040 B/row; bound ≤ 48 KiB), a player's own rows ≤ 10,004 B. Worst card (6 max mods on both rolls, 4 max offers, 50 dice): 4,353 B > the kind's 4 KB cap; 3 offers 3,975 B (R10 drops offers from the last).

## 30. Sprint 3: rule-trigger engine (R4)

From [effect-modifiers](../specs/effect-modifiers.md#82-records) sprint 3. **Built by `build/rule-triggers`** (R4): no schema change; who writes §27's rows now. Protocol side: [protocol §43](../protocol/040-rule-triggers.md#43-sprint-3-rule-trigger-engine-r4).

| Row / leaf | Written by | Notes | Source |
|---|---|---|---|
| `rule_trigger` | `mod.putTrigger` (insert / replace), `mod.deleteTrigger`, `addTriggerFromPreset` (caller's transaction), the owner-change hook (`owner_player_id`) | Caps by command; `public` default character on / definition off; `updated_at` from `ctx.clock` | FR-MOD-32, -45–47 |
| `trigger_use` (hit) | `cbt.attack` / `cbt.rollDamage` after the card exists: one `offered` row per card part (`card_id`, `roll_id`, `part`, `window` = the trigger's key at the roll, `owner_combatant_id` = the card's attacker); `cbt.applyCard` (MOD apply hook) → `used` + `target_id`, `hp_change_id`, `value` (after multiplier), `multiplier`, `forced`, `feature_id` (spent); `cbt.undo` → back to `offered`, those fields cleared | Two cards in one window both carry the offer; the first apply spends the charge. Unassigned offers stay `offered`. A dropped offer (card cap) has no row | FR-MOD-37, -38, -41, -42 |
| `trigger_use` (roll) | the roll hook: `used` at once, `roll_id`, windowed frequencies in combat only | Never undone (rolls are facts) | FR-MOD-43 |
| `creature_sheet.features[].used` | apply (`every.feature`, +1) and its undo (−1), via CHARX's counter helpers + `writeSheet` (MOD's interim `feature-uses.ts` until R3's `spendFeatureUse` / `refundFeatureUse`) | Not on `force` | FR-MOD-38, -41 |
| `hp_change.trigger_parts` | `cbt.applyCard` (apply hooks' `triggerParts`) | `{triggerId, name, value, multiplier, type, forced}` | FR-MOD-38, -48 |
| `notification` kind `mod-trigger` | the reminders line on Next | payload `{triggerName, creatureName, encounterId, text}`; info rows (History) | FR-MOD-44 |
| damage card `mode` | `cbt.attack` | Now the to-hit roll's final mode (was the requested one) | FR-MOD-37 |

- **CON-44:** no new record type or snapshot field (R0 measured every R row: [§27](#27-sprint-3-rule-triggers-core-r0)). `mod-trigger` reminders are small info rows (≈ 0.4 KB each) in the notifications window like any info card.

## 35. Sprint 3: trigger presets + fixtures (R5)

From [effect-modifiers](../specs/effect-modifiers.md#82-records) sprint 3. **Built by `build/trigger-presets`** (R5): no schema change, no new record type. Protocol side: [protocol §48](../protocol/040-rule-triggers.md#48-sprint-3-trigger-presets--fixtures-r5).

| Row / leaf | Change | Source |
|---|---|---|
| `effect_preset.modifiers` | 1–6 for character presets; **0–6 for campaign presets** (0 = a mark, named by a `targetMarked` filter); zod `EffectPresetRecord` refines it | FR-MOD-05 (#209) |
| `effect.modifiers` of a `hunters-mark` effect | `[]` for new applies (the built-in is a mark); rows applied before keep their +1d6 | FR-MOD-05, OQ-MOD-27 |
| `rule_trigger.rule` | `on: roll` with `every: {feature}` no longer parses (`TriggerRule`); hit triggers unchanged | #223 |
| `trigger_use` (roll) | unchanged; the part's `roll_id` is a manual row when a `t:` group was sent | FR-MOD-18, #224 |

- **Fixtures:** `trg-thorn` writes Thorn's `classes` (derived `level` 5, `className` Rogue) and one `rule_trigger`; `trg-monsters` two definition `rule_trigger` rows (the Wolf's on an imported definition, keyed per campaign).
- **CON-44:** unchanged (no new record or field; `rule-trigger` is lazy, [§30](#30-sprint-3-rule-trigger-engine-r4)).

## 43. Sprint 3: rule-trigger combat parts (R7)

From [effect-modifiers](../specs/effect-modifiers.md#8-data-model) (MOD slice R7). **Built by `build/mod-combat-parts`**: no new table, column or record type. Protocol side: [protocol §57](../protocol/040-rule-triggers.md#57-sprint-3-rule-trigger-combat-parts-r7).

- **Damage card payload** (`damage-card` notification): `damage.triggers[].marked` = a built-in key or the campaign mark's **name** (≤ 40; was the preset id). Cards stored before keep an id; the popup then finds no mark (the DM ticks by hand).
- **Damage card text**: + the offers suffix (≤ 280 chars total, count fallback).
- **`cbt.attack` log line**: payload `parts[].multiplier?` (`half` \| `none` \| `double`; absent = normal); `dmPayload.parts[].set?: true` (the DM edited the value). Old rows parse.
- **Fixtures:** `trg-brakka`'s "Rage" preset now has `usesFeatureId` → Brakka's "Rage" feature row (3 uses, tier 3).
- **Derived (client):** popup defaults `settleTriggers` (default target, tick, hint).
- **CON-44:** no new rows; a line part grows ≤ 21 B (`"multiplier":"double"`) and a DM part ≤ 11 B (`"set":true`), inside R's measured +5,730 B line bound; card `marked` ≤ 40 either way.

- **Snapshot size** (CON-44): every snapshot carries the campaign's rows (not lazy): 7 max-length rows = 2,157 B DM, the same bytes in each player frame; heavy DM 674,580 B ([protocol §52](../protocol/052-dice.md#52-sprint-3-dice-looks-d2)).

## 55. Sprint 4: trigger state (S4-3)

From [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) (FR-MOD-53, -54); [ADR-0049](../architecture/adr/0049-trigger-state.md). **Built by `build/trigger-state`**: MOD now writes the `trigger_state` rows of [§51](021-combat-extras-and-damage.md#51-sprint-4-rules-core-s4-0); no schema change. Protocol side: [protocol §72](../protocol/040-rule-triggers.md#72-sprint-4-trigger-state-s4-3).

- **Rows:** one per (enabled trigger, owner combatant) of the started encounter: every active combatant (a removed one keeps its rows), a PC → its character's triggers, a monster → its definition's triggers, one row per combatant. `characterId` / `ownerPlayerId` copy the trigger's (null / null for monsters), `name` / `on` the trigger's.
- **Derived:** `armed` = `requires` met by the owner's active effects (origin match, FR-MOD-36); `charge` = `waiting` while an `ownTurn` filter fails, else `used` iff a `used` `trigger_use` row holds the current window key of a `turn` / `round` / `encounter` trigger, else `ready`; `featureId` = `every.feature`.
- **Written** only by `triggerStates` in the causing transaction (paths: protocol §70); `updatedAt` from `ctx.clock`, ids from `ctx.ids`. Deleted at End, with their trigger (listed before the FK cascade), never on combatant remove. Crash: rows commit with the use row / effect / turn they follow, or not at all.
- **CON-44:** no new bytes beyond §51's measured rows (≤ 428 B/row). `rules-effects` vs `rule-triggers` with CJK names, every state row counted: DM +4,290 B (trigger-state 2,555), player-1 +1,920 B (1,234), player-2 +765 B (499); within MOD's bounds (192 KiB DM / 60 KiB per player).
