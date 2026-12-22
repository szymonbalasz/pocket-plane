# Protocol: linked notes

Part of the [protocol](README.md): the section index and how to add one are there.

## 196. Linked notes records (build/notes-core)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-01 – -06, -10, -24 (#446). **Built by `build/notes-core` (slice N1).** New lazy record type `note`, four intents, one event; one new line each in the features list and the fixture unit and bundle registries. Co-writing (`notes.open` / `push` / `close`, signals) is N2's; the rename's link rewrite N6's.

| Intent (DM and players) | Payload → result | Rule | FR |
|---|---|---|---|
| `notes.create` | `{title, ifMissing?}` → `{noteId, created}` | Title trimmed, 1–100 characters, no `[[`, `]]`, `\|` or line break (`invalid`). A live note with the same folded title → `conflict` "A note with that title exists", or with `ifMissing` that note's id and `created: false` (no write). 1,000 live → `conflict` "Note limit reached (1,000 notes)" | FR-NOTES-02, -03, -10 |
| `notes.rename` | `{noteId, title}` | Live notes only. Same title → ack, no event. Another live note with the folded title → `conflict` | FR-NOTES-02 |
| `notes.delete` | `{noteId}` | To the Recycle bin (`deletedAt`, `deletedBy`). Binned already → ack, no event. 1,000 binned → `conflict` "The Recycle bin is full (1,000 notes). Restore some first." | FR-NOTES-04, -06 |
| `notes.restore` | `{noteId}` → `{title}` | Clears `deletedAt`. Its folded title taken → "Title (restored)", "Title (restored 2)"…, cut to 100 characters. Live already → ack with its title, no event. 1,000 live → `conflict` | FR-NOTES-05 |

- A note that doesn't exist or belongs to another campaign → `not_found` on every intent; a binned note → `not_found` on `notes.rename`.
- **Record `note`:** scope `campaign`, `lazy: "all"` (in no snapshot; `sync.load {type: "note"}`), `full` for the DM and every player of the campaign. Wire `{id, campaignId, title, createdBy, updatedAt, updatedBy, deletedAt, deletedBy}`, each `…By` = `{role: "dm" | "player", playerId}` (null for the DM; `deletedBy` null while live). No body, ever.
- **Event `NoteChanged`** (not logged, not undoable): payload `{noteId, change: created | renamed | deleted | restored}`; changes = the `note` record (before null on a create). Registered by the feature (`r.event`), its schema in `src/shared/linked-notes/events.ts`. Nothing about notes reaches the event log.
- **Fixtures-only command `notes.seedBody {noteId, body}`** (not an intent; refused outside a fixture load): sets the body as one folded change (`version` + 1, `bodyVersion` = it, no `note_change` row).

## 197. Linked notes co-writing (build/notes-collab)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-13 – -16, -18 – -21, -24 and [ADR-0078](../architecture/adr/0078-note-co-writing.md). **Built by `build/notes-collab` (slice N2).** Three intents, two not-logged events, three server signals, one client signal; `@codemirror/state` and `@codemirror/collab` on the server (wire schemas in `src/shared/linked-notes/collab.ts`, zod only). Core: `CommandEnv.originConnId` (optional; the sending connection, null or absent for REST, fixtures and tests). Undo (FR-NOTES-17) is client-only (N3).

| Intent (DM and players, live WS only) | Payload → result | Rule | FR |
|---|---|---|---|
| `notes.open` | `{noteId, clientId, version?}` → `{mode: "updates", version, updates, here}` or `{mode: "doc", version, doc, here}` | Live note of the connection's campaign, else `not_found`. Subscribes this connection and binds `clientId` (1–64, not `"server"`). A re-open rebinds. The same ID bound on another connection: the same person's → moved here; anyone else's → `invalid` "That editor ID is in use". ≤ 8 notes open per connection → `conflict`. `updates` when `version` is given and the changes since it are still kept | FR-NOTES-13, -16, -18 |
| `notes.push` | `{noteId, version, updates[1–200] {clientId, changes}}` → `{accepted: true}`, `{accepted: false, updates}` or `{accepted: false, reload: true}` | Not opened on this connection → `invalid` "Open the note first"; an update from another editor ID → `invalid`. At the note's version: applied; a change that doesn't parse or fit → `invalid`; over 32 KiB UTF-8 → `invalid` "Note is full", nothing stored. Stale: the updates since `version`; gone or ahead → `reload`. Accepted: one `note_change` row + `note.version` in the push's transaction; `updatedAt` / `updatedBy` at most once a minute (a `note` upsert); every 100 changes the body folds and rows prune to 1,000 / 1 MiB | FR-NOTES-14, -19, -21 |
| `notes.close` | `{noteId}` | Not open → ack, no change. Another campaign's note → `not_found` | FR-NOTES-16 |

- **Every notes command** first drops the campaign's subscriptions whose connection is gone (`hub.connections`), and sessions left with none.
- **Events (not logged):** `NoteEdited {noteId, from, clientId, updates}` (changes: none, or the `note` upsert); `NotesHereChanged {noteIds}` (no changes). After-commit hook `linked-notes.edited` moves the cached text (CON-23).

| Signal | Payload | Who gets it | FR |
|---|---|---|---|
| `notes.updates` (server) | `{noteId, from, updates}` | The note's open editors, the sender included (its own `clientId` = the confirmation); never queued, so the client re-opens after every snapshot | FR-NOTES-14, -18 |
| `notes.here` (server) | `{noteId, here: [{role, playerId, clientId}]}` | The note's open editors, after open, close or pruning | FR-NOTES-16 |
| `notes.closed` (server) | `{noteId, reason: "deleted"}` | The note's open editors when it is binned; its session is dropped | FR-NOTES-20 |
| `notes.cursor` (client, DM and players) | `{noteId, clientId, version, ranges[≤ 10] {anchor, head}, left?}` | `audience`: the players with the note open + every DM connection (FR-SYNC-28). Another campaign's, a binned or a missing note → `not_found` | FR-NOTES-15 |

- **Campaign switch:** every connection closes 4409 (FR-SYNC-07); a listener drops the other campaigns' sessions.
- **Push frames:** `pushPrefix` (shared) = the longest prefix of unconfirmed updates within 48 KiB (one bigger update goes alone; the hub's 64 KiB frame limit still applies).
- **Measured** (`fsync.slow.test.ts`, 3 typists, file DB, WAL + `synchronous = FULL`, Windows SSD): 484 commits/s sustained, 2.05 ms a push (p95 2.11 ms): ≈ 6% of the server thread at 30 pushes/s.

## 198. Linked notes links (build/notes-links)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-07 – -13, -23 and [ADR-0078](../architecture/adr/0078-note-co-writing.md) "Links". **Built by `build/notes-links` (slice N5).** One server signal; the open result gains `backlinks`; no new intent, record type or table. The rename rewrite (FR-NOTES-11) is N6's.

- **Links:** `parseLinks(text)` (`src/shared/linked-notes/links.ts`) finds `[[Title]]` and `[[Title|label]]` (target a valid title; no `[`, `]`, `|` or line break in target or label). `@` is an editor gesture only, so `@Duke` stays plain text.
- **`note_link` rows:** one per distinct folded target, rewritten in the transaction that changes the text (`notes.push`, the fixtures' `notes.seedBody`). Notes written before N5 get theirs at **server start** (start hook `linked-notes.links`: every note's rows from its current text, binned ones too; a no-op once they match).
- **`notes.open`** results add `backlinks: [{id, title}]`: the live notes of the campaign linking to the note's folded title, itself left out, by title.
- **`NoteEdited`** payload gains optional `linksChanged: true` (the push changed the note's link targets).

| Signal | Payload | Who gets it | FR |
|---|---|---|---|
| `notes.backlinks` (server) | `{noteId, backlinks: [{id, title}]}` | Every open note's editors whose list differs from the one they were last sent, after a push that changed links, or a create, rename, delete or restore in the campaign | FR-NOTES-12 |

- **Client only:** chips (atomic; a click follows, never moves the caret; Alt+click or arrowing in shows the raw text until the caret leaves; Backspace after / Delete before removes one whole; dotted when missing, a click creates it with `notes.create {ifMissing: true}` and opens it); the `@` / `[[` title picker (shared matcher, ≤ 8 notes, "Create note "…"" last); die buttons after dice notation (`findNotation`): a click sends `dice.roll {expression, mode, category: "other", label: "Note"}`, Alt+click or physical-dice mode stages it in the dice tray with the same label; headings (`#`–`###`), `**bold**` and list lines styled in place.
- **Test IDs:** `notes-link` (`data-title`, `data-missing`), `notes-picker`, `notes-picker-item` (`data-record-id`), `notes-picker-create`, `notes-die` (`data-value`), `notes-backlinks` (`data-count`), `notes-backlink` (`data-record-id`).

## 199. Linked notes search (build/notes-search)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-22, §9 and [ADR-0078](../architecture/adr/0078-note-co-writing.md#limits-and-load) / [ADR-0079](../architecture/adr/0079-no-virtual-tables-under-push.md) (option A: the shared matcher, no FTS5). **Built by `build/notes-search` (slice N4).** One REST route (mount appended in `src/server/app.ts`), one after-commit hook; schemas in `src/shared/linked-notes/search.ts` (zod only). No intent, event, signal or table.

| Route | Auth | Query → answer | Rule |
|---|---|---|---|
| `GET /api/notes/search` | As compendium search (FR-CMP-13): `Authorization: Bearer <DM secret>` → the active campaign; `Authorization: Player <link token>` → the link's campaign, inactive → 409; checked on every call. Missing / wrong → 401; a wrong DM secret counts toward the DM throttle (429) | `?q=` (≤ 100 characters, required; anything else → 400) → `{results: [{id, title, snippet, marks}] (≤ 50), more}` | The campaign's **live** notes only (binned skipped). Every query word (`queryWords`, ≤ 8) must match the title or the body (`searchTier`: word starts, the plural rule; body words need ≥ 3 letters). Order: tier, then folded title, then ID. `more`: other notes matched. A query with no word → `{results: [], more: false}`. `Cache-Control: private, no-cache` |

- **Body = the live text:** an open note's session text; else the stored `bodyFold` when folded up to `version`; else `body` + the `note_change` rows past it (a note closed before its next fold).
- **Snippet:** the body with links as their chips read (`[[T|label]]` → `label`, `[[T]]` → `T`), ≤ 140 characters (whitespace collapsed, "…" at a cut) from a little before the first word a query word starts; `marks` = `[start, end)` of each snippet word a query word (≥ 3 letters) starts (≤ 20). A title-only match: the body's first non-blank line, no marks; `""` for an empty body.
- **Client:** the Notes window re-sends the shown query when the note list changes and every 3 s while the page is visible (others' typing reaches no event there); the last results stay up while the next request runs.
- **Cache (server memory, per services instance):** per campaign its live notes' `{id, title, titleFold}`, per note its folded title and sorted body words. After-commit hook `linked-notes.search` drops a note's entry on `NoteEdited` / `NoteChanged`, and the campaign's list on `NoteChanged`; an entry also rebuilds when an open note's session moved past it. A search reads only its campaign's rows: another campaign's notes are never read.
- **Measured** (`search.bench.ts`, 1,000 live notes × 32 KiB, file DB, Windows): warm p95 0.9–16.5 ms per search (50 snippets the most); the same with `campaign-second` also at the caps. Cold (the first search after a start, every note's words read): ≈ 1.2 s, ≈ 5 s with both campaigns at the caps.

## 200. Linked notes rename rewrite (build/notes-rename)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-11 and [ADR-0078](../architecture/adr/0078-note-co-writing.md) "Rename rewrite". **Built by `build/notes-rename` (slice N6).** No new intent, signal, event or table.

- **`notes.rename`**, when the folded title changes, rewrites in its **own transaction** every note of the campaign with a `note_link` row for the old folded title, **binned notes included**: `[[Old]]` → `[[New]]`, `[[Old|label]]` → `[[New|label]]` (any spelling of the old title). Each rewritten note gets one **server-authored change** (editor ID `"server"`): a `note_change` row, `note.version` + 1, folding as a push does, its `note_link` rows, and a `NoteEdited` (`clientId: "server"`, `linksChanged: true`). Open editors receive it in `notes.updates` and rebase their own typing over it (it is not in their undo history); the search cache sees every body change. A case-only rename (same fold) rewrites nothing. A title clash refuses before anything is written. A crash before the commit leaves none of it, after it all of it (`PP_TEST_CRASH=notes.rename:*`).
- **`notes.updates`** updates may carry `clientId: "server"` (schema `NoteUpdateOut`; clients still can't bind it).
- **Client:** a renamed note's old folded title resolves to it for 5 s, so chips stay solid until the rewrite lands.
- **Search polish (r1, `GET /api/notes/search`):** body matching keeps the shared matcher's tiers but a note's own body rule: the **last** query word (being typed) matches body words as a prefix at any length; another word under 3 letters matches whole body words only; longer words match as prefixes (plural forms too), as before. Snippets drop markdown markers (`#`–`###`, list `-` / `*` / `1.`, `**`) in a window around the first hit. Bench at the caps (1,000 × 32 KiB, Windows, same machine): warm p95 21–33 ms ("the", "dragon", "gold coins", "captain of the guard", "lo"), was 2.8–25 ms; short and last-word queries cost more because they now match bodies.

## 204. Linked notes categories (build/notes-categories)

From [linked-notes](../specs/linked-notes.md) FR-NOTES-25 – -28, -30 (#454). **Built by `build/notes-categories` (slice N8).** One new intent, one column (`note.category`, [data model §154](../data-model/154-linked-notes.md#154-linked-notes-records-buildnotes-core)), the `note` record and `notes.create` gain `category`; no new event, signal or table. The token menu (FR-NOTES-29) is N9's.

| Intent (DM and players) | Payload → result | Rule | FR |
|---|---|---|---|
| `notes.create` | `{title, category, ifMissing?}` → `{noteId, created}` | As §196; `category` **required**, one of `session`, `npc`, `quest`, `location`, `item`, `faction`, `player`, `other` (else `invalid`). With `ifMissing` and a live note of that folded title: its id, its own category kept | FR-NOTES-25 |
| `notes.setCategory` | `{noteId, category}` | Live notes only: binned, missing or another campaign's → `not_found`. Same category → ack, no event. Else `category`, `updatedAt` / `updatedBy` move (like a rename) | FR-NOTES-25, -30 |

- **Record `note`:** wire `{id, campaignId, title, category, createdBy, updatedAt, updatedBy, deletedAt, deletedBy}`. Delete and restore keep `category`.
- **Event `NoteChanged`:** `change` gains `categorized` (not logged; changes = the `note` record). It refreshes no backlinks.
- **Client only:** **+ New** asks for a title and one of the eight categories (none picked first; Create stays off until both). The `@` / `[[` picker's Create note, and a click on a missing chip, show the eight categories in the same popup (arrows + Enter, Session highlighted first; Esc closes, the text stays plain), then send `notes.create {title, category, ifMissing: true}`. The editor header's category select sends `notes.setCategory`. The list groups live notes by category in fold-outs (that order, with counts; empty groups hidden; A–Z inside; Session open by default, the others' open state per browser), or with **Recent** one list, last edited first, with the category on each row (per browser); the narrow dropdown follows the same choice. **Linked from** is a titled box with a count, four rows tall, scrolling past that.
- **Browser storage:** `pp.notes.v1.groups` (JSON: category → open), `pp.notes.v1.sort` (`category` \| `recent`).
- **Test IDs:** `notes-sort` (`aria-pressed`), `notes-group` (`data-category`, `data-count`, `data-state`), `notes-new-title`, `notes-category-pick` (`data-category`; + New's buttons and the popup's rows), `notes-category` (editor header select), `notes-list-item` gains `data-category`.
