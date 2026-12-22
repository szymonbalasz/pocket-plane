# Conventions: env, ports, data, the real campaign

Part of [AGENTS.md](../../../AGENTS.md); section numbers are the ones cited as "AGENTS §9.2".

### 9.2 Env, ports and data

Implements [ADR-0008](../../architecture/adr/0008-parallel-dev-isolation.md). Values live in `<worktree>/.env` (gitignored, auto-loaded by Bun). `.env.example` is committed.

| Var | Default | Meaning |
|---|---|---|
| `PP_SLOT` | **required** | Worktree port slot, 0–49. Written by `env:init`. No `.env` / no slot → `dev`, `start`, `fixtures:*` refuse with "run `bun run env:init`" |
| `PP_PROFILE` | `dev` | `dev` / `verify`. Also `--profile <name>` on commands |
| `PP_HOST` | `127.0.0.1` | Bind address (cloudflared connects locally) |
| `PP_PORT`, `PP_VITE_PORT` | from slot + profile | Explicit values override (`0` = OS-assigned) |
| `PP_DATA_DIR` | `data/<profile>` | Runtime data root. Relative paths resolve from the **worktree root**, never the cwd |
| `PP_DB_PATH` | `$PP_DATA_DIR/pocket-plane.db` | SQLite file; holds all campaigns, one active ([decisions #108](../../decisions-log.md)) |
| `PP_ASSET_DIR` | `$PP_DATA_DIR/assets` | Asset store |
| `PP_DATA_DISPOSABLE` | unset | `1` = this data dir may be wiped and seeded ([§9.3](fixtures.md#93-fixtures)). `env:init` writes `1`; a real install never sets it |
| `PP_TEST_MODE` | unset | `1` = test-only records and routes on (sync probe, [OQ-SYNC-12](../../specs/live-sync.md#15-open-questions)). Refused unless `PP_DATA_DISPOSABLE=1`. Off by default; set it for probe walkthroughs |
| `PP_TEST_CRASH` | unset | Test-only crash hook (#163): `<command>:before-commit` / `<command>:after-commit` / `assets.ingest:after-files` (server) or `fixture:<key>` (`fixtures:*`, before that fixture's first commit). The process SIGKILLs itself there (no exit handlers; lock left stale). Refused unless `PP_TEST_MODE=1` and `PP_DATA_DISPOSABLE=1` |
| `PP_DM_SECRET` | **required** | DM secret, min 12 chars, env only, never stored ([OQ-CAMP-03](../../specs/campaign-management.md#15-open-questions)). Server refuses to start without it. `env:init` writes a random dev value |
| `PP_PUBLIC_BASE_URL` | unset | Base for player links ([OQ-CAMP-07](../../specs/campaign-management.md#15-open-questions)). Unset → DM client's origin + warning (pick; OQ-CAMP-07 open) |
| `PP_5ETOOLS_DIR` | unset | The DM's extracted 5etools folder ([FR-CMPX-01](../../specs/post-mvp/compendium-expansion.md#6-functional-requirements), [ADR-0074](../../architecture/adr/0074-user-supplied-sources.md)): read-only, read at import. Relative paths resolve from the worktree root. Unset → the 5etools import reports `not-configured`; the rest of the app is unaffected |
| `GRIFFONS_SADDLEBAG_DATA_PATH` | unset | The Griffon's Saddlebag data folder (the exporter's `GSB_DATA_DIR`, outside its repo), read only by `bun run gsb:import` (§9.4): `manifest.json`, `items.json`, `assets/`. Read-only, never a cwd; paid content, never committed. Relative paths resolve from the worktree root. Unset → `gsb:import` refuses, naming it (and telling you to replace the old `GRIFFONS_SADDLEBAG_EXPORTER_PATH` if that is still set) |
| `PP_LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `PP_PLAY_DATA_DIR` | OS per-user dir | `bun run play` data root (#382). Default Windows `%LOCALAPPDATA%/PocketPlane`, macOS `~/Library/Application Support/PocketPlane`, else `$XDG_DATA_HOME/pocket-plane` or `~/.local/share/pocket-plane`. Refused anywhere inside the checkout or under the OS temp dir. Relative paths resolve from the worktree root (so `../<name>` = a sibling folder) |
| `PP_PLAY_BACKUP_DIR` | `<play dir>/backups` | Start-up backups of `play`: DB copies `pocket-plane-<yyyymmdd-hhmmss>.db` (newest 10, plus the newest of each of the last 14 days and 8 weeks that have one) + `assets/` mirror (add / update only). `play:restore` adds `pocket-plane-before-restore-<stamp>.db` (kept 14 days, the newest 5 longer; the rotation never touches them) |
| `PP_PLAY_PORT` | `4090` | `play` port, outside the slot range 4100–4599 |

- **No `PP_TUNNEL`.** The DM runs cloudflared against `PP_PORT` and sets `PP_PUBLIC_BASE_URL` to the tunnel URL; that is ADR-0008's "tunnel on/off".
- **Ports**: `base = 4100 + 10 × PP_SLOT` (4100–4599).

| Profile | Used by | Runs | Ports | Data |
|---|---|---|---|---|
| `dev` | Builder | `bun run dev`: Hono (watch) + Vite (HMR) | Hono base+0, Vite base+1 | `data/dev/` |
| `verify` | Test agent walkthroughs | `bun run start`: Hono serves the built client, API and WS | Hono base+2 (one port) | `data/verify/` |
| (e2e) | `bun run e2e` | `start` on a temp dir, one per bundle, up to `PP_E2E_WORKERS` at once | port `0` | fresh temp dir per bundle |
| (tests) | `bun test` / `check` | in-process; `check` runs `PP_TEST_SHARDS` `bun test` processes | port `0` | `:memory:` DB + temp asset dir per test file |

- WS endpoint path: `/ws` *(proposed; [OQ-SYNC-15](../../specs/live-sync.md#15-open-questions) open)* ([FR-SYNC-01](../../specs/live-sync.md#6-functional-requirements)).
- **DM URL in dev** is the Vite port; Vite proxies `/api` and the WS path to Hono. Everywhere else (verify, e2e, real play, tunnel) one Hono port serves everything; that is the port a tunnel needs.
- Printed URLs always use `http://127.0.0.1:<port>`, never `localhost` (Windows may resolve it to `::1`).
- **Fail fast on ports**: Vite `strictPort: true`; Hono exits with a clear error if its port is taken. No fallback ports.
- **Slot claim** (`bun run env:init`): keeps an existing `.env`. Otherwise picks the lowest slot not claimed in any other worktree's `.env` (via `git worktree list`) whose ports pass a **test bind** on `PP_HOST` (catches Windows reserved ranges), then writes `.env`. Holds a lock file in the git common dir while picking. The orchestrator runs it when creating a `build/*` or `fix/*` worktree, any location (incl. `~/.herdr/worktrees/<repo>/<branch-slug>`).
- **Server lock**: on start the server writes `$PP_DATA_DIR/server.lock` (PID, port) and removes it on clean exit. A lock whose PID is alive → second server and `fixtures:*` refuse. PID dead → stale lock removed with a warning. E2E reads the actual port from it. The loader holds the same lock (owner `loader`); the server refuses to start while it is live, or while the load manifest is `resetting`/`loading` ([FR-FIX-27/28](../../specs/fixtures-adapters.md#6-functional-requirements)).
- Builder and test agent share a worktree but not a profile, so a walkthrough never resets the builder's DB.

**Running a real campaign** (`bun run play`, #382)

- Live data lives **outside the repo** (`play` refuses a folder anywhere inside the checkout, or under the OS temp dir), in `PP_PLAY_DATA_DIR` (default above), never in a synced folder (OneDrive, Dropbox…): SQLite WAL + sync gives conflict copies and locks. Backups (`PP_PLAY_BACKUP_DIR`) may point into one.
- `play` refuses `PP_TEST_MODE` / `PP_TEST_CRASH`, runs with `PP_DATA_DISPOSABLE` off (fixtures refuse the dir), backs up (refuses to start if that fails, unless `--no-backup`), installs the lockfile's packages (`bun install --frozen-lockfile`; offline or no answer in 2 minutes → a warning, goes on with what is there) and builds the client (`--no-build` skips both), then starts the same server as `start` on `PP_PLAY_PORT`. `bun run play:backup` takes the same backup any time, server running or not. Prints the DM URL, data dir and backup dir, never the secret, which stays in the gitignored `.env`. Its output, crashes and browser errors (protocol §216) also go to `<play dir>/logs/play-<yyyymmdd>.log`, 14 days kept, redacted (`@shared/client-errors/redact`).
- **Restore only with `bun run play:restore`** (#489), never by copying a file over the DB: a leftover `-wal` replays over it without an error.
- MCP for the real campaign, registered once in the DM's checkout; a second server for fixtures:

```sh
claude mcp add --scope local pocket-plane -- bun run mcp:play
claude mcp add --scope local pocket-plane-test -- bun run mcp --profile verify
```
