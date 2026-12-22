# Data model: session recap and timeline

Part of the [data model](README.md): the section index and how to add one are there.

## 127. Sprint 9: session recap (SP3)

From [session-recap](../specs/session-recap.md#8-data-model) §8 (#338, #339). **Built by `build/sp-recap`**. Protocol side: [protocol §159](../protocol/159-sessions-and-recap.md#159-sprint-9-session-recap--recapquery-recapshare-session-recap-kind-sp3). **No table, column or record type** (ADR-0013: sessions stay derived).

| Field / table | Change | Rule | Source |
|---|---|---|---|
| `notification` (kind `session-recap`) | new kind, payload `{fromN, toN, from, to, label, note?, omit}` ≤ 2 KB | made only by `recap.share`; no FK to a session (derived); the newest row with that `fromN` is the session's share | FR-RECAP-20, -23 |
| `loot_entry` | read only, through `party-loot/recap-read.ts` (`lootRows`, `lootHighWater`) | rows with one end `world` and the other `party` / `character`, by `createdAt` in the session's range; any `stores` end = left out | FR-RECAP-14 |

- **Derived:** the whole recap (stats' compute helpers + the ledger), per viewer; Markdown text (client).
- **Persisted runtime state:** share rows only. **Server memory:** the recap memo + per-actor rate limit (`session-recap/memo.ts`, LRU 32, dropped freely) on stats' session cache.
- **Fixtures:** `recap-loot-haul`, `recap-share-note`; bundles `sp-s9`, `sp-s9-shared` (+ e2e aliases).

## 166. Session timeline (build/session-timeline)

From [session-timeline](../specs/session-timeline.md#8-data-model) (#491). One **new nullable column**; nothing renamed or dropped, so `upgrade:check` has nothing to move (old notes read as undated). Wire shapes and rules: [protocol §217](../protocol/159-sessions-and-recap.md#217-session-timeline-buildsession-timeline).

| Table | Column | Type | Rule | Source |
|---|---|---|---|---|
| `note` | `played_on` | text `YYYY-MM-DD` \| null | A real date, 2000–2099: the day a **recap note** is about. Set by `notes.writeRecap` and `notes.setPlayedOn`; kept through a category change (ignored until it is Session again) and the Recycle bin. Not unique: two notes may share a date | FR-TLINE-12, -13 |

- **Visibility-relevant:** none; on the `note` record for the whole table.
- **Derived (never stored):** table sessions and their days, loot ranges, a session's loot, labels, which note is a day's recap. Sessions stay derived ([ADR-0013](../architecture/adr/0013-session-journal-scope.md)).
- **Not stored:** the page's session list and the day a label opened (page memory).
- **Snapshot size** (CON-44): 0 B (`note` is lazy); ≈ 25 B a loaded row.
