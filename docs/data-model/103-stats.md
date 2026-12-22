# Data model: stats

Part of the [data model](README.md): the section index and how to add one are there.

## 103. Sprint 7: stats core (ST-core)

From [stats](../specs/stats.md#8-data-model) and [combat-tracker](../specs/combat-tracker.md#65-sprint-7-stats-facts) FR-CBT-136–138 (#311, #315; [ADR-0059](../architecture/adr/0059-stats-read-models.md)). **Built by `fix/st-core`**. Protocol side: [protocol §132](../protocol/132-stats.md#132-sprint-7-stats-core--statsquery-show-awards-from-on-heals-overkill-line-callout-st-core). **No table, column or record type.**

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `hp_change.attacker_id` / `attacker_name` | unchanged columns, now also written by `cbt.applyHp` from `sourceId` | null = the DM, as before | FR-CBT-136 |
| `game_log_entry.payload` (`cbt.attack`, `cbt.hp`) | + `callout?: "overkill"`; `cbt.hp` + `sourced?: true` | stamped at apply; old rows parse | FR-CBT-136, -137 |
| `game_log_entry.dm_payload` (`cbt.hp`) | + `overkill?` int (callout lines) | `cbt.attack` keeps its existing `overkill` int (the spec's `{amount, hpBefore}` leaf would clash with it; "over M HP" = damage − overkill) | FR-CBT-137 |
| `notification` (kind `stats-awards`) | new kind, payload `{fromN, toN, from, to, label}` | made only by `stats.showAwards` | FR-NOTE-48 |

- **Facts contract** (FR-CBT-138, FR-DICE-72): `hp_change` rows, combatants and started / ended encounters are never deleted; rows change only by the undo marker; `raw`, `applied`, `overkill`, `hpBefore`, `hpAfter`, temp fields, `entryId`, and the log's `natural`, `category`, `rollIds`, `encounterId`, `public` keep their meaning (a change needs a stats review).
- **Derived (not stored):** every stat, sessions (a ≥ 6 h gap between consecutive entries; key = first `n`; a fact belongs to its line's session by `n`, never by `at`), fight labels.
- **Persisted runtime state:** none. Server memory only: the session boundary cache and the query memo / rate gate.
- **Fixtures:** `st-past-crypt` (ended "Old Crypt": Thorn vs 2 Skeletons, one callout, Mira downed and healed back, a public nat 20), `st-ambush-facts` (4 Goblin Scouts + 13 facts on sim-10's Goblin Ambush; expected numbers in `fixtures/units/stats/stats.fixtures.test.ts`).

## 104. Sprint 7: Stats window (ST2)

From [stats](../specs/stats.md#8-data-model) FR-STATS-17–20, -22, -24 and [play-shell](../specs/play-shell.md#6-functional-requirements) FR-SHELL-93, -94. **Built by `build/st-window`**. Protocol side: [protocol §133](../protocol/132-stats.md#133-sprint-7-stats-window--fight-leaderboard-session-awards-live-refresh-overkill-toast-show-awards-st2). **No table, column, record type or wire field.**

- **Derived (client, not stored):** nothing aggregated; the window shows the `stats.query` ack as is. Picker labels ("Tue 20 Oct · 19:02–23:41 · 3 fights", "Today") from the ack's `from` / `to` / `fights` in browser local time.
- **Client view state (page memory, never sent or stored):** per viewer (`<campaignId>.<dm | playerId>`) `{tab: "fight" | "session", fightKey: string | null, sessionFromN: number | null}` (null = the server's default fight / the newest session); the overkill toast's toasted line ids (≤ 200).
- **Persisted runtime state:** none; the layout entry of `stats.board` follows play-shell's per-browser layout (FR-SHELL-17).

## 110. Sprint 8: stats tier B core (SB0)

From [stats](../specs/stats.md#8-data-model) (sprint 8), [combat-tracker](../specs/combat-tracker.md#67-sprint-8-kill-flag-and-the-end-summary) FR-CBT-152, -153 and [notifications](../specs/notifications.md#6-functional-requirements) FR-NOTE-68 (#334, #335; [ADR-0062](../architecture/adr/0062-stats-session-partials.md)). **Built by `build/sb-core`**. Protocol side: [protocol §140](../protocol/132-stats.md#140-sprint-8-stats-tier-b-core--fell-lines-fight-summary-highlights-luck-trophies-session-partials-sb0). **No table, column or record type.**

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `game_log_entry.payload` (`cbt.attack`, `cbt.hp`) | + `fell?: "kill" \| "down"` | stamped at apply beside `callout`; undo strikes the line, the flag stays; old rows parse | FR-CBT-152 |
| `notification` (kind `stats-fight-summary`) | new kind, payload `{encounterId}` | made only by the `ended` rule hook in `cbt.end`; audience `all` / `dm` per FR-STATS-33 | FR-NOTE-68 |

- **Read (contract):** `roll.dice` (every die, kept and dropped) and `roll.manual` keep their meaning (FR-DICE-90); `encounter.startedAt` / `endedAt` bound a fight's rolls by `n` (FR-STATS-32).
- **Derived (not stored):** Highlights, luck rows, trophy cases, the fight's `n` span; a line's kill / down for stats from the same `fellOf` rule over current sides (current owner, FR-STATS-09).
- **Persisted runtime state:** none. Server memory only (ADR-0062): per-session partials per (campaign, role + features), built at server start after the session warm in yielding 5-session chunks, dropped per touched session (entries / facts by `n`) or all (a combatant's owner / kind, the campaign's features), rebuilt in the background.
- **Fixtures:** `sb-fight-facts` (4 Bandits + the hidden Bandit Captain on the Goblin Ambush; 6 facts, one undone; `stats-b`), `sb-past-bandits` (session-sim-12: an ended "Bandit Camp" before the Ambush, 4 facts, the Captain's token deleted), `sb-luck-rolls` (8 physical rolls), `sb-luck-reroll` (Mira's Perception 4 → 17); expected numbers in `fixtures/units/stats/stats.fixtures.test.ts` and `fixtures/bundles/session-sim-12.fixtures.test.ts`.
- **CON-44** (heavy harness, measured): 15 B a flagged line; +45 B per viewer (3 in the window), worst +1.5 KB (all 100); summary rows inside the closed window: no growth. DM 690,797 B of 1.5 MiB; players ≤ 289,129 B of 512 KiB.

## 116. Sprint 8: stats tier-B UI (SB1 + SB2)

From [stats](../specs/stats.md#8-data-model) (sprint 8: "Client: two preferences") and [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-97 (#334, #335). **Built by `build/sb-stats-ui`**. Protocol side: [protocol §146](../protocol/132-stats.md#146-sprint-8-stats-tier-b-ui--kill-feed-highlights-end-summary-open-luck-tab-trophies-tab-sb1--sb2). **No table, column, record type or wire field.**

- **Browser storage (per browser, never sent):** `pp.stats.v1` = `{feed: boolean, openSummary: boolean}` (zod; missing / invalid → both on; storage blocked → page memory).
- **Client memory (per page, never sent or stored):** the Stats view per viewer gains `highlightsOpen` (null = by fight status) and `luckScope` (null = newest session, a session key, or `campaign`); the feed's toasted line ids (≤ 200) and its 150-ms batch; the notification ids already opened (awards, fight summary).
- **Registries (code):** sheet section `stats.trophies` (`order: 100`); Preferences section `stats.prefs` (order 40); notification view `stats-fight-summary` (info) in both clients.
- **Derived:** feed words (`feedText`), Highlights items, Luck rows, trophy values ("—" for 0): all from acks and lines as sent, no client aggregation.

## 129. Sprint 10: Stats Campaign tab (T3)

From [stats](../specs/stats.md#63-sprint-10-t3-campaign-tab) FR-STATS-81–88 (DM #344). **Built by `fix/stats-campaign`**. Protocol side: [protocol §162](../protocol/132-stats.md#162-sprint-10-stats-campaign-tab--statsquery-scope-campaign-t3). **No table, column, record type or wire field in the snapshot.**

- **Derived (not stored):** the campaign header (sessions listed, fights with a counted fact, monsters slain), the party's lifetime rows, the five campaign records (incl. **most healing in one fight**, new: a character's healing per encounter) and the session awards won per character, all per viewer from the session partials.
- **Persisted runtime state:** none. **Server memory** (ADR-0062): each session partial also keeps its award winners (counts per character and key), its encounters and its kill count; same build, invalidation and rebuild.
- **Client memory:** the Stats view's tab defaults to `campaign` and returns to it when the window closes (page memory, never sent or stored).
- **Fixtures:** none new; `stats-campaign-e2e` aliases `stats-b`; expected numbers in `fixtures/units/stats/stats.fixtures.test.ts`.
