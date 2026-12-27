# Proposed — Walks: the server steps, clients only draw the way between

- Status: proposed
- Date: 2026-12-27
- Extends: [ADR-0016](0016-domain-events-pending-actions.md), [ADR-0075](0075-overview-scenes.md)
- Affects: [walks](../../specs/walks.md), [overview-scenes](../../specs/overview-scenes.md), [scenes-map](../../specs/scenes-map.md)

## Context

- A walk takes seconds to minutes. It must survive the DM's refresh, be stoppable halfway, and move fog and vision along on battle maps. Players mustn't learn where it leads.

## Options

| Option | Pros | Cons |
|---|---|---|
| **A. The server saves a short move per leg; clients glide between them** | Always one true position; fog, vision and feet come from the ordinary move; stopping is trivial | A timer in the server; 2–3 small writes a second |
| B. One move at the end, clients animate the whole path | One write | Players' computers get the path; fog jumps; stopping needs a guess of where they are |
| C. The DM's browser sends the steps | No server timer | A refresh strands them |

## Decision

> **A**, with the path in a DM-only record and each leg announced by a signal to those who see it.

## Consequences

- `HubApi.later`: the hub's timers for features. Whatever a timer does goes through commands.
- A signal is lost on a bad connection: that leg jumps, the position is still right.
