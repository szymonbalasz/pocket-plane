# Protocol: walks

Part of the [protocol](README.md): the section index and how to add one are there.

## 228. Walks (build/token-walk)

From [walks](../specs/walks.md). Columns: [data model §173](../data-model/173-walks.md). Shapes: `src/shared/walks/schemas.ts`.

| Piece | Contract | Source |
|---|---|---|
| Record `walk`, **DM only** | `{id, campaignId, sceneId, kind: "overview" \| "map", memberIds, at, path, speed, side, state: "walking" \| "paused"}`. `at` = where the lead (first member) stands, `path` = the points ahead. A point: the lead's centre in overview units, or its top-left cell | FR-WALK-09 |
| `walk.start {kind, sceneId, memberIds 1–50, path 1–50, speed}` (DM) → `{walkId}` | Lead first. Off the map or canvas for anyone, not a miniature, already there → `invalid`; locked → `conflict`; unknown → `not_found`. Members leave their old walk | FR-WALK-01, -04, -12 |
| `walk.pause`, `walk.resume`, `walk.stop {walkId}`, `walk.setSpeed {walkId, speed}` (DM) | Over already → `not_found` | FR-WALK-03, -10, -11 |
| `walk.leave {memberIds}` (DM) | As a drag of a walking one starts; the others go on | FR-WALK-12 |
| Leg | The scene's ordinary move event (`OverviewItemsMoved`, or the token moves of a drag) with the `walk` record's change; `walk.step`, the server's own, is no intent | FR-WALK-05 – -07 |
| Signal `walk.leg {sceneId, ids, dx, dy, ms}` (server → client) | Just ahead of that event: `ids` move by `dx, dy` (units or cells), drawn over `ms`. Only the ids this viewer sees before and after; none → not sent. Lost → the move jumps | FR-WALK-08, -14 |
| Events | `WalkChanged {sceneId}`, `WalkStepped {walkId, sceneId, ms}`; not logged | |

- **Restart:** all walks → `paused` before the first client. Timers: `HubApi.later(fn, ms)`, cleared on shutdown.
- **Test IDs:** `map-token-menu-walk`, `ovw-item-menu-walk`; `walk-pick-panel`, `-speed`, `-go`, `-cancel`; `walk-bar`, `walk-row` + `data-record-id`, `data-state`, `walk-row-label`, `walk-pause`, `walk-resume`, `walk-stop`, `walk-speed` + `data-speed`; canvas nodes `walk-pick-path`, `walk-path`, `walk-pose`.
