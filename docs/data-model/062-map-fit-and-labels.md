# Data model: map labels, Fit

Part of the [data model](README.md): the section index and how to add one are there.

## 62. Sprint 4: label collisions, icon chips, best-rectangle Fit (M5)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-56–58. **Built by `fix/map-labels-fit`**. No table, column, record type or snapshot change (CON-44: 0 B); nothing stored or sent. Protocol side: [protocol §79](../protocol/070-map-fit-and-labels.md#79-sprint-4-label-collisions-icon-chips-best-rectangle-fit-m5).

| Piece | Kind | Contents | Visibility | Source |
|---|---|---|---|---|
| Label layout | derived per render | `layoutLabels` widths + cut flags from the drawn tokens' shown positions | each client its own tokens (players never lay out tokens they don't hold) | FR-MAP-56 |
| Hovered label | client memory, per canvas | the token id under the pointer (label pill, else footprint) | — | FR-MAP-56 |
| Fit rectangle | derived per fit | `bestFreeRect` over `useFreeArea().areas`, ranked by the V7 fit priority, then scale | — | FR-MAP-58 |
| `TokenIcon.muted` | overlay result field (client) | optional boolean | as the overlay line (MOD: DM + owner) | FR-MAP-57 |

- **Fixtures:** none new; `map-tools` (`mt-crowd`: Goblin Sneak + Goblin Sneak 2 adjacent, Crypt Ogre Large) covers the collision, hover and icon-chip steps; `session-sim` / registry layouts cover the fit (unit tests).

## 76. Sprint 5: Fit keeps every token visible (W2)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-59, -61. **Built by `fix/map-fit-visible`**: no table, column, record type or payload change. Protocol side: [protocol §97](../protocol/070-map-fit-and-labels.md#97-sprint-5-fit-keeps-every-token-visible-w2).

| State | Where | Rule | Source |
|---|---|---|---|
| Fit obstacles | derived per render (`MapCanvas`) | rendered open windows + this client's toast box (`fitObstacles`); tool bars never count | [FR-MAP-59](../specs/scenes-map.md#6-functional-requirements) |
| Fit outcome | client memory, per canvas | `all` \| `pcs` of the last fit (`data-fit-visible`); never stored or sent | FR-MAP-59 |
| Pending appearance refit | client memory, per canvas | one animation-frame handle + wait count (≤ 10) | [FR-MAP-61](../specs/scenes-map.md#6-functional-requirements) |

- **Fixtures:** no new unit. `windows-s5` (`session-sim-8` + `win-layout`) has every token the W5 / W10 steps fit; `session-sim-9` needs nothing extra (sim-8's tokens; sim-9 creates "Crypt" live).
- **Snapshot size** (CON-44): 0 B.

## 91. Sprint 6: Fit without the empty box, pcs keeps the top row, players' reveal refit (WF3)

From [scenes-map](../specs/scenes-map.md#8-data-model) FR-MAP-80–82, [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-59, -60 and [dice-extras](../specs/dice-extras.md#8-data-model) FR-DICEX-55. **Built by `fix/fit-s6`**: no table, column, record type or payload change. Protocol side: [protocol §118](../protocol/070-map-fit-and-labels.md#118-sprint-6-fit-without-the-empty-box-pcs-keeps-the-top-row-players-reveal-refit-wf3).

| State | Where | Rule | Source |
|---|---|---|---|
| Shown stack report `dicex.popups` | client memory (`reportShownStack`) | the DM roll-popup stack's rendered rect while it draws; null when empty or unmounted; starts empty on reload | [FR-SHELL-59](../specs/play-shell.md#6-functional-requirements) |
| Drawn token ids | client memory (`MapCanvas`, per shown scene) | the ids of the last token list; a scene switch resets them without a reveal | [FR-MAP-82](../specs/scenes-map.md#6-functional-requirements) |
| Pending reveal refit | client memory (`createRevealRefit`) | armed ≤ 1 s, or deferred to a pointer release; dropped on a gesture, unmount or scene change | FR-MAP-82 |
| `data-fit-reason` | client memory | the last fit's cause | FR-MAP-82 |

- **Fixtures:** no new unit (Fit, the `pcs` pan and the reveal refit walk on `session-sim-9`'s Goblin Ambush, door (8, 5), party vision, the hidden Elite and Wolf); `session-sim-10` gets a WF3 comment line only.
- **Snapshot size** (CON-44): 0 B.

## 94. Sprint 6: layout test cells at the new Fit (WF follow-up)

From [play-shell](../specs/play-shell.md#8-data-model) FR-SHELL-62. **Built by `fix/placement-s6`**: tests only; no table, column, record type, payload or browser state. Protocol side: [protocol §122](../protocol/070-map-fit-and-labels.md#122-sprint-6-layout-test-cells-at-the-new-fit-the-oracle-ranks-the-pc-cut-wf-follow-up).

- **Fixtures:** no new unit (pure tests on `session-sim-9`'s Goblin Ambush cells); `session-sim-10` gets a comment line only.
- **CON-44:** 0 B.

## 102. Sprint 7: map follow-ups (FU3)

From [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-88 (client part), -89–92 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-150 (#315: OQ-MAP-61 A). **Built by `fix/fu-map`**: no table, column, record type or payload change. Protocol side: [protocol §131](../protocol/070-map-fit-and-labels.md#131-sprint-7-map-follow-ups-fu3).

| Data | Where | Rule | Source |
|---|---|---|---|
| Reveal baseline | client memory (`MapCanvas` `drawn`) | the token ids the last fit framed on its scene; set by every fit, then by each token-list change on that scene; none before the scene's first fit | FR-MAP-89 (3) |
| Load fit done | client memory (`MapCanvas` module flag) | the first scene-open fit on this page is the load fit (`data-fit-reason="load"`) | FR-MAP-89 (2) |
| Strip-only room | derived per render (`useFreeArea().stripOnly`) | the DM's fit obstacles without the shown stack (windows + summary strip) and their candidate rectangles; players: the same as `obstacles` | FR-MAP-91 |

- **Derived:** the no-jump check (`appearanceKeeps`) and Fit past toasts (`fitPastToasts`) read the canvas's current camera, tokens and obstacles; nothing kept.
- **Fixtures:** no new unit; bundle `fu-map-e2e` (= `session-sim-10`, for `e2e/map-followups.e2e.ts`, which shows Goblin Ambush and reveals its fog); `session-sim-11` gets a comment line only.
- **Persisted runtime state:** none.
- **CON-44:** 0 B.

## 113. Sprint 8: map refits after the placer (WF3)

From [scenes-map](../specs/scenes-map.md#6-functional-requirements) FR-MAP-93–98. **Built by `fix/wf-refits`**: no table, column, record type or payload change. Protocol side: [protocol §143](../protocol/070-map-fit-and-labels.md#143-sprint-8-map-refits-after-the-placer-wf3).

| Data | Where | Rule | Source |
|---|---|---|---|
| Last full fit's cell | client memory (`MapCanvas` `lastFullCell`) | screen px per grid cell of the last Fit, open, load or resize fit on this page; reveal, appearance and yield refits never exceed it (a yield also keeps ≥ 0.75 × it); none before the first fit | FR-MAP-94 |
| Base port | client memory (`free-area.ts` module slot) | the mounted canvas's `{dryFit, lastFullCell, yieldRefit}`; null when no map is mounted | FR-MAP-97 |
| Pending settled fit | client memory (`createSettledRefit`) | the reason of the load / open / resize / yield fit waiting for the placer's settle (≤ 60 frames) | FR-MAP-96, -98 |

- **Derived:** a fit's PCs = `isPlacementPc` tokens (#318); its obstacles = the placer's rendered windows + this client's toast obstacles; `grown` / `settling` from the shell state and measured heights.
- **Fixtures:** no new unit; e2e on `wf-frame-e2e`; `session-sim-12` unchanged (WF: aliases only, seams S15).
- **Persisted runtime state:** none.
- **CON-44:** 0 B.
