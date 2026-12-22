# Data model: combat: roll, log entry, notification, encounter, combatant

Part of the [data model](README.md): the section index and how to add one are there.

## 14. Combat: ER diagram

Consolidated 2026-10-12 from the Combat specs [character-sheet](../specs/character-sheet.md) (CHAR), [dice-roll-log](../specs/dice-roll-log.md) (DICE), [notifications](../specs/notifications.md) (NOTE), [combat-tracker](../specs/combat-tracker.md) (CBT), after review-combat-3 and decisions #134–#140; specs `complete` (#142). Earlier sections amended per [CON-34–37](001-foundation.md#8-conflicts-log) (fix/combat-core). Protocol side: [protocol §20–§27](../protocol/020-combat.md#20-combat-record-types).

**Built** (fix/combat-core): every table below is a shared definition in `src/server/db/schema.ts` (`roll`, `gameLogEntry`, `gameLogSettings`, `notification`, `encounter`, `encounterEntry`, `combatant`, `hpChange`); the owning features write the rows. `seq` inserts use `notificationSeqNext`, `encounterSeqNext`, `encounterEntrySeqNext`, `combatantSeqNext`, `hpChangeSeqNext` (CON-20). Enum values: roll categories `attack`, `damage`, `saving-throw`, `ability-check`, `skill-check`, `contested`, `initiative`, `healing`, `other` (`ROLL_CATEGORIES`, `@shared/events/dice-roll-log`; settings columns are their camelCase forms); modes `ROLL_MODES`; multipliers `DAMAGE_MULTIPLIERS` (`@shared/events/combat-tracker`).

```mermaid
erDiagram
  CAMPAIGN ||--o{ ROLL : has
  CAMPAIGN ||--o{ GAME_LOG_ENTRY : has
  CAMPAIGN ||--o| GAME_LOG_SETTINGS : "id = campaignId"
  GAME_LOG_ENTRY }o--o{ ROLL : "rollIds (JSON, no FK)"
  ENCOUNTER |o--o{ GAME_LOG_ENTRY : "encounterId"
  CAMPAIGN ||--o{ NOTIFICATION : has
  PLAYER |o--o{ NOTIFICATION : "audiencePlayerId, actionPlayerId"
  CAMPAIGN ||--o{ ENCOUNTER : has
  SCENE |o--o{ ENCOUNTER : "sceneId (set null)"
  ENCOUNTER ||--o{ ENCOUNTER_ENTRY : "cascade"
  ENTITY ||--o{ ENCOUNTER_ENTRY : "definitionId"
  ENCOUNTER ||--o{ COMBATANT : "created at start"
  ENTITY ||--o{ COMBATANT : "entityId (character or definition)"
  TOKEN |o--o{ COMBATANT : "tokenId (set null)"
  ASSET |o--o{ COMBATANT : "imageAssetId"
  ENCOUNTER ||--o{ HP_CHANGE : has
  COMBATANT ||--o{ HP_CHANGE : "targetId, attackerId"
  NOTIFICATION |o--o{ HP_CHANGE : "cardId (damage card)"
  GAME_LOG_ENTRY ||--o| HP_CHANGE : "entryId"
  ROLL {
    ID id PK
    ID campaignId FK
    timestamp at
    string rollerRole "dm | player"
    ID rollerPlayerId FK "nullable"
    string actorKind "dm | player | entity | token"
    ID actorId "nullable, no FK"
    text actorName "copied at roll time"
    ID targetEntityId "nullable, no FK"
    ID targetTokenId "nullable, no FK"
    text targetName "nullable"
    string category "9 roll categories"
    text label "0-60, nullable"
    string source "dice | char | cbt"
    text expression "normalised"
    string mode "normal | advantage | disadvantage"
    boolean manual
    json dice "JSON leaf {faces, value, kept}[]"
    int constant
    int total
    int natural "nullable"
    ID replacesRollId "reserved (gems), null"
  }
  GAME_LOG_ENTRY {
    ID id PK
    ID campaignId FK "UK with n"
    int n "per-campaign counter"
    timestamp at
    string kind "log-entry kind registry"
    string category
    boolean public "stamped once"
    boolean undone
    string rollerRole
    ID rollerPlayerId FK "nullable"
    text actorName
    json payload "JSON leaf, per kind, player-safe"
    json dmPayload "JSON leaf, nullable, DM only"
    json rollIds "ID[]"
    ID encounterId FK "nullable"
    ID supersededBy "reserved (gems), null"
  }
  GAME_LOG_SETTINGS {
    ID id PK "= campaignId"
    ID campaignId FK
    boolean attack "one per category, 9 total"
  }
  NOTIFICATION {
    ID id PK
    ID campaignId FK
    int seq "insertion order"
    string kind "kind registry"
    string audience "dm | player | all, immutable"
    ID audiencePlayerId FK "nullable"
    text text "1-280"
    json payload "JSON leaf <= per-kind cap (default 1 KB; damage-card 4 KB)"
    text actionLabel "nullable"
    string actionRole "dm | player | null"
    ID actionPlayerId FK "nullable"
    string state "info | pending | resolved | dismissed"
    json resolution "JSON leaf <= per-kind cap (default 256 B; damage-card 8 KB), nullable"
    timestamp closedAt "nullable"
    string closedByRole "nullable"
    ID closedByPlayerId FK "nullable"
    timestamp createdAt
    timestamp updatedAt
  }
  ENCOUNTER {
    ID id PK
    ID campaignId FK
    int seq
    text name "1-60"
    string status "planned | started | ended"
    ID sceneId FK "nullable"
    json partyCharacterIds "ID[] | null (= all)"
    int round "0 = initiative phase"
    ID turnCombatantId "nullable"
    ID playerTurnCombatantId "nullable, player copy"
    timestamp startedAt "nullable"
    timestamp endedAt "nullable"
    timestamp createdAt
    timestamp updatedAt
  }
  ENCOUNTER_ENTRY {
    ID id PK
    ID encounterId FK "cascade"
    int seq
    ID definitionId FK "global or same campaign"
    int quantity "1-20"
  }
  COMBATANT {
    ID id PK
    ID campaignId FK
    ID encounterId FK
    int seq
    string kind "pc | monster"
    ID entityId FK
    ID tokenId FK "nullable"
    text name "1-40, display copy"
    ID imageAssetId FK "nullable, display copy"
    boolean hidden "copy of the token flag"
    boolean active "false after End"
    boolean removed
    int initiative "nullable"
    ID initRollId "nullable"
    int position "server-written"
    int playerPosition "nullable, server-written"
    int hpCurrent "monsters only"
    int hpMax "monsters only"
    int movedFt "default 0"
    json moveSteps "DM only, null = none"
  }
  HP_CHANGE {
    ID id PK
    ID campaignId FK
    ID encounterId FK
    int seq
    timestamp at
    string kind "damage | heal"
    string source "card | direct"
    ID cardId FK "nullable"
    json rollIds "ID[]"
    ID attackerId "nullable"
    ID targetId FK
    ID targetEntityId
    int targetAc
    int raw
    int applied
    int overkill
    int hpBefore
    int hpAfter
    ID entryId FK
    boolean undone
    timestamp undoneAt "nullable"
  }
```

- `HP_CHANGE` shows the keys and HP fields only; every column is in [§17](#17-combat-encounter-combatant-combat-log-entry).
- character-sheet adds **no** table, field or record type: it reads the `entity` row and writes `hpCurrent` only via `characters.adjustHp` ([FR-CHAR-01](../specs/character-sheet.md#6-functional-requirements), [FR-CHAR-13](../specs/character-sheet.md#6-functional-requirements)).
- `seq` columns: DB-assigned insertion order ([CON-20](001-foundation.md#8-conflicts-log)). `n` on game-log entries is the command's own counter (max + 1 in the transaction, [FR-DICE-17](../specs/dice-roll-log.md#6-functional-requirements)).
- No migrations during build: schema via drizzle-kit push ([AGENTS §9.4](../agents/conventions/commands.md#94-commands-and-scripts)). Boot-time push on an existing file DB (#163): refuses leftover `__new_*` tables (interrupted rebuild), backs up first with `VACUUM INTO '<db>.pre-push-<timestamp>.bak'`, then runs all statements in one transaction (`foreign_keys` off around it, `foreign_key_check` before commit); lossy changes still refused (`src/server/db/push.ts`).

## 15. Combat: roll, game log entry, public log settings

### Roll — owner [dice-roll-log](../specs/dice-roll-log.md#8-data-model) (server table, **not** a record type)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, at | ID, ID → Campaign, timestamp | `ctx.ids`, `env.actor.campaignId`, `ctx.clock` | [FR-DICE-08](../specs/dice-roll-log.md#6-functional-requirements), DICE §8 |
| rollerRole, rollerPlayerId | `dm` \| `player`, ID → Player \| null | From `env.actor` | DICE §8 |
| actorKind, actorId, actorName | `dm` \| `player` \| `entity` \| `token`, ID \| null (no FK), text | Caller resolves the actor; name copied at roll time (combat passes the combatant's name; *(sprint 2)* `dice.roll` as a combatant → `entity` + combatant name, FR-DICE-34) | [FR-DICE-10](../specs/dice-roll-log.md#6-functional-requirements), [FR-DICE-19](../specs/dice-roll-log.md#6-functional-requirements) |
| targetEntityId, targetTokenId, targetName | ID \| null ×2, text \| null | Set by callers only | DICE §8 |
| category | enum | attack, damage, saving throw, ability check, skill check, contested, initiative, healing, other | [FR-DICE-11](../specs/dice-roll-log.md#6-functional-requirements) |
| label, source | text ≤ 60 \| null, `dice` \| `char` \| `cbt` | Label trimmed, no control chars | FR-DICE-11 |
| expression, mode, manual | text (normalised), `normal` \| `advantage` \| `disadvantage`, bool | Grammar + limits; adv/dis rewrites the first `1d20` | [FR-DICE-01](../specs/dice-roll-log.md#6-functional-requirements), [FR-DICE-04](../specs/dice-roll-log.md#6-functional-requirements), [FR-DICE-06](../specs/dice-roll-log.md#6-functional-requirements) |
| dice | **JSON leaf** `{faces, value: int \| null, kept}[]` | Every die incl. dropped; `null` only for a manual total of several dice | FR-DICE-06, FR-DICE-08, #140 |
| constant, total, natural | int, int, int \| null | `natural` = the single kept d20 | DICE §8 |
| replacesRollId | ID \| null | Reserved for gems; null in MVP | #140 |

- **Immutable**: written in the calling command's transaction, never updated or deleted (FR-DICE-08). No `entryId`: entries point at rolls via `rollIds` (gate I24). A roll no entry references was never logged → hidden for stats.
- Numbers only from `ctx.dice` ([FR-DICE-03](../specs/dice-roll-log.md#6-functional-requirements), #137). Same seed + same commands → identical rolls, entries, `n` ([FR-DICE-25](../specs/dice-roll-log.md#6-functional-requirements)).

### Game log entry (`game-log-entry`) — owner [dice-roll-log](../specs/dice-roll-log.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, at | ID, ID → Campaign, timestamp | `ctx` | DICE §8 |
| n | int | Per-campaign counter, max + 1 in the transaction; unique `(campaignId, n)`; the [ADR-0022](../architecture/adr/0022-deterministic-seams.md) tiebreak and the window's `orderBy` | [FR-DICE-17](../specs/dice-roll-log.md#6-functional-requirements) |
| kind | text | Registered in `src/shared/dice-roll-log/kinds.ts`: DICE `roll`; CBT `cbt.attack`, `cbt.hp`. Unregistered on write → `internal` | [FR-DICE-18](../specs/dice-roll-log.md#6-functional-requirements), [FR-CBT-24](../specs/combat-tracker.md#6-functional-requirements) |
| category | enum | One category per entry; a multi-roll action uses the action's (attack) | [FR-DICE-26](../specs/dice-roll-log.md#6-functional-requirements), gate I4 |
| public | bool | *(Overridden only by the DM's `dice.setEntryHidden`, [FR-DICE-99](../specs/dice-roll-log.md#6-functional-requirements).)* **Stamped once** at creation by who rolls: player → true; DM → override, else the category setting at commit; combat: false if attacker or target hidden; *(built, build/combat-playtest)* a DM-sent `cbt.attack`'s roll entry always false ([FR-CBT-52](../specs/combat-tracker.md#6-functional-requirements)); *(sprint 14 F4, #367 / #371)* a DM entry with a roll made as a hidden or renamed monster creature always false (roll guard, FR-DICE-13). Never changed in MVP | [FR-DICE-13](../specs/dice-roll-log.md#6-functional-requirements), FR-CBT-24, #73, #139 P8 |
| undone | bool | Set only by `gameLog.markUndone` (combat undo) | FR-DICE-19, [FR-CBT-25](../specs/combat-tracker.md#6-functional-requirements) |
| rollerRole, rollerPlayerId, actorName | as Roll | | DICE §8 |
| payload | **JSON leaf** per kind | Player-safe. `roll`: `{rollId, expression, mode, manual, dice, constant, total, natural, label}[]` (1–20); *(sprint 2, built, fix/mod-core)* + optional `mods`, `modes`, [§23](023-effect-modifiers.md#23-sprint-2-effect-modifiers-tier-1) | DICE §8 |
| dmPayload | **JSON leaf** \| null | DM-only extras (target AC, computed hit, overrides; *(built, build/combat-playtest)* `cbt.attack` `rolls`, see §17 note); stripped for players. Only facts the kind declares DM-only ([FR-DICE-28](../specs/dice-roll-log.md#6-functional-requirements)) | [FR-DICE-15](../specs/dice-roll-log.md#6-functional-requirements), #139 P6 |
| rollIds | **JSON leaf** ID[] | The action's rolls; an attack = one entry, two rolls | FR-DICE-26, [FR-CHAR-08](../specs/character-sheet.md#6-functional-requirements) |
| encounterId | ID → Encounter \| null | Set by combat-tracker | FR-CBT-24 |
| supersededBy | ID \| null | Reserved for gem rerolls; null in MVP | #140 |
| hiddenFrom | **JSON leaf** `{public, audiencePlayerId}` \| null | The stamp the DM's hide replaced, restored by a reveal; null = not hidden by hand. DM only: stripped for players. Copied by a reroll. Nullable column, old rows null | [FR-DICE-100](../specs/dice-roll-log.md#6-functional-requirements) |

- Rows kept forever (~1 KB/roll); snapshots bounded by the window ([§18](#18-combat-constraints-not-in-db-derived-visibility-fields)). No edit or delete command ([DICE §10](../specs/dice-roll-log.md#10-permissions)).

### Public log settings (`game-log-settings`) — owner [dice-roll-log](../specs/dice-roll-log.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId | ID (= campaignId), ID → Campaign | One row per campaign, created on first change | [FR-DICE-12](../specs/dice-roll-log.md#6-functional-requirements) |
| attack … other | bool × 9 | One per category. No row = **all false** (all hidden). Not retroactive | FR-DICE-12, #139 P8, P23 |

## 16. Combat: notification

### Notification (`notification`) — owner [notifications](../specs/notifications.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId | ID, ID → Campaign | `env.ctx.ids`; `env.actor.campaignId` | [FR-NOTE-02](../specs/notifications.md#6-functional-requirements) |
| seq | int | DB insertion order ([CON-20](001-foundation.md#8-conflicts-log)); order and window key (not the WS frame `seq`) | [FR-NOTE-01](../specs/notifications.md#6-functional-requirements) |
| kind | text `^[a-z][a-z0-9-]{0,31}$` | Registered server kind (`src/server/features/notifications/kinds.ts`). MVP: `damage-card` (CBT), `test` (test mode) | [FR-NOTE-03](../specs/notifications.md#6-functional-requirements), [FR-NOTE-22](../specs/notifications.md#6-functional-requirements) |
| audience, audiencePlayerId | `dm` \| `player` \| `all`, ID → Player \| null | **Immutable**; player must be in the campaign | [FR-NOTE-04](../specs/notifications.md#6-functional-requirements) |
| text | text 1–280 | Plain text, trimmed, control chars removed; composed by the kind owner | [FR-NOTE-21](../specs/notifications.md#6-functional-requirements) |
| payload | **JSON leaf** ≤ the kind's `payloadMaxBytes` (default 1 KB; `damage-card` 4 KB, #163) | Per-kind zod; plain IDs, no FKs; player-safe for player audiences | FR-NOTE-03, [FR-NOTE-06](../specs/notifications.md#6-functional-requirements) |
| actionLabel, actionRole, actionPlayerId | text 1–24 \| null, `dm` \| `player` \| null, ID \| null | The **action owner**; all null = info. A player owner must be in the audience | [FR-NOTE-05](../specs/notifications.md#6-functional-requirements) |
| state | `info` \| `pending` \| `resolved` \| `dismissed` | `info` final; `pending` → `resolved` \| `dismissed`; `resolved` → `pending` only via reopen | [FR-NOTE-07](../specs/notifications.md#6-functional-requirements) |
| resolution | **JSON leaf** ≤ 256 B \| null | Per-kind zod; visible to the audience; cleared on reopen | FR-NOTE-07, FR-NOTE-06 |
| closedAt, closedByRole, closedByPlayerId | timestamp, `dm` \| `player` \| null, ID \| null | Set on each state change from the command's clock and `env.actor`; cleared on reopen | FR-NOTE-07 |
| createdAt, updatedAt | timestamp | `env.ctx.clock` | NOTE §8 |

- **Indexes:** `(campaignId, seq)`, `(campaignId, state)` (NOTE §14).
- Created and resolved **inside the causing command's transaction** ([ADR-0027](../architecture/adr/0027-notification-creation.md), #135). No delete or edit.
- **Damage card** = kind `damage-card` (owner CBT, gate I7): audience = the rolling player (DM attacks: `dm`); action "Apply", owner `dm` (#136).
  - `payload`: `{encounterId, attackerId, attackerName, attackName, damageType, mode, crit, toHit {rollId, dice, constant, total, natural, manual}, damage {rollId, dice, constant, total, manual}}`; `dice` = compact `[value, kept]` pairs; ≤ 4 KB (`payloadMaxBytes`, #163: a crit card with 3-/4-byte names ≈ 1.2 KB) ([CBT §8](../specs/combat-tracker.md#8-data-model), #140).
  - `resolution`: `{targetName | null (null if hidden), hit, multiplier, applied}`; seen by the rolling player (#138). `hp_change.cardId` links back.
  - *(feedback pass, built)* `resolution` → `{targets: [{targetName | null, hit, multiplier, applied}]}` (1–20, apply order; `DamageCardTargetsResolution`); readers still accept the single-target shape (`DamageCardResolutionRead`). *(fix, #315)* `applied` = the target's `raw` (the `cbt.attack` line's damage after multipliers and DM overrides, FR-CBT-84), never HP lost (`hp_change.applied`), so a killing blow shows no HP; rows stored before keep their value. Kind registry takes an optional `resolutionMaxBytes` (default 256 B, FR-NOTE-03); `damage-card` declares 8 KB (#157) ([OQ-CBT-39](../specs/combat-tracker.md#15-open-questions), #155).
  - *(sprint 2, built, fix/combat2-core)* `payload.toHit` \| null and `payload.damage` \| null (never both); optional `attackId`, `spellId`, `saveDc {dc, ability}`; old rows parse ([FR-CBT-70/71](../specs/combat-tracker.md#6-functional-requirements), [ADR-0037](../architecture/adr/0037-split-attack-damage.md)).
- *(sprint 2, built, fix/combat2-core)* **Pending rows may be updated by their kind owner** (`updateNotification`, [FR-NOTE-25](../specs/notifications.md#6-functional-requirements)): `text`, `payload`, `updatedAt` only, in the owner's transaction; audience, action, `seq`, `createdAt` never change. Users still can't edit. Rule closures (`byRule`) leave `closedByRole` / `closedByPlayerId` null ([FR-NOTE-28](../specs/notifications.md#6-functional-requirements)).

## 17. Combat: encounter, combatant, combat log entry

All rows per campaign; `seq` by the DB; timestamps `ctx.clock` ([CBT §8](../specs/combat-tracker.md#8-data-model)).

### Encounter (`encounter`) — owner [combat-tracker](../specs/combat-tracker.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | | CBT §8 |
| name | text 1–60 | Trimmed, no control chars; not unique | [FR-CBT-01](../specs/combat-tracker.md#6-functional-requirements) |
| status | `planned` \| `started` \| `ended` | ≤ 1 `started` per campaign (partial unique). Update / delete only while `planned`; ≤ 30 non-ended per campaign | FR-CBT-01, [FR-CBT-07](../specs/combat-tracker.md#6-functional-requirements), [FR-CBT-10](../specs/combat-tracker.md#6-functional-requirements), #78, #139 P15 |
| sceneId | ID → Scene \| null | Set at start; `ON DELETE SET NULL` | FR-CBT-07, CBT §8 |
| partyCharacterIds | **JSON leaf** ID[] \| null | `null` = every character of the campaign at read time (*(sprint 1, built, fix/charx-combat-routes)* drafts left out, FR-CHARX-11 / OQ-CBT-46); list = characters of the campaign (drafts allowed) | [FR-CBT-02](../specs/combat-tracker.md#6-functional-requirements), #139 P12 |
| round, turnCombatantId | int ≥ 0, ID \| null | Round 0 = initiative phase | [FR-CBT-14](../specs/combat-tracker.md#6-functional-requirements) |
| playerTurnCombatantId | ID \| null | Turn combatant if not hidden or removed, else null; written with the turn, by `setRemoved` and by the token hook | [FR-CBT-31](../specs/combat-tracker.md#6-functional-requirements), gate I20 |
| startedAt, endedAt, createdAt, updatedAt | timestamp \| null ×2, timestamp ×2 | | CBT §8 |
| createTokens, addHidden *(sprint 2, built, fix/combat2-core)* | bool ×2 | Columns `create_tokens`, `add_hidden` int (bool) not null default 1 (push-safe). Builder options: Start creates missing monster tokens, hidden (applied at Start, built fix/combat2-add). DM only | [FR-CBT-62](../specs/combat-tracker.md#6-functional-requirements), FR-CBT-64 |
| folderId *(Encounters list, built, fix/encounters-organise)* | ID → Encounter folder \| null | Column `folder_id` text, null = root; checked by the commands, no FK (push can't add one to an existing table). Any status. Kept by the builder's whole replace. DM only | [FR-CBT-183](../specs/combat-tracker.md#610-encounters-list-organisation) |
| position *(same)* | int | Column `position` not null default 0 (push-safe). Order among its siblings; 0 = never arranged (planned before ended, newest first) | FR-CBT-184 |

- *(Encounters list)* `sceneId` is also the **scene a planned encounter is for** (FR-CBT-187): set by create (`sceneId?`), `PUT /api/encounters/:id/scene` and Duplicate; Start overwrites it with the scene it starts on.

### Encounter folder (`encounter-folder`) — owner combat-tracker *(built, fix/encounters-organise)*

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, seq | ID, ID → Campaign, int | `encounterFolderSeqNext` | FR-CBT-183 |
| parentId | ID → Encounter folder \| null | Null = root; ≤ 5 levels; no FK (as `scene_folder.parent_id`) | FR-CBT-183 |
| position | int | As `encounter.position` | FR-CBT-184 |
| name | text 1–40 | `FolderName` (as scene folders) | FR-CBT-183 |
| createdAt, updatedAt | timestamp ×2 | | |

- DM only (`audience: dm`); whole table in the snapshot (no window). A delete moves its encounters and subfolders up to its parent, in its place.

### Encounter entry (`encounter-entry`) — owner combat-tracker

| Field | Type | Rule | Source |
|---|---|---|---|
| id, encounterId, seq | ID, ID → Encounter (`ON DELETE CASCADE`), int | Whole replace on update | FR-CBT-01 |
| definitionId | ID → Entity | Via `resolveDefinition`, kind `monster` (else `invalid`); duplicates merged; live link to the definition | FR-CBT-01, [FR-ENT-12](../specs/entities.md#6-functional-requirements) |
| quantity | int 1–20 | 0–20 entries, total ≤ 50 | FR-CBT-01 |
| hpMode *(sprint 2, built, fix/combat2-core)* | `average` \| `rolled` | Column `hp_mode` text not null default `average` (push-safe). `rolled` needs the definition's `hpFormula` (else `invalid`, built fix/combat2-add) | [FR-CBT-62](../specs/combat-tracker.md#6-functional-requirements), [FR-ENT-25](../specs/entities.md#6-functional-requirements) |

- **Wire record** (built, build/combat-tracker): the full row **plus the encounter's `campaignId`** (no such column; stamped from the encounter) so the record-type registry's campaign scope gate can place live changes. DM only (`audience: dm`).

### Combatant (`combatant`) — owner combat-tracker

An instance ([ADR-0009](../architecture/adr/0009-entity-content-model.md)); created only by `cbt.start` (no add mid-fight).

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, encounterId, seq, kind | ID, ID, ID → Encounter, int, `pc` \| `monster` | Party characters first, then entries in order × quantity | [FR-CBT-08](../specs/combat-tracker.md#6-functional-requirements) |
| entityId | ID → Entity | Character, or the monster definition | CBT §8 |
| tokenId | ID → Token \| null | Next unbound token on the scene with that `definitionId` (token `seq` order); `ON DELETE SET NULL`; deleting a token bound to an **active** combatant → `conflict` (hook) | FR-CBT-08, [FR-CBT-09](../specs/combat-tracker.md#6-functional-requirements), [ADR-0028](../architecture/adr/0028-token-changed-hooks.md), #134 |
| name, imageAssetId, hidden | text 1–40, **asset ref** \| null, bool | **Display copies** of the token at start and on every token rename / image / hide / reveal (hook); token-less: numbered name (FR-MAP-16 rule), portrait, visible. Portrait copies follow a definition edit while equal to the old portrait | FR-CBT-08, FR-CBT-09, [FR-CBT-06](../specs/combat-tracker.md#6-functional-requirements), gate I23 |
| active, removed | bool ×2 | `active` false after End; `removed` skips turns; redacted to players with `removed: true` (no rank, band or initiative; [FR-CBT-37](../specs/combat-tracker.md#6-functional-requirements), feedback pass, built) | FR-CBT-10, [FR-CBT-15](../specs/combat-tracker.md#6-functional-requirements) |
| initiative, initRollId | int \| null (−10…50), ID \| null | Roll or set; a player sets own PC's once | [FR-CBT-11](../specs/combat-tracker.md#6-functional-requirements), [FR-CBT-12](../specs/combat-tracker.md#6-functional-requirements), gate I25 |
| position, playerPosition | int, int \| null | **Server-written** in the commanding transaction for every row whose value changed: `position` 1…n over all; `playerPosition` 1…k over active, non-removed, non-hidden, else null | [FR-CBT-13](../specs/combat-tracker.md#6-functional-requirements), #139 P3 |
| hpCurrent, hpMax | int \| null ×2 | **Monsters only**: `effectiveStats.hpMax` at start; clamped 0…hpMax; definition edit: new max, current follows if it equalled the old max, else clamped. PC HP lives on the character | FR-CBT-08, FR-CBT-06, [FR-CBT-22](../specs/combat-tracker.md#6-functional-requirements), #92, gate I10 |
| tempHp *(sprint 1, built, fix/cbtx-core)* | int 0–999 | Column `temp_hp` int not null default 0. Monsters only (PCs' lives on the character, §11); never in a player redaction ([FR-CBTX-14/32](../specs/combat-extras.md#6-functional-requirements)). Absorbs damage first via `hpRules` (built, build/combat-extras) | [CBTX §8](../specs/combat-extras.md#8-data-model) |
| movedFt *(feedback pass, built)* | int 0–9,999 | Column `moved_ft` int not null default 0. Movement used this turn: + each move's 5/10/5 distance via the token-changed hook on `map.moveToken` ([ADR-0031](../architecture/adr/0031-token-move-hooks.md)), any mover, active non-removed only; 0 on `cbt.nextTurn` for the new turn combatant, and for every combatant on Start round 1 (round-0 movement never counts; BL-03, built in fix/combat-glitches); `prevTurn` keeps it | [FR-CBT-39](../specs/combat-tracker.md#6-functional-requirements), [FR-CBT-40](../specs/combat-tracker.md#6-functional-requirements), #154 |
| moveSteps *(#457, built)* | JSON leaf \| null | Column `move_steps` text (JSON) null, no default (push-safe). The undoable counted moves, oldest first, ≤ 20: `{id, tokenId, sceneId, from {col, row}, to {col, row}, ft}` (`ft` = feet added after the cap). Pushed by the token-changed hook with each counted move; popped by `cbt.undoMove`; null on every `movedFt` reset and on a teleport. Record field absent when null. DM only: no player redaction carries it | [FR-CBT-179](../specs/combat-tracker.md#69-undo-move-457) |

### Combat log entry (`hp_change`, record type `hp-change`) — owner combat-tracker

One applied HP change to one target: the stats unit (#54, gate I9). Written by `cbt.applyCard` and `cbt.applyHp`. *(feedback pass, built)*: one row per target of a multi-target apply; rows sharing a non-null `cardId` and not undone = one apply = one undo step ([FR-CBT-34/35](../specs/combat-tracker.md#6-functional-requirements), #154); no new column.

| Field | Type | Rule | Source |
|---|---|---|---|
| id, campaignId, encounterId, seq, at | ID, ID, ID → Encounter, int, timestamp | LIFO order by `seq` | [FR-CBT-25](../specs/combat-tracker.md#6-functional-requirements) |
| kind, source | `damage` \| `heal`, `card` \| `direct` | | [FR-CBT-34](../specs/combat-tracker.md#6-functional-requirements) (was FR-CBT-20), [FR-CBT-21](../specs/combat-tracker.md#6-functional-requirements) |
| cardId, rollIds | ID → Notification \| null, **JSON leaf** ID[] | Card and its rolls; rolled values come from the roll rows, never the client | FR-CBT-20 |
| attackerId, attackerName, attackName, damageType | ID \| null, text \| null ×3 | Copies at the time (gate I18) | CBT §8 |
| targetId, targetEntityId, targetName, targetAc | ID → Combatant, ID → Entity, text, int | Effective values ([ADR-0009](../architecture/adr/0009-entity-content-model.md)) | CBT §8 |
| toHitRolled, toHitTotal, natural, hitComputed, hit | int \| null ×3, bool \| null ×2 | Override = rolled ≠ final | [FR-CBT-23](../specs/combat-tracker.md#6-functional-requirements) |
| damageRolled, damageTotal, multiplier | int \| null, int, `normal` \| `half` \| `none` \| `double` \| null | `raw = hit ? floor(damageTotal × {1, ½, 0, 2}) : 0` | FR-CBT-20, #53 |
| raw, applied, overkill, hpBefore, hpAfter | int ×5 | `applied = \|hpBefore − hpAfter\|`; `overkill = max(0, raw − hpBefore)` | FR-CBT-22, #139 P11 |
| tempBefore, tempAfter *(sprint 1, built, fix/cbtx-core)* | int ×2, default 0 | Target's temp HP around the change; undo adds `tempBefore − tempAfter` back (clamped 0–999) | [FR-CBTX-21/22](../specs/combat-extras.md#6-functional-requirements) |
| deathBefore, deathAfter *(sprint 1, built)* | **JSON leaf** `{successes, failures}` \| null ×2 | Null when the change left the counters unchanged; undo reverts by delta | FR-CBTX-21/22 |
| noteIds *(sprint 1, built)* | **JSON leaf** ID[], default `[]` | `cbtx-concentration` cards this change created; undo resolves the pending ones `{outcome: "undone"}` | FR-CBTX-17/22 |
| entryId | ID → Game log entry | The `cbt.attack` / `cbt.hp` line | FR-CBT-24 |
| undone, undoneAt | bool, timestamp \| null | **Undo marker** (not on the event log). Undo applies the inverse delta, clamped; marks the row and the game-log entry; reopens the card | FR-CBT-25, gate I2, I9, I28, [ADR-0016](../architecture/adr/0016-domain-events-pending-actions.md) |

- **PC HP** changes go through `characters.adjustHp(env, characterId, delta)` in the caller's transaction (FR-CHAR-13); sheet changes (`char.adjustHp`) are not combat log entries and not undoable ([FR-CHAR-10](../specs/character-sheet.md#6-functional-requirements), #139 P5).
- Kept after End for stats; Undo after End → "Nothing to undo" (CBT §11).
- *(built, build/combat-playtest)* **`cbt.attack` outcome line** (game-log-entry JSON leaves, §15; no column change; old rows parse without the new fields): payload gains `manual? {toHit: bool, damage: bool}` (player-safe, shown as "physical"); dmPayload gains `rolls? {toHit {expression, mode, dice [value, kept][], constant}, damage {expression, dice, constant, crit}}` copied from the card's roll rows (≤ 50 dice each, ≈ 0.5 KB). A DM-sent attack also writes one DM-only `roll` entry in `cbt.attack`'s transaction ([FR-CBT-52/53](../specs/combat-tracker.md#6-functional-requirements)). *(sprint 2, built, fix/combat2-split-attack)* payload `toHit` \| null (damage-only card); dmPayload `hitComputed`, `toHitRolled`, `damageRolled` \| null and `rolls.toHit` / `rolls.damage` each optional (partial cards); `hp_change` rows of a damage-only apply have null to-hit fields, an all-miss to-hit-only apply without a total stores `damageTotal` 0, `damageRolled` null ([FR-CBT-72/73](../specs/combat-tracker.md#6-functional-requirements)).
- *(built, build/combat-playtest)* **Initiative from round 1:** no column; `cbt.rollInitiative` refuses combatants whose `initiative` is not null ([FR-CBT-47](../specs/combat-tracker.md#6-functional-requirements)).

## 18. Combat: constraints, not in DB, derived, visibility fields

**Constraints the DB enforces**

| Constraint | Source |
|---|---|
| `GameLogEntry (campaignId, n)` unique | [FR-DICE-17](../specs/dice-roll-log.md#6-functional-requirements) |
| `GameLogSettings.id` = `campaignId` (one row per campaign) | [FR-DICE-12](../specs/dice-roll-log.md#6-functional-requirements) |
| `Encounter`: ≤ 1 `status = started` per campaign (partial unique index) | [FR-CBT-07](../specs/combat-tracker.md#6-functional-requirements), #139 P15 |
| `EncounterEntry.encounterId` → Encounter `ON DELETE CASCADE` | [CBT §8](../specs/combat-tracker.md#8-data-model) |
| `Encounter.sceneId` → Scene, `Combatant.tokenId` → Token: `ON DELETE SET NULL` (bound active combatant: the hook answers `conflict` first). Both FKs **built** (build/scenes-map) | CBT §8, [FR-CBT-09](../specs/combat-tracker.md#6-functional-requirements) |
| `seq` columns (`notification`, `encounter`, `encounter_entry`, `combatant`, `hp_change`) DB-assigned at insert | [CON-20](001-foundation.md#8-conflicts-log) |
| Indexes `notification (campaignId, seq)`, `(campaignId, state)` | [NOTE §14](../specs/notifications.md#14-dependencies) |
| `Roll`: no FK on actor / target ids (names copied) | [DICE §8](../specs/dice-roll-log.md#8-data-model) |

**Snapshot windows** ([ADR-0029](../architecture/adr/0029-windowed-record-types.md); cut before the visibility filter, floor identical for every viewer). `orderBy` is the name of a numeric field; `size` counts **unpinned** rows only (pinned rows come on top), so "pending + newest 100 closed". Built: `window` on the record-type registration, `cutWindow` in `@shared/protocol/window` (fix/combat-core). Providers of `game-log-entry`, `hp-change` and `notification` cut the window in SQL (#163), so snapshot build time doesn't grow with history; the registry's cut over their rows is a no-op.

| Record type | `orderBy` | `size` | `pin` | Provider | Source |
|---|---|---|---|---|---|
| `game-log-entry` | `n` | 100 | — | the newest 100 by `n` (SQL `ORDER BY n DESC LIMIT`, #163) | FR-DICE-17, #137 |
| `notification` | `seq` | 100 | `state = pending` | every pending row + the newest 100 closed (SQL) | [FR-NOTE-12](../specs/notifications.md#6-functional-requirements), #137 |
| `encounter` | `seq` | 20 | `status ≠ ended` | campaign's encounters | [CBT §9](../specs/combat-tracker.md#9-api--events), gate I26 |
| `hp-change` | `seq` | 50 | — | the started encounter's newest 50 (SQL; index `hp_change_encounter (encounter_id, seq)`, #163) | CBT §9, gate I22 |
| `encounter-entry` | not windowed | | | entries of encounters in the `encounter` snapshot | CBT §9 |
| `combatant` | not windowed | | | combatants of the started encounter | CBT §9 |

**Not in the DB**

| Thing | Where | Source |
|---|---|---|
| Dice engine | `ctx.dice` on the command context: CSPRNG real; seeded per fixture key / test, disposable data only | [FR-DICE-03](../specs/dice-roll-log.md#6-functional-requirements), #137, [ADR-0022](../architecture/adr/0022-deterministic-seams.md) |
| Physical-dice mode | browser storage `pp.dice.v1.<campaignId>.<dm \| playerId>` | [FR-DICE-07](../specs/dice-roll-log.md#6-functional-requirements), gate I5 |
| Notification seen marker | `localStorage` `pp.note.seen.v1.<campaignId>.<dm \| playerId>`; never sent | [FR-NOTE-18](../specs/notifications.md#6-functional-requirements), #139 P27 |
| *(sprint 4, build/dice-screen)* Dice display settings v2 | browser storage `pp.dicex.v2.<campaignId>.<dm \| playerId>` = `{display: screen \| zone \| flat \| off, others: bool, popup: bool}`, zod-parsed; invalid / unavailable → defaults (`screen`, on, on) in memory; never sent. A v1 entry (`{render: 3d \| flat \| off, others}`, sprint 3, FR-DICEX-21 retired) migrates once on read (`3d` → `screen`) and is written as v2. Reduced motion or no 3D → shown `flat` (stored value kept) | [FR-DICEX-36](../specs/dice-extras.md#6-functional-requirements), -32 |
| *(sprint 3, built, build/dicex-3d; sprint 4 build/dice-screen)* 3D throw | client only: lazy chunk `dice-extras/dice3d/` (`three` + `cannon-es`), preloaded at idle when the display draws 3D; motion seeded by FNV-1a of the throw's first **public** entry id (cosmetic, never `ctx.dice`); headless settle in the throw's arena (viewport or zone, [§50](038-dice.md#50-sprint-4-full-screen-dice-layer-d6)) ≤ 150 steps, faces relabelled to the server values; nothing stored or sent. 3D only with WebGL and a chunk that loaded (failure → `flat` for the session); median frame > 33 ms → settings `display` written `flat` once that throw has gone | [FR-DICEX-15](../specs/dice-extras.md#6-functional-requirements), -22, -23, -34, -37 |
| *(sprint 3, built, build/dicex-tray)* Dice tray request, pending throw, tray result, running throw | client memory (`free {expression, mode, category, label?, actor?}` or `control {options, mode, previewMode?}`, options verbatim); a reload starts `idle`. Throws are derived from live `roll` entries (`throwDice`, payload only), never stored or sent. *(Sprint 4)* The running and the leaving throw carry `{plan, phase, looks}` ([§50](038-dice.md#50-sprint-4-full-screen-dice-layer-d6)) | [FR-DICEX-02](../specs/dice-extras.md#6-functional-requirements), -09, -11, -13, -35 |
| Toasts, timers; sheet picker selection; attack popup edits and targets | client memory (popup edits lost on reload; the card stays) | [FR-NOTE-14](../specs/notifications.md#6-functional-requirements), [FR-CHAR-02](../specs/character-sheet.md#6-functional-requirements), CBT §8 |
| Log-entry kinds; notification kinds + views; `difficultyMethods`; roll routes; token-changed hooks; token menu entries | code registries ([protocol §26](../protocol/026-combat-registries.md#26-combat-registries-and-seams)) | FR-DICE-18, FR-NOTE-03/19, [FR-CBT-03](../specs/combat-tracker.md#6-functional-requirements), [FR-CHAR-16](../specs/character-sheet.md#6-functional-requirements), [FR-MAP-29/30](../specs/scenes-map.md#6-functional-requirements) |

**Derived values** (computed, never stored)

| Value | From | Source |
|---|---|---|
| Log line text | `formatLine(entry)` per kind, pure, `@shared` | [FR-DICE-20](../specs/dice-roll-log.md#6-functional-requirements) |
| Effective public settings | settings row, else all false | FR-DICE-12 |
| Difficulty rating, base / adjusted XP, thresholds, total CR | `difficultyMethods` (`dmg-2014`): party levels + monster CRs (XP table, CR 0 = 10) | FR-CBT-03, #136, gate I27 |
| Party | `partyCharacterIds`, `null` = all characters at read time (*(sprint 1, built, fix/charx-combat-routes)* but drafts, a `creature-sheet` with `status: draft`) | FR-CBT-02 |
| Health band | `down` if hp = 0; `critical` if 20 × hp < 3 × hpMax (under 15 %); `bloodied` if 2 × hp ≤ hpMax; else `healthy`; computed in the visibility fn | [FR-CBT-26](../specs/combat-tracker.md#6-functional-requirements), #139 P9 |
| Eligible turns; hit hint | not removed and not a monster at 0 HP; nat 20 hit, nat 1 miss, else total ≥ AC (per target) | FR-CBT-14, [FR-CBT-33](../specs/combat-tracker.md#6-functional-requirements) |
| Sheet values | signed bonuses, "Down", roll specs `characterRolls(statBlock, kind, ability?)` (`@shared/character-sheet`; `check` / `save` kinds and `char.roll` built, #149) | [FR-CHAR-05](../specs/character-sheet.md#6-functional-requirements), CHAR §8 |
| Pending for me, unread count | notifications × seen marker | FR-NOTE-18 |

Server-written, stored copies (not derived on read): `position`, `playerPosition`, `playerTurnCombatantId`, combatant display copies and `hidden` (§17).

**Visibility-relevant fields** (full rules: [protocol §20](../protocol/020-combat.md#20-combat-record-types))

| Record | Fields the filter reads | Never to players |
|---|---|---|
| Roll | — (not a record type) | the whole row; players get payload copies on visible entries |
| Game log entry | `public` | hidden entries entirely (no placeholder); `dmPayload` |
| Public log settings | — (`audience: dm`) | all |
| Notification | `audience`, `audiencePlayerId` vs `ctx.playerId` | other audiences' rows; no redacted form ([FR-NOTE-06](../specs/notifications.md#6-functional-requirements)) |
| Encounter | `status` | non-started encounters; `name`, `sceneId`, `partyCharacterIds`, `turnCombatantId`, timestamps |
| Encounter entry, combat log entry | — (`audience: dm`) | all |
| Combatant | `active`, `removed`, `hidden`, `kind`, `hpCurrent` / `hpMax` (→ band) | hidden / inactive rows (removed: redacted with `removed: true`); `position`, `seq`, `initRollId`; monsters' `entityId`, `initiative`, HP numbers |
| Entity (character) | [FR-ENT-15](../specs/entities.md#6-functional-requirements); derived `down` (#154) | other characters' stat block and `hpCurrent` |
