# Data model: effect modifiers

Part of the [data model](README.md): the section index and how to add one are there.

## 23. Sprint 2: effect modifiers (tier 1)

From [effect-modifiers](../specs/effect-modifiers.md#8-data-model) (MOD, `complete`; DM gate 1, #190: tier 1; [ADR-0038](../architecture/adr/0038-effect-modifiers.md), refines ADR-0009's modifier row). **Built by `fix/mod-core`**: the columns and table below (drizzle push), the zod shapes (`@shared/effect-modifiers/schemas`), the `effect` record + redaction amendments (`@shared/combat-extras/schemas`), the `roll` payload `mods` / `modes`. Commands that write them: **built** by build/effect-modifiers slice 2 (`mod.*`, fixtures `mod-presets`, `mod-bless`, `mod-bane`, `mod-rage`, bundle `effect-modifiers`). Protocol side: [protocol §34](../protocol/034-effect-modifiers.md#34-sprint-2-phase-1-effect-modifiers-tier-1).

| Table / leaf | Change | Default (push-safe) | Visibility | Source |
|---|---|---|---|---|
| `effect` | + `modifiers` (**JSON leaf** Modifier[] 0–6), `preset_key` (text ≤ 40 \| null: built-in key or preset id, soft) | `[]`, null | DM full; players iff PC effect (`targetCharacterId` set), `presetKey` built-in keys only | [FR-MOD-03](../specs/effect-modifiers.md#6-functional-requirements), [FR-MOD-21](../specs/effect-modifiers.md#6-functional-requirements) |
| `effect` *(spell-fx, built, fix/vfx-core, [§142](142-spell-fx.md#142-spell-fx-core-effectfx-spellsfx-vfx-core))* | + `fx` (**JSON leaf** `{preset, params, spellId?}` ≤ 200 B \| null; *#456:* `templateId?` = the kept `aoe-template` a template preset was cast into, FR-VFX-40) | null | Rides the effect's rule; the player redaction gains `fx` | [FR-VFX-03](../specs/spell-fx.md#61-presets-and-the-map-effect) |
| `effect_preset` (new, record type `effect-preset`) | see below | — | DM full; player own rows (`ownerPlayerId`) | [FR-MOD-22](../specs/effect-modifiers.md#6-functional-requirements) |
| `game_log_entry.payload` (`roll` items) | + optional `mods [{label \| null, value, expression?, auto?, rollId?}]`, `modes [label \| null]`; `total` includes the parts | absent; old rows parse | as the payload (labels null for effects players don't receive) | [FR-MOD-19](../specs/effect-modifiers.md#6-functional-requirements) |
| `game_log_entry.dmPayload` (`roll`) | new: `{items: [{mods: [{effectId, label}], modes?}]}` | null (no parts) | DM only | FR-MOD-19, [FR-DICE-28](../specs/dice-roll-log.md#6-functional-requirements) |
| damage card payload (`damage-card`) | `toHit` / `damage` + optional `mods [RollModPart]` (≤ 6 each, `CARD_MODS_MAX`); `total` includes them (slice 3) | absent; old cards parse | as the card | FR-MOD-16, -19 |
| `game_log_entry.payload` / `dmPayload` (`cbt.attack`) | `payload.toHit.mods` (player-safe); `dmPayload.mods {toHit?, damage?}` (slice 3) | absent | DM names in `dmPayload` only | FR-MOD-20 |
| `hp_change` | `toHitRolled` / `damageRolled` = base roll + the card part's `mods` (slice 3) | — | as today | FR-MOD-16 |
| `roll` | no change: a bonus die is its own row (`label` = effect label, same category / source / actor as the base) | — | server table | MOD §8.2 |

### Effect preset (`effect_preset`, record type `effect-preset`) — owner [effect-modifiers](../specs/effect-modifiers.md#82-records)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `seq` DB-assigned (`effectPresetSeqNext`, CON-20), unique | MOD §8.2 |
| key | text ≤ 40 \| null | Campaign presets only: the built-in key it customises; **unique (`campaign_id`, `key`) where not null** (`effect_preset_campaign_key`) | [FR-MOD-06](../specs/effect-modifiers.md#6-functional-requirements) |
| characterId, ownerPlayerId | ID → Entity (`ON DELETE CASCADE`) \| null, ID → Player \| null | null = campaign preset; owner = copy of the character's owner | [FR-MOD-07](../specs/effect-modifiers.md#6-functional-requirements) |
| name | text 1–40 | Becomes the effect label | FR-MOD-09 |
| modifiers | **JSON leaf** Modifier[] 1–6 | Built tiers only (zod) | FR-MOD-01 |
| durationRounds, concentration | int 1–100 \| null, bool (default false) | Defaults for apply / toggle | FR-MOD-09/10 |
| activeEffectId | ID → Effect (`ON DELETE SET NULL`) \| null | Character presets: the effect the last toggle-on made (toggle state) | [FR-MOD-11](../specs/effect-modifiers.md#6-functional-requirements) |
| usesFeatureId | text \| null | Character presets; soft id of a sheet `features` row (tier 3) | FR-MOD-12 |
| note | text ≤ 200, default "" | Own words | MOD §8.2 |
| createdAt, updatedAt | timestamp | `ctx.clock` | MOD §8.2 |

- **Constraints the DB enforces:** the partial unique key index, FKs (campaign, character cascade, owner player, active effect set null), `seq` unique. Caps (40 campaign, 6 per character) and "key / owner / toggle / uses on the right kind of preset" are zod / command checks (`EffectPresetRecord`).
- **Modifier** (JSON leaf, MOD §8.1): `dice {on: RollSel, dice, sign}`, `flat {on: RollSel, value}` (tier 1); `mode`, `defense`, `flat` on AC (tier 2) are `invalid` until built (`BUILT_TIER`). `RollSel = {roll: attack | damage | save | check | initiative, abilities?, via?}`.
- **Derived** (never stored): active modifiers of a creature, parts per roll, toggle state (`activeEffectId` names an active effect), built-ins at the built tier.
- **Snapshot size** (CON-44, heavy scenario after fix/mod-core): + 16 effect presets at max length (10 campaign, 5 of them customising a built-in; 1 per PC; 6 longest modifiers, 200-char notes, UUID ids: ≈ 1.15 KB each, 18.5 KB) and 12 custom effects with 2 longest modifiers (6 on PCs, 4 secret + 2 Bane on monsters; effects 42 rows, 33 KB). DM 780,950 B (762.6 KiB; ceiling 768 KiB = 786,432 B, headroom ≈ 5.4 KiB); players 273,478–276,488 B (own preset ≈ 1.2 KB, PC effect modifiers). MOD §12 estimated ≈ 13 KB at ≈ 744 KiB; max-length modifiers are larger than its compact-key estimate. After slice 2 registers `effect-preset` the snapshot carries the same rows: DM 780,918 B (preset rows 18,461 B, unchanged).

## 28. Sprint 3: effect modifiers tier 2 (R1)

From [effect-modifiers](../specs/effect-modifiers.md#81-modifier-json-leaf-zod-only) tier 2 (MOD, `complete`). **Built by `build/mod-tier2`** (R1): no table, column or record type change; existing JSON leaves accept and carry more. Protocol side: [protocol §41](../protocol/034-effect-modifiers.md#41-sprint-3-effect-modifiers-tier-2-r1).

| Table / leaf | Change | Visibility | Source |
|---|---|---|---|
| `effect.modifiers`, `effect_preset.modifiers` (**JSON leaf** `Modifier[]`) | Tier-2 kinds valid (`BUILT_TIER = 2`): `mode {on: RollSel, mode}`, `defense {types 1–13, level}`, `flat {on: {roll: "ac"}, value}`. Built-ins' copies carry their tier-2 parts | as the row (FR-MOD-21, -22) | [FR-MOD-01, -05](../specs/effect-modifiers.md#6-functional-requirements) |
| `roll.mode` | The **final** mode of a subject roll (roller's mode combined with effects' hints, FR-MOD-17); `roll.expression` the rewritten one (`2d20kh1+…`) | as the roll | FR-MOD-17 |
| `roll.manual` (part rows) | `true` for a bonus / offered die entered as a `manualParts` group | as the roll | FR-MOD-18 |
| `game_log_entry.payload` (`roll` items) | `modes` = labels of the agreeing hints; `mods[].dice` / `offered[].dice` filled (≤ 20); `mods[].type`; `offered` written when a hook offers | label null for non-visible effects / non-public triggers | FR-MOD-19 |
| `game_log_entry.dmPayload` (`roll`) | `items[].modes` names hints; `{triggerId, label}` for trigger parts / hints; `offered` names; `notes` | DM only | FR-MOD-19 |
| `hp_change.target_ac`, attack line `dmPayload.targetAc` | The **effective** AC (stored + AC parts) | DM only | FR-MOD-24 |
| attack line `dmPayload.acMods`, `defense` | Written by MOD's apply-hook line: AC parts (≤ 6); defense preset on Hit rows (`resistance` \| `vulnerability` \| `immunity` \| `both`, label) | DM only | FR-MOD-24, -25 |

- **Derived** (pure, `@shared/effect-modifiers/rules`): `modeHints`, `combineModes`, `bonusDieGroups` / `bonusDieKey`, `effectiveAc`, `defenseFor`, `DEFENSE_MULTIPLIER` (immunity → none, resistance → half, vulnerability → double, both → normal).
- **Fixture** `mod-tier2` (requires `combat-1`, `mod-presets`, `mod-bane`): campaign preset "Frost Ward" (`defense` resistance cold, 10 rounds); built-in `shield-of-faith` applied to the hidden Elite. R5 stacks it into `rule-triggers`.
- **Snapshot size** (CON-44): no new rows beyond the fixture's 1 preset + 1 effect; the tier-2 modifier rows were measured at max in R0 (§27, MOD `con44.test.ts`: 16 presets × 6 max tier-2 modifiers, 12 effects × 2); per-die `dice` stays off cards (worst card unchanged).

## 33. Sprint 3: effect modifiers tier 3 (R3)

From [effect-modifiers](../specs/effect-modifiers.md#82-records) tier 3 (MOD, `complete`). **Built by `build/mod-tier3`** (R3): no table, column or record type change; the R0 column is now written. Protocol side: [protocol §46](../protocol/034-effect-modifiers.md#46-sprint-3-effect-modifiers-tier-3-r3).

| Table / leaf | Change | Visibility | Source |
|---|---|---|---|
| `effect_preset.uses_feature_id` | Set by `mod.putPreset` (character presets): soft id of a `creature_sheet.features` row with `usesMax`; kept when the row is later deleted or its uses cleared (broken link, toggles without uses) | as the row (owner + DM, FR-MOD-22) | [FR-MOD-12](../specs/effect-modifiers.md#6-functional-requirements) |
| `effect_preset.origin_key` | Written by the sheet's "Start from ▸" create (built-in key) | as the row | FR-MOD-36 |
| `creature_sheet.features[].used` (**JSON leaf**) | +1 per `mod.toggle` on with a live link (not with `force`); −1 by `refundFeatureUse` (R4's undo); reset by the Features tab's Reset (`char.useResource`) and a rest (`char.rest`, §145) | as the sheet (owner + DM) | FR-MOD-12, -41 |

- **Derived** (pure, `@shared/effect-modifiers/rules`): `presetUses(preset, features)` → `null` (no link) \| `{state: "broken"}` \| `{state: "ok", featureId, name, left, max}`; `hasUses(row)`.
- **Fixtures**: none added (Brakka's "Rage" feature row + linked preset are R5's `char-brakka` / `trg-brakka`). **Snapshot size** (CON-44): no new rows or fields; `uses_feature_id` was already in every preset row (R0 measured at max).

## 39. Sprint 3: effect modifiers tier 2 client (R2)

From [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) tier 2 + T (MOD, `complete`). **Built by `fix/mod-roll-preview`** (R2): no table, column or record type change. Protocol side: [protocol §53](../protocol/034-effect-modifiers.md#53-sprint-3-effect-modifiers-tier-2-client-r2).

| Table / leaf | Change | Visibility | Source |
|---|---|---|---|
| `roll` (part rows) | `manual: true` now written from real clients: a bonus die (`e:`) or offered trigger die (`t:`) entered as a `manualParts` group on any of the seven roll intents | as the roll | FR-MOD-18 |
| `roll.dice` (JSON leaf) | a die may carry `auto: true`: a physical roll's second d20, rolled by the server when only effects the player can't see give adv / dis (R2 ruling); the line says "(rolled for you)", the reason "(DM)"; old rows parse | as the roll (payload `dice` copies it) | FR-MOD-17 |
| roll intents (wire only, not stored) | `manualParts` (one list; `char.roll` / `cbt.attack`: one list per `manual` entry) | — | FR-MOD-18 |

- **Derived (client, pure):** preview mode, physical groups and parts line per roll (`@shared/effect-modifiers/preview`); a sheet roll's subjects (`sheetRollSubjects`); popup effective AC with parts and defense multiplier presets (`@shared/effect-modifiers/target-facts`).
- **Client memory:** typed group inputs (lost on cancel / reload); the loaded `rule-trigger` set, now also loaded by a physical form or the tray (FR-MOD-47).
- **Snapshot size** (CON-44): unchanged; nothing new is stored or sent besides the intents' groups.
