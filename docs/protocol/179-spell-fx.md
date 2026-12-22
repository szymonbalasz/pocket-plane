# Protocol: Spell FX

Part of the [protocol](README.md): the section index and how to add one are there.

## 179. Spell FX core: `effect.fx`, `vfx.cast`, `vfx.setEffectFx`, the `vfx.hit` cue (VFX core)

From [spell-fx](../specs/spell-fx.md) (VFX, in-review, DM direction #372) and [ADR-0071](../architecture/adr/0071-spell-fx.md) (accepted, #373). **Built by `fix/vfx-core`** (DM #374): shared catalogue, schema, commands, the hit cue path and empty registries; no rendering. Data side: [data model §142](../data-model/142-spell-fx.md#142-spell-fx-core-effectfx-spellsfx-vfx-core).

**WS intents**

| Intent | Who | Input → result | Validation / errors | Events |
|---|---|---|---|---|
| `vfx.cast` | DM; the owner player | `{creatureId, spellId}` → `{effectId}` | Creature: player → own character only (`not_found`; another's → `forbidden` "Not your character"; a locked sheet is fine, like counters); DM → any character, or a campaign monster with exactly one active combatant in the started encounter (else `conflict` "‹name› is not in the fight" / "Several ‹name› in the fight…"). Row missing → `not_found` "Row was deleted"; no `fx` → `conflict` "No map effect on ‹spell›"; an active effect on the creature with `fx.spellId` = the row → `conflict` "‹spell› is already active"; the row's `fx` re-parsed against the catalogue (`invalid`). Then the `cbtx.setConcentration` path (row `concentration`) or `cbtx.addEffect` custom with no duration (else), label = the spell name cut to 40. Never rolls, spends a slot or changes HP | The effect's own: `ConcentrationSet` (+ the replaced concentration and its links ended) or `EffectsAdded`; the new row carries `fx = {…row.fx, spellId}` |
| `vfx.setEffectFx` | DM; a player on their own character's non-secret effects | `{effectId, fx: Fx \| null}` → — | Other campaign / ended / (player) not received → `not_found`; another's or a monster's → `forbidden`; `Fx`: catalogue preset, params by its schema (defaults filled), ≤ 200 B (`invalid`). Same value → ack, no event | `EffectFxSet` |

**Domain event**

| Event | Owner | Payload | Changes | Logged | Undoable |
|---|---|---|---|---|---|
| `EffectFxSet` | VFX | `{effectId}` | `effect` upsert (+ effect-hook rows) | yes | no |

*(#457, build/vfx-tentacles, FR-VFX-41)* `vfx.cast` gains `place?: {sceneId, x, y, angle, hidden?}` (`CastPlace`): required for a template preset (else `conflict` "Place ‹spell› on the map"), refused for any other (`invalid`); player: active scene only, no `hidden` (`invalid`). Events: `TemplatePlaced` (the kept cube, FR-SCN-25 limits and fog copies; placer = the player, or for the DM the character's owner, a monster's none) then the effect's own; the effect's `fx.templateId` = the template. FR-VFX-43: an effect ending by any path removes its template in the causing event's changes (effect-changed hook `spell-fx.cast-template`; no event of its own); `vfx.setEffectFx` clearing / replacing such a map effect does too, and refuses a template preset (`conflict`; the same preset again → no-op).

**Record change:** `effect` (DM) gains `fx: {preset, params, spellId?} | null` *(#456: `templateId?`)*; the player redaction (`redactEffect`, FR-CBTX-31) gains `fx` on every effect players receive (not secret, not hidden, not ended). The stored / wire shape accepts any kebab-case preset key (a newer server's preset parses on an older client, which draws nothing); writes accept catalogue presets only.

**Server signal `vfx.hit`** (server-originated, transient: no event of its own, DB row, log, snapshot or `seq`): `signal {name: "vfx.hit", data: HitCue, from}`, `from` = the applying actor.

| Field | Type | Notes |
|---|---|---|
| `id` | string | The applied `hp_change` row id (one cue per target row; seeds the look) |
| `targetTokenId` | string | The target combatant's token; a combatant without a token → no cue |
| `attackerTokenId?` | string | The attacker / From combatant's token, only for a receiver who has that token |
| `kind` | `damage` \| `heal` | |
| `parts` | `[{type: damage type \| null, value}]`, ≤ 4 | After the multiplier: the base part (`raw` minus the extra and trigger parts), the extra weapon parts, the trigger parts; the largest four, in that order |
| `multiplier` | `normal` \| `half` \| `none` \| `double` | Direct HP changes: `normal` |
| `crit` | boolean | From the outcome line |

- **Size:** ≤ 480 B per target frame, worst case (orchestrator ruling 2026-10-28): typical ~307 B (measured at the VFX core walkthrough), worst 466 B (4 typed parts sent by a player).
- **Source:** listener `spell-fx.hit-cues` on `AttackApplied` / `HpApplied` (after commit; writes nothing, ADR-0035). No cue for a miss (`hit: false`), for `raw` 0 and `applied` 0 unless `multiplier: none` (the glance), for `CombatEntryUndone`, or for sheet HP outside combat.
- **Routing (per connection, hub `sendServerSignal`):** every **live** connection of the campaign, the origin included. DM: always. Player: only if the token record's own rule gives them the target token now (`hidden`, fog per FR-FOG-11, the scene gate) **and** they receive that apply's outcome line (`game-log-entry`; a DM-only line, the BL-135 roll guard's included, → no cue); `attackerTokenId` stripped unless they also receive the attacker's token. A connection mid-snapshot, offline or reconnecting gets nothing; never queued or replayed (FR-VFX-22).
- **Hub API** (`src/server/ws/hub.ts`): `sendServerSignal(campaignId, name, from, payloadFor(viewer) → payload | null)` sends a registered server signal (`registerServer`), zod-parsed per receiver (a bad payload → logged, that receiver skipped). The intent-result path (OQ-FOG-58, players only) is unchanged.
- **Client:** `@ui/features/spell-fx/cues`: `subscribeHitCues(connection, fn)` / `useHitCues(fn)` (zod-parsed; a malformed cue is dropped with a warning). No rendering in this slice.

**Registries** (append-only, AGENTS §9.9, created by this branch): FX presets `src/shared/spell-fx/presets.ts` (`spirit-guardians`, `shadow-of-moil`); client hit looks `src/client/common/features/spell-fx/hit-looks.ts` (type + empty map); character-sheet spell-row actions `src/client/common/features/character-sheet/spell-row-actions.ts` (type + empty list, not yet wired, OQ-VFX-06 A). Canvas layer entries `vfx-under` (38) and `vfx-over` (43) on `objects`, drawing nothing yet (FR-VFX-13).

- **Tests:** `shared/spell-fx/spell-fx.test.ts` (FR-VFX-01–05, -18–21, -24), `server/features/spell-fx/commands.test.ts` (FR-VFX-07, -08, -09, `fx` visibility, crash before / after commit with state digest), `cues-sync.test.ts` (FR-VFX-20–22 over sockets: DM + `player-1` + `player-2`), `con44-fx.test.ts`, `server/ws/server-signals.test.ts` (ADR-0071 `sendServerSignal`), `client/common/features/spell-fx/spell-fx.test.ts`, `fixtures/bundles/spell-fx.fixtures.test.ts`.
- **CON-44:** heavy harness with worst-case `fx` (Spirit Guardians necrotic 60 ft, UUID `spellId`, 124 B) on its 6 concentrations and its 64 concentration spell rows (75 B each): DM 692,082 → 697,986 B (+5,904: effects +720, sheets +5,184), 88,446 B left of 768 KiB; players +1,044 B, max 263,363 B of 512 KiB.

## 181. Spell FX build: auras, hit looks, Cast, Preferences, Layers, cells (VFX build)

From [spell-fx](../specs/spell-fx.md) (VFX, DM #374) on the core of §179. **Built by `build/vfx`.** Client only: no intent, event, signal or record change (Cast sends §179's `vfx.cast`; End `cbtx.endEffect`; Map effect… `vfx.setEffectFx`; the rows' picker `char.putRow`). Data side: [data model §143](../data-model/142-spell-fx.md#143-spell-fx-build-client-preference-ppvfx-visual-kit-auras-vfx-build).

| Part | Contract | FR |
|---|---|---|
| FX engine (`spell-fx/engine.ts`, one per page) | One FX clock; an instance per (effect, anchor token), seeded by the effect id; looks seeded by `<cueId>:<look>`; positions read each frame from the canvas (own drag `previews.local`, others' previews, shown cells), lag per renderer (`lagSeconds`); Still = a pure function of (seed, params, position) at `STILL_T`; budget 400 particles, oldest looks end first | FR-VFX-11, -12, -14, -29 |
| Frame loop (`loop.ts`, OQ-VFX-04 **A**, decided) | One `requestAnimationFrame`; FX frames ≤ 30 fps, only while something animates on screen and the tab is visible; each frame `objects.drawScene()` (no hit redraw) timed; median over 2 s → `vfx-over-pass` attr `frameMs`; > 33 ms → one tier down (`pp.vfx` unchanged) | FR-VFX-13, -27 |
| Renderers (`renderers.ts` + `renderers/<preset>.ts`) | `AuraRenderer {preset, lagSeconds, reactionSeconds, create(seed, params)}`; `spirit-guardians` (wash, double ring + 30 runes, 6 spirits on trails, 48 motes; strike 0.9 s), `shadow-of-moil` (3 pools, 75 flames / s, cover, blinking eyes; lash 0.9 s). A new preset: one file + one line | FR-VFX-01, -02, -15–17 |
| Hit looks (`hit-looks.ts` registry, filled from `looks.ts`) | All 16 keys; each 0.4–1.4 s, inside 1.6 × the footprint at scale 1.56, sprites (`drawImage`), no flash / camera move; aim from the attacker's centre, else a seeded angle | FR-VFX-18–20 |
| Cues (`layers.tsx`) | `useHitCues` on the over pass: played on arrival only; dropped at Off, by the DM's Effects switch, in a hidden tab, or for a target this canvas doesn't draw; a damage cue on a `hitOnAnchor` aura's token naming a drawn attacker → lash | FR-VFX-16, -21, -22 |
| Turn reaction | The shown turn (DM `turnCombatantId`, players `playerTurnCombatantId`) passing to a combatant whose drawn token is inside a `turnInside` aura of the other side → strike; never on the first observation | FR-VFX-15 |
| Canvas layers (`canvas-layers.ts` lines) | `vfx-under` (38) + `contextMenu` (players: Show affected cells, FR-MAP-71 step 4), `vfx-over` (43) + `toggle {key: "vfx", label: "Effects", layer: "objects"}` (DM, hide); both `objects`, ≤ 4 Konva layers | FR-VFX-13, -23, -28 |
| Canvas test IDs | `vfx-aura` (id = effect id; `preset`, `tokenId`, `radiusFt`, `level`, `hidden`, `cover`), `vfx-hit` (id = cue id; `look`, `tokenId`), `vfx-cells` (id = effect id; `tokenId`, `count`), `vfx-over-pass` (`level`, `frameMs`, `lastHit` = `<cueId>:<look>`); all non-listening; nothing at Off | VFX §7.3 |
| Token menu (DM registry line `vfxTokenMenu`, order 95) / player menu island (`CellsMenu.tsx`) | Per aura with a radius on the token: `vfx-token-menu-cells` (`data-record-id` = effect id, `data-state` show / hide), "Show / Hide affected cells" or "… cells: ‹preset›" when several; cells = `emanationCells` from the drawn cell, filled at 0.22 in the viewer's colour (FR-SCN-41 style) | FR-VFX-23, -24 |
| Preferences (`vfx.level`, order 35, both `pref-sections.ts`) | `vfx-pref-level-<full\|reduced\|still\|off>` (segmented), hint line, `vfx-pref-lowered` "Lowered to ‹tier› on this device: slow frames" | FR-VFX-25–27 |
| Sheet (spell-row actions registry line `vfxCastAction`; `ActionsTab.tsx` call site) | `vfx-cast` (`data-record-id` = spell id, `data-state` cast / end) after the roll buttons, view and Main; viewers with `canCount` only; CBTX's chip `vfx-cast-chip` beside End. Editor: `vfx-row-fx` (+ `-variant`, `-radius`); a name change on a row without `fx` pre-picks `suggestPreset` | FR-VFX-05, -06 |
| Effect menus (Initiative effect chips, the concentration chip menu, sheet Active effects) | `vfx-effect-fx` "Map effect…" (DM; the owner by CBTX's `concMenuFor`) → dialog `vfx-effect-fx-dialog`, Save `vfx-effect-fx-save` (keeps `spellId`) | FR-VFX-09, -10 |
| Compendium (`cmp.addToSheet`) | Spell rows get `fx` from `suggestPreset` (defaults) | FR-VFX-04 |

- **Gate (VFX §12):** headless Chromium on the build machine, DM 1280 × 720, both auras at Full, 30 tokens: `frameMs` median 1.4–1.5 ms (11 tokens: 1.1 ms), `stage.getLayers().length` = 4. Bench `spell-fx/fx.bench.ts` (the FX code alone, 30 tokens, one look / s): median 0.02 ms.
- **Tests:** `spell-fx/fx-build.test.ts` (FR-VFX-01, -11–19, -22, -23, -25–29), `sheet-fx.test.tsx` (FR-VFX-04–06, -09, -10, -25), server `spell-fx/cmp-add.test.ts` (FR-VFX-04), `fixtures/bundles/visual-kit.fixtures.test.ts`; registry goldens (prefs, Layers toggles, layer menus); e2e `spell-fx` (S1, S4, S11), `visual` (both auras at Still, both themes), `prefs-window`.
- **CON-44:** 0 B (no record or payload change).
