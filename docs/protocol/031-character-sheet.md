# Protocol: character sheet

Part of the [protocol](README.md): the section index and how to add one are there.

## 31. Sprint 1: character-sheet-full

From [character-sheet-full](../specs/character-sheet-full.md) (CHARX, `complete`, #178, #179; [ADR-0036](../architecture/adr/0036-full-sheet-derivation.md)). **Built by `fix/charx-core`** (shared branch first, slice 1) and **`build/character-sheet-full`** (slices 2–3): marked *built*. Slice 4 (combat routes) **built by `fix/charx-combat-routes`**. Data side: [data model §20](../data-model/020-character-sheet.md#20-sprint-1-creature-sheet), [§11](../data-model/009-scenes.md#11-scenes-entity).

**Record types**

| Type | Status | Visibility | Source |
|---|---|---|---|
| `creature-sheet` | **built**: table; record type + zod record `CreatureSheetRecord` (`@shared/character-sheet/sheet`), the row + `id` (= `entityId`) | DM full; owner (row's `ownerPlayerId` copy) full; others hidden | [FR-CHARX-36](../specs/character-sheet-full.md#6-functional-requirements) |
| `entity` | redaction **built**: other players get the one whitelist `id, kind, name, portraitAssetId, ownerPlayerId, down, level, className, species` + `deathState` (*built, fix/cbtx-core*, [§32](032-combat-extras.md#32-sprint-1-combat-extras)) + `hpCurrent, hpMax, tempHp, ac` (*sprint 8, built, build/cb-party*, [ADR-0063](../architecture/adr/0063-party-hp-visibility.md)); a key whose value is `undefined` is left out | FR-ENT-15 + whitelist | [FR-CHARX-35](../specs/character-sheet-full.md#6-functional-requirements) |

**WS intents** (default deny; none optimistic) **built** (strict zod in `@shared/character-sheet/sheet` and `schemas`; names `CHARX_INTENTS`): `char.create`, `char.approve`, `char.setLock`, `char.edit`, `char.putRow` / `char.deleteRow` / `char.moveRow`, `char.useResource`, *(rest buttons, [§183](#183-rest-buttons-fixrest-buttons))* `char.rest`, `char.roll` gains `skill?`, `attackId?`, `spellId?` and the new kinds. Payloads, roles and results: [CHARX §9](../specs/character-sheet-full.md#9-api--events). `char.edit` `set` keys = `SHEET_EDIT_FIELDS`; row lists = `SHEET_ROW_LISTS`; counters = `SheetResource` (all **built**, `src/shared/events/character-sheet.ts`).

**Domain events**: [§8](005-records-intents-events.md#8-domain-events) rows; `CharacterRolled` amendment in [§22](020-combat.md#22-combat-domain-events). Schemas and emitters **built**. All logged, none undoable ([FR-CHARX-19](../specs/character-sheet-full.md#6-functional-requirements)).

**Internal server APIs** (in the caller's transaction; emit nothing)

| API | Owner | Status | Contract | Source |
|---|---|---|---|---|
| `createIn(env, body) → {record, change}` | ENT | built | `POST /api/entities` minus HTTP and event: validated `CreateEntityBody` in; name, owner, portrait, derive checks; character `hpCurrent = hpMax`; `level` / `className` from `classes` | OQ-CHARX-19, [FR-CHARX-08](../specs/character-sheet-full.md#6-functional-requirements) |
| `updateIn(env, id, next, hooks) → {before, record, changes}` | ENT | built | `PUT` minus HTTP and event, definition-changed hooks included (`changes` = `entity` change, then hook rows). `next` = `UpdateEntityBody` + optional `hpCurrent` (character), clamped 0…hpMax; absent → FR-ENT-11 clamp. Imported → `forbidden`, other campaign → `not_found`. `hooks` = `definitionHooksOf(services)` | OQ-CHARX-19, [FR-CHARX-13/15](../specs/character-sheet-full.md#6-functional-requirements) |
| `followHpMax(before {hpCurrent, hpMax}, hpMaxAfter, {draft})` | ENT | built | FR-CHARX-15: draft → new max; full HP → new max; else clamp. CHARX passes the result as `updateIn`'s `hpCurrent` | [FR-CHARX-15](../specs/character-sheet-full.md#6-functional-requirements) |
| `withClassTotals`, `withAttackIds(block, nextId)` | ENT (`@shared/entities`) | built | `level` = Σ class levels, `className` = names joined "/" (every entities write applies it); legacy attacks get `ctx.ids` ids (CHARX's first write) | [FR-CHARX-04/16](../specs/character-sheet-full.md#6-functional-requirements) |
| Derivation helpers | ENT (`@shared/entities`) | built | `proficiencyBonus`, `checkBonus`, `saveBonus`, `skillBonus`, `passiveScore`, `spellAttackBonus`, `spellSaveDc`, `hitDice`, `sheetValue`, `overrideOf`, `isOverridden`, `withoutOverride`; signatures unchanged (stat block in), overrides honoured. **CBTX concentration:** `saveBonus(stats, "con")` = `concentrationSaveBonus(stats)`, a `save.con` override wins | [FR-CHARX-05–07](../specs/character-sheet-full.md#6-functional-requirements), [§7.1](../specs/character-sheet-full.md#71-sheet-sections-seam-combat-extras) |
| `sheetAttack(env, creatureId, ref) → {name, toHit, damage, damageType}` | CHARX | built (`characters.sheetAttack`; pure `resolveSheetAttack(stats, sheet, ref)` in `@shared/character-sheet/logic`, also used by combat's client route) | For `cbt.attack` (`attackId?` / `spellId?`): no ref = first attack; unknown row → `not_found`; spell without `roll: attack`, damage or spellcasting → `conflict`; `damageType` null when unset | OQ-CHARX-12 |
| `characterRolls(stats, sheet, kind, ref)` | CHARX (`@shared/character-sheet`) | built | Roll specs per [CHARX §6 table](../specs/character-sheet-full.md#6-functional-requirements) → `{ok, specs}` or `{ok: false, code: not_found \| conflict, message}`; the MVP form `characterRolls(stats, kind[, ability])` stays for combat | [FR-CHARX-21](../specs/character-sheet-full.md#6-functional-requirements) |

**Hooks and registries**: CHARX's definition-changed hook line `character-sheet.sheet-copies` in `src/server/features/entities/definition-hooks.ts` (owner copy, counter clamp; FR-CHARX-13/17) **built**. Client sheet sections `src/client/common/features/character-sheet/sheet-sections.ts` **built** (created empty; contract `SheetSection` + `sectionsFor` in `./sections`, slots header / hp / vitals / main / tab (`hp`: the Hit Points box's Temp column, K11; `cbtx.temp-hp` there), each section in its own error boundary; [§7.1](../specs/character-sheet-full.md#71-sheet-sections-seam-combat-extras)); `creatureActions` "Sheet" (`charx.sheet`, DM) **built**. `char.roll` payload helpers send `skill` / `attackId` / `spellId` (`charRollPayload`, built). Roll routes `claim(store, characterId, kind, ref?)` (FR-CHARX-24) **built** (fix/charx-combat-routes): every sheet roll asks the routes with its row's `ref` (`routeRef`); a hidden claim renders nothing. DM Initiative row: a definition with several attack rows gets an attack picker (`cbt-init-row-attack-option`, `data-value` = attack id; OQ-CHARX-12). Drafts are left out of `partyCharacterIds: null` at `cbt.start` and in the encounter editor (OQ-CHARX-13).

## 39. Sprint 3: sheet senses (V5)

From [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) (CHARX sprint 3, FR-CHARX-49–53; #207, #210). **Built by `build/sheet-senses`** (V5, sheet lock): the `char.edit` key only; no record type, table or event. FOG's re-derive on a senses edit (FR-CHARX-52) is V2's definition-changed hook line. Data side: [data model §26](../data-model/026-vision.md#26-sprint-3-vision-core-v0) (`entity.statBlock.senses`).

| Piece | Contract |
|---|---|
| `char.edit {creatureId, set: {senses}}` | `senses` = the whole `Senses` object (strict; `@shared/entities/schemas`); not nullable. Added to `CharEditSet` and `SHEET_EDIT_FIELDS` (`src/shared/events/character-sheet.ts`). Who: as every `set` key (DM any character / custom NPC; owner unless locked; imported → `forbidden`; FR-CHARX-18) |
| `seesInvisible` (FR-CHARX-53) | Absent = the stored value. A player whose value differs from the stored one → `forbidden` "Only the DM can change Sees invisible" (nothing written; the other keys alone pass). Stored only when true (false → key omitted) |
| Event | One `CharacterSheetEdited {op: "set", fields: ["senses"]}`; same value → success, no event (FR-CHARX-15). Changes: the `entity` row (+ hook rows) |
| Visibility | Unchanged (FR-CHARX-51): `senses` rides on the stat block, so DM + owner only; not on `RedactedCharacter`; tokens carry no copy (token hooks copy image + size only) |
| Fixture | Unit `vision-senses` (`fixtures/units/character-sheet/`): one `char.edit {senses}` per character (Mira 30 / 0 / false; Thorn 0 / 60 / true). In no bundle until FOG's `vision` (V2) |

## 71. Sprint 4: magic weapon rows on the sheet (S4-1a)

From [character-sheet-full](../specs/character-sheet-full.md) (FR-CHARX-54–57) and [combat-tracker](../specs/combat-tracker.md) (FR-CBT-86); MOD §13.1. **Built by `build/weapon-rows`** (sheet folder lock after V6; `creature-form.tsx` before C-art; `src/shared/dice-roll-log/{schemas,roll-kind}.ts` under a sequence lock, orchestrator-approved). Data side: [data model §54](../data-model/020-character-sheet.md#54-sprint-4-magic-weapon-rows-s4-1a). The `Attack` zod (`bonus`, `extraDamage`) is S4-0's ([§66](066-combat-damage.md#66-sprint-4-rules-core-s4-0)).

**Intents** (no new intent)

| Intent | Change | Source |
|---|---|---|
| `char.putRow` (attacks) | carries `bonus?` / `extraDamage?` (S4-0 zod); owner (unlocked) and DM, both kinds; bad parts (`7d6`, untyped, 3 parts, `bonus` 4) → `invalid`, nothing written | FR-CHARX-54 |
| `char.roll` `attack` / `damage` | rolls `1d20 + toHit + bonus`; the base part = `damage` with `bonus` on its constant (`2d6+4` → `2d6+5`), typed `damageType`, mods (Rage) attach here; then **one roll per extra part**, row order, typed, **no roll subject**. All rolls in the one entry (FR-DICE-26); `rollIds` / `CharacterRolled.rollIds` list them all (event schema unchanged). `manual` / `manualParts` up to 4 (`SHEET_MANUAL_MAX`): `attack` 2 + n, `damage` 1 + n (n ≤ 2), exact count checked against the row's specs ("Enter 3 physical rolls for attack"); each manual entry checked against its own part's expression | FR-CHARX-55 |
| `entities.update` / `PUT /api/entities` | the creature form's whole replace keeps the first attack's `id`, `bonus`, `extraDamage` and the attack rows after it (it edits neither) | FR-CBT-86 |

**Schemas** (zod; optional, old rows parse and render unchanged)

| Schema | Change | Source |
|---|---|---|
| `RollPayloadItem` (`@shared/dice-roll-log/schemas`, `roll` kind) | + `part? {type: DamageType \| null, extra: boolean}` (`RollPart`): set by `char.roll` on every damage item of a row with extra parts (base `extra: false`, `type` null = untyped base). Public like the item | FR-CHARX-55 |
| `SheetRollIntent` (`char.roll`) | `manual` ≤ 4, `manualParts` ≤ 4 lists (was 2); count range per kind as above | FR-CHARX-55 |
| `CharacterRollSpec` (`@shared/character-sheet/logic`) | + `part?` (as above); `SheetAttack` + `bonus` (0 = none), `extraDamage` ([] = none; spells 0 / []); `attackRollSpecs` → `[hit, base, ...extras]` with the bonus folded in. Combat consumes these (S4-1b): no second bonus | FR-CHARX-55, FR-CBT-81 |

**Log line** (`roll` kind, `formatLine`): a base item followed by its `extra` items is **one run**: "Brakka — Flame Tongue greatsword damage: 2d6+5 (3 + 5) + 2 Rage slashing + 2d6 (2 + 6) fire = 23"; name = the base label without " (type)"; one `die` segment per die of every part (seams S8); one total; "physical" once. Items without `part` render byte-for-byte as before; a lone base or an orphan extra renders as a plain roll. FR-DICE-28 kind contract unchanged.

**Visibility** (FR-CHARX-57): no new record type; weapon fields live in `entity.statBlock` (DM + owner; definitions DM only; not on the other-players whitelist). Leak test `weapon-rows-sync.test.ts`: `player-2` frames / snapshot / reconnect never carry "Flame Tongue", `extraDamage` or `"bonus"`; a custom monster's weapon row reaches no player; players' `sync.load` of definitions → `forbidden`.

**Client** (FR-CHARX-56): Actions tab row line 1 name + Badge `charx-attack-bonus` (`data-value` = bonus) when bonus > 0; line 2 `charx-attack-numbers` "+8 · 2d6+5 slashing + 2d6 fire" (wraps between parts). Edit: Magic Select `charx-attack-bonus` (`data-value` 0–3), extra part rows `charx-attack-extra` (`data-value` = index: dice `charx-field` `attacks.<id>.extraDamage.<i>.damage`, `charx-attack-extra-type`, `charx-attack-extra-delete`), `charx-attack-extra-add` (disabled at 2), inline `charx-attack-extra-error` ("Use NdM+K: up to 6d12+10" / "Pick a damage type"; nothing sent). Extra parts have no preview subject (mods on the base part). NPC sheet the same (DM).

| Item | Figure |
|---|---|
| CON-44 | `part` markers on 30 heavy roll entries × 3 items: DM +3,780 B, each player +3,780 B; with S4-0's extra rolls DM 714,404 B, players max 324,224 B (`weapon-rows-con44.test.ts`) |

## 183. Rest buttons (fix/rest-buttons)

From [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-121–125 and [party-board](../specs/party-board.md#6-functional-requirements) FR-PARTY-79 (DM request 2026-10-29; OQ-CHARX-08 reopened). **Built by `fix/rest-buttons`.**

| Item | Shape | Rule | FR |
|---|---|---|---|
| Intent `char.rest {characterIds, kind}` *(new, DM)* | `characterIds` 1–20 distinct ids, `kind` `short` \| `long` (`CharRestIntent`, `@shared/character-sheet/sheet`); result `{rested: string[]}` | All checked first (unknown / other campaign → `not_found`, imported → `forbidden`, monster → `invalid`); player → `forbidden`. One transaction | FR-CHARX-121 |
| Event `CharacterRested {characterId, kind, entryId}` *(new)* | one per character something changed for, sent order | changes: `creature-sheet` and / or `entity` (`hpCurrent`, `tempHp`, `deathSuccesses`, `deathFailures`) upserts + the line; nothing changed → no event | FR-CHARX-121 |
| Log kind `char.rest {characterId, kind}` *(new, `src/shared/character-sheet/rest-kind.ts`)* | "Mira takes a long rest" | not public; `audiencePlayerId` = the owner (DM + owner), unowned → DM only | FR-CHARX-124 |

- **Rules** (`restOutcome`, `@shared/character-sheet/rest`): short → `features[].used = 0` where `reset: short`; long → HP `hpMax`, temp HP 0, death saves 0 / 0, `slotsUsed = {}`, `used = 0` where `reset` is set, hit dice back `max(1, ⌊Σ class levels / 2⌋)`, largest die first. Conditions / effects untouched.
- **Registry lines** (append-only): log-entry kind `char.rest` in `src/shared/dice-roll-log/kinds.ts`; fixture unit `rest-spent`, bundle `rest-e2e`.
- **Client:** sheet `charx-rest*` (DM, characters), Party Manager `party-rest-*` (DM); both send `char.rest`.
- **CON-44:** 0 B snapshot growth (no new field); a rest's event carries the same upserts as counter clicks + one log line per character.

## 201. Class resources: pact slots, pact weapons, sorcery points, uses with a cost (build/cres-pact)

From [class-resources](../specs/class-resources.md) FR-CRES-02–15. **Four new intents, four events and log kind `char.resourceUse`; no new record type.**

| Intent | Who | Validation | Result | Event |
|---|---|---|---|---|
| `char.convertSlot {characterId, from: {slot: 1–9} \| {pact: true}}` | DM; owner (locked ok); characters only | a sorcery-points row; a slot of that kind left (created ones first); points after ≤ the maximum, else `invalid` "Sorcery points are full" | `{points}` (left after) | `CharacterSlotConverted {characterId, from, points: {before, after}}`, `creature-sheet` upsert |
| `char.useFeature {characterId, rowId, amount?, slotLevel?, overspend?, public?}` | as above | the row's `spend`: `amount` iff "ask", `slotLevel` iff any slot (created first); a feature source short of uses → `conflict` "Not enough … (n left)" unless `overspend` (floor −9); no pact slot → `conflict`; a row with its own uses spends 1 of them too | `{entryId}` | `CharacterFeatureUsed {characterId, rowId, entryId}`, `creature-sheet` + `game-log-entry` |
| `char.undoResourceUse {entryId}` | DM; the line's sender | a `char.resourceUse` line, not undone, no long rest of the character after it, a created slot it made still unspent; gives the `ops` back (clamped) and marks the line undone | `{}` | `CharacterResourceUseUndone {characterId, entryId}` |
| `char.createSlot {characterId, level: 1–5}` | as above | points left ≥ cost (2 / 3 / 5 / 6 / 7), else `invalid` "A 3rd-level slot costs 5 sorcery points (2 left)"; ≤ 9 created per level | `{points}` | `CharacterSlotCreated {characterId, level, points}`, `creature-sheet` upsert |

- **`char.useResource {slot}`** with `delta > 0` on a level with created slots spends those first (`slotsCreated` drops, `used` only for the rest); the event's `before` / `after` are `used`, so they may be equal. A negative delta only lowers `used`.
- **`char.rest` long** also writes `slotsCreated: {}`.
- **Lines** (FR-CRES-12): `char.convertSlot`, `char.createSlot` and `char.useFeature` each append one `char.resourceUse` line in their transaction ("Vex · Quickened Spell · −2 sorcery points (3 left)"); their results and events carry its `entryId`. `public?: false` (the sheet's per-browser switch) → not public, `audiencePlayerId` = the owner; otherwise public for everyone. Game-log action `cres.undo` (sender or DM) sends `char.undoResourceUse`.
- **`char.putRow` features**: `pool: "sorcery-points"` needs `usesMax`; a second pool row on the sheet → `invalid` "Only one sorcery points row".

- **`char.useResource`**: `resource` also takes `{pact: true}` (the pact slots): `used = clamp(used + delta, 0, spellcasting.pact.slots)`, `reset` → 0; no pact slots → max 0, no change, no event. Same roles as slots (DM; owner, locked ok). `CharacterResourceUsed` carries the same resource.
- **`char.rest`**: short and long both write `pactUsed: 0` (in the `creature-sheet` change, only when it was above 0). The short-rest confirm reads "Resets short-rest feature uses and pact slots. Spend hit dice on the sheet."
- **`char.edit`** `set.spellcasting` and **`char.putRow`** attacks accept `pact` / `pactWeapon` (the stat-block zod); the content tools (`character_edit`, `character_put_row`) take them through the same schemas.
- **`mod.putTrigger`** filters: + `{if: "pactWeapon"}` on `hit` / `roll` (`turnStart` → `invalid`). The roll hook and the tray preview set the fire fact from the owner's stat block: a weapon roll whose `row` name matches a `pactWeapon` attack row. Words: "with a pact weapon".
