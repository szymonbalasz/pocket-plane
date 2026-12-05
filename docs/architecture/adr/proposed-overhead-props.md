# Proposed — Over-token props: a per-prop flag and a second props layer

- Status: proposed (spec-prop-tools, 2026-12-05); the integrator numbers it at merge
- Consistent with: [ADR-0021](0021-sync-protocol-conventions.md) (flags live on the record), [ADR-0039](0039-fog-visibility.md) (props are fog subjects)
- Affects: [prop-tools](../../specs/prop-tools.md), [scene-tools](../../specs/scene-tools.md) (FR-SCN-01, -02; §4 non-goal), [map-variants](../../specs/map-variants.md) (§4 / §16 note); protocol §26 layer registry (one line)

## Context

- The DM wants a treetops prop drawn **over tokens** while barrels and chests stay under them ([prop-tools](../../specs/prop-tools.md) §6.4).
- Today every prop draws on `scn-props` (order 20), under fog (30) and tokens (40). FR-SCN-01 fixes that and SCN §4 lists "overhead props above tokens" as a non-goal; map-variants §4 left "roof props above fog" undecided.
- Canvas budget: ≤ 8 Konva layers (FR-SCN-02). Tokens and labels already share the `objects` Konva layer.

## Options

| Option | Pros | Cons |
|---|---|---|
| **A. Per-prop `overhead` bool; a second registry entry `scn-props-over` at order 44 in the `objects` Konva layer** | One flag per prop; no new Konva layer; the layer registry already supports it | Over-token props sit above fog, so their art can draw over fogged cells (OQ-PROPX-02, decided A) |
| B. A scene-wide "props over tokens" switch | No per-prop field | Barrels would cover tokens too; not what the DM asked for |
| C. A full "height" level per prop (ground / over tokens / roof over fog) | Covers roofs over fog later | More UI and rules than asked; roofs over fog are undecided |

## Decision (proposed)

**A.**

- `overhead` lives on the prop row and reaches players on a visible prop (they need it to draw).
- Order 44: above tokens (40) and the spell-fx over pass (43), below labels (45) and template pills (47) (OQ-PROPX-03).
- Fog: an over-token prop stays a fog subject as today (OQ-PROPX-02, decided by the DM 2026-12-05: A); its art may draw over fogged cells once a player receives it.
- Supersedes FR-SCN-01's "props below fog and tokens" for props with `overhead`, and SCN §4's "overhead props above tokens" non-goal. Roof props that fade under a token stay out of scope.

## Consequences

- One new `canvas-layers.ts` line (append-only registry) and one prop column.
- Templates (35) draw under an over-token canopy; the DM hides the canopy for fights (Players / Me switches).
