# Protocol: feedback and playtest passes

Part of the [protocol](README.md): the section index and how to add one are there.

## 28. Feedback pass (to build)

Consolidated 2026-10-13 from the feedback revisions of [entities](../specs/entities.md), [character-sheet](../specs/character-sheet.md), [scenes-map](../specs/scenes-map.md), [combat-tracker](../specs/combat-tracker.md), [play-shell](../specs/play-shell.md) (F1, F3, F4, F6, F7, F7.1, F8, #149; DM gate #154; [ADR-0031](../architecture/adr/0031-token-move-hooks.md), [ADR-0032](../architecture/adr/0032-ability-derivation.md)). Rows marked *(feedback pass, to build)* in §12–§26 and [data model §11–§18](../data-model/009-scenes.md#11-scenes-entity) are not in the code yet. Party-loot rows are added by its own branch.

**Step 1 built** (`fix/feedback-core`): the 4 columns (push-safe on old dev DBs); `CombatantRolled`, `CharacterRolled` kinds; stat block `speed` / `abilities` / `saveProficiencies`, `TokenShape`, ability helpers; `characterRolls` check / save; per-kind `resolutionMaxBytes`; empty `tokenOverlays`; zod for the new intents. Today's servers still parse the old shapes, so new zod sits **beside** them until the feature build switches:

| Old (in use) | New (switch to) | Switched by |
|---|---|---|
| ~~`CharRollKind`, `CharRollIntent`~~ (deleted) | `SheetRollKind`, `SheetRollIntent` (+ `AbilityRollKind`) | character-sheet ✓ switched |
| ~~`ApplyCardInput`~~ (deleted); `HpChangeResult` kept for `cbt.applyHp` only | `ApplyCardTargetsInput`, `HpChangesResult` (applyCard, undo) | combat-tracker ✓ switched |
| ~~`DamageCardResolution`~~ (deleted) | `DamageCardTargetsResolution`; readers `DamageCardResolutionRead`; kind line `resolutionMaxBytes: DAMAGE_CARD_RESOLUTION_MAX_BYTES` (8 KB) | combat-tracker ✓ switched |
| `TokenRecord`, `PlayerTokenRecord` (no `shape`, `speed`; the rows already carry both) | add `shape`, `speed` with the speed redaction | scenes-map ✓ (switched; `PlayerTokenRecord.speed` optional) |
| `EntityRecord`, entity REST bodies (no `tokenShape`) | add `tokenShape` (switched, `build/entities-feedback`; no old shape kept) | entities |

**Summary of contract changes**

| Area | Change | Source |
|---|---|---|
| Columns | `token.shape` text not null default `round`; `token.speed` int null; `entity.token_shape` text null; `combatant.moved_ft` int not null default 0. Additive; push at boot, no backfill | [data model §11, §12, §17](../data-model/009-scenes.md#11-scenes-entity) |
| JSON leaf | `statBlock` optional `speed`, `abilities`, `saveProficiencies` (zod only, both kinds) | [FR-ENT-21/23](../specs/entities.md#6-functional-requirements) |
| Visibility | `token.speed` owner-only; `combatant` removed → redacted `removed: true`; both combatant redactions + `removed`, `movedFt`; redacted character + derived `down` | [§12](012-scenes.md#12-scenes-record-types), [§20](020-combat.md#20-combat-record-types) |
| Intents | `map.placeToken` / `map.updateToken` `shape?`; `char.roll` `check \| save` + `ability`; `cbt.applyCard` `targets[]` → `{hpChangeIds}`; `cbt.undo` → `{hpChangeIds}`; new `cbt.rollAbility` → `{rollIds, entryId}` | [§13](012-scenes.md#13-scenes-intents-rest-and-internal-apis), [§21](020-combat.md#21-combat-intents-rest-and-internal-apis) |
| REST | `POST` / `PUT /api/entities` `tokenShape?` (PUT omitted → null) | §13 |
| Events | New `CombatantRolled`; `CharacterRolled` `kind` + `check`, `save`, `ability?`; `AttackApplied` / `CombatEntryUndone` once per row; `TurnChanged` (Next) + `movedFt` reset; `TokenMoved` + hook rows | [§16](012-scenes.md#16-scenes-domain-events), [§22](020-combat.md#22-combat-domain-events) |
| Hooks | Token-changed hooks run in `map.moveToken` (player actor possible, never reject) | [§25](023-combat-notifications-windows.md#25-combat-token-changed-hooks), ADR-0031 |
| Notification | `damage-card` resolution `{targets […]}`, > 256 B: per-kind cap needed ([OQ-CBT-39](../specs/combat-tracker.md#15-open-questions), FR-NOTE-03) | [§23](023-combat-notifications-windows.md#23-combat-notification-kinds) |
| Client registries / APIs | New append-only `tokenOverlays` (`src/client/common/features/scenes-map/token-overlays.ts`); selection / targeting API `@dm/features/scenes-map/selection`; `useShellAlert()` (**built**, [§18](018-scenes-client.md#18-scenes-client-registries)); roll-route kind `SheetRollKind` (+ `check`, `save`; built) | [§26](026-combat-registries.md#26-combat-registries-and-seams), [FR-MAP-33/34](../specs/scenes-map.md#6-functional-requirements), [FR-SHELL-22](../specs/play-shell.md#6-functional-requirements) |
| Browser storage | `pp.sound.v1.<campaignId>.<playerId>` `{muted, volume}` (**built**) | [FR-SHELL-24](../specs/play-shell.md#6-functional-requirements) |
| Shared derivation | `abilityMod`, `proficiencyBonus`, `checkBonus`, `saveBonus` in `@shared/entities` | ADR-0032 |

**Build order** (the orchestrator decides; locks per AGENTS §9.9)

| Step | Branch | Needs | Shared files touched |
|---|---|---|---|
| 1 ✓ built | `fix/feedback-core` (shared branch first) | party-loot merged (it holds the schema / events lock, #152), or rebased after it | `src/server/db/` (4 columns); `src/shared/events/` (`CombatantRolled`, `CharacterRolled` kind + `ability`); empty `token-overlays.ts`; notifications per-kind resolution cap (OQ-CBT-39, `src/shared/notifications/`) |
| 2a | `build/entities-feedback` | 1 | none beyond 1 (zod, helpers, `down` in its own visibility line, fixtures) |
| 2b | `build/play-shell-feedback` | 1 | play-shell frame files (shared: `PlayFrame.tsx`, `ShellContext.tsx`, `test-windows.tsx`, sequence lock); FR-SHELL-28: dice-roll-log's `GameLog.tsx` / `window.ts` (assigned paths). **Built:** FR-SHELL-22–28; FR-SHELL-28 as a 3-entry minimum on the log list (default sizes unchanged) |
| 3 | `build/scenes-map-feedback` | 1, 2a | scenes-map's own common files (feature-owned, #154); `map.moveToken` hook factory in its server folder |
| 4 | `build/character-sheet-feedback` | 2a | own common files; carries combat's one-line route fix (FR-CBT-45, `combat-tracker/roll-route.ts`, assigned path) so check / save never route as an attack |
| 5 ✓ built | `build/combat-tracker-feedback` | 2b, 3, 4 | own common files; registry lines (`tokenOverlays`, token-changed hook branch). Sync client event-frame hook for the turn alert (FR-CBT-41): pending shared change in `src/client/common/sync/` |
| 6 | Walkthroughs | 5 | entities, character-sheet, scenes-map (9 steps), play-shell (13 steps), combat-tracker (14 + 4a, 12a), then a `session-sim` regression |

## 30. Playtest pass (to build)

Consolidated 2026-10-14 from the playtest revisions (#171, gate #172) of [play-shell](../specs/play-shell.md), [live-sync](../specs/live-sync.md), [scenes-map](../specs/scenes-map.md), [combat-tracker](../specs/combat-tracker.md), [character-sheet](../specs/character-sheet.md), [dice-roll-log](../specs/dice-roll-log.md); [ADR-0033](../architecture/adr/0033-signal-audience.md). Rows marked *(playtest pass, to build)* above.

**Summary of contract changes**

| Area | Change | Source |
|---|---|---|
| Columns, record types, visibility fns, domain event types | **none** | — |
| Signals | Optional `audience` hook (§7); new `map.drag` (§15) | ADR-0033, FR-SYNC-28, FR-MAP-39–41 |
| Intents | `cbt.rollInitiative`: from round 1 rejects (whole intent) if any listed combatant has initiative (§21) | FR-CBT-46/47 |
| Events | `AttackRolled` changes gain the DM sender's DM-only `roll` entry (§22); payloads unchanged | FR-CBT-52 |
| JSON leaf | `cbt.attack` log entry: payload `manual? {toHit, damage}`; dmPayload `rolls? {toHit, damage}` ([data model §17](../data-model/014-combat.md#17-combat-encounter-combatant-combat-log-entry)). *(sprint 2, built, fix/combat2-split-attack)* payload `toHit` \| null (damage-only line); dmPayload `hitComputed`, `toHitRolled`, `damageRolled` \| null, `rolls.toHit?` / `rolls.damage?` each optional | FR-CBT-53, FR-DICE-28, FR-CBT-73 |
| Client registries | `canvas-layers.ts` + `labels`; `tokenOverlays` result + `cross`, badges in the label row; roll routes may answer `hidden` (§26) | FR-MAP-42/43, FR-CHAR-24 |
| Browser storage | Layout `WindowState.area? {w, h}` (`pp.layout.v1.*`, same key, still parses old entries) | FR-SHELL-15/29 |
| Shared UI | Tooltip delay 400 ms / skip 300 ms, suppression, `ui-tooltip`; presence unknown while not live (§18) | FR-SHELL-30/31/33, FR-SYNC-29 |
| Window geometry | DM `cbt.initiative` ≈ 400×500 (§24) | FR-SHELL-32 |
| Fixtures | `thorn-town` (new, `session-sim`); `thorn-battlemap` → `session-sim` ([FIX §8](../specs/fixtures-adapters.md#8-data-model)) | G1 |

**Build order** (the orchestrator decides; locks per AGENTS §9.9)

| Step | Branch | Needs | Shared files touched |
|---|---|---|---|
| 1 | `fix/tooltip-delay` | — | `src/client/common/components/ui/overlays.tsx` (+ `menus.tsx` / `controls.tsx` only if needed), `src/client/{dm,player}/main.tsx`; feature files' `title` hints (feature-owned) |
| 2 | `fix/signal-audience` (shared branch first; done) | — | `src/server/ws/signals.ts`, `src/server/ws/hub.ts` |
| 3 | `build/scenes-map-playtest` (done) | 2 | scenes-map's own files and registries (`canvas-layers.ts`, `token-overlays.ts` contract); `fixtures/units/scenes-map/thorn-town.ts`, `fixtures/bundles/session-sim.ts`; re-run `session-sim` e2e + CON-44 tests |
| 4 | `build/combat-playtest` (+ character-sheet FR-CHAR-24/25, dice FR-DICE-28/29) | 1, 3 | none shared: combat, character-sheet (`routing.ts`, `roll-routes.ts` contract), dice `roll-kind.ts`, `@shared/combat-tracker/log-kinds.ts` |
| 5 | `fix/playtest-glitches` (G2, G3, G10, G11) (done) | 1 | play-shell frame (`geometry.ts`, `ShellWindow.tsx`, `manager.ts`, `@shared/play-shell/layout.ts`); `src/client/common/sync/store.ts` + new `presence.ts`; `DmPlayPage.tsx` (PresenceBadge); campaign-management `CampaignBar.tsx`, `PlayersPanel.tsx`; DM `initiative-window.tsx` default height; token SVGs + `images` unit (`token-thorn`) |
| 6 | Walkthroughs | 1–5 | play-shell (16 + 15b), scenes-map (11), combat-tracker (14 + 4a, 4b, 9a, 12a, 12b), character-sheet (11), dice-roll-log (11), then a `session-sim` regression; orchestrator updates [playtest-mvp](../agents/playtest-mvp.md) |

## 127. Sprint 7: small copy (FU4)

From [play-shell §14](../specs/play-shell.md#14-dependencies) slice FU4 (BL-48 + sim-10 extras, DM #311, rulings-b #17–#19). **Built by `fix/fu-small-copy`**. Data-model side: [data-model §98](../data-model/021-combat-extras-and-damage.md#98-sprint-7-small-copy-fu4). No new intent, event, record type or close code.

| Item | Change | Visibility / rule | Source |
|---|---|---|---|
| `party.addItem` notification text | `loot-received` reads "Party inventory: ‹name› ×‹qty›" (`itemAddedText`); coin / loot entries keep "Party loot: …" (FR-LOOT-13); stored rows keep their text | as before (`all`) | FR-PARTY-49 |
| `party.addItem` ack in the DM's Add to party | Popover shows `cmp-add-to-party-done` (`role="status"`) "Added: ‹row name› ×‹qty›" for 1.5 s, then closes; the row name (after a merge) from the store, else a one-id `sync.load` of `party-item`, else the name sent. Reject / lost intent unchanged | DM only | FR-CMP-57 |
| Compendium entryless monster rows (`search-index.ts`) | `line` = `monsterLine` (`@shared/compendium/schemas.ts`, shared with `entryLine`): "CR 1/4 · Small humanoid" when the creature core has a `type` (FR-ENT-26), "CR 1/4 · Small" without (no trailing space) | as before | FR-CMP-58 |
| `roll` entry `offered[].type` (written by `rollLine`, `cbt.attack` / `cbt.rollDamage`) | an untyped trigger part takes the attack's `damageType` (FR-MOD-62's rule; a free-text type that isn't a part type stays null): "(+ 8 piercing Sneak Attack (3d6: 5 + 2 + 1) on a hit)". The card part and `hp_change.triggerParts` unchanged | as before | FR-MOD-69 |
| Roll-bar Options entry `pp.dice.options.v1.<campaignId>.<dm \| playerId>` | value `"1"` / `"0"` (open, as before) or, with a player's manual actor pick, `{"open": bool, "actor": "" \| entityId}` (zod `RollBarEntry`; broken → closed, no pick). A player's actor: the pick (still theirs) → the sheet's PC (`sheetSelection`, own only) → the only PC → "Me". The DM's pick stays per page | per browser, never sent | FR-DICE-77 |
| DM pending summary toast | `note-toast-pending-summary` + `data-waiting` = M, the started encounter's pending rows owned by a player (linked by the kind's view, FR-NOTE-29); text "N pending action(s) · M waiting for players" ("1 waiting for a player"), the waiting part alone at N = 0; shown on connect when N + M > 0, recounted with the store | DM only (players: M = 0) | FR-NOTE-45 |
| `party.board` tabs | each `TabsContent` `forceMount`, mounted on its first visit and kept while the window is open; the others `hidden` | client only | FR-PARTY-50, FR-LOOT-29 |
| Companion card (`charx.companion`) | header one wrapping line (name · owner · mode, badges); `charx-companion-stats` one line "HP 45 / 59 · AC 15 · 40 ft · Large monstrosity" (Temp after HP) with the HP control / Edit at its end; attacks before conditions; edit mode keeps the AC / HP max / Speed inputs. Window size unchanged (320 × 360) | as before | FR-CHARX-82 |
| Creatures rows / Make pet | `ent-list-row-name` wraps onto ≤ 2 lines (`line-clamp-2`, Tooltip keeps the whole name); `ent-pet-make` on a pet row: Tooltip "Copy as a new pet…", aria-label "Copy ‹name› as a new pet" | DM only | FR-ENT-42, -43 |
| Effect toggles row, Features tab row | no `mod-toggle-overspent` / `charx-feature-overspent` Badge beside "−1 / 3" / "−1 / 3 left" (the Tooltip moves onto the count, `OverspentTip`; `OverspentBadge` removed) | as before | FR-MOD-68, FR-CHARX-58 |

- **Root cause, stray space (FR-DICE-78 / FR-DICEX-63):** the line builders' text is clean ("(3d6: 5 + 2 + 1)", pinned for every registered kind and the adv / dis / dropped / offered / manual / modifier-only cases). The " )" came from reading the rendered line: Chromium's `innerText` (copy / paste, DOM tools) breaks around each die chip's SVG `<text>` (even an inline SVG), and the accessibility tree lists each chip as its own `img`. `textContent` is clean (e2e). The popup row texts moved to `popupItemLabel` / `popupOfferText` (`popup-logic.ts`).
- **Fixtures:** unit `cmp-goblin-untyped` (a type-less fixture Goblin "Goblin (untyped)", global, read-only) in bundle `fu-small-copy` (= `session-sim-10` + it) and appended to `session-sim-11`. E2E `e2e/small-copy-s7.e2e.ts` on `fu-small-copy`; `e2e/cmp-add-to-party.e2e.ts` and `e2e/uses-negative.e2e.ts` texts updated.
