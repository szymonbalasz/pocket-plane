# Data model: companions, pets, summons

Part of the [data model](README.md): the section index and how to add one are there.

## 89. Sprint 6: companions core (CP0)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-105–124 and [entities](../specs/entities.md#8-data-model) FR-ENT-31–38 (#252, #288; [ADR-0056](../architecture/adr/0056-companion-visibility.md)). **Built by `fix/cp-core`** (schema lane after IM-1, seams S1; drizzle push, push-safe: plain `ADD COLUMN`s only, nullable or defaulted, no FK on an added column (drizzle-kit would rebuild the table at the next push), no backfill). Protocol side: [protocol §112](../protocol/112-companions.md#112-sprint-6-companions-core-cp0).

### Changed

| Table / field | Change | Rule | Source |
|---|---|---|---|
| `entity.companion_of` | + ID (character of the campaign) \| null, plain id (no FK) | a pet's owner PC; null = not a pet; set by `POST /api/pets` or `PUT` (`companionOf`), cleared by release | FR-ENT-31, -33 |
| `entity.turn_mode` | + `after-owner` \| `in-owner-turn` \| `own` \| null | a pet's default mode (default `after-owner`), copied to its combatant at join; a mode change in a fight never writes it back | FR-ENT-31, FR-CBT-106 |
| `entity.pet_present` | + bool, default false; DM only | the pet has an active combatant the DM didn't hide (sprint 10 BL-114: a bound one by its token's `hidden`) or an unhidden token on the active scene; server-written in the causing command's transaction | FR-ENT-37 |
| `entity.owner_player_id`, `entity.hp_current` | now also set on pets | owner copy of `companion_of`'s player (rewritten with it, FR-ENT-34); kept HP 0…`hpMax` (written back at End) | FR-ENT-31, FR-CBT-113 |
| `combatant.owner_character_id`, `owner_player_id` | + ID \| null ×2, plain ids | both set or both null; `owner_player_id` = the owner PC's player, rewritten with it | FR-CBT-105, FR-ENT-34 |
| `combatant.turn_mode` | + mode \| null | null iff not a companion; a release clears it (ranks as `own` with the owner's number) | FR-CBT-106, -111 |
| `combatant.pet`, `combatant.owner_hidden` | + bool ×2, default false | `pet` = HP written back at End; `owner_hidden` = copy of the owner combatant's `hidden` (DM only), written by every rerank | FR-CBT-105, -116 |
| `combatant.concentration_effect_id` | + ID \| null, plain id; DM only | the owner's concentration a summon is linked to (CP3 writes it) | FR-CBT-110, -120 |
| `combatant.card` | + **JSON leaf** `companionCard(statBlock)` \| null | `{size, type?, ac, hpMax, speed?, attacks ≤ 8 [{id, name, toHit, bonus?, damage, damageType?, extraDamage?}], more?}`; stable row ids (the row's own, else `ctx.ids` at copy, kept while the row at that index keeps its name); written at join / `setCompanion`, refreshed by the definition hook, cleared on release; ≤ 2,038 B | FR-CBT-117, FR-CHARX-60 |
| `combatant.position` | 0 = **no rank** (record: null) | an `in-owner-turn` companion while its owner is eligible acts inside the owner's turn (the column stays NOT NULL: a nullable change makes push rebuild and empty the table) | FR-CBT-107 |
| `combatant` owner view (wire) *(CP4, build/cp-card)* | + `entityId` on a **pet** companion's owner view | the owner's own pet row id (the owner has the row in full), so the companion card lists a pet in a fight once (FR-CHARX-61); a summon's owner view and other players' views never carry it; no column change | FR-CHARX-61, FR-CBT-116 |
| `cbt.attack` line `dmPayload.toHitNatural` *(CP4 walkthrough 7, build/cp-card)* | + int \| null, optional | a companion attacker's d20 face; its `payload.toHit.natural` is null and its outcome entry's `rollIds` hold none of the card's rolls (players get totals only) | FR-CBT-114, ADR-0056 |
| `game_log_entry.audience_player_id` | + ID \| null, plain id | a non-public entry also reaches this player: a companion's roll lines (DM + owner) | FR-CBT-114, ADR-0056 |
| Log-entry kind `cbt.companion` *(new)* | payload `{action: summon \| dismiss \| follows \| release \| hostile, name, ownerName?, count?}`, dmPayload `{turnMode?}` | `public` iff the combatant is visible to players; DM text adds the mode | FR-CBT-122 |
| `cbt.attack` line payload (companion attacker) | `toHit` = `{dice: null, constant: 0, total, natural}` | the "N + M" split, bonus and effect parts only in `dmPayload` | FR-CBT-114 |

- **Derived (not stored):** `isPet` (`companionOf ≠ null`); `isSummon` (`ownerPlayerId ≠ null ∧ ¬pet`); ranks per mode and owner state (`ranks`, `inTurnCompanionsOf`, `@shared/combat-tracker/rules.ts`); a pet's redacted `band` (FR-CBT-26 on `hpCurrent` / `statBlock.hpMax`).
- **Persisted runtime state:** companion fields and HP on the combatant; a pet's kept HP and presence on its entity. No new table or record type.
- **Fixtures:** units `cp-srd` (SRD Owlbear, Fire Elemental), `pet-owlbear`, `pet-drake`, `cp-pet-thorn`, `cp-ally`; bundles `companions-prep`, `companions`, `companions-e2e`, `companions-start`, `companions-ally`.
- **CON-44** (`src/server/ws/snapshot-size.test.ts`, realistic-heavy harness): 24 owned combatants with 8-attack max cards + 18 present pets (3 per player, max names and blocks): DM 691,105 → 796,753 B (owned combatants +54,816 B, pets +50,832 B; 776,111 B left of 1.5 MiB); players 310,614–313,914 B (+24,779 B each; 210,374 B left of 512 KiB).

## 90. Sprint 6: companion turns client (CP2)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-107–109, -115, -118, -119. **Built by `build/cp-turns`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent beyond CP0's fields. Protocol side: [protocol §117](../protocol/112-companions.md#117-sprint-6-companion-turns-client-cp2).

| Derived (not stored) | Where | Rule | Audience | Source |
|---|---|---|---|---|
| Row layout | per render | `companionLayout`: lines = `in-owner-turn` without a rank, in the owner PC's row; indent = ranked by the owner | each client its own rows | FR-CBT-107 |
| Owner name | per render | the owner PC's combatant name, else its character's | each client | FR-CBT-118, -119 |
| Own companion | per render | `ownerPlayerId = you` (players only receive HP / `card` on these) | player | FR-CBT-119 |
| Pet offers | Start dialog | joining PCs' pets; ticked iff a token of the pet is on the scene (DM ticks override, reset on open) | DM | FR-CBT-109 |
| Card request | client memory | `{id, n}`, lost on reload | player (DM when CP4 opens it there) | FR-CBT-119 |

## 93. Sprint 6: pets (CP1)

From [entities](../specs/entities.md#8-data-model) FR-ENT-36, -39 and [party-board](../specs/party-board.md#67-sprint-6-companions-tab) FR-PARTY-41–46 (#252). **Built by `build/cp-pets`**. **No schema change**: CP0's columns ([§89](#89-sprint-6-companions-core-cp0)). Protocol side: [protocol §121](../protocol/112-companions.md#121-sprint-6-pets--new-pet-pet-hp-companions-tab-cp1).

| Table / field | Change | Rule | Source |
|---|---|---|---|
| `entity.hp_current` (pets) | now also written by `pet.adjustHp` | clamped 0…`statBlock.hpMax`; refused while the pet is an active combatant (its HP lives on the combatant) | FR-ENT-36 |
| `event_log` | + `PetHpAdjusted {petId, before, after}` rows | logged, not undoable | FR-ENT-36 |

- **Derived (client, not stored):** the Companions tab's groups and rows (`companionGroups`, `src/client/common/features/party-board/logic.ts`): owner PC, HP for the DM / owner (combatant in a fight, else the pet row), band for others, "In combat"; the Creatures row's `pet` (owner PC + player) and "Pet of ‹PC›" badge.
- **Fixtures:** `pet-owlbear` gains `pet.adjustHp −14` (45 / 59); `session-sim-10` gains `pet-owlbear`, `pet-drake`; bundle `cp-pets-e2e`.

## 95. Sprint 6: summons (CP3)

From [combat-tracker](../specs/combat-tracker.md#8-data-model) FR-CBT-110, -112, -113, -120 (#252, #288, #295). **Built by `build/cp-summon`**. Protocol side: [protocol §124](../protocol/112-companions.md#124-sprint-6-summons-cp3).

| Field / record | Change | Rule | Source |
|---|---|---|---|
| `combatant.summoned` | + bool, NOT NULL default false (push-safe `ADD COLUMN`, like `pet`); DM only | made by `cbt.summon`; its bound token is deleted at Dismiss / End. A companion made with `cbt.setCompanion` (charmed goblin) keeps its token, owner cleared | FR-CBT-110, -112, -113 |
| `combatant.concentration_effect_id` | now written | `cbt.summon {linkConcentration}` = the owner's active concentration; cleared (null) by the effect hook when that effect ends | FR-CBT-110, -120 |
| Notification kind `cbt-summon-concentration` *(new)* | payload `{encounterId, ownerCharacterId, effectId, combatantIds}`, resolution `{outcome}` | one per owner + ended concentration; resolved `dismissed` (its action), `hostile` / `gone` (none of its summons left active with the owner); dismissed at End | FR-CBT-120 |
| `cbt.attack` line payload (companion attacker) | `attackName` absent; `dmPayload.attackName` set | other players get totals only, never the attack's name | FR-CBT-114 |
| Log-entry kind `cbt.companion` | + action `mode`, payload `turnMode?` | a mode change with the same owner | FR-CBT-122 |

- **Derived (not stored):** a card's summons left = its `combatantIds` still active with `ownerCharacterId` = the card's owner.
- **Persisted runtime state:** none new beyond the column and the notification rows.
- **Fixtures:** unit `cp-combat` (pets join through Add; Thorn's Conjure Elemental; Fire Elemental for Mira after-owner, Brakka in-owner-turn, Thorn own 9 + linked), appended to `companions` and `session-sim-10` (loads on `session-sim-9`'s running fight).
- **CON-44** (`snapshot-size.test.ts` heavy harness, measured with a throwaway probe): `summoned` on every combatant row → DM 765,752 → 766,523 B (+771 B; 806,341 B left of 1.5 MiB); players unchanged (the flag is never redacted in). `session-sim-10` with `cp-combat`: DM 64,264 B, players 32,243 / 24,394 B (+6,384 / +4,493 B over sim-9).
