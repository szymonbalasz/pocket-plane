# AGENTS.md — Conventions

Applies to every agent (and human) working in this repo. §1–3 apply to all work. §4–8 are for spec work (`spec/*` branches). §9 is for build work (`build/*`, `fix/*` branches).

## Working on X? Read Y

Open a page when your task needs it, not before.

| Working on | Read |
|---|---|
| A feature | Its spec ([index](docs/specs/README.md)), then the files with its name in [protocol](docs/protocol/README.md) and [data model](docs/data-model/README.md) |
| "protocol §217", "data model §154" | The number in that folder's index, then that one file |
| A spec | [spec-work](docs/agents/conventions/spec-work.md), [template](docs/specs/_template.md) |
| `.env`, ports, data folders, `bun run play` | [env-ports-play](docs/agents/conventions/env-ports-play.md) |
| Fixtures, bundles, IDs / time / dice in commands | [fixtures](docs/agents/conventions/fixtures.md) |
| A `bun run` command, CI, nightly, screenshot baselines | [commands](docs/agents/conventions/commands.md) |
| Interactive UI, a browser walkthrough | [browser-verification](docs/agents/conventions/browser-verification.md), [visual-direction](docs/design/visual-direction.md) |
| Schema, events, protocol, `scripts/`, a registry line | [shared-files](docs/agents/conventions/shared-files.md) |
| A dependency, lint, types | [tooling](docs/agents/conventions/tooling.md), [ADR-0001](docs/architecture/adr/0001-tech-stack.md) |
| Why something is the way it is | [ADRs](docs/architecture/adr/README.md), [decisions log](docs/decisions-log.md) |
| Running the other agents | [orchestrator prompt](docs/agents/orchestrator-prompt.md) |

## 1. How we talk

- We are two people discussing an idea. Conversational.
- Short replies. If a reply needs more than ~15 lines, lead with the one question or decision that matters and offer to go deeper.
- Ask one or two questions at a time. Batch only for trivial facts.
- Don't restate the brief back. Don't summarise what you're about to do.
- Options: give 2–3, one-line tradeoff each, and state your pick.

## 2. How we write docs

- A spec is readable in five minutes.
- Bullets over prose. Tables where they help. No filler, no preamble.
- Use terms from [docs/glossary.md](docs/glossary.md). Don't invent synonyms.
- Placeholders are explicit: `> TODO (spec phase): ...`
- Never present something undecided as decided. Raise it as an open question.
- Relative links only. Mermaid for diagrams.
- UI/UX sections reference [visual-direction](docs/design/visual-direction.md); don't invent styling.

## 3. Hard rules

**All work**
- One task per worktree. Settled decisions are in [ADRs](docs/architecture/adr/README.md). Don't contradict them; raise an open question or propose a superseding ADR.
- Never commit secrets, `.env`, DB files, `data/` or `.verify/`.
- **The DM's real campaign** (`bun run play`: its data folder, its backups, port 4090) is off limits unless the DM asks for something there. Restore it only with `bun run play:restore`, never by copying a file over the DB: a leftover `-wal` replays over it without an error ([§9.2](docs/agents/conventions/env-ports-play.md)).
- **Update the main checkout after landing.** Once your push to `main` succeeds, fast-forward the DM's main checkout (the first path in `git worktree list`): `git -C <main checkout> pull --ff-only`. Only if it is on `main` with no local changes; otherwise leave it alone and say so. Don't stop or restart a running `bun run play`; tell the DM a restart picks the change up.
- **Clean up after yourself.** Once your branch is on `main`: copy out any `.verify/` evidence you still need, stop servers and close panes you started, remove your worktree (`git worktree remove --force <path>`, `git worktree prune`), delete the local branch (`git branch -d <branch>`) and the remote one (`git push origin --delete <branch>`). Check with `git branch -r --merged origin/main` that nothing of yours is left. Touch only what you created. Never delete a branch that isn't merged.

**Spec work** (`spec/*`)
- No application code, package files, lockfiles, CI or build config.
- Edit **only your own spec file** (plus new files you create — see §5).

**Build work** (`build/*`, `fix/*`)
- Application code, tests and fixtures are allowed, inside your feature's folders ([§9.1](#91-directory-layout-and-path-aliases)). `fix/*`: only the paths the orchestrator assigns. Skeleton: see [§9.9](docs/agents/conventions/shared-files.md#99-shared-files).
- **Shared files** ([§9.9](docs/agents/conventions/shared-files.md#99-shared-files)) change only via the orchestrator. This includes `docs/data-model/` and `docs/protocol/`.
- Don't edit specs or ADRs. A spec gap or conflict → report it to the orchestrator.
- **Never rename or drop a column or table in place.** The server updates the real campaign's DB from `schema.ts` at every start and refuses such a change. Add the new column or table, keep the old one, and copy at boot ([ADR-0076](docs/architecture/adr/0076-explored-memory-shapes.md)). `upgrade:check` ([§9.4](docs/agents/conventions/commands.md#94-commands-and-scripts)) fails a branch that breaks this; a boot copy that empties the old table names it in that script's `MOVED_AT_BOOT` (via the orchestrator).
- No dependency outside [ADR-0001](docs/architecture/adr/0001-tech-stack.md) and [§9.7](docs/agents/conventions/tooling.md#97-tooling-lint-and-typecheck) without the DM's OK.

## 4. Claiming a feature

→ [spec-work](docs/agents/conventions/spec-work.md): front matter, status flow.

## 5. Where to write

→ [spec-work](docs/agents/conventions/spec-work.md): your own spec; what goes elsewhere.

## 6. Cross-linking

→ [spec-work](docs/agents/conventions/spec-work.md): relative links, `FR-<PREFIX>-NN`, `OQ-<PREFIX>-NN`.

## 7. Raising an open question

→ [spec-work](docs/agents/conventions/spec-work.md): the table row.

## 8. Definition of "spec complete"

→ [spec-work](docs/agents/conventions/spec-work.md): the checklist.

## 9. Build-phase conventions

For `build/<feature>` and `fix/<slug>` worktrees. Stack: [ADR-0001](docs/architecture/adr/0001-tech-stack.md) plus the tooling in [§9.7](docs/agents/conventions/tooling.md#97-tooling-lint-and-typecheck) (DM-approved, [decisions #110](docs/decisions-log.md)). Roles and loop: [orchestrator prompt §3–5](docs/agents/orchestrator-prompt.md#3-herdr). `<feature>` = the spec's file slug (e.g. `combat-tracker`).

### 9.1 Directory layout and path aliases

One package, no workspaces ([ADR-0002](docs/architecture/adr/0002-single-package.md)).

| Path | Alias | Contains | May import |
|---|---|---|---|
| `src/server/` | `@server/*` | Bun + Hono entry (`index.ts`), app + RPC type (`app.ts`), `config.ts`, `db/`, `commands/` (command context), `events/` (bus, event log), `ws/` (hub, snapshot, visibility filter), `features/<feature>/` | `@shared` |
| `src/shared/` | `@shared/*` | zod schemas + inferred types for server and both clients: `protocol/`, `events/`, `<feature>/` | zod only |
| `src/client/common/` | `@ui/*` | shadcn/ui components, WS client, store helpers, `features/<feature>/` parts used by **both** clients | `@shared` |
| `src/client/dm/` | `@dm/*` | DM client: `index.html`, `main.tsx`, `features/<feature>/` | `@shared`, `@ui` |
| `src/client/player/` | `@player/*` | Player client: `index.html`, `main.tsx`, `features/<feature>/` | `@shared`, `@ui` |
| `fixtures/` | `@fixtures/*` | Fixture library, TypeScript modules ([§9.3](docs/agents/conventions/fixtures.md#93-fixtures)) | `@server`, `@shared` |
| `e2e/` | — | Playwright specs; `e2e/support/` helpers | anything |
| `src/mcp/` | `@mcp/*` | MCP server ([ADR-0072](docs/architecture/adr/0072-agent-mcp-server.md)): stdio entry `index.ts`, `server.ts` (tool list), `tools/` (`registry.ts` + one module per tool group), `client.ts` (REST + WS caller), `lock.ts`, `errors.ts`, `plan.ts` | `@shared`; `@server/config` and `@server/runtime/lock` only; `import type { AppType } from "@server/app"` |
| `scripts/` | — | Bun scripts behind `bun run` ([§9.4](docs/agents/conventions/commands.md#94-commands-and-scripts)) | anything |
| `updates/` | — | Product updates, one JSON file each, read by the server at start; never imported by a client | nothing |

- **Import boundaries**, enforced by a `bun test` boundary test and Biome restricted imports:
  - `@ui` must not import `@dm` or `@player`. `@dm` and `@player` must not import each other.
  - Clients (`@ui`, `@dm`, `@player`) may only `import type { AppType } from "@server/app"` (Hono RPC, erased at build). Nothing else from `@server`. The player bundle therefore never contains DM or server code.
- Two Vite entry points: `src/client/dm/index.html`, `src/client/player/index.html`. Build output `dist/client/`, served by Hono. URL routes per [campaign-management](docs/specs/campaign-management.md): DM `/`, player `/p/<token>`, REST `/api/*` *(proposed; [OQ-CAMP-15](docs/specs/campaign-management.md#15-open-questions) open)*.
- Only `scripts/mcp-call.ts`, `scripts/gsb-import.ts` (target flags, `@mcp/args`) and `src/mcp`'s own tests import `@mcp`; those tests may also use the server test harness and `@fixtures` (ADR-0072 note).
- Feature code lives in its own `features/<feature>/` folders. Tests sit next to code as `*.test.ts`.
- Only `src/server/config.ts` reads `process.env`; it parses it with zod and exports a `parseConfig(env)` that tests call directly.

### 9.2 Env, ports and data

→ [env-ports-play](docs/agents/conventions/env-ports-play.md). `bun run env:init` gives a worktree its `.env`, ports and data folders; `bun run play` is the DM's real campaign.

### 9.3 Fixtures

→ [fixtures](docs/agents/conventions/fixtures.md). Commands get IDs, tokens, time and dice **only** from `ctx`.

### 9.4 Commands and scripts

→ [commands](docs/agents/conventions/commands.md). Scripts stay portable (Windows + POSIX). The loop you need every day:

#### 9.4.1 The test loop: targeted locally, everything in CI

Decided by the DM ([decisions #368](docs/decisions-log.md)). The repo is public on GitHub; Actions minutes are free.

- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs everything on **every push to any branch**; a newer push cancels the older run. Docs-only pushes skip it (specs and the kit page don't). What it runs, the nightly jobs and **refreshing screenshot baselines after a deliberate look change**: [commands](docs/agents/conventions/commands.md#ci-in-detail).
- **Locally, run only targeted tests**: `bun run check` (or `test:changed` while iterating), single test files, and `bun run e2e <spec> --no-build` for the spec you are working on. Don't run `check:all`, `check:full` or the full e2e locally; CI does. Exception: reproducing a CI failure, then only the failing files.
- **Push often, don't wait.** After a push, start `bun run ci:watch` as a background job and keep working. It exits when CI finishes; only a non-zero exit needs attention. Never sleep or poll for CI in the foreground.
- **Merging doesn't wait for CI** (DM #368): a slice merges once its targeted `check` is green and its walkthrough passed. A red branch CI already reported is fixed before the merge. The orchestrator watches CI on `main` after each merge (`ci:watch` in the background); **red `main` is fixed first**, ahead of new work, on a `fix/ci-<slug>` branch (or reverted if the fix isn't quick).
- **One heavy local run at a time** still holds for what stays local: walkthrough servers and browsers, session-sims (#354).

### 9.5 Test IDs

→ [browser-verification](docs/agents/conventions/browser-verification.md). `data-testid="<prefix>-<area>-<element>"` on every interactive or asserted element.

### 9.6 Browser verification (test agents)

→ [browser-verification](docs/agents/conventions/browser-verification.md). Test agents only. **Never start a long-running server from the agent's own shell tool.**

### 9.7 Tooling, lint and typecheck

→ [tooling](docs/agents/conventions/tooling.md). TypeScript `strict`, Biome, zod at every boundary; no `any`, `@ts-ignore` or suppression without a one-line reason.

### 9.8 Done for a build task

- [ ] Every FR-<PREFIX>-NN implemented, each with a named test.
- [ ] Every capability is a server command: validated intent → mutate + event-log append in one transaction (unless non-logged per spec) → domain event → listeners, incl. broadcaster → visibility filter → WS ([ADR-0016](docs/architecture/adr/0016-domain-events-pending-actions.md)). No feature logic in clients. IDs, tokens, time from `ctx` (§9.3).
- [ ] Visibility rule per record type tested for DM and player. Disconnect, reconnect and crash behaviour from the spec tested.
- [ ] Fixtures + bundle added; `fixtures:reset-load <bundle>` works from empty.
- [ ] Test IDs on all interactive UI.
- [ ] `bun run check` (targeted) green locally, the feature's own e2e spec green (`bun run e2e <spec>`); pushed, and no red CI on the branch (§9.4.1).
- [ ] Spec §13 walkthrough PASSed by a test agent; evidence path in the report.
- [ ] People at the table will notice the change? One file `updates/<yyyy-mm-dd>-<slug>.json` in the same branch: `{"title", "text", "kind": "new" | "changed", "audience": "all" | "dm"}`. Title ≤ 60 characters, text ≤ 160, one or two plain sentences for a player, no numbers of requirements or decisions, no code words. `dm` = only the DM will notice. One file per change people see, not per slice; a fix nobody noticed needs none. Never rename a file that is on `main` ([product-updates](docs/specs/product-updates.md)).
- [ ] Shared files changed only per §9.9. Rebased on `main`. One commit per slice. No `.env`, `data/`, `.verify/`.

### 9.9 Shared files

→ [shared-files](docs/agents/conventions/shared-files.md): the list of shared files and append-only registries (your own lines there are fine). Anything else shared: **stop** and report `shared change needed: <path> — <what> — <why>`.
