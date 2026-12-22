# Conventions: fixtures and the ID / clock / dice seam

Part of [AGENTS.md](../../../AGENTS.md); section numbers are the ones cited as "AGENTS §9.3".

### 9.3 Fixtures

Implements [ADR-0017](../../architecture/adr/0017-agent-verification-fixture-library.md). Fixtures are TypeScript modules ([OQ-FIX-02](../../specs/fixtures-adapters.md#15-open-questions), decided); names, bundles and loader behaviour are owned by [fixtures-adapters](../../specs/fixtures-adapters.md).

```
fixtures/
  units/<feature>/<key>.ts    setup (ordered command steps) or reference (import batch)
  bundles/<bundle>.ts         named compositions: base, session-sim, …; all build on base
  bundles/index.ts            bundle registry (append-only, §9.9)
  srd/<kind>/<slug>.ts        SRD reference data; global, source `fixture`, with licence attribution (ADR-0018); imported by reference units (e.g. `units/entities/enemy-1.ts` → `srd/monster/goblin.ts`)
  assets/{maps,tokens}/*.svg  committed SVG sources, rasterised with sharp at load
```

| Command | Spec term | Does |
|---|---|---|
| `bun run fixtures:reset [--profile p]` | `reset` | Empty the profile's DB + asset dir, recreate schema |
| `bun run fixtures:load <bundle> [--profile p]` | `load` | Load a bundle via server commands, in-process ([OQ-FIX-09](../../specs/fixtures-adapters.md#15-open-questions)) |
| `bun run fixtures:reset-load <bundle> [--profile p]` | `reset-and-load` | Both; the normal entry point |

- **Guards** (both commands refuse, exit non-zero, change nothing): `PP_DATA_DISPOSABLE` ≠ `1`; resolved data dir not under `<worktree>/data/` or the OS temp dir; a live server lock ([OQ-FIX-10](../../specs/fixtures-adapters.md#15-open-questions), decided: no load while the server runs; stop, load, restart).
- **SQLite reset on Windows**: delete the DB file **and** its `-wal` / `-shm` files, then the asset dir. If a file is locked (EBUSY/EPERM), stop before touching anything else and name the file and the likely holder ("stop the server or close the DB viewer").
- Canonical names (owned by fixtures-adapters): bundle `base` = one campaign + `player-1` ("Player 1"); optional `player-2`; characters `char-<name>` (e.g. `char-mira`); `campaign-second` for switch tests. Kebab-case, stable; tests may hard-code them.
- `load` prints the DM URL, DM secret (from env) and player link URL(s) for the profile's port.
- New record type → new unit(s) + a bundle that exercises it, in the same branch.

**ID / token / clock seam** (implements [OQ-FIX-12](../../specs/fixtures-adapters.md#15-open-questions) and the [ADR-0022](../../architecture/adr/0022-deterministic-seams.md), option A)

| On the command context | Real (default) | Seeded |
|---|---|---|
| `ctx.ids` — record IDs | random | deterministic, seeded per **fixture key** (adding a fixture never shifts another's IDs) |
| `ctx.tokens` — secret tokens (player links) and asset IDs ([ADR-0023](../../architecture/adr/0023-asset-access-by-capability-id.md)) | CSPRNG, ≥ 128 bits | deterministic, same seeding |
| `ctx.clock` — `now()` | system clock | fixed clock per fixtures-adapters |
| `ctx.dice` — dice engine (#137) | CSPRNG | deterministic, seeded per fixture key / test |

- Commands get IDs, tokens and time **only** from `ctx`. Never `crypto.randomUUID`, `getRandomValues`, `Date.now` or `new Date()` in command code (Biome restricted globals + review). Never `Math.random` in server code. Dice: `ctx.dice` (CSPRNG real, seeded per fixture key on disposable data only), per [dice-roll-log](../../specs/dice-roll-log.md) FR-DICE-03.
- Seeded mode exists only inside fixture load and `bun test`, and only when `PP_DATA_DISPOSABLE=1`; the seeded factory throws otherwise. The running server always uses real generators, so real player link tokens are always CSPRNG.
