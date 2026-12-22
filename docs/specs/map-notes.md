---
title: Map notes
prefix: MAPN
status: complete
owner: spec-map-notes
phase: post-mvp
---

# Map notes

> **Amended 2026-12-17 ([#483](../decisions-log.md), [traps](traps.md)):** a DM note may carry a **trap** (a stored roll request with an outcome), never sent to players; the card and pin menu get **Spring trap**. The non-goal "notes that trigger anything" stays: springing is the DM's click. `mapn.place` / `mapn.update` gain `trap?`; MapNote gains `trap`.

> **Amended 2026-12-17 ([#478](../decisions-log.md)):** note text is **Markdown** (the compendium's markdown-lite, gaining `#` headings and `1.` lists), shown rendered with a per-browser **Rendered / Raw** toggle; text up to **4,000** characters; a player's worst case over CON-44 accepted. FR-MAPN-03, -16, -19 amended; new FR-MAPN-27–30.

> Five-minute read. Asked for by the DM in conversation, 2026-12-17. Decided by the DM then: **only the DM adds pictures** (player notes are text only; no player uploads, [FR-ASSET-27](assets-pipeline.md#6-functional-requirements)); **a shown note ignores fog** (the DM controls it by hiding it); **hovering a pin shows its first picture large**, and in an open card each thumb on hover (OQ-MAPN-06). Every open question was then decided by the DM, each as suggested (§15); complete ([#476](../decisions-log.md)).

## 1. Summary

- A **map note** is a pin at one point on a battle scene or an overview. It has a title, short text and, from the DM, pictures.
- **Player notes** are seen by everyone at the table. **DM notes** start hidden; the DM shows them when they choose.
- Hovering a picture shows it large; a click opens the existing lightbox.

## 2. Scope

- Place, edit, move and delete map notes on battle scenes and overviews, from a **Note** tool in both clients.
- DM notes: Hidden (default) / Shown. Player notes: always shown.
- Up to 4 pictures per note, DM only, through the existing `ImageAttach` control.
- Pins show their title on the map. A hover peek, and a note card on click.
- `[[Title]]` links in the text open that [linked note](linked-notes.md).
- A pin icon picked from a small set.

## 3. Goals

- The DM pins traps and puzzles where they are, private until revealed.
- The DM marks places for the players, on an overview or a battle map, with a picture of the place.
- Players mark the map for themselves ("Secret door?", "We came from here") without asking the DM.

## 4. Non-goals

- Private player notes. Every player note is seen by everyone at the table.
- Player uploads. Player notes carry text only (DM, 2026-12-17).
- Fog on notes. A shown note shows everywhere on its scene (DM, 2026-12-17).
- Shapes, areas or drawings. A note is one point. Freehand drawing stays out ([#21](../decisions-log.md)).
- Live co-writing inside a note. Long or shared writing goes in a linked note.
- Notes that trigger anything (rule triggers, reminders). A DM-sprung [trap](traps.md) is the DM's click, not a trigger (#483).

## 5. User stories

**DM**
- As the DM, I want to pin "Pressure plate: DC 15 Perception" on the corridor, so I don't have to remember it, and the players don't see it.
- As the DM, I want to show a pin "The Old Mill" on the region overview with a sketch of the mill, so the players can hover it and see where they're heading.
- As the DM, I want to reveal a puzzle's clue note once they find it.

**Player**
- As a player, I want to drop "Locked chest, come back with a key" on the map, so the party remembers it next session.
- As a player, I want to hover the DM's pin and see the picture big without opening anything.

**DM (#478)**
- As the DM, I want to paste a loot or trap table in Markdown and see it as a table, and switch to the raw text when I want to copy or fix it.

## 6. Functional requirements

**Placing and editing**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-01 | **Map note tool** *(#482; was "Note", renamed so it isn't confused with [linked notes](linked-notes.md))* in the tool rail of both clients, on battle scenes and overviews. A click on the canvas opens the note form at that point. Enter in the title or **Save** sends `mapn.place {sceneId, x, y, title, text, icon, hidden?, imageAssetIds?}`. Esc cancels. *(#481)* Once a new note is saved, the rail goes back to **Select** (was: the tool stays on). | Tool registries: [FR-SCN-06](scene-tools.md#6-functional-requirements), overview tools ([ADR-0075](../architecture/adr/0075-overview-scenes.md)) |
| FR-MAPN-02 | **Position:** `x, y` real, ≤ 2 decimals. Battle scene: grid units, inside the map (0 ≤ x ≤ columns, 0 ≤ y ≤ rows), as kept templates. Overview: overview units, ±16384, as overview items. Not snapped. Out of bounds → `invalid`. | |
| FR-MAPN-03 | **Title** 1–60 characters, one line, trimmed. **Text** 0–4,000 characters *(#478; was 1,000)*, Markdown (FR-MAPN-27), stored exactly as typed. Longer writing goes in a linked note (FR-MAPN-16). | |
| FR-MAPN-04 | **Icon**: `pin` (default), `star`, `danger`, `question`, `flag`, `eye`. Drawn in the author's colour (`player.color`, or `campaign.dmColor` for the DM). | [FR-CAMP-23–29](campaign-management.md#6-functional-requirements) |
| FR-MAPN-05 | **Edit:** the note card's **Edit** opens the same form, filled in; Save sends `mapn.update {noteId, …changed fields}`. A player may edit and delete their own notes. The DM may edit and delete any note. | |
| FR-MAPN-06 | **Move:** with the Select tool, drag a pin. The drop sends `mapn.move {noteId, x, y}`. Who may move = who may edit (FR-MAPN-05). No live drag preview for others; the pin jumps on commit. | |
| FR-MAPN-07 | **Delete:** the card's **Delete**, with a confirm. No Recycle bin, no undo. | |
| FR-MAPN-08 | **Caps, counted apart:** per scene or overview ≤ 100 DM notes and ≤ 100 player notes; per campaign ≤ 2,000 of each → `conflict` "This map has 100 notes". So players can't fill the DM's room, and a refusal never tells a player how many hidden notes exist. | As props |

**Who sees what**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-09 | **DM notes** have `hidden`, **true by default**. The form has a **Shown to players** switch (off); the card and the right-click menu have **Show to players** / **Hide from players** (`mapn.setHidden {noteId, hidden}`). | |
| FR-MAPN-10 | **Player notes** are never hidden: every player of the campaign and the DM see them. A player can't send `hidden`. | |
| FR-MAPN-11 | A player gets a note iff it isn't hidden and its scene or overview is the one shown (the scene gate). A hidden note, its text and its image IDs never reach a player, on snapshots or live events. | [Protocol scene gate](../protocol/README.md) |
| FR-MAPN-12 | **Fog doesn't apply.** A shown note shows wherever it sits, under fog or not, explored or not. | DM 2026-12-17 |
| FR-MAPN-13 | Hide → the note leaves every player's client (`delete`); Show → it arrives (`upsert`), within 1 s. | Transition matrix |

**Pictures**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-14 | **DM only:** the form shows `ImageAttach` (upload, paste, drop, From library) for up to 4 images, in the DM client only. The DM may add pictures to any note, a player's included. Players' forms have no picture control; a player's `imageAssetIds` → `forbidden`. An upload from a note is tagged **Handouts** (context `handout`, OQ-MAPN-03). An image used by a note can't be deleted and lists the note under **Used in**. | [FR-ASSET-20–27, -64](assets-pipeline.md#6-functional-requirements) |
| FR-MAPN-15 | **Hover a picture → larger view** *(decided, OQ-MAPN-06)*: hovering a pin for 300 ms shows the peek (FR-MAPN-19) with the **first picture large**, its `display` copy fitted to 320 × 320 px. In the open card each picture is a 64 px `thumb` tile; hovering one for 300 ms shows its `display` copy in a floating preview beside the card, fitted to 60 vw × 60 vh, gone when the pointer leaves. A click on a tile opens the compendium's lightbox (Prev / Next, Esc). Touch: a tap opens the lightbox. Loading and error states per FR-ASSET-16. | Lightbox: [FR-CMP-51](compendium.md#6-functional-requirements) |

**Markdown** (#478)

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-27 | Note text renders with the compendium's **markdown-lite**, the one parser and renderer ([FR-CMP-26](compendium.md#6-functional-requirements)): paragraphs, `**bold**`, `*italic*`, `- ` lists, pipe tables, `> ` quotes, plus, new for both (#478), `#` / `##` / `###` **headings** and `1.` **numbered lists**. Text nodes only, never HTML; `[label](url)` shows its label and the url never renders. Anything else stays literal text. | No second parser, no dependency |
| FR-MAPN-28 | **Rendered / Raw** toggle on the note card (`mapn-text-mode`), **Rendered by default**, one choice per browser per campaign for every note. Raw shows the text exactly as stored, monospace, line breaks kept, selectable for copy. The peek is always rendered. The form's text field is always raw. | |
| FR-MAPN-29 | **Tables:** the card widens to fit a table, up to 560 px; a wider table scrolls sideways inside the card. Cells keep their inline styling and dice. | |
| FR-MAPN-30 | **Dice:** dice terms in rendered text ("2d6", "1d20 + 3") are clickable through `DiceText`, as compendium text. A roll from a map note is labelled **"Map note"** (never the note's title) and follows normal roll visibility. | As FR-NOTES-23 |
| FR-MAPN-31 | *(#480, #481)* **The note form and the note card move and resize.** Drag by the header (or the panel's padding) to move; drag the bottom-right grip to resize: form 320–800 px wide and ≥ 240 px tall, card 260–800 px wide and ≥ 160 px tall, never past the viewport's edge. Moved or resized, a panel keeps its corner (only nudged to stay on screen) and stays put while the form's point changes; the text area takes the extra height. Kept per browser: the form's size, the card's width. A moved card's **Edit** opens the form where the card is. | |

**Links**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-16 | **Player notes only** *(#478: linked notes are the players' notebook; DM notes don't link to them, `[[…]]` there stays literal text)*: `[[Title]]` in a player note's text shows as a link chip in the rendered view (in Raw, as typed), looking like [linked notes'](linked-notes.md#6-functional-requirements) (FR-NOTES-07, -09). A click opens that note in the Notes window; a missing one shows dotted and does nothing. Typed by hand; no `@` picker in this form. | New work: linked notes' chips live in its CodeMirror editor; this is a read-only chip in plain text |

**On the map**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-17 | **Pin:** a 28 px icon, **the same size on screen at any zoom**, its tip at `x, y`. The title shows beside it, cut at 24 characters with "…". A hidden DM note is drawn in hidden styling. A note with pictures shows a small picture badge. | |
| FR-MAPN-18 | **Layer:** battle scenes: registry entry `mapn-notes`, order 46, in the existing Konva layer `top` (no new Konva layer: the canvas keeps ≤ 4, [FR-MAP-29](scenes-map.md#6-functional-requirements)): above fog, tokens and token labels, below template labels, drawing previews and pointers. Overviews: above every item. | [FR-SCN-02, -59](scene-tools.md#6-functional-requirements) |
| FR-MAPN-19 | **Hover a pin → peek:** title, author, the first picture large (FR-MAPN-15), then the **whole** rendered text *(#480; was cut to about 4 lines)*, in a box at most min(60vh, 480 px) tall that scrolls. The pointer may move from the pin onto the peek (it waits 250 ms after leaving the pin) to scroll it; leaving both hides it. **Click → note card:** the whole text, all pictures (FR-MAPN-15), author and last edit, and Edit / Delete / Show-Hide where allowed. One card open at a time; Esc or a click on the map closes it (once moved or resized, only Esc or ×, #481). | |
| FR-MAPN-20 | **Right-click a pin** (long-press on touch): Open, Edit, Show / Hide (DM), Delete, where allowed. The layer's `contextMenu` is marked `first`, as kept templates under the AoE tool ([FR-SCN-58](scene-tools.md#6-functional-requirements)), so a pin goes ahead of the token menu (DM) and of "nothing" on a token (player), under every tool. Elsewhere [FR-MAP-71](scenes-map.md#6-functional-requirements)'s order is unchanged. | Seam with FR-MAP-71; OQ-MAPN-07 |
| FR-MAPN-21 | **Hide pins locally:** a **Show map notes** switch (per browser per campaign, on by default) hides every pin for that person only. DM: in the Layers popover; the existing **DM-only items** switch also hides hidden notes. Player (no Layers popover): in the Map note tool's panel. | |
| FR-MAPN-22 | **Map variants:** a note belongs to its scene and shows on every variant ([map-variants](map-variants.md)). | |

**Lifecycle**

| ID | Requirement | Notes |
|---|---|---|
| FR-MAPN-23 | Deleting a scene or an overview deletes its notes, in the same transaction. | |
| FR-MAPN-24 | Duplicating a scene or an overview copies its DM notes, hidden state kept; players' notes stay behind. *(OQ-MAPN-02)* | Adds to [FR-MAP-04](scenes-map.md#6-functional-requirements), [FR-OVW-03](overview-scenes.md#6-functional-requirements): OQ-MAPN-07 |
| FR-MAPN-25 | A player removed from the campaign leaves their notes; the card names them as they were. The DM can delete them. | |
| FR-MAPN-26 | Every intent is a command: one transaction, an event-log line, a domain event. Nothing goes to the game log, recap, stats or notifications. New table only: a DB without it boots, and it starts empty. | AGENTS §3, `upgrade:check` |

## 7. UI/UX notes

Reference [visual-direction](../design/visual-direction.md). The kit's Popover, Card, Switch, Input, Textarea and the existing lightbox; pin colours are the person colours. Nothing new but the six icons.

```text
          ● The Old Mill  [img]
          │
   ┌ The Old Mill ───────────── DM · Shown ┐
   │ Abandoned since the flood. Ask Hilda  │
   │ about the key. See (Hilda).           │
   │ [thumb] [thumb]    hover → large view │
   │ [Edit] [Hide] [Delete]                │
   └───────────────────────────────────────┘
```

- **Form:** title, text, icon picker; DM only: **Shown to players** switch (off) and the picture slots. Save, Cancel.
- **States:** empty map: nothing. Disconnected: the Map note tool, Save, drag and menus are off (`live` needed); an open form keeps its text until sent or cancelled. Image loading / error: as FR-ASSET-16.
- **DM view:** every note; hidden ones in hidden styling with "Hidden" on the card.
- **Player view:** shown DM notes and every player note; Edit / Delete only on their own.
- **Touch:** long-press a pin = right-click; tap = open card.
- **Test IDs:** `mapn-tool`, `mapn-pin` (canvas node name, id = note ID), `mapn-peek`, `mapn-card` (+ `data-record-id`), `mapn-edit`, `mapn-delete`, `mapn-visibility`, `mapn-image` (+ `data-record-id` = asset ID), `mapn-image-preview`, `mapn-link` (+ `data-title`), `mapn-form-title`, `mapn-form-text`, `mapn-form-icon`, `mapn-form-shown`, `mapn-form-save`, `mapn-layers-switch`.

## 8. Data model

| Entity | Field | Type | Notes |
|---|---|---|---|
| MapNote | id, campaignId | ID, ID → Campaign | |
| | sceneId | ID | A battle scene's or an overview's ID; deleted with it (FR-MAPN-23) |
| | seq | int | Drawing order |
| | x, y | real, ≤ 2 dp | FR-MAPN-02 |
| | title | text 1–60 | |
| | text | text 0–4,000 | Markdown, stored as typed (#478) |
| | icon | `pin` \| `star` \| `danger` \| `question` \| `flag` \| `eye` | |
| | authorPlayerId | ID → Player \| null | Null = the DM |
| | authorName | text | Kept for FR-MAPN-25 |
| | hidden | bool | Always false on a player note |
| | imageAssetIds | JSON leaf: ID[] ≤ 4 | Asset references; `assets.require` on write |
| | createdAt, updatedAt | ISO | From `ctx.clock` |

- **Relations:** one scene or overview, many notes. A note references 0–4 assets.
- **Derived values:** none on the server. The client measures the title for hits.
- **Persisted runtime state:** none. Client only: the open card, the Layers switch, the form's unsent text.

## 9. API & events

**REST:** none. Uploads use the existing asset route (DM).

**WS intents**

| Intent | Who | Validation / ownership |
|---|---|---|
| `mapn.place {sceneId, x, y, title, text, icon, hidden?, imageAssetIds?}` → `{noteId}` | DM, player | Scene or overview of the campaign; a player only on the shown one, else `not_found`. Caps. Player with `hidden` or images → `forbidden` |
| `mapn.update {noteId, title?, text?, icon?, imageAssetIds?}` | DM; player on own | As above. Another's note → `forbidden`; a hidden one → `not_found` |
| `mapn.move {noteId, x, y}` | DM; player on own | Bounds (FR-MAPN-02). A hidden note → `not_found` |
| `mapn.setHidden {noteId, hidden}` | DM, DM notes only | A player's note → `invalid` |
| `mapn.delete {noteId}` | DM; player on own | A hidden note → `not_found` |

**WS events**

| Event | Payload | Visibility rule |
|---|---|---|
| `MapNotePlaced`, `MapNoteUpdated`, `MapNoteMoved`, `MapNoteVisibilitySet`, `MapNoteDeleted` | `{sceneId, noteId}` | Record type `map-note`, scope `scene`, `sceneOf` = `sceneId`, `dmWindow: "active-scene"`, as `overview-item`: the sync resolver already treats the shown overview as the active scene and `provideSceneCampaign` answers overview IDs ([protocol §190](../protocol/190-overviews-and-map-variants.md#190-overview-scenes-core-fixovw-core)). DM: all. Player: FR-MAPN-11 |

All logged; none undoable.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Place a note | Any scene / overview | The shown one only | Role + scene gate |
| Edit, move, delete | Any note | Own notes | `authorPlayerId` |
| Show / hide | DM notes | No | Role |
| Add pictures | Any note | No | Role |
| See | Everything | Shown DM notes + all player notes, shown scene only | Visibility fn |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** the snapshot holds the shown scene's visible notes; an open card whose note was hidden or deleted meanwhile closes. An open form keeps its text; Save works again once `live`.
- **DM disconnect / reconnect:** same; other scenes' notes come with `sync.loadScene`.
- **Server crash mid-action:** each intent is one transaction; an image uploaded before a crashed `mapn.place` stays an unused library image.
- **Concurrent edits:** last write wins per field. The DM hides a note as a player opens it → the card closes. A player edits their note as the DM deletes it → `not_found`, toast "That map note was removed".
- **Scene switch:** players' cards close with the scene; an unsent form is dropped with a toast.
- **Invalid / malicious input:** strict zod. Another campaign's scene, note or asset → `not_found`. A player naming a hidden note's ID gets `not_found`, never `forbidden` (no existence leak).

## 12. Performance & bandwidth

- A note's row is about 500 B plus its text: ≤ 4.5 KB *(#478; measured 1,495 B at 1,000 characters, #477)*. A player can see up to 200 notes on a map (100 shown DM + 100 player): ≈ 900 KB at every cap and every note full. **Accepted by the DM as a worst case nobody reaches** (#478), like the DM snapshot's; real play is a few KB to tens of KB. The CON-44 test records the figure at the caps rather than failing on it.
- Pictures load only when a card or peek opens (`thumb`), and the `display` copy only on hover or in the lightbox. Nothing extra over the tunnel until someone looks.
- Pins are one Konva layer; 100 pins pan and zoom smoothly (walkthrough step 9).

## 13. Test plan

Isolated per worktree ([ADR-0008](../architecture/adr/0008-parallel-dev-isolation.md), [ADR-0017](../architecture/adr/0017-agent-verification-fixture-library.md)).

| Level | What | Fixtures |
|---|---|---|
| Unit | zod limits (title, text 4,000, icon, 4 images); position bounds; link chip parsing; markdown-lite headings and numbered lists (FR-MAPN-27), compendium's existing markdown tests unchanged | — |
| Integration | `map-notes.test.ts`, real socket, DM + two players, one named test per FR: hidden notes and their image IDs never reach players (snapshot and live), show / hide transitions, ownership, caps counted apart, `not_found` on every intent for a hidden note, scene gate, scene delete and duplicate, CON-44 at the cap | `mapn-trap` (hidden DM note), `mapn-mill` (shown DM note with 2 images, on an overview), `mapn-player` (player-1's note) |
| E2E (thin) | `e2e/map-notes.e2e.ts`: DM places a hidden note, player doesn't see it, DM shows it, player hovers the picture and sees the preview; player adds a note, DM sees it | bundle `map-notes` (base + `player-2` + one battle scene + one overview + the three units) |

**Browser walkthrough** (`fixtures:reset-load map-notes --profile verify`; contexts `dm`, `player-1`, `player-2`):

1. DM: the trap note shows in hidden styling; player-1 sees no pin.
2. DM: Show to players → both players see it within a second; Hide → it goes.
3. DM: place a shown note in a fogged, unexplored area → players see the pin there.
4. Show the overview: players see "The Old Mill"; hovering the pin shows its first picture large; in the card, hovering a thumb shows the large preview; a click opens the lightbox.
5. Player-1: Map note tool → "Locked chest"; player-2 and the DM see it in player-1's colour.
6. Player-2: no Edit / Delete on it; dragging it does nothing. Player-1 edits and moves it.
7. DM: deletes player-1's note.
8. Show map notes off (DM: Layers popover; player-2: Map note tool panel) hides pins for that person only.
9. 100 DM notes (test mode): pan and zoom stay smooth; the DM's 101st is refused, a player's first still goes in.
10. Disconnect player-1 mid-form, reconnect: text kept, Save works once `live`.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [scenes-map](scenes-map.md) | Canvas tool and layer registries, right-press routing (FR-MAP-71), Layers popover | complete |
| [overview-scenes](overview-scenes.md) | Overview tool registry (`overview-tools.ts`), its canvas, the scene gate for overviews | complete |
| [assets-pipeline](assets-pipeline.md) | `ImageAttach`, `assets.require`, the in-use check | complete |
| [compendium](compendium.md) | The gallery lightbox (`gallery.tsx`, already in `@ui`) | complete |
| [linked-notes](linked-notes.md) | Chip rendering and opening a note by title (FR-MAPN-16 only) | complete |
| Shared files | New table in `src/server/db/`, events, protocol record type, `docs/data-model/`, `docs/protocol/`: through the orchestrator ([AGENTS §9.9](../agents/conventions/shared-files.md#99-shared-files)) | — |

## 15. Open questions

All decided by the DM, 2026-12-17.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-MAPN-01 | Glossary: add **Map note** ("a pin at one point on a battle scene or overview, with a title, text and DM pictures; DM notes hidden until shown") | **Decided (DM, 2026-12-17): Add** | decided | Glossary, integrator |
| OQ-MAPN-02 | Does duplicating a scene copy its notes? | **Decided (DM, 2026-12-17): B.** DM notes only. Rejected: ~~A. all~~, ~~C. none~~ | decided | FR-MAPN-24 |
| OQ-MAPN-03 | Image tag for pictures uploaded from a note | **Decided (DM, 2026-12-17): A.** Handouts. Rejected: ~~B. a new "Notes" tag~~, ~~C. none~~ | decided | FR-MAPN-14, [FR-ASSET-48](assets-pipeline.md#63-sprint-6-image-search-and-tags-track-im) |
| OQ-MAPN-04 | MCP tool so an agent can place the DM's prep notes | **Decided (DM, 2026-12-17): B.** Later, not in this build | decided | [agent-api](agent-api.md) |
| OQ-MAPN-05 | Keep the icon set and `[[links]]` in the first build? | **Decided (DM, 2026-12-17): A.** Both | decided | FR-MAPN-04, -16 |
| OQ-MAPN-06 | Where does a picture show large on hover? | **Decided (DM, 2026-12-17): A.** Pin hover shows the first picture large (320 px); in the card, each thumb on hover. Rejected: ~~B. card thumbs only~~, ~~C. pin hover only~~ | decided | FR-MAPN-15, -19 |
| OQ-MAPN-07 | Amends complete specs: [overview-scenes](overview-scenes.md#7-uiux-notes) (players on an overview get a tool, a pin drag and a pin menu; today "no menus, no selection"), [scenes-map](scenes-map.md#6-functional-requirements) FR-MAP-71 (pins `first`) and FR-MAP-04 / FR-OVW-03 (duplicate copies DM notes) | **Decided (DM, 2026-12-17): A.** The integrator notes the amendment in each spec at merge | decided | overview-scenes, scenes-map, integrator |

## 16. Out of scope

- Player uploads ([OQ-ASSET-02](assets-pipeline.md#15-open-questions)).
- Notes hidden by fog or revealed by exploring.
- Notes tied to a token: that is linked notes' token notes (FR-NOTES-29).
- Comments, reactions or history on a note.
- An MCP tool for map notes (OQ-MAPN-04: later, [agent-api](agent-api.md)).
