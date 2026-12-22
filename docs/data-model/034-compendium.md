# Data model: compendium

Part of the [data model](README.md): the section index and how to add one are there.

## 34. Sprint 3: compendium core (C1)

From [compendium](../specs/compendium.md#8-data-model) (CMP, `complete`; gate 1 #207, #208, #213; [ADR-0046](../architecture/adr/0046-compendium-scope.md)). **Built by `fix/cmp-core`** (schema lock 4th, after P core): two tables (drizzle push, push-safe). **Not record types**: nothing here is in a snapshot or on the WS; C2 reads entries over REST. Global imported rows are ADR-0004's second exception (ADR-0046). Protocol side: [protocol §47](../protocol/047-compendium.md#47-sprint-3-compendium-core-c1).

### Compendium source (`compendium_source`, global) — owner [compendium](../specs/compendium.md#8-data-model)

| Field | Type | Rule | Source |
|---|---|---|---|
| key | text PK | e.g. `srd-5.1` | FR-CMP-04 |
| name, licence, attribution, url | text ×3, text \| null | Attribution stored once here; entries carry the source key | FR-CMP-04 |
| version | text | SHA-256 of the bundled files + `ADAPTER_VERSION`; fixtures may use a label (`mini`) | FR-CMP-04 |
| importedAt | timestamp | `ctx.clock`; the last import that wrote something | FR-CMP-04 |
| counts | **JSON leaf** `{<kind>: int}` | Entries per kind of that import | FR-CMP-04 |

### Compendium entry (`compendium_entry`) — owner compendium

| Field | Type | Rule | Source |
|---|---|---|---|
| id | ID | `ctx.ids` | CMP §8 |
| campaignId | ID → Campaign \| null | null = imported (global, read-only); else homebrew | FR-CMP-02 |
| kind | `monster` \| `spell` \| `item` \| `condition` \| `feature` | Immutable; homebrew never `monster` | FR-CMP-01, -02 |
| source, sourceKey | text → `compendium_source.key` \| null, text \| null | Both or neither; `sourceKey` `<kind>/<slug>[/…]` | FR-CMP-02 |
| name, nameKey | text 1–80, text | `nameKey` = trimmed lower-case NFC | FR-CMP-02 |
| line | text ≤ 80 | `entryLine`, derived at write | CMP §8 |
| facets, body | **JSON leaves** | Per kind (`kindRegistry`, `@shared/compendium/schemas`); facets + body ≤ 32 KB | FR-CMP-01 |
| searchText | text | Lower-case name + line + body strings (not `preset` / `presetKey`), `*` / `\|` dropped | FR-CMP-10 |
| dataHash | text | SHA-256 of the sorted-key JSON of the entry draft (+ `replaces` / `artPath` when set, [§149](#149-compendium-expansion-core-replaced-entries-art-path-imported-art-fixcmpx-core)): upsert change detection | FR-CMP-07, FR-CMPX-13 |
| definitionId | ID → Entity \| null | Monster entries: the imported creature definition with the same `(source, sourceKey)` | FR-CMP-03 |
| shared | bool, default false | Homebrew only | FR-CMP-24 |
| derivedFromId | ID \| null | Informational, no FK | CMP §8 |
| imageAssetIds *(S5, [§68](068-images-and-assets.md#68-sprint-5-compendium-entry-images-c5-core))* | **JSON leaf** 0–4 asset IDs, default `[]` | Homebrew only; unique; slot order, first = main | FR-CMP-45 |
| replaces, artPath *([§149](#149-compendium-expansion-core-replaced-entries-art-path-imported-art-fixcmpx-core))* | **JSON leaf** `string[]` default `[]`, text \| null | Imported only; never sent | FR-CMPX-13, -23 |
| origin *(#475)* | `griffons-saddlebag` \| null | Homebrew only; a pack's import script sets it, null = the DM's own (label and Source filter only) | FR-CMP-86 |
| createdAt, updatedAt, importedAt | timestamp ×2, timestamp \| null | `importedAt` on imported rows only | CMP §8 |

Indexes: unique `compendium_entry_source_key` (`source`, `source_key`); unique `compendium_entry_campaign_kind_name` (`campaign_id`, `kind`, `name_key`) where `campaign_id is not null`; `compendium_entry_kind_name`, `compendium_entry_campaign`.

- **Imported definitions** (`entity`, no column change): a changed one is now **updated in place** (same id) on re-import and its instances refreshed by the definition-changed hooks (FR-CMP-08); derived customs, homebrew, clones and NPC sheets never change (FR-CMP-09). Entries missing from a newer source stay.
- **Snapshot size** (CON-44): compendium rows are in no snapshot (asserted on the `compendium` bundle: no entry text in any DM or player frame). Until C2 makes `imported-entity` lazy, the mini set's 5 SRD definitions are in the DM snapshot: `compendium` bundle DM 15,869 B, `imported-entity` 7 rows / 7,788 B (2 fixture + 5 SRD); players 0 rows (max 2,696 B). C1 has no route, so a full import (322 definitions, +341 KB) can't reach a real DM snapshot before C2.
- **Import timing** (FR-CMP-31, `import.test.ts`, Windows dev box): full `srd-5.1` (1,150 entries + 322 definitions) 0.7–1.1 s; unchanged re-import 0.3–0.5 s with no writes (`total_changes()` unchanged).

## 44. Sprint 3: compendium read (C2)

From [compendium](../specs/compendium.md#8-data-model) (CMP, `complete`; #207, #208). **Built by `build/compendium-read`**: no table or column change. Protocol side: [protocol §58](../protocol/047-compendium.md#58-sprint-3-compendium-read-c2).

- **`imported-entity`** (entities' record type over `entity` rows with `campaign_id` null): now **lazy by ids** (FR-CMP-15, ADR-0045): in no snapshot; the DM loads rows by id. Players never.
- **Derived at read** (never stored): `sourceLabel` (imported: `compendium_source.name`; homebrew: "Homebrew"), the search rank (name prefix / word start / substring / text, FR-CMP-10), the entry `ETag` (entry `updatedAt` + source `version` + monster definition `updatedAt`).
- **Filters** (FR-CMP-11) read `facets` (JSON leaf) after a SQL pre-filter on campaign, kind and `instr` over `name_key` / `search_text`; no index added (≤ ~1,200 rows, OQ-CMP-09).

## 45. Sprint 3: compendium window (C3)

From [compendium](../specs/compendium.md) (CMP). **Built by `build/compendium-window`**: no new table, column or record type. Protocol side: [protocol §59](../protocol/047-compendium.md#59-sprint-3-compendium-window-c3).

- **Writes:** only through `cmp.import` (C1), now routed: `POST /api/compendium/import` writes `compendium_source`, `compendium_entry` and imported definitions as [§34](#34-sprint-3-compendium-core-c1); nothing else.
- **Derived (server):** `bundledVersion` per bundled source (`GET /api/compendium/sources`), never stored; compared with `compendium_source.version` for **Update**.
- **Derived (client, `@ui/features/compendium/logic`):** tabs per role, search params, source Badge, footer label, CR + XP, ability mods, a monster expression's roll category, the Stat block route (campaign definition → sheet, else the entry linking the imported definition).
- **Persisted runtime state:** none. Window query / tab / filters / view live in the page's memory only (not `localStorage`, not the server).
- **CON-44:** no record shape; 0 B in every snapshot (entries and sources are read over REST).

## 46. Sprint 3: compendium homebrew (C4)

From [compendium](../specs/compendium.md#8-data-model) (CMP, `complete`; #209). **Built by `build/compendium-homebrew`**: no table, column or record type change. Protocol side: [protocol §60](../protocol/047-compendium.md#60-sprint-3-compendium-homebrew-c4).

- **`compendium_entry` writes (homebrew):** `cmp.putEntry` (create / whole replace; `campaign_id` = the DM's active campaign, `source` / `source_key` / `definition_id` null; `name_key` unique per campaign and kind) and `cmp.deleteEntry` (homebrew rows only; imported rows are never deleted). `derived_from_id` = Clone's base (informational, no FK; a player reads it as null).
- **`body.preset`** of a feature: MOD's `TriggerRule` (validated on write since C4); `presetKey` a MOD built-in trigger key; at most one.
- **Derive** (`cmp.deriveMonster`): a campaign `entity` (monster, `derived_from_id` = the entry's imported definition) and, with copy text, its `creature_sheet` row with `features` copied from the entry body (≤ 30 rows). Copies: re-import and later entry edits never touch them (FR-CMP-09).
- **Add to sheet** (`cmp.addToSheet`): one `creature_sheet` row-list append (`spells` / `items` / `features`) and, when FR-CMP-29 resolves, one `rule_trigger` row (character owner) in the same transaction, unless the character already has that trigger (same preset name or rule; inline: same name, case-insensitive; #241). Copies, never linked to the entry.
- **Derived (never stored):** `featureKey` (`<source>:<sourceKey>`, homebrew `campaign:<id>`), the resolved preset name ("Preset: ‹name›"), the row source label (source name / "Homebrew").
- **CON-44:** no new record shape; snapshots change only by the sheet rows / triggers a DM or player adds (as CHARX / MOD rows).

## 49. Sprint 4: compendium search (C-search)

From [compendium](../specs/compendium.md#8-data-model) (CMP, `complete`; #245). **Built by `build/cmp-search`**: no table, column or record type change. Protocol side: [protocol §64](../protocol/047-compendium.md#64-sprint-4-compendium-search-c-search).

- **Search index (derived, server-only, never persisted or sent):** one row per `compendium_entry` and per imported monster `entity` without an entry (FR-CMP-17): id, kind, campaign, shared, source + `sourceRank`, facets (entry-less: `{cr}`), line, folded name + its words, sorted unique folded words of `search_text` (entry-less: none), group key (kind + folded name + source, homebrew: `campaign:<id>`). Built from `compendium_entry` and `entity` at the first search after start, dropped on the five compendium / imported-definition events (FR-CMP-34). Replaces the `instr` scan and the entry-less `LEFT JOIN`.
- **Derived at read:** tier (FR-CMP-33), source rank (FR-CMP-38), group `{count}` and group line (FR-CMP-35); `name_key` and `search_text` stay as stored (folding happens in the index).
- **Fixtures:** `cmp-srd-full` (the bundled `srd-5.1` at its bundled version via `cmp.importRecorded`: 1,150 entries, 322 definitions), `cmp-search-homebrew` (Fixture Campaign items "Potion of Healing", DM only, text marker `CMP-HB-POTION`; "Healing Draught", shared); bundle `compendium-full` = `compendium` + both.
- **CON-44:** no record added to any snapshot (entries are REST only; the full import's definitions stay lazy, §44).

## 149. Compendium expansion core: replaced entries, art path, imported art (fix/cmpx-core)

From [compendium-expansion](../specs/post-mvp/compendium-expansion.md#8-data-model) FR-CMPX-13–16, -23, -24 ([ADR-0074](../architecture/adr/0074-user-supplied-sources.md), #395). Additive (drizzle push): existing rows need no backfill and keep their `data_hash`. No record type, no WS.

| Field | Type | Default | Rule | Source |
|---|---|---|---|---|
| `compendium_entry.replaces` | **JSON leaf** `string[]`, refs `<source>:<sourceKey>`, ≤ 20, sorted, no FK | `[]` | Imported only (homebrew always `[]`). Set by the adapter; never sent | FR-CMPX-13 |
| `compendium_entry.art_path` | text \| null | null | Imported monsters: token file relative to the source's folder; `isValidArtPath` at write and before every read. Never sent | FR-CMPX-23 |
| `imported_art.campaign_id`, `source`, `source_key` | ID → Campaign, text, text | — | PK; one row per monster whose art this campaign has | FR-CMPX-24 |
| `imported_art.asset_id` | ID → Asset | — | **Asset reference**, same campaign; `ON DELETE CASCADE`: a deleted asset drops the row, the next placement ingests again | FR-CMPX-24 |
| `imported_art.created_at` | timestamp | — | `ctx.clock` | FR-CMPX-24 |

- **`data_hash`:** the sorted-key JSON of the entry draft, plus `replaces` / `artPath` only when set: an entry without them hashes as before; a change to either → `updated`.
- **`imported_art`** is server-only, not a record type, never sent; X3 writes it, this slice only creates the table.
- **Derived (never stored):** `hidden` on search index rows (FR-CMPX-14): the entry is referenced by an imported entry's `replaces`, unless the ref lies on a cycle (malformed data); hidden rows stay in the index for by-id reads and Rules pages, out of search, default lists, groups and `sameAs`. Inherited preset (FR-CMPX-15): resolved per read along `replaces` chains; only its name goes on the wire (`EntryResponse.inheritedPreset`), and it is part of the ETag.
- **Fixtures:** unit `cmpx-books` (two hand-made books `5et-tb1`, `5et-tb2`; invented content), bundle `cmpx-core` = `base` + `player-2` + `char-mira` + `cmp-srd-mini-s3` + `cmpx-books`.

## 157. Compendium character options (build/cmpx-options)

From [compendium-expansion](../specs/post-mvp/compendium-expansion.md#6-functional-requirements) X5 (FR-CMPX-30–35, #459). No new table, column or record type.

| Field / store | Change | Rule | Source |
|---|---|---|---|
| `compendium_entry.kind` | + `feat`, `race`, `background`, `option` | text enum with no CHECK: `drizzle-kit push` changes nothing | FR-CMPX-30 |
| `feat` facets / body | `{}` / `{prerequisite?, text}` | prerequisite ≤ 200 (words); text markdown-lite, an ability increase first; `sourceKey` `feat/<slug>` | FR-CMPX-31 |
| `race` facets / body | `{parent?}` / `{abilities?, size?, speed?, text}` | `parent` = a subrace's race name (≤ 80); facts ≤ 200 each; a subrace's entry is "Race (Sub)", merged; `sourceKey` `race/<slug>` | FR-CMPX-32 |
| `background` facets / body | `{}` / `{text}` | `sourceKey` `background/<slug>` | FR-CMPX-33 |
| `option` facets / body | `{types: OptionType[]}` / `{prerequisite?, text}` | `types` 1–10 unique labels of `OPTION_TYPES` (Eldritch Invocation … Other); `sourceKey` `option/<slug>` | FR-CMPX-33 |
| `compendium_source.counts` | + the four kinds | a source imported before X5 has none of them (partial record); new imports store every kind, 0 included | FR-CMPX-30 |
| Book list (derived, folder read) | `counts` + `feat`, `race`, `background`, `option` | a nameless subrace isn't counted (it folds into its race) | FR-CMPX-30 |
