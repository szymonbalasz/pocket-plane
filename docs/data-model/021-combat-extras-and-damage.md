# Data model: effects, combat play state, rules core, damage

Part of the [data model](README.md): the section index and how to add one are there.

## 21. Sprint 1: effect and combat play state

From [combat-extras](../specs/combat-extras.md) (CBTX, `complete`, #178; [ADR-0035](../architecture/adr/0035-combat-rule-hooks.md) "Refines ADR-0009"). **Built (fix/cbtx-core):** the `effect` table (`effect` in `src/server/db/schema.ts`, drizzle push), the play-state columns ([§11](009-scenes.md#11-scenes-entity) entity, [§17](014-combat.md#17-combat-encounter-combatant-combat-log-entry) combatant + combat log entry), the zod record + player redaction (`@shared/combat-extras/schemas`), conditions (`@shared/combat-extras/conditions`), `deathStateOf` (`@shared/combat-extras/rules`). **Built (build/combat-extras):** the `effect` record type (`src/server/features/combat-extras/records.ts`, registered in CBTX's own `index.ts`) and every writer (`cbtx.*` commands, `hpRules`, the combat rule hooks, the token-changed hook). Protocol side: [protocol §32](../protocol/032-combat-extras.md#32-sprint-1-combat-extras).

### Effect (`effect`, record type `effect`) — owner [combat-extras](../specs/combat-extras.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `seq` DB-assigned (`effectSeqNext`, CON-20) | CBTX §8 |
| kind | `condition` \| `custom` \| `concentration` | | [FR-CBTX-03](../specs/combat-extras.md#6-functional-requirements) |
| condition, level | key \| null, int 1–6 \| null | Condition iff kind `condition` (15 keys, `CONDITIONS`); level iff `exhaustion` | FR-CBTX-03/04 |
| label | text 1–40 \| null | Kinds `custom` / `concentration` (trimmed, no control chars); null for conditions | FR-CBTX-04/09 |
| targetCombatantId, targetCharacterId | ID → Combatant (`ON DELETE SET NULL`) \| null, ID → Entity \| null | **Exactly one**: monsters → combatant, PCs → character. Checked by zod (`EffectRecord`) and the commands; no CHECK constraint (it makes drizzle-kit push rebuild every table) | CBTX §8 |
| encounterId, sourceCombatantId, sourceName | ID → Encounter \| null, ID \| null, text \| null | Copies at the time; source a plain id | FR-CBTX-05 |
| concentrationId | ID → Effect (`ON DELETE SET NULL`) \| null | Linked effects end with it | [FR-CBTX-10](../specs/combat-extras.md#6-functional-requirements) |
| durationRounds, endsRound, anchorCombatantId | int 1–100 \| null, int \| null, ID \| null | `endsRound = max(round, 1) + durationRounds`; ends at the start of the anchor's turn in `endsRound` | [FR-CBTX-05](../specs/combat-extras.md#6-functional-requirements) |
| secret, hidden | bool ×2, default false | `hidden` = copy of the target's bound combatant `hidden` | FR-CBTX-13, FR-CBTX-31 |
| endedAt, endedReason, endedRound, endedTurnId, endedByHpChangeId | timestamp \| null, `removed` \| `expired` \| `replaced` \| `concentration` \| `incapacitated` \| `save-failed` \| `down` \| `encounter-ended` \| null, int \| null, ID \| null ×2 (plain ids) | **Soft end** (Prev and undo restore); `endedAt` iff `endedReason` | FR-CBTX-06/07/22 |
| createdAt, updatedAt | timestamp | `ctx.clock` | CBTX §8 |
| *(sprint 2, built, fix/mod-core)* modifiers, presetKey | JSON leaf Modifier[] 0–6 (default `[]`), text ≤ 40 \| null | `custom` effects only; players get them on PC effects only, `presetKey` built-in keys only ([§23](023-effect-modifiers.md#23-sprint-2-effect-modifiers-tier-1)) | [FR-MOD-03/21](../specs/effect-modifiers.md#6-functional-requirements) |

- **Constraints the DB enforces:** partial unique indexes on rows with `ended_at is null`: one `concentration` per target (`effect_one_concentration_combatant`, `…_character`), one `condition` per (target, key) (`effect_one_condition_combatant`, `…_character`); one index per target side because SQLite treats nulls as distinct. Indexes on campaign, encounter, each target, concentration; `seq` unique.
- **Visibility** ([FR-CBTX-31](../specs/combat-extras.md#6-functional-requirements)): DM full; players **hidden** if `secret`, `hidden` or ended, else **redacted** `{id, kind, condition, level, label, targetCombatantId, targetCharacterId, encounterId, endsRound}` (`PlayerEffectRecord`, `redactEffect`, `effectVisibleToPlayers`). Snapshot: active effects only, not windowed (capped by FR-CBTX-04: ≤ 20 per target, ≤ 300 per campaign).
- **Play state** ([§11](009-scenes.md#11-scenes-entity), [§17](014-combat.md#17-combat-encounter-combatant-combat-log-entry)): `combatant.tempHp` (monsters; never to players), `entity.tempHp`, `deathSuccesses`, `deathFailures` (characters; DM + owner; others get the derived `deathState`, and since [ADR-0063](../architecture/adr/0063-party-hp-visibility.md) `tempHp`, never the counters), `hp_change.tempBefore` / `tempAfter` / `deathBefore` / `deathAfter` / `noteIds`.
- **Derived** (never stored): `deathState` (FR-CBTX-19), rounds left (`endsRound − round`), bar fraction / tone, concentration DC, whether a PC is skipped (dead).
- **Snapshot size** (CON-44): the heavy scenario carries 40 active effects (6 concentrations + 6 linked on PCs, 20 monster conditions, 4 secret, 4 hidden) + 20 soft-ended, max-length labels and UUID ids: ≈ 700 B per effect DM, ≈ 280 B player (CBTX §12 estimated 300 / 200 B with short strings). DM 746 KB (ceiling 768 KiB; effects 28 KB), each player ≈ 270 KB (512 KiB). At ≈ 700 B the 300-effect cap alone would add ≈ 210 KB to the DM frame. With the record type registered (build/combat-extras): DM 745,846 B (728.4 KiB; effects 40 rows, 28 KB), each player ≈ 263 KiB (effects 32 rows, 9 KB); only active effects are state (ended ones are history).

## 22. Sprint 2: combat (P2a)

From the sprint-2 "Shared changes" of [combat-tracker](../specs/combat-tracker.md#14-dependencies), [combat-extras](../specs/combat-extras.md#14-dependencies), [entities](../specs/entities.md#14-dependencies), [notifications](../specs/notifications.md#14-dependencies), [scenes-map](../specs/scenes-map.md#14-dependencies) (DM gate 1, #190). **Built by `fix/combat2-core`**; behaviour in the P2a feature branches ([protocol §33](../protocol/032-combat-extras.md#33-sprint-2-phase-1-combat-p2a)).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `encounter` | + `create_tokens`, `add_hidden` (bool) | 1, 1 | DM only | [FR-CBT-62](../specs/combat-tracker.md#6-functional-requirements) |
| `encounter_entry` | + `hp_mode` (`average` \| `rolled`) | `average` | DM only | FR-CBT-62 |
| `token` | + `character_id` (text, nullable, no FK): display copy, [§12](009-scenes.md#12-scenes-scene-scene-folder-token) | null; boot backfill fills character tokens | DM + every player who sees the token | [FR-MAP-50](../specs/scenes-map.md#6-functional-requirements) |
| `entity.stat_block` (JSON leaf) | + optional `hpFormula` | absent | as the stat block | [FR-ENT-25](../specs/entities.md#6-functional-requirements) |
| `notification.payload` (`damage-card`) | `toHit` / `damage` nullable, + `attackId?`, `spellId?`, `saveDc?` | old rows parse | per FR-NOTE-06 | [FR-CBT-70/71](../specs/combat-tracker.md#6-functional-requirements) |

- *(fix/combat2-split-attack, built)* the card stores its row: `attackId` = the named attack, else the first attack's id when it has one; `spellId` for spells. `cbt.rollDamage` matches pending to-hit-only cards on (`encounterId`, `attackerId`, `attackId`, `spellId`). `game_log_entry` `cbt.attack` leaves: see §17.
- `combatant`, `hp_change`: no change. No new record type or visibility fn; `encounter` / `encounter-entry` stay DM-only for the new fields.
- *(fix/combat2-polish, no column change)* `game_log_entry.payload[].note` of a death save: state words only, "success" / "failure" / "success — stable" / "failure — dead" / "natural 20, conscious" (that item's `natural` null, so the line names it once) (FR-CBTX-47); rows written before keep "(n / n)" (no backfill). `notification` resolved with `closed_by_role` null = closed by a rule: History badge "Closed" (FR-NOTE-28). Client memory only: hidden toasts (FR-NOTE-26), the 4 s action cue (FR-NOTE-30), the popup's dragged position (FR-CBT-76).
- **Derived** (never stored): `hpAverage(hpFormula)` (form hint; Average HP stays `statBlock.hpMax`).
- **Snapshot size** (CON-44, after fix/combat2-core, heavy scenario): DM 757,283 B (739.5 KiB, ceiling 768 KiB); players 270,045–273,055 B (ceiling 512 KiB). `characterId` adds ≈ 20 B per token to every viewer. *(After fix/combat2-add: DM 757,394 B; players 270,155–273,165 B: Start's DM-only monster initiative entries; the heavy scenario's placed tokens bind every monster, so Start creates none.)*
- *(fix/combat2-add, built)* Start and `cbtx.addCombatants` add no column: created tokens are ordinary `token` rows (they stay after End); rolled HP lands in `combatant.hp_max` / `hp_current`; HP and monster initiative rolls are `roll` rows plus DM-only `game_log_entry` rows (`other` / `initiative`). `cbtx.bindToken` writes `combatant.token_id` and the name / image / hidden copies.

## 51. Sprint 4: rules core (S4-0)

From [effect-modifiers](../specs/effect-modifiers.md#82-records) sprint 4 (MOD §8.2, FR-MOD-53, -55), [combat-tracker](../specs/combat-tracker.md#8-data-model) (FR-CBT-81, -84) and [character-sheet-full](../specs/character-sheet-full.md) (FR-CHARX-54, -58); [ADR-0049](../architecture/adr/0049-trigger-state.md). **Built by `fix/rules4-core`** (schema lock 2nd this sprint, after V6; drizzle push, push-safe: one new table, one nullable column). No command writes the new table or fields yet (S4-1a / S4-1b / S4-2 / S4-3). Protocol side: [protocol §66](../protocol/066-combat-damage.md#66-sprint-4-rules-core-s4-0).

### Trigger state (`trigger_state`, record type `trigger-state`) — owner [effect-modifiers](../specs/effect-modifiers.md#82-records)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, encounterId | ID, ID → Campaign, ID → Encounter | rows only while the encounter is `started`; deleted at End (S4-3) | FR-MOD-53 |
| combatantId, triggerId | ID → Combatant, ID → Rule trigger (`ON DELETE CASCADE`) | unique (`encounter_id`, `combatant_id`, `trigger_id`): one row per (enabled trigger, owner combatant) | FR-MOD-53 |
| characterId, ownerPlayerId | text \| null ×2 (copies, no FK) | visibility copies: null / null for a monster (definition) trigger; owner rewritten on reassignment | FR-MOD-54, -55 |
| name, on | text 1–40, `hit` \| `roll` \| `turnStart` | copies of the trigger | FR-MOD-53 |
| armed, charge, featureId | bool, `ready` \| `used` \| `waiting` (`TRIGGER_CHARGES`, text enum), soft ID \| null | derived display copy; `trigger_use` stays the truth; no server rule reads it | FR-MOD-53 |
| updatedAt | timestamp | `ctx.clock` | — |

Indexes `trigger_state_owner` (unique, above), `trigger_state_campaign` (`campaign_id`; the snapshot read).

### Changed

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `hp_change` | + `damage_parts` (**JSON leaf** ≤ 2 `{type, rolled, total 0–999, multiplier, raw}` \| null; extra weapon parts only, the base part keeps `damage_type` / `damage_rolled` / `damage_total` / `multiplier`; `raw` stays the whole amount) | null | DM only | FR-CBT-84 |
| `entity.statBlock.attacks[]` (JSON leaf, zod) | + `bonus?` 0–3; + `extraDamage?` ≤ 2 `{damage: NdM[+K] N 1–6 M 4–12 K 0–10, type}` (type required); stored `toHit` / `damage` stay the weapon's own numbers | absent | as the stat block (DM + owner; definitions DM only) | FR-CHARX-54, -57 |
| `creature_sheet.features[].used` (JSON leaf, zod) | range 0 … `usesMax + 9` (was 0 … `usesMax`). *Built (S4-2):* written past `usesMax` by `char.useResource`, `mod.toggle {overspend}` and a forced `feature` trigger part; derived uses left = `usesMax − used` (shown "−1 / 3", `featureLeft`); slots / hit dice leaves keep 0 … max. 0 B snapshot growth (same field) | unchanged | as the sheet | FR-CHARX-58, FR-MOD-59 |
| damage card payload (`damage-card`) | `damage.extra?` ≤ 2 `{type, rollId, dice ≤ 12, constant, total, manual}` | absent; old cards parse | as the card | FR-CBT-81 |
| `game_log_entry.payload` (`cbt.attack`) | + `damageParts?` ≤ 2 `{type, value, multiplier?}`; `parts[]` + `expression?` ≤ 20, `dice?` ≤ 20 ints | absent | public (public character-trigger dice only) | FR-CBT-84, FR-MOD-57 |
| `game_log_entry.dmPayload` (`cbt.attack`) | `parts[]` + `expression?`, `dice?`; + `rollIds?` 1–4 ids (trigger rolls whose dice players don't get) | absent | DM only | FR-MOD-57 |
| `game_log_entry.roll_ids` (`cbt.attack`) | + the rolls of public character-trigger parts (S4-5) | — | as the entry | FR-MOD-57 |

- **Relations:** Trigger state → encounter, combatant, rule trigger (cascade). **Derived:** `armed`, `charge` (S4-3 writes them in the causing transaction). **Persisted runtime state:** `trigger_state` rows.
- **Fixtures** (`fixtures/units/effect-modifiers/`, MOD §13.1): `weapon-flame-tongue` (Brakka's Flame Tongue greatsword row: `2d6+4` slashing, `bonus` 1, `extraDamage` [`2d6` fire]), `mod-fire-ward` (campaign preset "Fire Ward", resistance fire, on Goblin), `uses-rage-spent` (Rage 0 / 3 left via `char.useResource`), `trg-mira-uses` (Mira's "Searing Strike" feature 1 / 2 left + its `every: {feature}` trigger, 1d8 fire, public). Bundle `rules-effects` (= `rule-triggers` + those four + `char-mira-full`) is registered in `fixtures/bundles/index.ts` *(built, build/trigger-badges)*; `loadRulesEffects` in the unit folder loads it for tests.
- **CON-44** (#208; MOD's `con44.test.ts` + `con44-rules-effects.test.ts`, measured, max-length ASCII unless noted; realistic-heavy harness base DM 671,112 B, players max 280,928 B): attack rows (71, `bonus` 3 + 2 max parts), 20 cards with 2 extra parts at 12 dice, 30 damage roll entries with 2 extra part rolls (12 dice), 30 outcome lines with 2 `damageParts` + 1 trigger part with 20 dice (public and DM), 30 `hp_change.damageParts`: DM **+79,224 B** (game-log-entry +57,540, notification +9,720, entity +7,314, hp-change +4,650), players +51,712…+52,410 (game-log-entry +49,830). `trigger-state` realistic (52 rows, PC 2 + monster 1): DM 26,053 B, a player's own 2 rows 1,123 B; worst (196 rows, PC 6 + monster 4): DM 97,525 B, own 6 rows 3,335 B; worst with 40-char CJK names: DM 113,205 B, own 3,815 B. **Track R sprint 4:** realistic DM +105,259 → 776,371 B; worst +176,731 → 847,843 B; worst CJK +192,411 → **863,523 B** (185,053 B left of 1 MiB); players max **337,135 B** (+56,207; 187,153 B left of 512 KiB). MOD §12's proposed bounds (136 KiB / 32 KiB, from estimates) don't hold: the extra part roll items carry per-die objects (≈ 600 B per 12-dice part); the test bounds are the measurement (192 KiB DM / 60 KiB per player) pending a ruling. Worst card + 2 extra parts (12 dice): ASCII 3 offers 4,466 B, 2 offers 4,088 B (fits), 0 offers 3,319 B; CJK 0 offers 4,439 B (> 4 KB), + mod labels cut to 12 chars 3,467 B (fits). `rules-effects` vs `rule-triggers` end to end with CJK names (5 `trigger-state` rows): DM +4,280 B, player-1 +1,904 B, player-2 +749 B. **S4-5:** + the trigger part's roll id on each of the 30 outcome lines (entry `rollIds`): DM and players +1,170 B → worst CJK DM **864,673 B**, players max **338,287 B**.

## 53. Sprint 4: weapon damage parts in combat (S4-1b)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-81–84 and [effect-modifiers](../specs/effect-modifiers.md) FR-MOD-58. **Built by `build/weapon-combat`**; no table or column change (all fields from [§51](#51-sprint-4-rules-core-s4-0) are now written).

| Leaf | Change | Visibility | Source |
|---|---|---|---|
| damage card payload | `damage.extra` written by `cbt.attack` / `cbt.rollDamage` (one per extra weapon part, row order); fit order to the 4 KB cap: offers, mod labels (12 chars), names (20 chars); parts never drop | as the card | FR-CBT-81 |
| `game_log_entry.dmPayload` (`cbt.attack`) | + `rolls.extra?` ≤ 2 `{type, expression, dice ≤ 51 [value, kept], constant, rolled, set?}`; + `extraDefense?` ≤ 2 `{type, level, label ≤ 60}` | DM only | FR-CBT-84, FR-MOD-58 |
| `game_log_entry.payload` (`cbt.attack`) | `damageParts` written on Hit lines with parts | public | FR-CBT-84 |
| `hp_change.damage_parts` | written per target of a card with parts (`raw` 0 on a miss); null otherwise | DM only | FR-CBT-84 |

- **Derived:** each extra part's popup preset (`extraPartPresets`: the target's defenses for the part's type). **CON-44:** no new record type; the worst card with 2 extra parts is measured in MOD's `con44.test.ts` (§51) and fitted by `fitCardPayload` (`card-fit.test.ts`).

## 66. Sprint 5: combat core (R0)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) (FR-CBT-88, -91, -92, -94, -97–100; [ADR-0053](../architecture/adr/0053-apply-hit.md); #252) and [scenes-map](../specs/scenes-map.md#8-data-model) (FR-MAP-65, -66). **Built by `fix/s5-combat-core`** (schema lane 2, seams S1; drizzle push, push-safe: one new table, nullable / defaulted columns, no backfill). Protocol side: [protocol §83](../protocol/066-combat-damage.md#83-sprint-5-combat-core-r0).

### Hit ruling (`hit_ruling`, record type `hit-ruling`) — owner [combat-tracker](../specs/combat-tracker.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId | ID, ID → Campaign | `ctx.ids` | — |
| encounterId | ID → Encounter, `ON DELETE CASCADE` | the card's encounter | FR-CBT-88 |
| cardId | ID → Notification, **unique** | one ruling per damage card; a second `cbt.applyHit` → `conflict` "Hit already applied" | FR-CBT-88 |
| toHitTotal, toHitSet | int −20…99, bool | the DM's to-hit; `toHitSet` = it differs from the rolled total (base + mods) | FR-CBT-23, -88 |
| targets | **JSON leaf** 1–20 × `{targetId, hit, multiplier}` | ruling order, unique target ids | FR-CBT-88 |
| createdAt | timestamp | `ctx.clock`; never edited | — |

- **Lifecycle:** written only by `cbt.applyHit`; the row stays after its card resolves (Undo reopens into the damage step) and goes with its encounter. On the wire it leaves with its card: Apply sends its delete, a dismissal (`note.dismiss`, End) sends it through the `damage-card` kind's `onClose` ([protocol §26](../protocol/026-combat-registries.md#26-combat-registries-and-seams)), Undo's reopen its upsert (FR-CBT-91).

### Changed

| Table / field | Change | Rule | Source |
|---|---|---|---|
| `combatant.side`, `combatant.public_side` | + `ally` \| `enemy` \| null ×2 | null = the kind's default (PC ally, monster enemy; `sideOf` / `publicSideOf`, `@shared/combat-tracker/rules.ts`); `publicSide` = the side players were last openly shown, written only by a non-secret `cbt.setSide` and by Start (a friendly entry's instances: `ally` / `ally`); DM only | FR-CBT-98, -99 |
| `encounter_entry.side` | + `ally` \| `enemy`, not null, default `enemy` | the builder's "Friendly"; REST entries `side?`; one definition's friendly and enemy entries stay apart (merged per definition + side) | FR-CBT-98 |
| `token.trail` | + **JSON leaf** `{cells: [[col, row]]}` (2–21) \| null | this turn's combat trail, oldest first; written only by scenes-map's `appendTrail` / `resetTrail` / `clearTrails` (combat calls them); null outside combat, on other scenes and on a duplicated scene's copies | FR-MAP-65, FR-CBT-97 |
| Damage card payload | + `unusedRolls?` ≤ 3 × `{rollId, total}` (zod only; written by R1) | the owner's later damage rolls | FR-CBT-92 |
| Damage card resolution | + `targets[].dropped?` `true` (zod only; written by R1) | a ruled hit dropped from the damage step | FR-CBT-91 |
| `cbt.attack` line payload | + `awaitingDamage?` `true` | an Apply hit line: no damage segments | FR-CBT-88 |
| Log-entry kind `cbt.side` *(new)* | payload `{targetName, side}`, dmPayload `{secret}` | players read it iff the combatant is visible to them and their side changed (`public`) | FR-CBT-99 |

- **Derived (not stored):** `sideOf`, `publicSideOf`; the players' combatant `side` (= `publicSideOf`).
- **Fixtures:** bundle `late-damage` = `rules-effects` (R1 / R3 / R4 append their units).
- **CON-44** (`src/server/ws/snapshot-size.test.ts`, realistic-heavy harness, every row at its worst): DM 640,788 → 697,783 B (20 rulings × 20 targets +39,659 B; 3 unused rolls on every damage card +4,040 B; 60 active-scene trails at the 20-segment cap +13,020 B; `side` + `publicSide` set on every combatant +276 B over the null baseline); 875,081 B left of 1.5 MiB. Players 256,904–260,336 B (trails +1,302 B each, player tokens only; rulings 0 B).

## 69. Sprint 5: late damage (R1)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) (FR-CBT-89–94) and [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) (FR-MOD-63). **Built by `build/late-damage`**; no schema change (R0's [§66](#66-sprint-5-combat-core-r0) fields, now written). Protocol side: [protocol §88](../protocol/066-combat-damage.md#88-sprint-5-late-damage-r1).

| Table / field | Written by | Rule | Source |
|---|---|---|---|
| Damage card payload `unusedRolls` | `cbt.rollDamage` (owner's second roll on a completed pending card) | ≤ 3, oldest dropped; `total` = the base part with its mods + extra parts; first to go in the 4 KB fit order | FR-CBT-92 |
| Damage card resolution `targets[].dropped` | `cbt.applyCard` on a ruled card | a ruled hit the DM dropped: `{hit: true, applied: 0, dropped: true}`; ruled misses `{hit: false, applied: 0}`; ruling order | FR-CBT-91 |
| `hp_change` of a ruled card | `cbt.applyCard` | to-hit facts from the hit ruling (`toHitTotal`, `toHitRolled`, `natural`, `hitComputed`); a ruled miss still active → a `raw 0` row whose entry is a DM-only miss line | FR-CBT-91 |
| `cbt.attack` line of a ruled card | `cbt.applyCard` | damage-only payload (`toHit: null`), as FR-CBT-73 | FR-CBT-91 |

- **Derived (DM client, not stored):** popup step (`damage` iff a `hit-ruling` row for the card); per-card drafts and per-field typed / focused state (`popup-store`, until reload); the late note's resolved cards (client memory, this turn).
- **Fixtures:** `late-hit-ruled` (bundles `late-damage`, `session-sim-9`).
- **CON-44:** no new bytes (R0 measured `unusedRolls` and rulings).

## 75. Sprint 5: combat log wording (R2)

From [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-95, -96 and [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) FR-MOD-62. **Built by `fix/combat-lines`**: no table, column, record type or payload change; `cbt.attack` lines render differently from the same stored `payload` / `dmPayload` (old rows included). Protocol side: [protocol §96](../protocol/066-combat-damage.md#96-sprint-5-combat-log-wording-r2).

- **Derived (line text):** the ruling's full stop; the DM's damage parts (`dmPayload.mods.damage`) inside the base part's muted run; a trigger part's type word = `parts[].type` ?? `damageType`.
- **Fixtures:** none new (`rules-effects` holds every unit L12–L14 needs).
- **Snapshot size** (CON-44): 0 B stored; rendered text grows by ≤ 12 B per trigger part (MOD §12).

## 97. Sprint 7: combat follow-ups (FU-combat)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-141, -145 and [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-88 (#315: OQ-CBT-92 A; seams S7, S8). **Built by `fix/fu-combat`**. Protocol side: [protocol §126](../protocol/032-combat-extras.md#126-sprint-7-combat-follow-ups-fu-combat). **No new entity, field or column.**

| Field / record | Change | Rule | Source |
|---|---|---|---|
| `combatant.hp_current` / `hp_max` (monster, bound) | written from the token's **last combatant** at `cbt.start` / `cbtx.addCombatants` | the latest-ended inactive monster row of the campaign with that `token_id` and the same `entity_id` (ties → higher `seq`): its `hp_max` / `hp_current` (0 → Down). An average row whose max no longer matches the definition's follows FR-CBT-06 / -67 (full → new max, else clamped); "rolled" = a fight that max came through (consecutive rows of the token with that max) logged the DM-only "HP (…)" roll. No row → today's `hpMode` HP. Not an `hp_change` (no fact, S8) | FR-CBT-141 |
| Binding order (Start / Add) | tokens kept at 0 bind after the living ones, then `seq` | a fresh goblin is taken before one left at 0 | FR-CBT-141 |
| `token` of a summoned combatant | deleted at End whatever its owner now (released, turned hostile, removed mid-fight) | only `summoned` rows; combatant rows and facts stay (S7) | FR-CBT-145 |
| `token.owner_player_id` of a pet | kept through End; Start / Add re-assert it only where it differs (safety net) | every token of a pet = the pet's `ownerPlayerId` | FR-MAP-88 |

- **Derived (not stored):** kept HP (one pass over the campaign's monster `combatant` rows joined to ended encounters; no index needed at ≤ a few thousand rows).
- **Fixtures:** unit `fu-hurt-goblins` (Goblin −7 → 0 / 7, Goblin 2 −3 → 4 / 7 in the running ambush); bundles `fu-s7` (= `session-sim-10` + `cp-ally` + `fu-hurt-goblins`), `fu-s7-e2e`; both units appended to `session-sim-11` (FU group).
- **CON-44: 0 B** (no field or record; kept HP fills existing columns).

## 98. Sprint 7: small copy (FU4)

From [play-shell §14](../specs/play-shell.md#14-dependencies) slice FU4 (BL-48 + sim-10 extras). **Built by `fix/fu-small-copy`**. Protocol side: [protocol §127](../protocol/028-feedback-and-playtest.md#127-sprint-7-small-copy-fu4). No schema change.

| Field / record | Change | Rule | Source |
|---|---|---|---|
| `notification.text` (`loot-received` from `party.addItem`) | "Party inventory: ‹name› ×‹qty›" (was "Party loot: …"); old rows keep their text | add-time text, as before | FR-PARTY-49 |
| `game_log_entry.payload` (`roll` items) `offered[].type` | an untyped part's `type` = the attack's damage type when it is a part type (else null, as before) | written in the attack / damage roll's transaction | FR-MOD-69 |
| Compendium index `line` (entryless definitions) | derived: `monsterLine({cr, size, type?})` | not stored | FR-CMP-58 |

- **Browser storage:** the roll bar's Options entry may hold `{"open", "actor"}` (FR-DICE-77, per browser).
- **Fixtures:** unit `cmp-goblin-untyped` (an imported `fixture` monster without a creature type), bundles `fu-small-copy`, `session-sim-11`.
- **CON-44:** no new snapshot record. `offered[].type` null → a type: the heavy harness already writes every max offered part typed ("lightning", `con44.test.ts`); the longest type ("bludgeoning") adds ≤ 2 B per offered part. The fixture definition is a global `entity` row (loaded on demand, not in a campaign snapshot). DM ceiling 1.5 MiB and players' 512 KiB unchanged.

## 107. Sprint 8: combat polish core (CB0)

From [combat-extras](../specs/combat-extras.md#8-data-model) FR-CBTX-65–67 and [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-162–163, -168 (#334, #335). **Built by `fix/cb-core`** (schema lane: after TT0). Protocol side: [protocol §136](../protocol/095-initiative.md#136-sprint-8-combat-polish-core--cbtxmovecombatant-tie-order-cb0).

| Field | Change | Rule | Source |
|---|---|---|---|
| `combatant.tie_order` / `tieOrder` | + int ≥ 1, **nullable, no default** (push-safe `ADD COLUMN`); DM only (every player redaction omits it, as `position`) | the DM's order inside a group of equal initiative, 1…k (gaps allowed); written only by `cbtx.moveCombatant`; null on a row whose number changes otherwise (`cbt.setInitiative`, `cbt.rollInitiative`) and on rows riding their owner; kept by remove / restore, hide / reveal, death; End leaves it on the inactive rows; a new fight starts null | FR-CBTX-66, FR-CBT-163 |
| `combatant.initiative` | also written by `cbtx.moveCombatant` (`initRollId` → null on a change) | the A′ rule: a private row takes the anchor's number; a PC (hidden too) only another PC's | FR-CBTX-65 |

- **Derived (not stored):** the order (`compareOrder`: initiative desc → `tieOrder` asc, null after numbers → init bonus → PC → `seq`); the DM's number hint (`planMove`, CB1).
- **Persisted runtime state:** `tieOrder` and the adopted numbers; positions as before. The drag is client memory (CB1).
- **CON-44:** DM +736 B worst (46 rows, `tieOrder` null), players 0 B.

## 130. Sprint 11: combat + dice fixes (F3)

From [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-50, [combat-extras](../specs/combat-extras.md#6-functional-requirements) FR-CBTX-44 and [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-83 (DM #349). **Built by `fix/f3-combat-dice`**. Protocol side: [protocol §163](../protocol/032-combat-extras.md#163-sprint-11-combat--dice-fixes-f3). **No table, column, record type or wire field.**

- **Derived (client, not stored):** the skip cue's down in-turn companions (from the DM's combatant rows at send time); the Dice tray's state before the last stage (page memory, for putting it back after a prompt answer).
- **Fixtures:** unit `f3-down-companions` (Goblin 2, Mira's charmed `after-owner` companion, 4 → 0; Brakka's `in-owner-turn` Drake Companion 22 → 0; still the Wolf's turn); unit `f3-request-perception` (a second open request: public Perception, Mira only); bundles `f3-combat-dice` (= `fu-s7` + both + `h1-request-insight`; walkthrough), `f3-skip-e2e` (= `fu-s7` + `f3-down-companions`), `f3-prompt-tray-e2e` (= `dice-display` + `h1-request-insight` + `f3-request-perception`). Not in `session-sim-13`: `f3-down-companions` changes existing HP.
- **CON-44: 0 B.**

## 153. Clear damage (build/cbt-clear-damage)

No new table or column.

| Field | Change | Rule | FR |
|---|---|---|---|
| `notification.payload` (kind `damage-card`) | + optional `damageCleared: true` | Set by `cbt.clearDamage` with `damage: null` (`unusedRolls`, `diceMaxed` removed); removed when new damage attaches | FR-CBT-178 |
