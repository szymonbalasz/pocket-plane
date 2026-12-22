# Protocol: record types, intents, signals, domain events, plugging in a feature

Part of the [protocol](README.md): the section index and how to add one are there.

## 5. Record-type registry

Registration: `type, scope, schema, idOf, campaignOf (campaign/scene scope, required), sceneOf (scene scope, required; CON-22), visibility (record, ctx) → full | redacted | hidden, redact?, snapshot provider, audience?` ([SYNC §8](../specs/live-sync.md#8-data-model), FR-SYNC-18). Missing `campaignOf` / `sceneOf` → registration error. DM always `full` (after the scope gate). **Unregistered type → hidden** (for the DM too: it can't be scope-gated). `audience: "dm"` = never sent to players, not even as an empty snapshot list. `window? {orderBy, size, pin?}` ([ADR-0029](../architecture/adr/0029-windowed-record-types.md), CON-38): snapshot = pinned rows + newest `size` unpinned rows by `orderBy` (a numeric field name), cut before the visibility filter; the provider returns the whole log, the registry cuts it. `dmWindow? "active-scene"` ([ADR-0041](../architecture/adr/0041-active-scene-window.md); scene scope only, else a registration error): the DM snapshot holds only the active scene's rows; the provider still returns every scene's rows, the registry cuts them. Flagged: `token` (fix/active-scene-window); `scene-structure`, `scene-prop`, `aoe-template` by `fix/scn-core`. `sync.loadScene` resolves a scene's campaign through one provider, `records.provideSceneCampaign(sceneId → campaignId | null)` (scenes-map, from the `scene` table). *(fix/lazy-records)* `lazy? "all" | "ids"` + optional `byIds` provider ([§38](#38-sprint-3-lazy-record-types)): campaign or global scope only; with scene scope, `window` or `dmWindow` → registration error.

| Type | Owner | Scope | Wire fields | Player visibility | Snapshot provider |
|---|---|---|---|---|---|
| `campaign` | CAMP | campaign | `{id, name}` | full for own campaign | own campaign row |
| `player` | CAMP | campaign | `{id, campaignId, name}` — no token field exists | full for own campaign (*proposed*, [OQ-CAMP-13](../specs/campaign-management.md#15-open-questions)) | all players of the campaign, creation order |
| `presence` | SYNC | campaign; in-memory, not persisted; `audience: dm` | `{id, playerId, campaignId, online}` (`id` = `playerId`) | **never sent** (DM only) | DM: one per player of the campaign, `online` from live connections. Changes go in `event` frames with `cause.name: "presence"` (CON-07) |
| `probe` *(test mode only)* | SYNC | campaign (CON-06) | `{id, campaignId, text, hidden, ownerPlayerId}` | full iff `!hidden && (owner == null \|\| owner == ctx.playerId)`, else hidden | the campaign's probes, insertion order (CON-06) |
| `entity`, `imported-entity` | entities | campaign, global | see [§12](012-scenes.md#12-scenes-record-types) (CON-25) | | |
| `creature-sheet` | CHARX | campaign | `creature_sheet` row ([data model §20](../data-model/020-character-sheet.md#20-sprint-1-creature-sheet)); table **built** (fix/charx-core); record type **built** (build/character-sheet-full), registered in `src/server/features/character-sheet/index.ts`; wire `id` = `entityId` | **full** iff `ownerPlayerId = ctx.playerId` (the row's copy), else **hidden** (other players' sheets, every NPC sheet) ([FR-CHARX-36](../specs/character-sheet-full.md#6-functional-requirements)) | the campaign's rows | see [§31](031-character-sheet.md#31-sprint-1-character-sheet-full) |
| `effect` | CBTX | campaign | `effect` row ([data model §21](../data-model/021-combat-extras-and-damage.md#21-sprint-1-effect-and-combat-play-state)); table + zod record **built** (fix/cbtx-core); record type **built** (build/combat-extras), registered in CBTX's own `index.ts` | **hidden** if `secret`, `hidden` or ended; else **redacted** `{id, kind, condition, level, label, targetCombatantId, targetCharacterId, encounterId, endsRound}` ([FR-CBTX-31](../specs/combat-extras.md#6-functional-requirements)) | the campaign's active effects (not windowed) | see [§32](032-combat-extras.md#32-sprint-1-combat-extras) |

Sources: [CAMP §9](../specs/campaign-management.md#9-api--events), [FR-CAMP-19](../specs/campaign-management.md#6-functional-requirements), [SYNC §8–9](../specs/live-sync.md#9-api--events), [FR-SYNC-23](../specs/live-sync.md#6-functional-requirements), [FR-SYNC-27](../specs/live-sync.md#6-functional-requirements), [FIX §9](../specs/fixtures-adapters.md#9-api--events).

Scenes types: [§12](012-scenes.md#12-scenes-record-types). Combat types: [§20](020-combat.md#20-combat-record-types). Reward types: [§29](029-loot-gold-inventory.md#29-reward-party-loot). Sprint 1 types: [§31](031-character-sheet.md#31-sprint-1-character-sheet-full). Fog (`fog`, sprint 2 phase 2): [§35](035-fog-and-walls.md#35-sprint-2-phase-2-fog-of-war). Scene tools (`scene-structure`, `scene-prop`, `aoe-template`, `map-settings`, sprint 2 phase 2): [§36](036-scene-tools.md#36-sprint-2-phase-2-scene-tools). Vision core (`fog` windowed, `fog-explored`, `vision`; `dmRedact`, `derived`, `dmWindow: "view-as"`, the identical-upsert drop, sprint 3): [§37](037-vision.md#37-sprint-3-vision-core-v0).

## 6. Intents and commands

Registration: `name, schema, roles (default [dm]), authorize, execute` ([SYNC §8](../specs/live-sync.md#8-data-model)). Names `<short feature name>.<verb>`, unique (e.g. `map.*`, `assets.*`, `entities.*`; CON-30); `probe.*` accepted as a test-only prefix (CON-16). A command is a WS intent only if registered as one.

**WS intents**

| Intent | Owner | Roles | Payload | Ownership / authorize | Result | Source |
|---|---|---|---|---|---|---|
| `probe.set` *(test mode)* | SYNC | DM | `{id?, text (≤ 500), hidden, ownerPlayerId?}`; no `id` = create | Owner is a player of `ctx.campaignId` (else `forbidden`); `id` must be in `ctx.campaignId` (else `not_found`) | `{id}` | [SYNC §9](../specs/live-sync.md#9-api--events) |
| `probe.edit` *(test mode)* | SYNC | player | `{id, text}` | Probe visible to the player and `ownerPlayerId == ctx.playerId` (else `forbidden`) | `{id}` | SYNC §9 |
| `sync.loadScene` *(built, fix/active-scene-window)* | SYNC | DM | `{sceneId}` | Player → `forbidden`; unknown or other-campaign scene → `not_found`. Handled by the hub, not a command: read-only, no bus, log or `seq`, answered in frame order | `{records {<type>: Record[]}}`: every `dmWindow` type's rows of that scene, through the scope gate + visibility fn as in a snapshot | [ADR-0041](../architecture/adr/0041-active-scene-window.md), `src/shared/protocol/scene-window.ts` |
| `sync.load` *(built, fix/lazy-records)* | SYNC | DM, player | `{type, ids?}`; `ids` 1–50, unique | `invalid`: bad payload, unknown or non-lazy type, `"ids"` type without `ids`; `forbidden`: `audience: dm` type from a player. No other rejects. Handled by the hub, not a command: read-only, no bus, DB write, log or `seq`, answered in frame order | `{records {<type>: Record[]}}`: every row (no `ids`) or the rows among `ids`, through the scope gate + visibility fn as in a snapshot; hidden / unknown ids absent | [ADR-0045](../architecture/adr/0045-lazy-record-types.md), FR-SYNC-31–33, `src/shared/protocol/lazy.ts` |

CAMP has **no WS intents**; FIX has none ([FR-FIX-24](../specs/fixtures-adapters.md#6-functional-requirements)).

**Commands over REST** ([CAMP §9](../specs/campaign-management.md#9-api--events); paths *proposed*, [OQ-CAMP-15](../specs/campaign-management.md#15-open-questions); prefix `/api/*`). DM routes need `Authorization: Bearer <DM secret>` (CON-08) and check the secret only (CON-15).

| Method | Path | Who | Body → 2xx response | Errors |
|---|---|---|---|---|
| POST | `/api/dm/login` | anyone | — → 204 | 401 / 429 |
| GET | `/api/campaigns` | DM | → 200 `{campaigns: {id, name, active}[]}` (creation order) | 401 / 429 |
| POST | `/api/campaigns` | DM | `{name}` (rules [FR-CAMP-06](../specs/campaign-management.md#6-functional-requirements)) → 201 `{campaign}` | 400 / 409 duplicate |
| PATCH | `/api/campaigns/:id` | DM | `{name}` → 200 `{campaign}` | 400 / 404 / 409 |
| POST | `/api/campaigns/:id/activate` | DM | — → 200 `{campaign}` (already active: no-op, no event) | 404 |
| GET | `/api/players` | DM | → 200 `{campaignId, publicBaseUrl \| null, players: {id, name, linkToken}[]}` (**only route returning tokens**) | 409 no active campaign |
| POST | `/api/players` | DM | `{name}` → 201 `{player: {id, name, linkToken}}` | 400 / 409 duplicate or no active campaign |
| PATCH | `/api/players/:id` | DM | `{name}` → 200 `{player}` (token unchanged) | 400 / 404 / 409 |
| GET | `/api/join/:token` | token holder | → 200 `{playerName, campaignName, campaignActive}` | 404 |
| GET | `/ws` *(proposed)* | DM, player | WS upgrade; auth in `hello`. Non-upgrade: `?probe=1` → 204, no auth, no body (reconnect probe, [§3.1](001-flow-auth-websocket.md#31-lifecycle)); otherwise → 426 | |

- DM routes: 401 without the DM secret or with a player token; 429 when throttled ([CAMP §13](../specs/campaign-management.md#13-test-plan), FR-CAMP-05). Error body and statuses: §3.6 (CON-09). Unknown `/api/*` → 404 `not_found`.
- Clients import only `type AppType` from `@server/app` ([AGENTS §9.1](../../AGENTS.md#91-directory-layout-and-path-aliases)).
- **No route** for reset, load or the import pipeline; a route-table test enforces it ([FR-FIX-24](../specs/fixtures-adapters.md#6-functional-requirements)).

**Internal commands** (no route, no intent)

| Command | Caller | Input → output | Source |
|---|---|---|---|
| `import.batch` | Fixture loader only (in-process, DM authority) | `{source {key, name, licence, attribution, url?}, records {kind, sourceKey, data}[]}` → per record `{sourceKey, outcome: created \| existing, id}`. All-or-nothing; errors: `invalid` with every issue, path `[sourceKey, "kind"]` or `[sourceKey, "data", …field path]` | [FIX §9](../specs/fixtures-adapters.md#9-api--events), [FR-FIX-18–21](../specs/fixtures-adapters.md#6-functional-requirements) |
| Setup fixture steps | Fixture loader | Any registered server command, DM authority (actor campaign = active campaign), same validation / events / log as UI; no `intentId`. *(Sprint 5, R1:)* a step `as` a loaded player fixture (`step(cmd, input, {as: "player-1"})`) runs as that player (`playerId` = the fixture's `player` record); an unloaded key fails the step | [FR-FIX-13](../specs/fixtures-adapters.md#6-functional-requirements), [§88](066-combat-damage.md#88-sprint-5-late-damage-r1) |

- The pipeline writes through a definition store + kind registry that entities plugs in (Scenes); the skeleton ships the core and tests it with a test-only kind (CON-03).
- **Crash hook** *(test mode only, #163)*: `PP_TEST_CRASH` ([AGENTS §9.2](../agents/conventions/env-ports-play.md#92-env-ports-and-data)) makes the process SIGKILL itself at one seam: `<command>:before-commit` (in `Commands.run`, after `execute` and the event-log append, before commit: the transaction never commits), `<command>:after-commit` (committed; before commit hooks, listeners and the `ack`), `assets.ingest:after-files` (files renamed into place, no row: next start sweeps the orphan set) or `fixture:<key>` (`fixtures:*` only: before the commit of that fixture's first command; manifest stays `loading`). Refused at config parse unless `PP_TEST_MODE=1` and `PP_DATA_DISPOSABLE=1`; an unknown command refuses server start. `src/server/commands/crash.ts`; no wire change.

## 7. Signals

Registration: `name, schema, roles` ([SYNC §8](../specs/live-sync.md#8-data-model)); `r.signal(defineSignal(…))`. Not domain events: no bus, DB, event log, snapshot or `seq` ([FR-SYNC-22](../specs/live-sync.md#6-functional-requirements)).

Routing ([ADR-0026](../architecture/adr/0026-signal-routing.md), amended by [ADR-0033](../architecture/adr/0033-signal-audience.md)):

- The hub checks the sender is live, the name is registered, its role is in `roles`, and `data` passes the zod schema; any failure → `reject` to the sender only, nobody receives it.
- A valid signal goes to every **other** live connection of the sender's campaign (DM and players, incl. the sender's other tabs) as `signal {name, data, from}`; never back to the sender. `from` = `{role: "dm"}` or `{role: "player", playerId}` from the connection context.
- No per-signal visibility fn, no server scene check, no rate limit. Receivers filter: act only if `data.sceneId` is the scene they show (player: active; DM: viewed).
- *(built, fix/signal-audience)* **Audience** ([ADR-0033](../architecture/adr/0033-signal-audience.md), [FR-SYNC-28](../specs/live-sync.md#6-functional-requirements)): a type may register `audience(data, sender {role, playerId?, campaignId}, read) → "all" | "dm"`, `read` = `{db, activeSceneOf(campaignId)}`. Run once per signal after zod + roles; synchronous; read-only by convention (review + state-digest test). `"all"` = the rule above; `"dm"` = other live **DM** connections only. A thrown reject (`not_found`, `forbidden`, `invalid`) → sender only, nobody receives it; any other error (incl. another reject code or a return other than `"all"` / `"dm"`) → `reject internal` to the sender only, logged ≤ once per (connection, name) per 10 s. Senders ignore signal rejects (they carry `intentId: null`). Code: `SignalDef.audience?` in `src/server/ws/signals.ts`, hub `signal()`; frames unchanged.
- Client: `connection.sendSignal(name, data)` (dropped when not live, never queued), `useSignal(name, handler)`.
- Client: `connection.onEvent(fn)` / `useEventFrame(handler)`: every applied live `event` frame with its `cause` and the new store; never a snapshot, resync or seq-gap frame (FR-CBT-41 turn alert; built by `build/combat-tracker-feedback`, #160).

| Signal | Owner | Roles |
|---|---|---|
| none in Foundation | | |

Scenes signals: [§15](012-scenes.md#15-scenes-signals).

## 8. Domain events

Each lists `changes` (before/after per record; create: before null, delete: after null), including every record whose visibility changes ([SYNC §8](../specs/live-sync.md#8-data-model), [ADR-0021](../architecture/adr/0021-sync-protocol-conventions.md)). Logged in the commit's transaction unless marked non-logged ([FR-SYNC-16](../specs/live-sync.md#6-functional-requirements)). Payloads are zod-validated (`src/shared/events/`) and never hold a link token or the DM secret.

| Domain event | Owner | Payload | Changes | Logged | Transient | Undoable | After commit |
|---|---|---|---|---|---|---|---|
| `CampaignCreated` | CAMP | `{campaignId, name}` | `campaign` upsert | yes | no | no | — (no connections yet) |
| `CampaignRenamed` | CAMP | `{campaignId, name}` | `campaign` upsert | yes | no | no | — |
| `CampaignActivated` | CAMP | `{campaignId, previousCampaignId}`; `previousCampaignId: null` when create made the first campaign active (CON-10) | none | yes (log `campaignId` = new campaign) | no | no | `disconnect(connections of any other campaign, 4409 campaign-inactive)` ≤ 1 s |
| `PlayerAdded` | CAMP | `{playerId, campaignId, name}` | `player` upsert | yes | no | no | — |
| `PlayerRenamed` | CAMP | `{playerId, campaignId, name}` | `player` upsert | yes | no | no | — |
| `EntityImported` | FIX → entities | see [§16](012-scenes.md#16-scenes-domain-events) (CON-25) | `imported-entity` upsert (global) | yes, `campaignId` null | no | no | — (only for `created`; `existing` emits nothing) |
| `ProbeSet` *(test mode)* | SYNC | `{probeId, text, hidden, ownerPlayerId}` | `probe` upsert (before null on create) | yes | no | no | — (CON-05) |
| `ProbeEdited` *(test mode)* | SYNC | `{probeId, text}` | `probe` upsert | yes | no | no | — (CON-05) |
| `CharacterCreated` | CHARX | `{characterId, ownerPlayerId, status}` | `entity` + `creature-sheet` upserts | yes | no | no | — |
| `CharacterApproved` | CHARX | `{characterId}` | `creature-sheet` upsert | yes | no | no | — |
| `CharacterLockSet` | CHARX | `{characterId, locked}` | `creature-sheet` upsert | yes | no | no | — |
| `CharacterSheetEdited` | CHARX | `{creatureId, op: set \| putRow \| deleteRow \| moveRow, fields?, list?, rowId?}` (keys and ids, never values) | `entity` and / or `creature-sheet` + hook-changed instances | yes | no | no | — |
| `CharacterResourceUsed` | CHARX | `{characterId, resource: {slot} \| {hitDie} \| {feature} \| {pact: true}, before, after}` | `creature-sheet` upsert | yes | no | no | — |
| `CharacterRested` | CHARX | `{characterId, kind: short \| long, entryId}`, one per changed character ([§183](031-character-sheet.md#183-rest-buttons-fixrest-buttons)) | `creature-sheet` and / or `entity` upsert + `char.rest` `game-log-entry` | yes | no | no | — |
| `EffectsAdded` | CBTX | `{effectIds}` | `effect` creates; concentration + linked ended by an incapacitating condition | yes | no | no | — |
| `EffectUpdated` | CBTX | `{effectId}` | `effect` | yes | no | no | — |
| `EffectsEnded` | CBTX | `{effectIds, reason}` (`reason` = an `endedReason`) | `effect`s + linked; closed cards follow as `NotificationResolved` | yes | no | no | — |
| `ConcentrationSet` | CBTX | `{effectId, replacedId?}` | `effect`s | yes | no | no | — |
| `EffectFxSet` *(spell-fx, built, fix/vfx-core, [§179](179-spell-fx.md#179-spell-fx-core-effectfx-vfxcast-vfxseteffectfx-the-vfxhit-cue-vfx-core))* | VFX | `{effectId}` | `effect` upsert (+ effect-hook rows) | yes | no | no | — (the hit cue `vfx.hit` is a server signal, not an event) |
| `TempHpSet` | CBTX | `{targetKind: combatant \| character, targetId, before, after}` (0–999) | `combatant` or `entity` | yes | no | no | — |
| `ConcentrationRolled` | CBTX | `{notificationId, effectId, rollIds, entryId, total, dc, success}` | `game-log-entry`; `effect`s on a fail; then `NotificationResolved` | yes | no | no | — |
| `DeathSaveRolled` | CBTX | `{characterId, rollIds, entryId, natural, before, after}` (`{successes, failures}` each) | `entity`; `game-log-entry` | yes | no | no | — |
| `DeathSavesSet` | CBTX | `{characterId, successes, failures}` | `entity` | yes | no | no | — |
| `CombatantsAdded` | CBTX | `{encounterId, combatantIds}` (1–20) | `combatant` creates + ranks; `encounter`; `effect` hidden copies; *(sprint 2, FR-CBTX-44, built, fix/combat2-add)* created `token`s first, then combatants, HP and initiative roll entries (DM-only), ranks, effect copies; *(sprint 10, BL-97, H1)* with `hidden`, a monster's bound visible `token` hidden (its upsert, re-derived rows, token-changed hook rows) before the created tokens: players get its `delete` only | yes | no | no | — |
| `CombatantBound` *(sprint 2, emitted by `cbtx.bindToken`, built, fix/combat2-add)* | CBTX | `{combatantId, tokenId \| null}` (null = unlink) | `combatant`; on a `hidden` change also ranks, `encounter`, `effect` hidden copies | yes | no | no | — |
| `CombatantMoved` *(sprint 8, emitted by `cbtx.moveCombatant`, built, fix/cb-core, [§136](095-initiative.md#136-sprint-8-combat-polish-core--cbtxmovecombatant-tie-order-cb0))* | CBTX | `{encounterId, combatantId, afterId \| null, initiativeBefore \| null, initiativeAfter}` | `combatant` upserts (moved row, rewritten tie rows, reranks); players: changed visible redactions only, no frame when none (`quietWhenUnchanged`) | yes | no | no | — |
| `DamageRolled` *(sprint 2)* | CBT | `{cardId, rollIds (≥ 1), attached}` | `game-log-entry`; then `NotificationUpdated` (`attached`) or `NotificationCreated` *(sprint 10, BL-92, H1: an updated card (`attached`, or `unusedRolls`) is a `notification` upsert in `DamageRolled`'s own changes, no `NotificationUpdated`: one frame, gate I15)* | yes | no | no | — |
| `NotificationUpdated` *(sprint 2)* | NOTE | `{notificationId, kind}` | `notification` upsert (pending row, new payload / text; same `seq`) | yes | no | no | — (no toast) |
| `EffectPresetSaved` / `EffectPresetDeleted` *(sprint 2, MOD)* | MOD | `{presetId}` | `effect-preset` upsert / delete | yes | no | no | — |
| `PresetApplied` *(sprint 2, MOD)* | MOD | `{presetKey, effectIds (0–20), concentrationId?}` (`presetKey` = built-in key or preset id; event log only) | `effect` creates; a started / replaced concentration | yes | no | no | — |
| `EffectToggled` *(sprint 2, MOD)* | MOD | `{characterId, presetId, on, effectId}` | `effect` create / end; `effect-preset` (`activeEffectId`); `creature-sheet` (use spent, tier 3) | yes | no | no | — |
| `EffectModifiersSet` *(sprint 2, MOD)* | MOD | `{effectId}` | `effect` | yes | no | no | — |
| `FogEdited` *(sprint 2 phase 2, FOG; schema built, fix/fog-core; emitted, build/fog-server)* | FOG | `{sceneId, editId, kind, shape?}` (`shape` on rect / polygon edits only) | `fog` upsert; flipped fog subjects (`token`, SCN props / templates); `scene-structure` (door flags); token-hook rows | yes | no | no (own per-scene stack, FR-FOG-07) | — |
| `FogUndone` *(sprint 2 phase 2, FOG; schema built, fix/fog-core; emitted, build/fog-server)* | FOG | `{sceneId, editId}` | as `FogEdited` | yes | no | no | — |
| `StructureEdited` *(sprint 2 phase 2, SCN; schema built, fix/scn-core; emitted, build/scene-tools-structure)* | SCN | `{sceneId, op: addWalls \| addDoor \| removeSegments \| setDoor \| flipWalls, ns}` (one name for every op, FR-SCN-33; `ns` = the `n`s added, removed or set; an edit that changes nothing emits nothing) | `scene-structure` upsert | yes | no | no | — |
| `PropPlaced` / `PropUpdated` / `PropHidden` / `PropRevealed` / `PropDuplicated` / `PropDeleted` *(SCN; schema built)* | SCN | `{propId}` | `scene-prop` upsert / delete | yes | no | no | — |
| `TemplatePlaced` / `TemplateUpdated` / `TemplateDeleted` *(SCN; schema built)* | SCN | `{templateId}` | `aoe-template` upsert / delete | yes | no | no | — |
| `TemplatesCleared` *(SCN; schema built; sprint 4: `players`, [§68](036-scene-tools.md#68-sprint-4-map-tools-core-mc))* | SCN | `{sceneId, templateIds, players: bool}` (`players: false` = DM-placed kept templates only, FR-SCN-44) | `aoe-template` deletes of the cleared rows | yes | no | no | — |
| `DiagonalRuleSet` *(SCN; schema built; emitted, build/scene-tools-settings)* | SCN | `{rule: "5-10-5" \| "5"}` | `map-settings` upsert | yes | no | no | — |

Sources: [CAMP §9](../specs/campaign-management.md#9-api--events), [FR-CAMP-09](../specs/campaign-management.md#6-functional-requirements), [FR-SYNC-07](../specs/live-sync.md#6-functional-requirements), [FR-FIX-23](../specs/fixtures-adapters.md#6-functional-requirements), [ADR-0018](../architecture/adr/0018-global-imported-content.md).

- Listeners in Foundation: broadcaster (hub), campaign-switch disconnect (CAMP); the fixture loader adds a record collector during loads. The event-log write is part of the command transaction, not a listener ([SYNC §2](../specs/live-sync.md#2-scope), [ADR-0016](../architecture/adr/0016-domain-events-pending-actions.md)).
- Known non-logged: token moves ([ADR-0016](../architecture/adr/0016-domain-events-pending-actions.md)). Undoable in MVP: combat damage/healing applied only.
- **Helper events** (CON-40, gate I15): a helper whose record needs its own `cause` (e.g. `notify`) emits its own event via `env.emit`, after the owner's event; other helpers return `RecordChange[]` for the caller's event. Each is its own `event` frame, all before the sender's `ack`.

CHARX rows: schemas **built** (fix/charx-core, `src/shared/events/character-sheet.ts`, registered); emitted by the CHARX commands **built** (build/character-sheet-full); visibility per [§31](031-character-sheet.md#31-sprint-1-character-sheet-full). CBTX rows: schemas **built** (fix/cbtx-core, `src/shared/events/combat-extras.ts`, registered; ids and numbers, never labels); emitted by the CBTX commands (**built**, build/combat-extras); visibility per [§32](032-combat-extras.md#32-sprint-1-combat-extras). Sprint-2 rows (`CombatantBound`, `DamageRolled`, `NotificationUpdated`): schemas **built** (fix/combat2-core, registered); `NotificationUpdated` emitted by the **built** `updateNotification` helper; the other two by the P2a feature branches ([§33](032-combat-extras.md#33-sprint-2-phase-1-combat-p2a)). MOD rows: schemas **built** (fix/mod-core, `src/shared/events/effect-modifiers.ts`, registered; ids, keys and flags, never labels); emitted by build/effect-modifiers ([§34](034-effect-modifiers.md#34-sprint-2-phase-1-effect-modifiers-tier-1)). Scenes events: [§16](012-scenes.md#16-scenes-domain-events). Combat events (undoable + compensating, [ADR-0016](../architecture/adr/0016-domain-events-pending-actions.md)): [§22](020-combat.md#22-combat-domain-events). > Later phase: Reward.

## 9. How a feature plugs in

From [ADR-0021](../architecture/adr/0021-sync-protocol-conventions.md) consequences, [SYNC §9](../specs/live-sync.md#9-api--events), [AGENTS §9.8](../../AGENTS.md#98-done-for-a-build-task). No changes to hub, broadcaster or client sync code ([SYNC §3](../specs/live-sync.md#3-goals)). Code: a `Feature` in `src/server/features/<feature>/index.ts`, one line in `src/server/features/index.ts`.

- [ ] **Record types**: name, scope (`global`/`campaign`/`scene`), zod schema, `id` field on the wire, `campaignOf` / `sceneOf` per scope (§4–§5), visibility fn `(record, ctx) → full | redacted | hidden`, bounded snapshot provider. Fn reads record + context only; visibility flags live on the record.
- [ ] **Intents**: `<short feature name>.<verb>` (§6), zod schema, roles (default DM only), ownership check for every player-writable intent ([ADR-0004](../architecture/adr/0004-tenancy-auth-permissions.md)).
- [ ] **Optimistic** intents only if the spec marks them; server wins, reject reverts (ADR-0021 E).
- [ ] **Signals**, if any: name, schema, roles; routing per §7. No DB, bus or log.
- [ ] **Domain events**: typed, zod-validated (`src/shared/events/<feature>.ts`, one line in its `index.ts`); `changes` include every record whose visibility changes; mark logged? / undoable?.
- [ ] **No named per-feature WS events.** Reveal = `upsert`, hide = `delete`; no client reducer code.
- [ ] Commands take IDs, tokens, time only from `ctx` ([AGENTS §9.3](../agents/conventions/fixtures.md#93-fixtures)).
- [ ] Tests: visibility per type for DM and player; convergence (store after events = fresh snapshot); leak scan.
- [ ] Registries are append-only: add your own lines only ([AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files)). Add your rows to §5–§8 here and to the [data model](../data-model/README.md) via the orchestrator.

## 10. Versioning

No protocol versioning in MVP: single package, clients served by the same server ([ADR-0002](../architecture/adr/0002-single-package.md)). Deferred (CON-17): decide before the post-MVP agent API.

## 38. Sprint 3: lazy record types

From [live-sync](../specs/live-sync.md) sprint 3 revision block (FR-SYNC-30–38; [ADR-0045](../architecture/adr/0045-lazy-record-types.md), #207). **Built by `fix/lazy-records`** (ws / protocol / common store lock). No consumer registers a lazy type yet (party-board P core, compendium C2, effect-modifiers R are next); tests use test-only lazy probes (`src/server/ws/testing/lazy-probe.ts`).

| Piece | Contract |
|---|---|
| Registration (`src/server/ws/records.ts`) | `lazy?: "all" \| "ids"`: campaign or global scope only; scene scope, `window` or `dmWindow` → throws at boot. `"all"`: whole-type and id loads; `"ids"`: id loads only. `byIds?(src, v, ids)`: optional id-load provider (absent → `snapshot` rows filtered by id). `records.lazyTypes()`; `records.load(src, v, type, ids?)` = the result below |
| Snapshot | Lazy types omitted for every viewer (no key, not even `[]`) |
| `sync.load {type, ids?}` (hub) | DM, player. zod `LoadPayload` (`ids` 1–`MAX_LOAD_IDS` = 50, unique) → `invalid`; unknown / non-lazy type, `"ids"` type without `ids` → `invalid`; `audience: dm` from a player → `forbidden`. Read at once, answered in the connection's frame order; while the connection is `snapshotting` (a `resync` between read and send) the answer joins `pending` behind the events already queued (FR-SYNC-33). Read-only: no bus, DB write, event log or `seq` |
| Result | `ack {records {<type>: Record[]}}` (`LoadResult`): scope gate (campaign = the sender's campaign; global = any connection) + visibility fn exactly as a snapshot (`redacted` stays redacted). Hidden, other-campaign or unknown ids are absent, never an error. Counts against the 4 MiB send limit only |
| Live events | Unchanged: lazy rows reach every connection that may see them, loaded or not; FR-SYNC-19 transitions |
| Client (`src/client/common/sync/`) | `SyncSnapshot.lazy {generation, loaded, loading, failed}` (each `LoadedSet {types, ids}`); `connection.load(type, ids?)` requests only what is neither loaded, in flight nor failed (a whole-type load covers ids), ids in chunks of ≤ 50; `retryLoad(type, ids?)` clears the failed mark and loads; `isLoaded(type, id?)`. An ack replaces the type's rows (whole) or those ids (a requested id absent from the result leaves the store) and marks them loaded; a reject marks them failed (no auto retry); a disconnect leaves them unloaded; an ack for an older generation is dropped. Every snapshot drops every lazy row (they are in no snapshot) and resets `lazy` with `generation + 1`. Hooks (`store.ts`): `useLazyRecords(type, ids?) → {rows, state: loading \| ready \| error, retry}` (rows = **loaded** rows only; loads once per generation while live), `useIsLoaded(type, id?)`. Pure helpers in `@shared/protocol/lazy` |
| Test helpers | Harness `load(type, ids?)` + `lazy` (reset by a snapshot); `convergence(s, live, fresh, loaded?, lazy?)` compares lazy types only for the loaded set (`lazyProjection`; default `live.lazy`); `leakScan` scans `sync.load` acks (same `ack.records` shape); `lazyLoadSizes(s, type, viewers)` = worst load per viewer (`"all"`: the whole type; `"ids"`: the 50 largest visible rows), bytes of the whole `ack` frame |
