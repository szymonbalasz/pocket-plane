# Data model: map notes and traps

Part of the [data model](README.md): the section index and how to add one are there.

## 164. Map notes core (fix/mapn-core)

From [map-notes](../specs/map-notes.md#8-data-model) (#476). One new table; no existing table changes, so `upgrade:check` has nothing to move (a DB without it boots and starts empty, FR-MAPN-26). Wire shapes and rules: [protocol §213](../protocol/213-map-notes-and-traps.md#213-map-notes-core-fixmapn-core).

### Map note (`map_note`, record type `map-note`) — owner [map-notes](../specs/map-notes.md#8-data-model)

| Field | Type | Default | Rule | Source |
|---|---|---|---|---|
| `id`, `campaign_id` | ID, ID → Campaign | — | | |
| `scene_id` | ID | — | A battle scene's or an overview's ID. **No FK** (two parent tables): `map.deleteScene` (scene hook `map-notes.scene-notes`) and `ovw.delete` delete the notes in their transaction | FR-MAPN-23 |
| `seq` | int | — | Unique (`map_note_seq`), `mapNoteSeqNext`; drawing order | CON-20 |
| `x`, `y` | real | — | ≤ 2 dp. Battle scene: grid units inside the map; overview: ±16384 | FR-MAPN-02 |
| `title` | text 1–60 | — | One line, trimmed | FR-MAPN-03 |
| `text` | text 0–1,000 | "" | Plain text, LF line breaks | FR-MAPN-03 |
| `icon` | `pin` \| `star` \| `danger` \| `question` \| `flag` \| `eye` | `pin` | | FR-MAPN-04 |
| `author_player_id` | ID \| null | — | Null = the DM. **No FK** (as `note.created_by_player_id`): a removed player's notes stay | FR-MAPN-10, -25 |
| `author_name` | text | — | The author's name when placed ("DM" for the DM); a rename doesn't change it | FR-MAPN-25 |
| `hidden` | bool | false | DM notes start hidden (the command's default); always false on a player's note | FR-MAPN-09, -10 |
| `image_asset_ids` | **JSON leaf**: ID[] ≤ 4 | — | **Asset references**, `assets.require` on write; block the asset's delete (use kind `map note`) | FR-MAPN-14 |
| `created_at`, `updated_at` | ISO | — | `ctx.clock` | |

Indexes: `map_note_scene`, `map_note_campaign`.

- **Caps:** per scene or overview ≤ 100 DM notes and ≤ 100 player notes; per campaign ≤ 2,000 of each (FR-MAPN-08).
- **Copied** by scene and overview duplicate: DM notes only, `hidden` kept (FR-MAPN-24).
- **Visibility-relevant:** `hidden`, `scene_id` (scene gate through the resolver; an overview counts while shown).
- **Derived (never stored):** none on the server; the client measures the title for hits.
- **Not stored:** the open card, the Show map notes switch, the form's unsent text.
- **Snapshot size** (CON-44): ≤ 1,495 B a row (measured at the caps); 200 notes on the shown scene ≈ 296 KB.

## 165. Traps core (build/traps)

From [traps](../specs/traps.md#8-data-model) (#483). Three **new nullable columns** on existing tables; nothing renamed or dropped, so `upgrade:check` has nothing to move (old rows read as "no outcome", "not applied", "no trap"). Wire shapes and rules: [protocol §214](../protocol/213-map-notes-and-traps.md#214-traps-core-buildtraps).

| Table | Column | Type | Rule | Source |
|---|---|---|---|---|
| `roll_request` | `outcome` | **JSON leaf** \| null | `{damage: {expression, type} \| null, onSuccess, condition: {key, level?} \| null}`, `RequestOutcome` (`@shared/traps/outcome`) on read; set by `dicex.request`, never changed | FR-TRAP-01 |
| `roll_request` | `applied` | **JSON leaf** \| null | `{at, damageTotal \| null, damageEntryId \| null, rows: [{characterId, save, defense, condition, amount}]}` ≤ 12 rows, `RequestApplied` on read; set once by `dicex.applyOutcome` | FR-TRAP-08 |
| `map_note` | `trap` | **JSON leaf** \| null | `Trap` (`@shared/traps/trap`): `{roll, dc, dcShown, mode, results, outcome}`. DM notes only (always null on a player's note); copied by scene / overview duplicate | FR-TRAP-12, -16 |

- **Visibility-relevant:** `roll_request` stays DM only. `map_note.trap` is stripped from every player record (the note is `redacted` for players, FR-TRAP-14).
- **Derived (never stored):** a row's amount before Apply (`outcomeAmount`, FR-TRAP-07), the panel's presets (`outcomePreset`, FR-TRAP-06).
- **Not stored:** the Apply panel's unsent edits (FR-TRAP-05).
- **New rows elsewhere at Apply:** `game_log_entry` rows of kind `dicex.outcome` (one per target), `effect` rows (conditions), `notification` rows (concentration cards); no `hp_change` row (FR-TRAP-11).
- **Snapshot size** (CON-44): a trap ≤ ≈ 280 B per DM note (DM only); `applied` ≈ 1 KB per request at 12 rows (DM only).
