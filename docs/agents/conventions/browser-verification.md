# Conventions: test IDs and browser verification

Part of [AGENTS.md](../../../AGENTS.md); section numbers are the ones cited as "AGENTS §9.5 and §9.6".

### 9.5 Test IDs

- Attribute: `data-testid="<prefix>-<area>-<element>"`, kebab-case, `<prefix>` = spec prefix lowercased (e.g. `cbt-damage-card-apply`, `sync-connection-status`). Shared shell parts use `ui-`.
- Required on every interactive element and every element a walkthrough or E2E asserts on.
- Repeated records: same `data-testid` plus `data-record-id="<id>"`. Never encode index or label text in the ID.
- Same ID in DM and player client = same meaning.
- Canvas (react-konva): node `name` = test ID, node `id` = record ID. Query helper lives in `e2e/support/`.
- Playwright: `page.getByTestId(…)`. Text/role selectors only for asserting copy.

### 9.6 Browser verification (test agents)

- Test agents only; builders don't run long browser sessions ([orchestrator §4](../orchestrator-prompt.md#4-context-management)).
- Tool: **Playwright MCP**, one isolated browser context per role: `dm`, `player-1`, `player-2`… Never share storage or cookies between contexts.
  - Configured per repo as three servers, one per role: `pw-dm`, `pw-player-1`, `pw-player-2` (headless, in-memory profiles). Each supported agent CLI reads its own repo config: `.mcp.json` (Claude Code, enabled in `.claude/settings.json`), `opencode.json` (opencode). Keep them identical; adding a CLI = adding its config file. Use only the server for the role you're driving. A new agent session loads them; a running session needs a restart.
- **Never start a long-running server from the agent's own shell tool** (on Windows the tool waits on the child's inherited output handles and hangs, even with `Start-Process`). The orchestrator gives each test agent a dedicated Herdr pane: start with `herdr pane run <pane> "<env>; bun run start"`, stop with `herdr pane send-keys <pane> ctrl+c`, read logs with `herdr pane read <pane>`. Parallel test agents in one worktree each get their own `PP_PORT` and `PP_DATA_DIR=data/verify-<name>`.
- Run on the `verify` profile, built client (no HMR mid-walkthrough): `bun run build`, `fixtures:reset-load <bundle> --profile verify`, `start --profile verify`. Code changed since? Stop, rebuild, restart.
- Evidence under `<worktree>/.verify/<run-id>/` (gitignored), `run-id = <yyyymmdd-hhmmss>-<feature>-<walkthrough>`:

| File | Content |
|---|---|
| `report.md` | PASS/FAIL per step, repro for failures |
| `NN-<step>-<context>.png` | Screenshot per step and context |
| `console-<context>.log` | Browser console errors/warnings |
| `server.log` | Server log excerpt for the run |

- Teardown: stop the server, `fixtures:reset --profile verify`.
