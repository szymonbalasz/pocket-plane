# Proposed — Player switches: scene-level hiding as server-written copies

- Status: proposed (spec-map-variants, 2026-12-05)
- Date: 2026-12-05
- Consistent with: [ADR-0021](0021-sync-protocol-conventions.md) (visibility fns read only the record and the connection; flags live on the record), [ADR-0039](0039-fog-visibility.md) / [ADR-0042](0042-dynamic-vision.md) (`seenBy` copies, `rederiveScene`), [ADR-0047](0047-party-vision.md) (a scene-wide switch applied by re-deriving copies)
- Affects: [map-variants](../../specs/map-variants.md), [fog-of-war](../../specs/fog-of-war.md), [scenes-map](../../specs/scenes-map.md), [scene-tools](../../specs/scene-tools.md), [token-mirrors](../../specs/token-mirrors.md); protocol, data model

## Context

- The DM wants four per-scene switches (Fog, Tokens, Props, Structure) that hide a whole category from every player, without touching each record's own `hidden` flag ([map-variants](../../specs/map-variants.md) §6.2).
- Visibility fns are `(record, viewer)`: no DB, no scene row. The hub sends a delete or upsert only when `view(before)` and `view(after)` differ for a connection.
- A token's owner is exempt from fog (`fogHidden`), and `authorizeTokenMove` uses the same check, so the switch must sit before that exemption.

## Options

| Option | Pros | Cons |
|---|---|---|
| **A. Copies: `rederiveScene` writes server-only `playersOff` on token, mirror, prop, fog row and `doorsOff` on the structure row; fog off feeds "everything clear" into the existing `seenBy` / `doorSeen` derive** | Fits ADR-0021; before / after rows give players exact deletes and upserts through the existing path; snapshot, reconnect and View as need nothing new; DM Fog badges stay honest | Five bool columns; every create / move write on the scene must set the copy (they already call the derive) |
| B. A scene-switch cache read inside the visibility fns, plus a player `hub.resync` on change | No columns | Breaks "flags live on the record"; before / after identical, so live changes rely on a full resync; View as on a prep scene needs the cache keyed per scene |
| C. Overwrite `seenBy` with `[]` / write `hidden` | No new column | `hidden` loses the DM's own choices; `seenBy = []` sets `fogged`, so the DM sees Fog badges on everything; owned tokens still exempt |

## Decision

**A** (proposed).

- The switches live on the scene row (four bools, default on).
- **One writer**: `rederiveScene` reads them and writes the copies; `map.setPlayerSwitches` calls it in its transaction, as `fog.setPartyVision` does. Prep scenes are written too (`seenBy` only, as today), so activation shows no flash.
- **Visibility**: a record with its copy true is hidden from every player, checked **before** the owner / placer exemptions. Copies are never on the wire.
- **Fog off** is an input to the derive (every point clear, no darkness, no blindness) plus `playersOff` on the fog row; `vision` and `fog-explored` follow the fog row; memory doesn't grow while it's off.

## Consequences

- New columns only; nothing for `upgrade:check` to move.
- Any new fog subject or scene record type must state whether a switch covers it.
- `authorizeTokenMove` returns `not_found` for an owner whose token is switched off: intended (DM 2026-12-05).
