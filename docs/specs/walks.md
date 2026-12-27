---
title: Walks
prefix: WALK
status: complete
owner: build-token-walk
phase: post-mvp
---

# Walks

> Five-minute read. Asked for by the DM, 2026-12-27 ([#505](../decisions-log.md)): the party went across Neverwinter, something was to happen on the way, and the miniature had to be dragged there bit by bit.

## 1. Summary

- Right-click a miniature or token → **Walk to…** → click where. It walks there with a waddle, on everyone's screen.
- Ctrl- or Shift-click adds stops on the way. Several selected ones walk in formation.
- **Pause** when something happens, **Resume** after, **Stop here** to end it.

## 2. Scope

- Miniatures on an [overview](overview-scenes.md), tokens on a [battle map](scenes-map.md). DM only.
- Picking the path, the walk itself, its bar, its look.

## 3. Goals

- Travel can be told at the pace of the story, with one click to interrupt it.
- Players see the walk, never where it leads.

## 4. Non-goals

- Finding a way around walls: the path is straight between the points, and the DM's walks pass walls as the DM's drags do.
- Players starting walks. Single file. A destination mark for players.

## 5. User stories

- As the DM, I want to send the party to a place and talk while they walk.
- As the DM, I want to stop them halfway because something jumps out.
- As a player, I want to see our miniatures travel, not jump.

## 6. Functional requirements

**Picking**

| ID | Requirement | Notes |
|---|---|---|
| FR-WALK-01 | **Walk to…** in the DM's menu of a miniature (not a locked one) or token, for the whole selection it is in. A click on the canvas is the end: they set off. Esc and Cancel drop the pick. | The one right-clicked leads: it goes to the point |
| FR-WALK-02 | Ctrl-, ⌘- or Shift-click adds a **stop** and keeps picking, ≤ 50 points. **Go** or Enter walks to the last stop, Backspace takes it back. A dotted line shows the path. | |
| FR-WALK-03 | **Speed** 0.25×–4× in steps of 0.25, in the pick's bar and the walk's; remembered per browser. 1× = its own width a second on an overview, 2 cells a second on a battle map. A change counts from the next leg. | |
| FR-WALK-04 | **Formation:** everyone moves by the same amount. Refused where anyone would leave the map or the overview. | DM, #505 |

**Walking**

| ID | Requirement | Notes |
|---|---|---|
| FR-WALK-05 | The server walks them in **legs**, each an ordinary saved move: about 400 ms on an overview, ending on every stop. A DM's refresh or lost connection changes nothing. | |
| FR-WALK-06 | On a battle map a leg is one cell; a diagonal takes √2 as long. Fog, vision, auras and mirrors follow each cell. | |
| FR-WALK-07 | In a fight the cells count as walked: feet and trail as for a drag. | |
| FR-WALK-08 | Each leg is announced to those who see the member before and after it. A hidden one's legs go to the DM only. | |
| FR-WALK-09 | The walk and its path are the DM's only. | |
| FR-WALK-10 | **Pause** and **Resume** in a bar beside the tool rail, one row per walk on the map on screen. | |
| FR-WALK-11 | **Stop here** ends the walk; they stay where they are. | |
| FR-WALK-12 | Someone moved, locked or deleted leaves the walk; the others go on. The DM's drag takes it out as it starts, a player's when it lands. A new walk takes its members out of the old one. The last one out, or a deleted scene, ends it. | |
| FR-WALK-13 | After a server restart every walk is paused where it was. | |

**Look**

| ID | Requirement | Notes |
|---|---|---|
| FR-WALK-14 | Between legs each client **glides** them, without a drag line. Any other move jumps as before. | |
| FR-WALK-15 | **Waddle:** the art tips ± 9° on its foot and hops 7% of its side; name, bars and rings stay still. Not at Map effects **Still** or **Off** ([Spell FX](spell-fx.md)). | |

## 7. UI/UX notes

[Visual direction](../design/visual-direction.md); no styling of its own.

- **DM:** the pick's bar stands where a tool's does; the walk's bar takes that spot, or the one under a tool's bar.
- **Player:** no control and no path, only the walk.
- **Disconnected:** the bar's buttons are off.

## 8. Data model

[Data model §173](../data-model/173-walks.md): one table, `walk`.

## 9. API & events

[Protocol §228](../protocol/228-walks.md).

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Start, pause, resume, stop, speed | yes | no | role |
| Move their own while it walks | yes | yes | as any move; it leaves the walk |

## 11. Edge cases & failure modes

- **DM or player disconnects:** the walk goes on; who returns sees them where they are.
- **Server crash:** each leg is one transaction; FR-WALK-13.
- **The map changes under a walk** (a step can't be made): the walk ends where they stand.
- **A walk on a scene not on screen** goes on.

## 12. Performance & bandwidth

- One signal and one move event per leg and viewer: 2–3 legs a second at 1×, however many walk. Nothing in the first snapshot but the DM's walks.

## 13. Test plan

| Level | What | Fixtures |
|---|---|---|
| Unit | Legs, glide, pick, bounds, speed | — |
| Integration | Both kinds over sockets: FR-WALK-03 – -13, nothing of a path in a player's frames | `overview-scenes`, `spell-fx` |
| E2E | `overview-walk.e2e.ts`, `token-walk.e2e.ts`: both screens | the same |

**Browser walkthrough:** `overview-scenes` → right-click Mira → Walk to… → Ctrl-click, click → Pause, Resume, Stop here. The player sees a waddling Mira and no dots.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [Overview scenes](overview-scenes.md), [Scenes & map](scenes-map.md) | Their moves, menus and tools | complete |

## 15. Open questions

None.

## 16. Out of scope

- Patrols and loops, walks started by a trigger, walks over MCP.
