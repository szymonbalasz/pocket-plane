# Protocol: combat rules core, damage parts, late damage, clear damage

Part of the [protocol](README.md): the section index and how to add one are there.

## 66. Sprint 4: rules core (S4-0)

From [effect-modifiers](../specs/effect-modifiers.md) sprint 4 (MOD §6.5, §14.3 S4-0), [combat-tracker](../specs/combat-tracker.md) (FR-CBT-81–84 schemas), [combat-extras](../specs/combat-extras.md) (FR-CBTX-51), [character-sheet-full](../specs/character-sheet-full.md) (FR-CHARX-54, -58 zod); [ADR-0049](../architecture/adr/0049-trigger-state.md) (supersedes ADR-0043's visibility consequence, refines ADR-0035). **Built by `fix/rules4-core`** (schema lock 2nd this sprint, after V6): the `trigger-state` record type, the `effectHooks` registry and the sprint-4 zod. **No behaviour change**: no command writes `trigger-state` yet (S4-3), nothing reads the new fields yet (S4-1a / S4-1b / S4-2 / S4-5). Data side: [data model §51](../data-model/021-combat-extras-and-damage.md#51-sprint-4-rules-core-s4-0).

**Record types**

| Type | Scope | DM wire | Player visibility | Snapshot | Source |
|---|---|---|---|---|---|
| `trigger-state` *(new)* | campaign | the row `{id, campaignId, encounterId, combatantId, triggerId, characterId \| null, ownerPlayerId \| null, name, on, armed, charge: ready \| used \| waiting, featureId \| null, updatedAt}` (`TriggerStateRecord`, `@shared/effect-modifiers/trigger-state`) | **full** to the owning player (`characterId` set and `ownerPlayerId` = theirs); every other player and every monster (definition) row: hidden (OQ-MOD-41 pick A, #245) | everyone (players: their own rows); not lazy, not windowed; rows exist only while an encounter is started | FR-MOD-53, -55 |

- Registered in MOD's `index.ts` (`triggerStateRecordType`, `src/server/features/effect-modifiers/trigger-state.ts`). Rows ride in the causing event's `changes` (no event of their own, FR-MOD-54, S4-3); an owner change lists the row, so the old owner gets its delete and the new owner the upsert (transition matrix). A trigger's `public` never shows a row to other players.

**Schemas** (zod; optional fields, old rows / cards / lines parse unchanged)

| Schema | Change | Source |
|---|---|---|
| `Attack` (`@shared/entities/schemas`, both kinds, `char.putRow` attacks, `PUT /api/entities`) | + `bonus?` int 0–3; + `extraDamage?` ≤ 2 × `{damage: NdM[+K] (N 1–6, M 4/6/8/10/12, K 0–10), type: DamageType}` (type required) | FR-CHARX-54 |
| `FeatureRow.used` (`@shared/character-sheet/sheet`, also `char.putRow` features) | 0 … `usesMax + 9` (`FEATURE_OVERSPEND_MAX`; uses left down to −9); no `usesMax` → 0 | FR-CHARX-58 |
| `char.useResource {feature}` *(built, S4-2)* | `used = clamp(used + delta, 0, usesMax + 9)` (`counterOf(…).cap`, `featureUsedCap`); at the floor no change, no event; Reset → 0; `char.putRow` lowering `usesMax` clamps `used` to the new `usesMax + 9`. `{slot}` / `{hitDie}` unchanged (0 … max). No new field: the sheet's pips ask before spending past zero (client only) | FR-CHARX-58 |
| `CardDamage` (damage card) | + `extra?` ≤ 2 `CardExtraPart {type, rollId, dice ≤ 12 [value, kept], constant, total, manual}`, attack-row order, not in the base part's `total` | FR-CBT-81 |
| `cbt.applyCard` | + `extraTotals?` ≤ 2 int 0–999 (absent = rolled); `targets[].extraMultipliers?` ≤ 2 (absent = the row's `multiplier`); more than the card's extra parts → `invalid` (S4-1b) | FR-CBT-82 |
| `AttackLogPayload` (`cbt.attack`) | + `damageParts?` ≤ 2 `{type, value, multiplier? (not normal)}` (inside `damage`) | FR-CBT-84 |
| `AttackLinePart` / `AttackLineDmPart` | + `expression?` ≤ 20, `dice?` 1–20 ints ≥ 1 (public line: public character triggers only, and not after a DM value edit; DM facts: every part) | FR-MOD-57 |
| `AttackLogDmPayload` (`cbt.attack`) | + `rollIds?` 1–4 ids: the rolls of landed trigger parts whose dice players don't get (non-public character triggers, every monster trigger, DM-edited values); a public character trigger's roll joins the entry's `rollIds` (S4-5, rulings B4) | FR-MOD-57 |

- **Line dice (S4-5, seams S8 / rulings B5, B9):** `formatLine` emits one `die {faces, value, kept: true, offered?, label}` segment per part die, built only from `payload` (players) / `dmPayload` (DM): a landed trigger part's dice after its name, `label` = its name (" + 6 radiant (Divine Fury) (1d6+2: 4 + 2)"); a weapon extra part's on the DM's line only, `label` "‹attack› ‹type›"; the damage roll line's offered parts `offered: true`, `label` "‹name› (on a hit)"; roll-hook parts with per-die values after their name. A part of one die with no constant whose value is that die (Bless `1d4`) draws its chip in place of its number (text unchanged). A part players read as "(DM)" never shows dice. Helpers: `modSegments`, `partDiceView` (`@shared/effect-modifiers/line.ts`), `rollOfferSegments`, `linePartSegments` (`combat-parts.ts`). No wire change beyond the rows above; old lines render as before.
| `HpChangeRecord` (`hp-change`, DM only) | + `damageParts` ≤ 2 `{type, rolled, total 0–999, multiplier, raw}` \| null | FR-CBT-84 |
| `mod.toggle` | + `overspend?: true` *(built, S4-2)*: linked row at 0 left → one use spent below zero (owner or DM); without it `conflict` "No ‹feature› uses left"; at the floor `conflict` "‹feature› is at −9 / ‹max› — reset it first" (with or without it). `force` (DM) still spends nothing | FR-MOD-59 |
| `cbt.applyCard` `targets[].triggers[].force` on a `feature` trigger *(built, S4-2)* | at 0 left: Force **spends** the use below zero (`trigger_use.forced` true, `featureId` set, so undo refunds exactly it, −1 → 0); at the floor `conflict` "‹part›: ‹feature› is at −9 / ‹max› — reset it first" (issue path `["triggers", triggerId]`) even with Force. Window charges unchanged (forced spends nothing) | FR-MOD-59 |
| CHARX internal `spendFeatureUse(env, characterId, rowId, {overspend?})` *(built, S4-2)* | → `ok` \| `missing` \| `none-left` (0 left, no `overspend`) \| `floor` (−9), refusals carry `{name, max, left}`; `refundFeatureUse` gives one back from below zero too | FR-CHARX-58, FR-MOD-61 |

**Registries** (append-only, [AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files); created **empty** by `fix/rules4-core`)

| Registry | Contract |
|---|---|
| Effect hooks (server) `src/server/features/combat-extras/effect-hooks.ts` (`effectHooks`) | `EffectHook {id, effectsChanged(env, {creatures: TargetRef[], encounter: EncounterRecord \| null}) → RecordChange[]}`. Runs **once per command** (once per target event of a multi-target apply), after the effect rows are written and after the command's own rule-hook lines, in its transaction, **in or out of combat**, whenever an effect row was inserted, updated, ended or restored. CBTX's helpers (`effects.ts`: `insertEffect`, `updateEffectRow`, hence `endEffects`, `restoreEffects`) collect the creatures (once each, first-touch order: a monster `{combatantId}`, a PC `{characterId}`); `runEffectHooks(env, encounter?)` runs the registry at each path's end: `cbtx.addEffect`, `updateEffect`, `endEffect`, `setConcentration` (replaced + linked ends), `rollConcentration` (lost), `hpRules.apply` (0 HP ends) / `revert` (undo restores), MOD's `mod.apply` / `mod.toggle` / `mod.setModifiers`, and CBTX's last `combatRuleHooks` line `combat-extras.effect-hooks` (Next expiry, Prev restore, End; `encounter` = as the command left it). Elsewhere `encounter` = the campaign's started encounter, else null. Its rows join the causing event's `changes`; a throw rolls the command back; no creature or no line → nothing runs. Hooks write through `env.tx`, never emit, never write effect rows. Live list `effectsChangedHooks` (seeded from the registry; tests `register` / `unregister`). Lines to come: MOD trigger state (S4-3), fog-of-war Blinded (V10) |

- `combatRuleHooks` gains CBTX's line `combat-extras.effect-hooks` (last): it only runs the effect hooks.
- **Internal commands** (fixtures only, not intents): `mod.useFeatureByName {characterId, feature, delta}` (`char.useResource {feature}` by the row's name), `mod.putTriggerWithFeature {trigger, feature}` (`mod.putTrigger` with `every: {feature}` = that row).
- FR-MOD-61: MOD's apply hook spends / refunds feature uses through CHARX's `spendFeatureUse` / `refundFeatureUse` (`resources.ts`); the interim `feature-uses.ts` is gone. No behaviour change.

## 69. Sprint 4: weapon damage parts in combat (S4-1b)

From [combat-tracker](../specs/combat-tracker.md) FR-CBT-81–85 and [effect-modifiers](../specs/effect-modifiers.md) FR-MOD-58 (MOD §14.3 S4-1b). **Built by `build/weapon-combat`** (combat lock). Schemas from [§66](#66-sprint-4-rules-core-s4-0) plus the rows below; optional fields, old intents / lines parse unchanged.

| Intent / payload | Change | Source |
|---|---|---|
| `cbt.attack` | rolls the row's parts (CHARX `attackRollSpecs`: to-hit `1d20 + toHit + bonus`, base `damage` + `bonus`, then each extra part); + `manualExtra?` ≤ 2 `ManualEntry` (one per extra part, row order, only with `manual`; not with `rolls: "toHit"`); a count other than the row's extra parts → `invalid` "Enter N physical damage part(s)". `manual` / `manualParts` stay to-hit + base | FR-CBT-81 |
| `cbt.rollDamage` | same parts; + `manualExtra?` as above (with `manual`) | FR-CBT-81 |
| Roll line (`roll` entry of `cbt.attack` / `cbt.rollDamage`) | one payload item per extra part after the base roll (label "‹attack› damage (fire)", "…, critical)"); no roll subject, so no effect mods on it; `rollIds` gain them. Visibility unchanged (player's own public, DM's DM-only) | FR-CBT-81, FR-DICE-26 |
| Crit | natural 20: every part's dice count doubled, constants not; physical entries checked per part against the doubled expression; the route's `critExpressions` = one per damage slot | FR-CBT-83 |
| Damage card text | "Brakka: 22 to hit, 15 slashing + 8 fire" (damage-only "… (Flame Tongue greatsword)"); over 280 chars: offers collapse to "(+ N trigger parts on a hit)", then the text is cut to 279 + "…" | FR-CBT-81 |
| Damage card payload fit | over 4 KB after offers dropped (FR-MOD-37): `mods[].label`s cut to 12 chars + "…", then `attackerName` / `attackName` to 20 + "…"; `damage.extra` never drops | FR-CBT-81 |
| `cbt.applyCard` | per Hit target `raw = floor(damageTotal × m) + Σ floor(extraTotal_i × m_i)` + trigger parts; `extraTotals` / `extraMultipliers` longer than the card's `damage.extra` → `invalid` | FR-CBT-82 |
| `AttackLogPayload.damageParts` | written on Hit lines with extra parts (value after its multiplier); text "… — DM: hit. 15 slashing + 4 fire (half) damage + 6 radiant (Divine Fury)" (base multiplier after the base part when parts exist; no parts → as before) | FR-CBT-84 |
| `AttackLogDmPayload.rolls.extra` *(new)* | ≤ 2 `{type, expression, dice [value, kept], constant, rolled, set?: true}` (card order): the DM's per-part breakdown and "(DM set; rolled N)"; **DM only** (rulings B4: players' lines carry no extra-part dice) | FR-CBT-84 |
| `AttackLogDmPayload.extraDefense` *(new)* | ≤ 2 `{type, level, label}`: MOD's target-facts apply hook, the defense behind each extra part's preset on a Hit; DM only | FR-MOD-58 |
| `hp-change.damageParts` | written per target when the card has extra parts (miss: `raw` 0) | FR-CBT-84 |
| Players' `cbt.attack` wording | "— DM: hit." / "— DM: miss" / "— DM: critical hit!" for every players' line (ruled or not); natural rulings "— DM ruled hit / miss" unchanged; DM line unchanged. Client-side from `payload`; no schema or event change | FR-CBT-85 (BL-10) |

- `ApplyHookDm` (apply hooks, [§26](026-combat-registries.md#26-combat-registries-and-seams)) gains `extraDefense`.
- OQ-MOD-44: the tray / throw layer throws each payload item of a new `roll` entry, so extra parts throw as labelled dice of the same entry; no dice-extras change.

## 83. Sprint 5: combat core (R0)

From [combat-tracker](../specs/combat-tracker.md#9-api--events) (FR-CBT-88, -91, -94, -97–100; [ADR-0053](../architecture/adr/0053-apply-hit.md); #252) and [scenes-map](../specs/scenes-map.md#9-api--events) (FR-MAP-65, -66). **Built by `fix/s5-combat-core`**. Data side: [data model §66](../data-model/021-combat-extras-and-damage.md#66-sprint-5-combat-core-r0).

**Intents** (strict zod, `@shared/combat-tracker/schemas`)

| Intent | Who | Validation | Result | Source |
|---|---|---|---|---|
| `cbt.applyHit {cardId, toHitTotal (−20…99), targets [{targetId, hit, multiplier}] (1–20, unique)}` *(new)* | DM | encounter ended / card not pending / already ruled → `conflict` ("Hit already applied"); card without `toHit`, no `hit: true`, duplicate or > 20 targets → `invalid`; unknown or removed target → `not_found` | `{rulingId}` | FR-CBT-88 |
| `cbt.setSide {combatantId, side: ally \| enemy, secret?}` *(new)* | DM | no started encounter → `conflict` "No encounter running"; unknown, other campaign or not in the started encounter → `not_found`; removed allowed; same side and (secret, or already shown to players) → no-op ack | — | FR-CBT-99 |
| `cbt.applyCard` + `damageRollId: string \| null` | DM | ≠ the card's damage `rollId` (null = none) → `conflict` "Damage just arrived — check and Apply again", nothing written; **required since R1** ([§88](#88-sprint-5-late-damage-r1)) | as before | FR-CBT-94 |
| `cbt.rollDamage` result + `unused?: true` | DM, player | written by R1 ([§88](#88-sprint-5-late-damage-r1)) | as before | FR-CBT-92 |
| REST encounter bodies: entries + `side?` | DM | `ally` \| `enemy`, absent = `enemy` | as before | FR-CBT-98 |

**Record types**

| Type | Player visibility | Snapshot | Source |
|---|---|---|---|
| `hit-ruling` *(new)* | `audience: dm` | the started encounter's rulings whose card is pending, card order; live: Apply, Dismiss and End list its delete, Undo's reopen its upsert (the DB row stays) | FR-CBT-88, -91 |
| `combatant` + `side`, `publicSide` | redactions gain `side = publicSideOf(c)`; the true `side` and `publicSide` never reach players | as before | FR-CBT-100 |
| `encounter-entry` + `side` | DM only (as before) | as before | FR-CBT-98 |
| `token` + `trail` | DM: every token's; players: on player tokens only (`ownerPlayerId ≠ null`), key absent on every other token | as before | FR-MAP-66 |

**Domain events** (`src/shared/events/combat-tracker.ts`)

| Event | Changes | Player sees | Undoable |
|---|---|---|---|
| `HitApplied {cardId, encounterId, rulingId, entryIds}` *(new)* | `hit-ruling` create; one `game-log-entry` per target (`cbt.attack`, `awaitingDamage`, `public` per FR-CBT-36) | the lines they may see ("… = 15 — DM: hit."); never the ruling; no card upsert *(sprint 10, BL-92: the card's `ruled` upsert rides in these changes, its owner + DM only, one frame)* | no |
| `CombatantSideChanged {encounterId, combatantId, side, secret}` *(new)* | `combatant`; one `cbt.side` `game-log-entry` | the upsert iff their side changed (an unchanged redaction is never sent); the line iff `public`; **no frame at all** otherwise (`quietWhenUnchanged`, R4 walkthrough fix) | no |
| `AttackApplied` (the apply's last) / `CombatEntryUndone` (the undo's last) / `NotificationDismissed` (`note.dismiss`, and End's dismissals) | + the card's `hit-ruling` delete / upsert / delete (dismissal: the kind's `onClose`, §26) | nothing (DM only) | as before |
| `TokenMoved` / `TokenRevealed` | the one `token` upsert is read **after** the token-changed hooks, so it carries the appended / reset `trail` | per token visibility; `trail` on player tokens only | no |
| `TurnChanged` (Next, Prev, Start round 1), `EncounterEnded` | + one `token` upsert per cleared trail (`clearTrails`) | as above | no |

**Helpers and hooks**

- scenes-map server (`src/server/features/scenes-map/trail.ts`): `appendTrail(env, token, from, to)` (nothing while `hidden` or for a move that stays put; starts at `from`; keeps the newest 21 cells), `resetTrail(env, token)`, `clearTrails(env, sceneId) → RecordChange[]`. Server code only.
- Combat's token-changed hook (`combat-tracker.combatant-copies`) runs the trail step first: a move of any token on the started encounter's scene (bound or not, any mover) appends; a reveal resets. A guard-refused move never reaches it.
- Log-entry kind `cbt.side` (`@shared/combat-tracker/side-kind.ts`, appended to `src/shared/dice-roll-log/kinds.ts`): players "Goblin 2 is now an ally"; DM "DM — Goblin 2 is now an ally" (+ " (secret)" from `dmPayload`).

## 88. Sprint 5: late damage (R1)

From [combat-tracker](../specs/combat-tracker.md#62-sprint-5-late-damage) (FR-CBT-87–94; [ADR-0053](../architecture/adr/0053-apply-hit.md)) and [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) (FR-MOD-63). **Built by `build/late-damage`** on R0's core ([§83](#83-sprint-5-combat-core-r0)). No new intent, event, record type or table. Data side: [data model §69](../data-model/021-combat-extras-and-damage.md#69-sprint-5-late-damage-r1).

**Intents** (strict zod, `@shared/combat-tracker/schemas`)

| Intent | Who | Validation | Result | Source |
|---|---|---|---|---|
| `cbt.applyCard` `damageRollId` | DM | **required** (`string \| null`, every caller); ≠ the card's damage `rollId` → `conflict` "Damage just arrived — check and Apply again", nothing written | as before | FR-CBT-94 |
| `cbt.applyCard` on a ruled card | DM | `toHitTotal` sent → `invalid`; a target outside the ruled hits, or `hit: false` → `invalid` "Not a hit target" (path `targets.i`). Applies in ruling order: each ruled hit sent → a damage-only `cbt.attack` line (`toHit: null`) + `hp_change` with the ruling's to-hit facts (`toHitTotal`, `toHitRolled`, `natural`, `hitComputed`); each ruled miss still active in the encounter → a `raw 0` `hp_change` + a **DM-only** miss line (`public: false`; players read its miss on the Apply hit line); a ruled hit not sent → resolution `{hit: true, applied: 0, dropped: true}`, no row. The ruling's delete rides on the last `AttackApplied` | as before | FR-CBT-91 |
| `cbt.rollDamage`, no to-hit-only card of the row | DM, player | the latest pending card of that row has to-hit and damage, and the sender owns it (its player on a player card, the DM on a DM card) → **no card**: the roll entry as before (player public, DM DM-only), no offers rolled (`subject.card` false), the card's `unusedRolls` += `{rollId, total}` (newest 3; total = base with mods + extra parts) via `updateNotification` (text unchanged). Anyone else → a new damage-only card (FR-CBT-71) | `{cardId, rollIds, attached: false, unused: true}` | FR-CBT-92 |

**Events** (no new type)

| Event | Changes | Player sees | Undoable |
|---|---|---|---|
| `DamageRolled {cardId, rollIds, attached: false}` (unused: `cardId` = the completed card) ~~+ `NotificationUpdated`~~ *(sprint 10, BL-92: the card upsert in its changes)* | roll line; card (`unusedRolls`) | owner: own card upsert + roll line; others: the roll line if public; never another owner's `unusedRolls` | no |

**Fixtures:** unit `late-hit-ruled` (as `player-1`: Mira's Light crossbow to-hit, d20 9 + 4 + Bless 2 = 15; DM Apply hit Goblin 2) in bundles `late-damage` and `session-sim-9`. `fixtureSeededId(key, draw)` (`src/server/features/combat-tracker/fixtures.ts`) names a seeded ID no record change carries (a roll, a sheet attack row); `combat-hit` passes its damage `rollId` with it.

**DM client** (`src/client/dm/features/combat-tracker/`): `late-fill.ts` (popup step from the `hit-ruling` record, "Apply hit" rule, per-field fill / focus / blur, late note, unused text); `popup-store.ts` keeps per-card drafts (fields, rows, multipliers, popup-part values, drops) until reload and the cards this client saw resolved (late note); Pending row text and `data-step` from `pending.ts`. Test IDs per CBT §7 sprint 5; `cbt-init-card` carries `data-step`.

**CON-44:** no record, field or snapshot byte beyond R0's measured rows (`unusedRolls` at 3 per card already in the heavy harness).

## 96. Sprint 5: combat log wording (R2)

From [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-95, -96 and [effect-modifiers](../specs/effect-modifiers.md#6-functional-requirements) FR-MOD-62 (BL-24, BL-27, BL-23). **Built by `fix/combat-lines`**: line text only. No intent, event, record type, payload field or schema change; built from `payload` / `dmPayload` alone, so old rows render the new way. Data side: [data model §75](../data-model/021-combat-extras-and-damage.md#75-sprint-5-combat-log-wording-r2).

| Piece | Contract |
|---|---|
| Ruling (`outcomeText`, `@shared/combat-tracker/log-kinds.ts`, FR-CBT-95) | A ruled hit ends with a full stop before the damage: DM "vs AC 16 — DM ruled hit. 10 slashing damage"; players' natural ruling "(natural 1) — DM ruled hit. 6 piercing damage"; an Apply hit line ends at "— DM ruled hit."; "— DM ruled miss" unchanged |
| DM damage run (`includedRun`, FR-CBT-96) | `dmPayload.mods.damage` (roll-hook parts already in the base part's total) render inside the base part's muted run after its dice: "14 slashing (2d6+5: 4 + 3 + 5, incl. + 2 Rage) + 6 fire (2d6: 2 + 4) damage"; no dice run (physical total, DM set) → " (incl. + 2 Rage)". Text outside muted runs sums to the line's damage. Players' line and to-hit parts unchanged |
| Trigger parts (`linePartSegments`, `@shared/effect-modifiers/combat-parts.ts`, FR-MOD-62) | Every landed part names its type: the part's `type`, else the card's `damageType`: "+ 10 piercing (Sneak Attack)", "+ 9 slashing (DM)"; neither typed → "+ 10 Sneak Attack". DM and players alike; die segments unchanged. Roll-line offers (`rollOfferSegments`) and card text unchanged |
| Held part sums (FR-DICE-40, D8 ruling #259) | `LineSegment.numeric?: true` (`@shared/dice-roll-log/kind-types.ts`, granted to R2): a number from dice that is not a die. `modSegments` sets it on a rolled part's value (`expression` present: "+ 5 Hunter's Mark", "− 3 (DM)"), `rollOfferSegments` on every offered value (own segment, never merged into the muted run); `heldSegments` (`dice-roll-log/logic.ts`) draws it "…" until the landing. Constants ("+ 2 Rage") stay. Test `FR-DICE-40 held line blanks MOD part sums` (`effect-modifiers/held-parts.test.ts`) |
| DM popup (`attack-popup.tsx`) | `cbt-popup-step` (screen-reader text) on a damage-only card reads "Damage only, no to-hit" (was "To-hit step"); `data-value` unchanged |
| Tests | `combat-lines.test.ts` (`FR-CBT-95 ruling punctuation`, `FR-CBT-96 Rage once in the DM line`, `FR-MOD-62 damage types on trigger parts`), `late-fill.test.tsx` (damage-only header), `e2e/combat-lines.e2e.ts` (CBT §13.1 L12–L14, bundle `late-damage`) |
| Fixtures | None new: L12–L14 walk on `rules-effects` (Brakka, Flame Tongue, Fire Ward, Rage spent, Divine Fury; Thorn's Sneak Attack) |
| CON-44 | 0 B: no record or field; rendered text only |

## 194. Clear damage (build/cbt-clear-damage)

From [combat-tracker](../specs/combat-tracker.md#68-sprint-15-attacks-through-the-tray) FR-CBT-178 (#428). **Built by `build/cbt-clear-damage`.** No new record type.

| Item | Shape | Rule | FR |
|---|---|---|---|
| `cbt.clearDamage` *(new, DM only)* | `{cardId, damageRollId}` → `{cardId}` | Pending card with a to-hit and damage; ended encounter, not pending, no damage, another `damageRollId` → `conflict`; damage-only → `invalid`; player → refused; nothing written | FR-CBT-178 |
| Event `DamageCleared` *(new, logged, not undoable)* | `{cardId, encounterId, rollIds}` | Changes: the card upsert (one frame, no toast), to the DM and the card's audience | FR-CBT-178 |
| `cbt.rollDamage`, `cbt.useRoll` | unchanged | Attach to a cleared card before a newer to-hit-only card; attaching removes `damageCleared` | FR-CBT-178 |

- **Test ID:** `cbt-popup-damage-clear`.
