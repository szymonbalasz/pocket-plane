# Data model: window placement, frame, toasts

Part of the [data model](README.md): the section index and how to add one are there.

## 82. Sprint 5: tool bars at home, windows pushed right (W3)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-60, [fog-of-war](../specs/fog-of-war.md#8-data-model) FR-FOG-58 and [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-55. **Built by `fix/tool-bar-spot`**: no table, column, record type or payload change. Protocol side: [protocol §104](../protocol/067-window-placement.md#104-sprint-5-tool-bars-at-home-windows-pushed-right-w3).

| State | Where | Rule | Source |
|---|---|---|---|
| Tool bar keep-out `map.toolbar` | client memory (`reportKeepOut`) | the shown tool panel's rect (incl. the fog bar's "No vision set" hint); null when no panel | [FR-MAP-60](../specs/scenes-map.md#6-functional-requirements) |
| Pushed window rect | browser layout entry (`localStorage`, #121) | written with `area` like an auto placement; never restored when the tool closes | [FR-SHELL-55](../specs/play-shell.md#6-functional-requirements) |
| `data-placed="pushed"` | client memory (`placed`) | set by a push, replaced by the next move / placement; a reload reads it as `stored` | FR-SHELL-55 |
| Last push | client memory, per tool panel | the rect last pushed for (tool, layout key): the same rect never pushes twice | FR-MAP-60 |

- **Live viewport follow:** a never-resized window at one of its type's default sizes takes the new viewport's default on a live resize (same rule as applying the entry, FR-SHELL-53), written with `area`.
- **Fixtures:** no new unit. `windows-s5` has the running encounter (player Initiative) and Goblin Ambush the W4 / W11 steps use; `session-sim-9` needs nothing extra.
- **Snapshot size** (CON-44): 0 B.

## 100. Sprint 7: window frame (FU1)

From [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-56 (OQ-SHELL-55 B), -77–81, -85–88 and [notifications](../specs/notifications.md#8-data-model) FR-NOTE-44. **Built by `fix/fu-frame`**: no table, column, record type or payload change. Protocol side: [protocol §129](../protocol/067-window-placement.md#129-sprint-7-window-frame--auto-minimise-instead-of-covering-pcs-useful-sizes-pushed-windows-return-space--focus-tooltips-fu1).

| Data | Where | Rule | Source |
|---|---|---|---|
| `WindowState.userSpot` | browser layout entry (`localStorage`, #121) | `true`, optional: set at a user move / resize end; dropped when the shell places the window; restored with a returned pre-push rect; older entries parse as absent | [FR-SHELL-56](../specs/play-shell.md#6-functional-requirements) |
| Pre-push rects | client memory (`ShellState.prePush`) | per pushed window: its rect and `userSpot` before the first push of a tool use, and the rect the push wrote; dropped on move, resize, close, minimise, reset, return, reload | [FR-SHELL-81](../specs/play-shell.md#6-functional-requirements) |
| Auto-minimised for, auto-minimise log | client memory (`autoMinimisedFor`, `autoMinimiseLog`) | the newcomer each auto-minimised window made room for; the last placement's moves | [FR-SHELL-88](../specs/play-shell.md#6-functional-requirements) |
| `WindowDef.usefulSize`, band, size table | code (registry; `size-table.ts` test data) | not sent or stored | [FR-SHELL-79](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-85](../specs/play-shell.md#6-functional-requirements) |
| Fit requests | client memory (`free-area.ts` counter) | one per Reset layout on this page | [FR-SHELL-80](../specs/play-shell.md#6-functional-requirements) |
| First content rows | client memory (`content-heights.ts` `reportFirstRow`) | per open window: its rendered top-left and its first record row's bottom; dropped when it closes or unmounts | [FR-NOTE-44](../specs/notifications.md#6-functional-requirements) |

- **Derived:** a PC for auto placement = a token with `characterId` and `ownerPlayerId` (a player character); pets and summons are not (orchestrator ruling, sprint 7).
- **Fixtures:** no new unit (pure tests on `session-sim-10`'s Goblin Ambush cells in `test-cells.ts`, pets and summons marked `companion`; the e2e reads `session-sim-10`); `session-sim-11` gets a comment line only.
- **Persisted runtime state:** only `userSpot` in the layout entry.
- **CON-44:** 0 B.

## 109. Sprint 8: one window placer (WF1)

From [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-95–119 ([ADR-0060](../architecture/adr/0060-one-window-placer.md)). **Built by `fix/placer-core`.** Browser-only; nothing on the wire.

| Data | Where | Rule | Source |
|---|---|---|---|
| `WindowState.userSize` | browser layout entry (`localStorage`, #121) | `true`, optional: set at a user resize end; the placer's target size, never shrunk or grown by it (render-only fit); kept when a displacement or zone keeps that size; cleared by Reset layout. Older entries infer it at load iff `userSpot` and the size is neither a known default nor the min | [FR-SHELL-100](../specs/play-shell.md#6-functional-requirements) |
| Displacement memory | client memory (`ShellState.memory`) | per window the placer moved, shrank or put away for a transient cause (`toolbar:<id>`, `viewport:<w>×<h>`, `window:<kind>`, `zone:<w>×<h>`: a protected window's spot before a resize down, ended when the viewport is ≥ that size on both axes): its first prior rect, `userSpot`, `userSize` and the rect it wrote (null = put away), `trip` (optional `{w, h}`: the size a resize down left, on a squeeze or shrink that resize caused); replaces sprint 7's pre-push rects; dropped when the cause ends, on a user move / resize / close / minimise, reload, reset; never stored, never on the wire | [FR-SHELL-102](../specs/play-shell.md#6-functional-requirements), [-220–223](../specs/play-shell.md#6-functional-requirements) |
| Settled viewport, put-away causes, settle log | client memory (`settledAt`, `autoMinimisedCause`, `settleLog`) | the viewport of the last `viewport` / reset settle; why each auto-minimised window went; the last settle's `trigger:kind>rung` steps | [FR-SHELL-103](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-110](../specs/play-shell.md#6-functional-requirements) |
| `WindowDef.usefulSize` (★ kinds), size table criteria, pending rows | code (registry; `size-table.ts` test data, append-only) | DM Initiative 400×380, Game logs 460×160, player Initiative 280×320, player sheet 320×338; `dicex.requests`, `party.summary` pending | [FR-SHELL-100](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-112](../specs/play-shell.md#6-functional-requirements) |
| Overlays, top-bar items, chrome keep-outs | code (append-only registries `overlays.ts`, `top-bar-items.ts`, `chrome-keep-outs.ts`, created empty) | not stored or sent | [FR-SHELL-112](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-113](../specs/play-shell.md#6-functional-requirements) |

- **Derived:** zones = this viewport's named default layout (§7 sprint-5 table); target size = `userSize` ? stored : fitted default; a PC = a player character's token (#318).
- **Fixtures:** no new unit; bundles `wf-frame`, `wf-frame-e2e` (= `session-sim-11`). Harness cells `replay-cells.generated.ts` (from `session-sim-11`, `UPDATE_CELLS=1`).
- **Persisted runtime state:** `userSize` in the layout entry (0 B on the wire).
- **CON-44:** 0 B.

## 111. Sprint 8: toast policy (WF4)

From [notifications](../specs/notifications.md#8-data-model) FR-NOTE-50–53 (#333, #335). **Built by `fix/wf-sizes-toasts`**. Protocol side: [protocol §141](../protocol/114-toasts.md#141-sprint-8-one-toast-policy-stats-and-companion-card-useful-sizes-wf4). **No table, column, record type or wire field.**

- **Registries (code, not stored):** server kind def and client view gain `toastClass` (`card` | `alert` | `info`), named on every registry line.
- **Client memory (per page, never sent or stored):** each notification toast's class (`cls`); the one callout `{id, content, remaining}` (cleared on a campaign switch).
- **Derived:** a row's toast class (pending → card, else the kind's alert, else info); what the stack shows (order and the "+N more" count).

## 112. Sprint 8: tool-bar pushes through the ladder, rail inset (WF2)

From [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-104–106, -109. **Built by `fix/wf-push-rail`.** Browser-only; nothing on the wire.

| Data | Where | Rule | Source |
|---|---|---|---|
| Displacement memory, cause `toolbar:<id>` | client memory (`ShellState.memory`) | `<id>` = the hard keep-out that pushed (a tool bar, a chrome keep-out); a push keeps the first pre-push rect across re-selects and tool swaps; a drag-end push keeps the dropped rect with `userSpot` (it returns there) | [FR-SHELL-104](../specs/play-shell.md#6-functional-requirements), [FR-SHELL-105](../specs/play-shell.md#6-functional-requirements) |
| Rendered x | derived (render clamp) | ≥ 68 unless parked (stored x < 0); never written back | [FR-SHELL-109](../specs/play-shell.md#6-functional-requirements) |

- **Fixtures:** no new unit; e2e on `wf-frame-e2e`.

## 128. Sprint 10: window frame and Party Manager hardening (H2)

From [play-shell](../specs/play-shell.md#6-functional-requirements) FR-SHELL-97, -102, -156 and [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-115 (sprint-10 notes; DM #341). **Built by `fix/h2-frame`**. Protocol side: [protocol §160](../protocol/151-window-frame.md#160-sprint-10-window-frame-and-party-manager-hardening-h2). **No table, column, record type or wire field.**

| Browser state | Change | Rule | Source |
|---|---|---|---|
| Layout `pp.layout.v1` entries | no new field; a launcher window shrunk to its useful size for another window's open (L3s) is written shrunk (not its pre-shrink rect), so a reload shows the layout as left | `persistable` skips `shrunk` displacements | FR-SHELL-97, -102 (BL-99) |

- **Derived (client, not stored):** the displacement memory's `shrunk` / `under` (client memory, dropped on reload); the fit's rooms without remembered windows (`untouched`, BL-100).
- **Fixtures:** none new; bundles `h2-frame`, `h2-frame-e2e`, `h2-fit-e2e` are aliases.
