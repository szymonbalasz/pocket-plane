# Data model: character sheet

Part of the [data model](README.md): the section index and how to add one are there.

## 20. Sprint 1: creature sheet

From [character-sheet-full](../specs/character-sheet-full.md) (CHARX, `complete`, #178; [ADR-0036](../architecture/adr/0036-full-sheet-derivation.md) C + 1). **Built (fix/charx-core):** the table (`creatureSheet` in `src/server/db/schema.ts`, drizzle push, no migration). **Built (build/character-sheet-full):** the zod record (`CreatureSheetRecord` in `@shared/character-sheet/sheet`), the `creature-sheet` record type (registered in `src/server/features/character-sheet/index.ts`), every writer (`writeSheet` in `src/server/features/character-sheet/sheet-rows.ts`) and the definition-changed hook line. Protocol side: [protocol §31](../protocol/031-character-sheet.md#31-sprint-1-character-sheet-full).

### Creature sheet (`creature_sheet`, record type `creature-sheet`) — owner [character-sheet-full](../specs/character-sheet-full.md#82-creature-sheet-new-table-creature_sheet-charx)

| Field | Type | Rule | Source |
|---|---|---|---|
| entityId | ID → Entity, **PK** | 1:1 with a campaign entity (character or custom monster; never imported). Missing row = defaults (`ready`, unlocked, empty) | [FR-CHARX-02](../specs/character-sheet-full.md#6-functional-requirements) |
| campaignId | ID → Campaign | Scope; index `creature_sheet_campaign` | CHARX §8.2 |
| ownerPlayerId | ID → Player \| null | Copy of the entity's; null for monsters; written only with the entity's owner (CHARX definition-changed hook) | [FR-CHARX-13](../specs/character-sheet-full.md#6-functional-requirements) |
| status | `draft` \| `ready` | Characters; monsters `ready` | [FR-CHARX-08/10](../specs/character-sheet-full.md#6-functional-requirements) |
| locked | bool, default false | DM only | [FR-CHARX-12](../specs/character-sheet-full.md#6-functional-requirements) |
| background, alignment | text 0–40, default "" | | CHARX §8.2 |
| proficiencyNotes | **JSON leaf** `{armor, weapons, tools, languages}` ≤ 200 each | Display only | CHARX §8.2 |
| spells | **JSON leaf** 0–40 rows `{id, name, level 0–9, prepared, concentration, ritual, roll none\|attack\|save, saveAbility?, damage?, effect damage\|healing, damageType?, notes}` | `saveAbility` iff `roll: save`; `roll: attack` ⇒ `effect: damage` | CHARX §8.2 |
| features | **JSON leaf** 0–30 rows `{id, name, source, text ≤ 600, usesMax? 1–20, used, reset? short\|long}` | `reset`: the rest that sets `used` to 0 (`char.rest`, [§145](#145-rest-buttons-fixrest-buttons)) | CHARX §8.2 |
| items | **JSON leaf** 0–80 rows `{id, name, qty 0–9999, equipped, notes ≤ 120}` | No weight | CHARX §8.2 |
| notes | text ≤ 4000, default "" | Rendered as text | CHARX §8.2 |
| slotsUsed, hitDiceUsed | **JSON leaf** `{1…9: int}`, `{d6…d12: int}` | ≤ slot max / levels with that die; lowering a max clamps `used` in the same tx | [FR-CHARX-17](../specs/character-sheet-full.md#6-functional-requirements) |
| pactUsed | int 0–4, default 0 | ≤ `spellcasting.pact.slots`; back on a short or long rest ([§155](#155-class-resources-pact-slots-pact-weapons-sorcery-points-uses-with-a-cost-buildcres-pact)) | [FR-CRES-02](../specs/class-resources.md#6-functional-requirements) |
| slotsCreated | **JSON leaf** `{"1"…"5": int 0–9}`, default `{}` | Created slots (Flexible Casting), gone on a long rest | [FR-CRES-08](../specs/class-resources.md#6-functional-requirements) |
| createdAt, updatedAt | timestamp | `ctx.clock` | CHARX §8.2 |

- **Caps:** row ≤ 48 KB, stat block ≤ 12 KB, else `invalid` "Sheet is full" ([FR-CHARX-03](../specs/character-sheet-full.md#6-functional-requirements)). Typical 5–15 KB.
- **Visibility** ([FR-CHARX-36](../specs/character-sheet-full.md#6-functional-requirements)): DM full; player full iff `ownerPlayerId = ctx.playerId` (the row's copy); otherwise hidden (other players' sheets, every NPC sheet).
- **Migration:** none. New table via push; MVP characters (`char-mira` etc.) have no row and load unchanged; legacy attacks get ids on their first CHARX write ([CHARX §8](../specs/character-sheet-full.md#8-data-model)).
- **Snapshot size** (CON-44): the heavy scenario carries 16 typical sheets (6 PCs + 10 NPC sheets, ≈ 12.6 KB each) + session-sim's 2 (`char-mira-full`, `npc-elite-sheet`), through the registered record type: DM 748,879 B ≈ 731 KiB with CBTX's effects (ceiling 768 KiB), each player ≈ 263–266 KiB (512 KiB).
- **Wire record** *(built)*: the row + `id` (= `entityId`; wire records are keyed by `id`, like `wallet`). Rows that fail the zod record are omitted from snapshots and logged.
- **Derived** (`@shared/entities`, never stored): [§13](009-scenes.md#13-scenes-constraints-not-in-db-derived-visibility-fields) "Full-sheet values with overrides". *(built)* Roll specs `characterRolls(stats, sheet, kind, ref)` (`@shared/character-sheet/logic`), counters (`@shared/character-sheet/counters`: `clampCounters`, `counterOf`); Draft / Locked display and the summary card: CHARX client.

## 54. Sprint 4: magic weapon rows (S4-1a)

From [character-sheet-full](../specs/character-sheet-full.md) FR-CHARX-54–57, [combat-tracker](../specs/combat-tracker.md) FR-CBT-86. **Built by `build/weapon-rows`**. No table or column; the `Attack` fields are S4-0's ([§51](021-combat-extras-and-damage.md#51-sprint-4-rules-core-s4-0)). Protocol side: [protocol §71](../protocol/031-character-sheet.md#71-sprint-4-magic-weapon-rows-on-the-sheet-s4-1a).

| Table / leaf | Change | Default | Visibility | Source |
|---|---|---|---|---|
| `game_log_entry.payload` (`roll` kind, JSON leaf) | item + `part? {type \| null, extra}` on each damage item of an attack row with extra parts (`char.roll`) | absent; old rows parse | as the entry | FR-CHARX-55 |
| `roll` rows | one row per extra part (category `damage`, label "‹name› damage (‹type›)") in the same entry | — | as today | FR-CHARX-55 |

- **Derived (never stored):** rolled numbers = stored `toHit` / `damage` + `bonus` (`attackRollSpecs`, `attackNumbers`); the line's merged run.
- **Fixtures:** `weapon-flame-tongue` (S4-0) reused; no new unit or bundle. **CON-44:** `part` markers +3,780 B per viewer on 30 heavy entries.

## 145. Rest buttons (fix/rest-buttons)

From [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-121–124 (DM request 2026-10-29). **No new table, column or record type.** `char.rest` ([protocol §183](../protocol/031-character-sheet.md#183-rest-buttons-fixrest-buttons)) writes existing fields in one transaction:

| Field | Short rest | Long rest |
|---|---|---|
| `creature_sheet.features[].used` | 0 where `reset: short` | 0 where `reset` is set |
| `creature_sheet.slotsUsed` | — | `{}` |
| `creature_sheet.hitDiceUsed` | — | up to `max(1, ⌊Σ class levels / 2⌋)` dice back, largest die first |
| `entity.hpCurrent`, `tempHp`, `deathSuccesses`, `deathFailures` | — | `hpMax`, 0, 0, 0 (the only HP store; PC combatants read it) |

- New `game_log_entry` kind `char.rest` (payload `{characterId, kind}`), not public, `audiencePlayerId` = the owner.

## 155. Class resources: pact slots, pact weapons, sorcery points, uses with a cost (build/cres-pact)

From [class-resources](../specs/class-resources.md) FR-CRES-01–15. **Two new columns on an existing table; no new table or record type.**

| Field | Type | Default | Rule | Source |
|---|---|---|---|---|
| `creature_sheet.pact_used` (`pactUsed`) | int 0–4 | 0 | ≤ `spellcasting.pact.slots`; lowering it (or removing `pact`) clamps in the same tx (CHARX definition hook). `char.rest` short **and** long set it to 0 | FR-CRES-02, -03 |
| `entity.statBlock.spellcasting.pact` (JSON leaf, zod) | `{level 1–5, slots 1–4}` optional | absent | The pact slots' level and count, beside `slots`; both kinds | FR-CRES-01 |
| `entity.statBlock.attacks[].pactWeapon` (JSON leaf, zod) | bool optional | absent (= false) | Any number of rows | FR-CRES-14 |
| `creature_sheet.slots_created` (`slotsCreated`) | **JSON leaf** `{"1"…"5": int 0–9}` | `{}` | Created slots not yet spent (Flexible Casting); ticking a level spends them first; a long rest clears them, a short rest keeps them; not clamped by the slot maxima | FR-CRES-07, -08 |
| `creature_sheet.features[].pool` (JSON leaf, zod) | `"sorcery-points"` optional | absent | Marks the sorcery points row; needs `usesMax`; at most one per sheet | FR-CRES-05 |
| `creature_sheet.features[].spend` (JSON leaf, zod) | `{from: {feature: id} \| {pact: true} \| {slot: "any"}, amount: 1–20 \| "ask"}` optional | absent | What the row's Use spends; never its own id; a missing source shows "Spend source missing" | FR-CRES-09 |
| `game_log_entry` kind `char.resourceUse` | payload `{characterId, action use \| convert \| create, name, detail, left?, ops[1..4]}`; `ops` = `{on: feature, id, n} \| {on: slot \| created, level, n} \| {on: pact, n}` | — | One line per Use / conversion / created slot; public unless the sender's switch is off (then `audiencePlayerId` = owner); `undone` set by Undo | FR-CRES-12 |
| `rule_trigger.rule.when[]` (JSON leaf, zod) | + `{if: "pactWeapon"}` | — | `hit` and `roll` triggers only; holds when the roll's row (by name, as `row`) is one of the owner's `pactWeapon` attack rows; never a spell row | FR-CRES-15 |

- **Upgrade:** both columns are added by push with their defaults; existing sheets read 0 / `{}`. No boot copy.
- **Visibility:** as the sheet (DM + owner) and the stat block.
- **Fixtures:** `char-vex` (Sorcerer 5 / Warlock 2, pact `{1, 2}`, "Font of Magic" sorcery points 5, "Quickened Spell" / "Twinned Spell" / "Eldritch Smite" spend links, "Pact blade" pact weapon, "Smite" trigger; links set by the fixtures-only command `char.linkSpendByName`); bundle `class-resources`.
