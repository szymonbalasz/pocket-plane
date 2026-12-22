# Conventions: shared files and registries

Part of [AGENTS.md](../../../AGENTS.md); section numbers are the ones cited as "AGENTS §9.9".

### 9.9 Shared files

| Shared file | Path |
|---|---|
| DB schema | `src/server/db/` |
| Domain event types | `src/shared/events/` |
| Protocol schemas (envelope, intents, record changes, snapshot, errors, close codes) | `src/shared/protocol/` |
| Server core | `src/server/{config.ts,commands,events,ws}/`, `src/server/index.ts` |
| Existing shared UI | edits to existing files in `src/client/common/` (new files are fine). Exception: a feature's own `src/client/common/features/<feature>/` files belong to that feature's builder (#154); play-shell's frame files stay shared |
| Tooling | `package.json`, `bun.lock`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `biome.json`, `.env.example`, `.gitignore`, `scripts/` |
| Docs | `docs/data-model/`, `docs/protocol/`, specs, ADRs, glossary, decisions log, `AGENTS.md`, `docs/agents/conventions/` |

- `updates/` is nobody's shared file: every branch adds its own file there ([§9.8](../../../AGENTS.md#98-done-for-a-build-task)).
- **Skeleton exception**: the Phase 2 skeleton branch ([orchestrator §6](../orchestrator-prompt.md#6-phases-and-gates)) owns and creates every shared file. No other `build/*` branch starts until it merges.
- **`fix/*`** branches edit only the paths the orchestrator assigns.
- **Append-only registries**: a builder may add its own lines; nothing else. The list ([#339](../../decisions-log.md); each created empty by its owner's build, paths per [protocol §26](../../protocol/026-combat-registries.md#26-combat-registries-and-seams)):
  - route mounts in `src/server/app.ts`
  - listener registry
  - record-type/visibility registry
  - `fixtures/bundles/index.ts`
  - client window registries `src/client/dm/windows.ts` and `src/client/player/windows.ts` ([OQ-SHELL-07](../../specs/play-shell.md#15-open-questions), [ADR-0025](../../architecture/adr/0025-play-shell-windows.md); the play-shell frame creates them empty before other builders register)
  - entities' server definition-changed hook registry and DM `creatureActions` registry ([OQ-ENT-14](../../specs/entities.md#15-open-questions))
  - server feature list `src/server/features/index.ts`
  - log-entry kinds `src/shared/dice-roll-log/kinds.ts`
  - server notification kinds `src/server/features/notifications/kinds.ts`
  - client notification views `src/client/dm/notification-views.ts` and `src/client/player/notification-views.ts` ([OQ-NOTE-10](../../specs/notifications.md#15-open-questions))
  - character-sheet roll routes `src/client/common/features/character-sheet/roll-routes.ts` ([OQ-CHAR-13](../../specs/character-sheet.md#15-open-questions))
  - scenes-map's server token-changed hook registry ([ADR-0028](../../architecture/adr/0028-token-changed-hooks.md), FR-MAP-30) and client token menu / double-click registry (FR-MAP-29, CON-33)
  - client token overlays `src/client/common/features/scenes-map/token-overlays.ts` (FR-MAP-34, #154)
  - combat rule hooks `src/server/features/combat-tracker/rule-hooks.ts` ([ADR-0035](../../architecture/adr/0035-combat-rule-hooks.md))
  - roll hooks `src/server/features/dice-roll-log/roll-hooks.ts` ([ADR-0038](../../architecture/adr/0038-effect-modifiers.md))
  - scenes-map's scene visibility hooks `src/server/features/scenes-map/visibility-hooks.ts` and scene lifecycle hooks `scene-hooks.ts` ([ADR-0039](../../architecture/adr/0039-fog-visibility.md); created by `fix/fog-core`; member `mapChanged` added by `fix/vision-s4-core`, [ADR-0047](../../architecture/adr/0047-party-vision.md); member `deactivated` and the overview feature's `activated` line added by `fix/ovw-core`, [ADR-0075](../../architecture/adr/0075-overview-scenes.md))
  - move guards `src/server/features/scenes-map/move-guards.ts` ([ADR-0040](../../architecture/adr/0040-token-move-guards.md); hint phase `moveHints`, [ADR-0047](../../architecture/adr/0047-party-vision.md)) and canvas tools `src/client/common/features/scenes-map/canvas-tools.ts` (both created by `fix/scn-core`)
  - character sheet sections `src/client/common/features/character-sheet/sheet-sections.ts` ([character-sheet-full](../../specs/character-sheet-full.md))
  - campaign-management player hooks `src/server/features/campaign-management/player-hooks.ts` ([ADR-0042](../../architecture/adr/0042-dynamic-vision.md), created by `fix/vision-core`)
  - combat apply hooks `src/server/features/combat-tracker/apply-hooks.ts` and DM popup parts `src/client/dm/features/combat-tracker/popup-parts.ts` ([ADR-0043](../../architecture/adr/0043-rule-triggers.md), created by `fix/rt-core`)
  - tray extras `src/client/common/features/dice-extras/tray-extras.ts` ([dice-extras](../../specs/dice-extras.md), created by `build/dicex-tray`)
  - effect hooks `effectHooks` `src/server/features/combat-extras/effect-hooks.ts` ([ADR-0049](../../architecture/adr/0049-trigger-state.md), created by `fix/rules4-core`)
  - Preferences sections `src/client/dm/pref-sections.ts` and `src/client/player/pref-sections.ts` ([play-shell](../../specs/play-shell.md) FR-SHELL-72, created by `build/prefs-window`)
  - Settings tabs `src/client/dm/settings-tabs.ts` and campaign sections `src/client/dm/campaign-sections.ts` ([settings](../../specs/settings.md) FR-SET-02, -06, created by `build/settings`)
  - campaign feature switches `src/shared/campaign-management/features.ts` ([ADR-0058](../../architecture/adr/0058-feature-switches.md), created by `fix/gems-core`)
  - game-log entry actions `src/client/common/features/dice-roll-log/entry-actions.ts` (created by `build/gems-reroll`) and damage-card actions `src/client/common/features/combat-tracker/card-actions.ts` (created by `build/gems-combat`) ([gems](../../specs/gems.md))
  - shell overlays `src/client/common/features/play-shell/overlays.ts`, top-bar items `top-bar-items.ts` and chrome keep-outs `chrome-keep-outs.ts`, plus window registration rows in the play-shell size table (`size-table.ts`), the golden window lists and the replay-harness sets ([ADR-0060](../../architecture/adr/0060-one-window-placer.md), FR-SHELL-112 / -143; created by `fix/placer-core`)
  - Party Manager tabs `src/client/common/features/party-board/party-tabs.ts` (created by `build/party-manager`) and the command registry `src/client/common/features/play-shell/commands.ts` ([ADR-0067](../../architecture/adr/0067-command-registry.md), created by `build/sp-palette`)
  - Spell FX presets `src/shared/spell-fx/presets.ts`, hit looks `src/client/common/features/spell-fx/hit-looks.ts` and character-sheet spell-row actions `src/client/common/features/character-sheet/spell-row-actions.ts` ([ADR-0071](../../architecture/adr/0071-spell-fx.md), created by `fix/vfx-core`)
  - Dice tray routes `src/client/common/features/dice-extras/tray-routes.ts` ([ADR-0073](../../architecture/adr/0073-tray-attacks.md), created by `fix/tray-compose`)
  - overview tools `src/client/common/features/overview-scenes/overview-tools.ts` ([ADR-0075](../../architecture/adr/0075-overview-scenes.md), created by `build/ovw-canvas`)
- To change a shared file, the builder **stops** and reports `shared change needed: <path> — <what> — <why>`. The orchestrator picks one:
  1. **Sequence**: the builder makes the change in its branch while no other active branch touches that file. The orchestrator records the lock in `docs/agents/status.md`.
  2. **Shared branch first**: a separate `fix/<slug>` makes the change, merges to `main`, and active builders rebase.
- A schema, event or protocol change updates its section in the same merge: the feature's file in [`docs/data-model/`](../../data-model/README.md#add-a-section) and [`docs/protocol/`](../../protocol/README.md#add-a-section) (`<number>-<feature>.md`; a new section also gets its row in that folder's `README.md`), written by whoever the orchestrator assigns.
- Change contradicts a `complete` spec or an ADR → stop; the orchestrator takes it to the DM.
