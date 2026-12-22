# Protocol: map notes and traps

Part of the [protocol](README.md): the section index and how to add one are there.

## 213. Map notes core (fix/mapn-core)

From [map-notes](../specs/map-notes.md) §9, §10 (FR-MAPN-02, -03, -05–14, -23–26; #476). **Built by `fix/mapn-core`: server and shared only.** Shapes: `@shared/map-notes/schemas`; events: `@shared/events/map-notes`; server: `src/server/features/map-notes/`. Columns: [data model §164](../data-model/164-map-notes-and-traps.md#164-map-notes-core-fixmapn-core).

**Record type**

| Type | Scope | `sceneOf` | DM | Player | FR |
|---|---|---|---|---|---|
| `map-note` | scene, `dmWindow: "active-scene"` | `sceneId` (a battle scene's or an overview's ID) | The shown scene's or overview's in the snapshot; others with `sync.loadScene` | Not `hidden`, on the shown scene or overview (the scene gate, resolver as §190). `full` record. Show = `upsert`, Hide = `delete`. Fog plays no part (FR-MAPN-12) | FR-MAPN-11, -13 |

**Intents** (WS; roles DM and player; IDs and time from `ctx`; another campaign's scene, note or asset → `not_found`). A player's checks run in this order: the note or scene must be one they see (not hidden, on the shown thing), else `not_found`, the same as an unknown ID, on **every** intent (MAPN §11); then DM-only fields and ownership, else `forbidden`.

| Intent | Payload | Rule | Event | FR |
|---|---|---|---|---|
| `mapn.place` | `{sceneId, x, y, title, text?, icon?, hidden?, imageAssetIds?}` → `{noteId}` | Battle scene or overview of the campaign. Player: the shown one only, else `not_found`; `hidden` or `imageAssetIds` sent at all (even `false` / `[]`) → `forbidden`. Bounds below. Caps below. `assets.require` per image. DM: `hidden` defaults to **true**; player: always false. `authorPlayerId` = the player or null (DM), `authorName` = their name now, or "DM" | `MapNotePlaced` | FR-MAPN-01–04, -08–10, -14, -25 |
| `mapn.update` | `{noteId, title?, text?, icon?, imageAssetIds?}` | Player: own note only (`forbidden`); `imageAssetIds` → `forbidden`. DM: any note, pictures on a player's note too. No change → ack, no event | `MapNoteUpdated` | FR-MAPN-05, -14 |
| `mapn.move` | `{noteId, x, y}` | Who may edit may move. Bounds of the note's scene or overview. Same point → no event | `MapNoteMoved` | FR-MAPN-02, -06 |
| `mapn.setHidden` | `{noteId, hidden}` | DM notes only: a player's note → `invalid`. A player: `not_found` for a note they can't see, else `forbidden`. Same state → no event | `MapNoteVisibilitySet` | FR-MAPN-09, -10, -13 |
| `mapn.delete` | `{noteId}` | Player: own only. No Recycle bin, no undo | `MapNoteDeleted` | FR-MAPN-07 |

- **Bounds** (FR-MAPN-02): `x`, `y` ≤ 2 decimals within ±16384 (zod). Battle scene: inside the map rectangle in grid units, edges included: `0 ≤ offsetX + x × cell ≤ mapWidth`, likewise `y` (= `0 ≤ x ≤ columns` with no grid offset); else `invalid` "Outside the map". Overview: ±16384, as items.
- **Text** (FR-MAPN-03): title trimmed, 1–60 code points, no control characters; text 0–1,000 code points, CR LF / CR stored as LF, no other control characters. Icons: `pin` (default), `star`, `danger`, `question`, `flag`, `eye`. Pictures: 0–4, none twice.
- **Caps** (FR-MAPN-08), DM notes (`authorPlayerId` null) and player notes counted apart: ≤ 100 of each per scene or overview → `conflict` "This map has 100 notes"; ≤ 2,000 of each per campaign → `conflict` "This campaign has 2,000 notes". A player's refusal never depends on the DM's notes.

**Events** `MapNotePlaced`, `MapNoteUpdated`, `MapNoteMoved`, `MapNoteVisibilitySet`, `MapNoteDeleted`: `{sceneId, noteId}`. All logged; none undoable. No listener: nothing in the game log, recap, stats or notifications (FR-MAPN-26).

**Seams**

| Where | Change | Rule | FR |
|---|---|---|---|
| `scenes-map/scene-hooks.ts` | + `mapNotesSceneHook` (`map-notes.scene-notes`) | `deleting`: deletes the scene's notes (no FK: `scene_id` names either kind); rows join `SceneDeleted`. `duplicated`: copies the DM's notes (new IDs, `hidden`, text, pictures, author name kept), players' stay; the campaign's DM-note cap → `conflict`; rows join `SceneDuplicated` | FR-MAPN-23, -24 |
| `ovw.delete` / `ovw.duplicate` | the same through `map-notes/lifecycle.ts` | Rows join `OverviewDeleted` / `OverviewDuplicated` | FR-MAPN-23, -24 |
| `ASSET_USE_KINDS` | + `map note`, after `compendium entry` | A note's `imageAssetIds`; name = the note's title. Blocks `assets.delete`, listed by `assets.uses` | FR-MAPN-14 |

**CON-44** (measured, `FR-MAPN-08 CON-44`, bundle `map-notes` with Town at both caps: 100 DM notes with 60-char titles, 1,000-char text and 4 pictures, 100 player notes the same without pictures): widest row 1,495 B (the spec's ≤ 1.3 KB estimate was low by the IDs and keys); the 200 notes 295,761 B for the DM and each player; snapshot DM 299,226 B, player 296,433 B, under the ceilings (DM 1.5 MiB, players 512 KiB). Real play (≈ 20 short notes) a few KB.

**Fixtures** (MAPN §13): units `mapn-trap` (DM, hidden, Town (12.5, 8.5), "Pressure plate", `danger`), `mapn-mill` (DM, shown, Phandalin overview (1450, 380.5), "The Old Mill", `star`, pictures `battlemap` + `wolf`), `mapn-player` (as `player-1`, Town (6, 4), "Locked chest", `question`); bundle `map-notes` = `base` + `player-2`, `images`, `char-mira`, `town` (active), `ovw-phandalin` (not shown) + the three units. Test helper `map-notes/testing.ts` `insertNotes` fills a scene to a cap.

## 214. Traps core (build/traps)

From [traps](../specs/traps.md) §6, §8, §9 (FR-TRAP-01, -03, -04, -07–12, -14, -16; #483). **Built by `build/traps` slice S1: server, shared, fixtures; no UI.** Shapes: `@shared/traps/outcome` (outcome, `dicex.applyOutcome`, the stamp, `outcomeAmount`, `outcomePreset`, `outcomeResult`, `outcomeText`), `@shared/traps/outcome-kind` (log kind), `@shared/traps/trap` (`Trap`, the map-note intents with `trap`); event `@shared/events/dice-extras`; server `dice-extras/apply-outcome.ts`, `map-notes/`. Columns: [data model §165](../data-model/164-map-notes-and-traps.md#165-traps-core-buildtraps). The shared files sit in `src/shared/traps/`, not `dice-extras/`: the log kind is in the clients' initial chunk, and DICEX's initial budget (15 KB gz, FR-DICEX-22) has no room left.

**Outcome on a roll request** (amends §`dicex.request`, FR-DICEX-74)

| Field | Shape | Rule | FR |
|---|---|---|---|
| `outcome?` | `{damage: {expression, type} \| null, onSuccess: "half" \| "none", condition: {key, level?} \| null}` | Strict zod. One of `damage`, `condition`. `expression`: FR-DICE-01 grammar with at least one die, ≤ 20 characters (trimmed); `type`: a damage type or null. `condition.key`: a CBTX condition; `level` 1–6 iff `exhaustion`. Needs a `dc` (else `invalid` "An outcome needs a DC", path `dc`). Any roll kind | FR-TRAP-01 |

- `roll-request` record gains `outcome` (null = none) and `applied` (null = not applied). DM only as before (`audience: "dm"`): no player snapshot key, frame or load; prompts (`roll-request` notification) unchanged, never carry it (FR-TRAP-03).

**Intent** (WS, DM)

| Intent | Payload → result | Rule | Event | FR |
|---|---|---|---|---|
| `dicex.applyOutcome` | `{requestId, damageTotal?, damageEntryId?, rows: [{characterId, save: "full" \| "half" \| "none", defense: "normal" \| "half" \| "none" \| "double", condition: bool}]}` (1–12 rows, unique) → `{applied}` | Unknown / other campaign → `not_found`. No outcome → `conflict` "This request has no outcome"; applied → `conflict` "Already applied"; not closed → `conflict` "Close the request first". Every row a target, every target whose PC still exists has a row (a deleted PC's row is skipped), `condition` only when the outcome has one, else `invalid`. A ticked condition already active on the PC is skipped (exhaustion: only a higher level lands) and its line names no condition. Damage: `damageTotal` (typed) or `damageEntryId` (its total, Σ item totals), never both (`invalid` "Send a damage total or a roll, not both"); an outcome with damage needs one (`invalid` "Roll or type the damage"); an outcome without damage takes neither (`invalid` "This outcome has no damage"). `damageEntryId`: a `roll` entry (`invalid` "Not a roll"), DM-rolled (`invalid` "Use a DM roll"), not undone or rerolled (`conflict`), total ≤ 9,999 (`invalid`). A player → `forbidden` (DM-only intent, as every DM intent; spec §11's `not_found` covers a request ID the player names elsewhere) | `RequestOutcomeApplied {requestId}` | FR-TRAP-04, -07, -08, -10, -11 |

**Apply, one transaction** (order matters):

1. Condition rows: one `addEffects` call (CBTX `cbtx.addEffect`'s body) for every ticked row: no duration; one already there is skipped (FR-CBTX-04); an incapacitating one ends concentration (FR-CBTX-11). It emits its own `EffectsAdded` first: conditions are **not** in `RequestOutcomeApplied`'s changes (spec §9 lists them there; integrator ruling).
2. Per row: amount = `outcomeAmount(total, save, defense)` = ⌊⌊total × save⌋ × defense⌋ (Half rounds down at each step; Double after Half). Amount > 0 → `hpRules.apply` (kind damage, `hpChangeId` null): temp HP first, 0 HP and death-save failures, concentration ends at 0 or a card is due. No combat card, no `hp_change` row, in or out of combat (FR-TRAP-11).
3. Per row one `dicex.outcome` line (below).
4. `damageEntryId` and results `public` and the line not seen by players → `public: true`, `audiencePlayerId`, `hiddenFrom` null (its change joins the event), unless the roll is guarded (made as a hidden or renamed monster, `rollGuarded`, #367: stays DM only). Results `hidden` → the line is left as rolled. A line players already see is never hidden.
5. `applied = {at, damageTotal (null without damage), damageEntryId, rows: [{characterId, save, defense, condition, amount}]}` (skipped PCs absent).
6. `RequestOutcomeApplied` (`roll-request` upsert, `entity` upserts, lines, the revealed roll); then `hpRules.after` per damaged PC: concentration cards follow the event, as `char.adjustHp`.

**Log kind** `dicex.outcome` (registered in `kinds.ts`): payload `{requestId, characterId, label, result: "saved" | "failed" | "declined" | "missed", amount (null = no damage), damageType, save, saveChanged, defense, defenseLabel, condition}`, `dmPayload {defenseLabel}`; `actorName` = the PC's name; no rolls; category `damage` (or `other` without damage). Line: "Pressure plate: Mira takes 7 piercing (saved, Half (Fire Ward)) · prone": the result ("no roll" for missed), the save only when it differs from the preset (FR-TRAP-06: "half damage", "no damage", "full damage"), the defense when not Normal with the PC's defense label (`defenseFor`) when the DM's defense equals that preset. A label behind which any effect is secret or hidden goes to `dmPayload` only (players read "Half"). **Audience** (FR-TRAP-09): results public → `{public: true}`; hidden → DM + the PC's player now (`audiencePlayerId`), DM only without one.

**Trap on a DM map note** (amends §213)

| Intent | Change | Rule | FR |
|---|---|---|---|
| `mapn.place` | + `trap?: Trap \| null` | `Trap` = `{roll, dc (1–40), dcShown, mode, results, outcome}` (FR-DICEX-74 fields minus targets and label; strict, outcome required). A player sending `trap` at all (even null) → `forbidden`. Absent / null = none | FR-TRAP-12, -13 |
| `mapn.update` | + `trap?: Trap \| null` | Null clears. A player → `forbidden`; the DM putting one on a player's note → `forbidden` (null there is a no-op). Same trap → no event | FR-TRAP-12, -13 |

- `map-note` record gains `trap` (DM: `Trap | null`). **Players**: a shown note is now `redacted` (was `full`): every field but `trap`, the key absent (FR-TRAP-14). A trap-only change is `same` for players: no frame.
- Scene duplicate (`mapNotesSceneHook`) and overview duplicate copy `trap` with the DM notes (FR-TRAP-16).

**Event** `RequestOutcomeApplied {requestId}`: logged, not undoable. No listener.

**CON-44** (`FR-MAPN-08 FR-TRAP-14 CON-44`, the map-notes cap harness with the widest trap, 279 B, on every DM row): widest row 4,786 B (4,507 B without); DM snapshot 929,526 B (+27.9 KB for 100 traps), player snapshot 896,433 B, unchanged. Roll requests: outcome ≤ 200 B, `applied` ≤ 12 rows × ≈ 90 B per request, DM only, in the 15-row window (≈ 20 KB at most).

**Fixtures** (TRAP §13): units `traps-brakka` (character "Brakka", owner `player-2`, HP 55, DEX 12, temp HP 5; MOD's `char-brakka` is player-1's), `traps-mira` (campaign preset "Fire Ward", resistance fire, applied to Mira; Mira concentrating on "Bless" as player-1), `traps-hall` (battle scene "Trap Hall", map `battlemap`, Mira (3, 6) and Brakka (4, 7), active, unfogged), `traps-notes` (hidden DM notes "Pressure plate" (6.5, 6.5): DEX save DC 15 shown, results public, 2d10 piercing, half, prone; "Fire jet" (10.5, 4.5): DEX save DC 13, 3d6 fire, half; `TRAPS` exports both), `traps-request-closed` (the Pressure plate sent to Mira and Brakka with label "Pressure plate"; Mira answered as player-1 with physical dice, 15 + 2 = 17, saved; Brakka declined as player-2: closed, not applied). Bundles `traps` = `base` + `player-2`, `images`, `char-mira`, `traps-brakka`, `traps-mira`, `traps-hall`, `traps-notes`; `traps-apply` = `traps` + `traps-request-closed`.
