# Sprint 16: options, updates, sessions, loot, area spells, calendar

DM decision [#489](../decisions-log.md): build the whole [next features](../roadmap.md#next-features-2026-12-22) list and the review's fixes. **The DM left every open point to the orchestrator's picks** ("go with your picks from here"), so there is no DM gate inside this sprint. A fresh review agent checks each spec; the orchestrator then sets it `complete`, marked "orchestrator pick under #489, for the DM's review", and lists every pick and amended decision at the end.

## Rules for this sprint

- **At most 5 agents at a time**, test and review agents included.
- **Merge only when green** (stricter than [#368](../decisions-log.md), at the DM's request): the branch head, with the current `origin/main` merged in, has a finished green CI run (not superseded, not missing) and its walkthrough passed. One branch lands at a time; the next waits for `main`'s run. A red `main` is fixed first. Only the orchestrator pushes to `main`.
- **Real campaign off limits:** the play data folder, its backups, port 4090. No builds or servers in the main checkout. Every worktree's `.env` sets its own `PP_PLAY_DATA_DIR` and `PP_PLAY_PORT`, so `play`, `play:backup` and `play:restore` can't reach the real one.
- Worktrees from `origin/main` after a fetch. Merge `origin/main` into a branch, never rebase or force-push.
- **Schema changes only add** (nullable columns or new tables), each builder its own table or column.
- CI minutes are shared: push when a slice is done, not on every commit. One heavy local job (e2e, walkthrough) at a time across all agents.

## Work

| # | Work | Branch | Spec | Needs |
|---|---|---|---|---|
| S1 | Campaign safety: restore, backups, crash log | `fix/play-safety` | — | — |
| S2 | Split `AGENTS.md` and the protocol doc | `fix/docs-split` | — | everything else (last, alone) |
| S3 | Test signal: party item links test, nightly speed checks, macOS nightly | `fix/test-signal` | — | — |
| S4 | Dependency update | `fix/deps-update` | — | — |
| S5 | Split `MapCanvas.tsx` | `fix/map-canvas-split` | — | S1 |
| F1 | DM and campaign options | `spec/settings` → `build/settings` | settings (`SET`) | — |
| F2 | Product updates | `build/product-updates` | product-updates (`UPD`) | F1 |
| F3 | Sessions tab | `spec/session-timeline` → `build/session-timeline` | session-timeline (`TLINE`) | — |
| F4 | Loot by session | `build/loot-sessions` | session-timeline (`TLINE`) | F3 server part |
| F5 | Area spells against monsters | `spec/area-spells` → `build/area-spells` | area-spells (`AREA`) | — |
| F6 | In-game calendar | `spec/calendar` → `build/calendar` | calendar (`CAL`) | F1 |

**Reserved sections** (protocol / data model): S1 216 / —, F3 217 / 166, F4 218 / 167, F1 219 / —, F2 220 / 168, F5 221 / 169, F6 222 / 170. ADR numbers, decisions, index, glossary and roadmap: the orchestrator, at merge.

## Picks

**S1 Campaign safety**
- `bun run play:restore`: lists the backups, restores the chosen one. Refuses while the server runs, first saves a copy of the current data, removes the leftover `-wal` / `-shm`, checks the restored file opens and is sound. README steps use it.
- Backups: the newest 10, plus one per day for 14 days and one per week for 8 weeks.
- `play` also writes its log to a file in the play folder, kept for 14 days, crashes included. Errors in anyone's browser reach that log (capped, no secrets).
- An error in the map shows a small "The map stopped" card with Reload; windows keep working.

**F1 DM and campaign options**
- The gear by the DM's name opens one **Settings** window with tabs **Campaign**, **You** (today's Preferences, unchanged) and **What's new** (F2). Players keep Preferences.
- Campaign holds every campaign-wide option: name, optional features (gems), which rolls players see, Party vision, Diagonals, alert sounds, reference folder.
- The quick switches on the fog bar, the Ruler panel and the Game log stay: same setting, second place.
- The Players window's Options button goes; the campaign menu and the search get "Campaign settings".

**F2 Product updates**
- One small data file per change in the repo: date, title (≤ 60), one or two plain sentences (≤ 160), new or changed, for everyone or DM only. One file each, so parallel branches never conflict. A test checks them; an AGENTS rule makes the entry part of "done".
- The server remembers when it first ran each entry. "Since last session" = first run after the last finished session ended.
- What's new: Since last session (default), Last 30 days, All. **Show to players** opens title and description on every player's screen and stays in their notifications; **Copy as text** for the group chat. DM-only entries are never shown to players.
- Backfill from 1 December 2026.

**F3 Sessions tab**
- Seventh Party Manager tab, both clients, one column, newest first: a session shows its recap text at full width with a **Stats** fold under it (the Recap window's own content).
- A recap **is a Session note** with a new optional played date, so Notes search and `@` links keep working and it also shows in Notes. Sessions stay derived ([ADR-0013](../architecture/adr/0013-session-journal-scope.md)).
- **Write recap** on the newest session of at least an hour without one. Anyone may write, several at once, also with the same recap open in Notes.
- Session notes without a date sit at the bottom; anyone may set the date.

**F4 Loot by session**
- The Loot tab groups entries under their session (date and recap title); the clock time goes to the tooltip. Inventory rows name the session they were awarded in; a stack from several shows the latest, the tooltip lists them. A label opens that session.
- Loot handed out up to 6 hours before the evening's first logged roll counts for that evening, in recaps too. Until that roll it reads "Since last session", not last week's session.

**F5 Area spells against monsters**
- From the damage popup: **Targets in area** takes the creatures under a template; **Roll saves** rolls every monster's save at once and fills Full, Half or None. Every row stays editable. Monsters only; players in the area are set by hand as today.
- A save and a resistance both count, one after the other, rounding down at each (as traps do).
- Spells say what a success does: half or nothing. Magic Resistance in the stat block gives advantage, with a switch per row.

**F6 In-game calendar**
- An optional campaign feature, off by default, switched on in Settings. A **Calendar** window for everyone: the month, today's date, coming events.
- The DM sets the date and moves it on (a day, a week, to a date); each move is a game log line. Events: a title on a day, shared or DM only.
- Months, their lengths, weekdays and the year's suffix are editable; two neutral presets. No setting's own calendar ships in the repo.

## Progress

| Date | What |
|---|---|
| 2026-12-22 | Planned (DM #489) |
| 2026-12-22 | S4 dependency updates landed (`4551740a`): 13 advisories → 1, Hono's router fix included. Run `bun install` after pulling. Specs of F1–F5 written, in review |
| 2026-12-22 | S3 test signal landed (`87d6fae1`): party links first try, a nightly speed gate that catches a real slowdown, macOS nightly, `flaky:list` |
| 2026-12-22 | F1 and F2 specs landed (#490). S1 campaign safety (#494), F3 slice 1 with its spec (#491) and F2 slice 1 landed together |
| 2026-12-22 | F1 DM and campaign options landed: the gear opens Settings, 11 of 11 walkthrough steps, headings and order improved after it |
| 2026-12-22 | F5 area spells landed: Fireball on 11 targets in 4 clicks for the DM, every amount checked, two crashes survived; its walkthrough's four suggestions are in |
| 2026-12-22 | F3 Sessions tab and F2 What's new landed together: both walkthroughs passed, no text lost in nine tries including a crash; what the DM shows no longer opens over a player who is typing |
| 2026-12-22 | F4 loot by session landed: treasure under its session, every item names its session; finding a hidden stronghold counts as the award, so no player learns when things were stashed |
| 2026-12-22 | S5 the map component landed in small parts (1,541 to 343 lines): identical render counts in 30 steps, 41 map browser tests and the speed checks the same before and after; it also fixed an overview item jumping when dropped |
| 2026-12-22 | S2 docs split landed: every session loads 14 KB of rules instead of 45, protocol and data model are one file per feature with an index; every old line was checked to be in the new files, and a fast test finds broken links |
| 2026-12-22 | F6 in-game calendar landed: 9 of 9 walkthrough steps, nothing DM only reached a player; after it the date line wraps, today's events come first and an old form can't share a hidden event again. With it ⌘ + drag selects tokens on a Mac |
