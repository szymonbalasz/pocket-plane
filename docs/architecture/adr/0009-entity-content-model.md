# 0009 — Entity content model

- Status: **accepted** (2026-10-11) — definition / instance model, storage option A, derive = fork, PCs follow the same split. Minor rows still open below. Refined by [ADR-0035](0035-combat-rule-hooks.md) (#178): PC play state on the character, effect rows.
- Date: 2026-10-10
- Affects: entities, character-sheet, combat-tracker, scenes-map, fixtures-adapters, post-mvp/compendium, combat-extras, post-mvp/world-builder, agent-api, post-mvp/obsidian-importer
- MVP: **blocking** — characters and monsters are entities ([ADR-0014](0014-mvp-scope.md)). World-builder kinds can follow later but the model must accommodate them.

## Context

- Entity kinds: NPC, monster, item, location, faction, quest, character.
- Freeform markdown + wikilinks suits brainstorming, not imported structured data (5etools).
- Fully relational modelling of every relation explodes table count.
- Must support: search, cross-references, external import, future agent/API access.
- Must fit [ADR-0006](0006-persistence.md): relational, JSON only for document-shaped leaves.
- Definitions must tolerate **partial data**: an imported item may be only name + description until its mechanics are filled in ([ADR-0010](0010-compendium-design.md) DM workflow).
- **One shared interface for creatures**: an SRD goblin and a custom Elite Goblin Warrior are treated the same by the encounter builder. Provenance is metadata.
- Monster/NPC definitions need **custom actions** that auto-roll against selected target(s) ([combat-extras](../../specs/combat-extras.md)).

## Decision — creature model (accepted)

Two concepts, kept strictly separate:

```mermaid
graph LR
  SRD[Goblin<br/>definition, SRD, read-only] -- derive: form prefilled --> EGW[Elite Goblin Warrior<br/>definition, custom, editable]
  EGW -- live link --> ENC[Planned encounter entry]
  EGW -- live link --> I1[Instance: token/combatant<br/>Elite Goblin Warrior]
  EGW -- live link --> I2[Instance: Ctrl-D duplicate<br/>renamed 'Goblin Chief']
  I2 -.-> M[Modifiers: temp HP, buffs, debuffs]
```

**1. Definitions** — the creature database
- **Imported definitions (SRD, Open5e, …) are read-only.**
- **Custom definitions** are made by **deriving**: the creature form opens prefilled from a base (SRD monster or another custom), DM edits, saves a new, **independent** definition (no ongoing link to the base). Also creatable from scratch.
- Editing a custom definition **updates everything that uses it**: planned encounters and placed instances (live link).

**2. Instances** — a creature placed on a map / in combat
- Always point at exactly one definition. **No inline stat editing on instances.**
- Per-instance, only: **display name** (e.g. "Goblin Chief"), **play state** (current HP, initiative, position, hidden), and **modifiers** (temp HP, buffs/debuffs).
- **Ctrl-D** duplicates an instance (same definition); rename freely.
- **Effective stats = definition + instance modifiers.** Definition changes flow through; modifiers stay applied on top.
- Want a genuinely different creature? Derive a new definition.

**Storage (accepted):** option A below — common `entity` table; definition stat block as a per-kind JSON column validated by one shared zod creature schema; play state and modifiers as relational columns/rows on token / combatant.

## Options (storage)

| Option | Pros | Cons |
|---|---|---|
| **A. Hybrid typed records** (accepted): `entity` table + per-kind zod/JSON schema + optional markdown notes | Structured where it matters; import maps cleanly | Querying inside JSON is weaker |
| B. Generic entity + typed attribute blocks | Composable; agent-friendly | More indirection |
| C. Pure relational: table per kind and relation | Strongest integrity | Table explosion; import mapping heavy |

## Open

| Question | Options (suggested in bold) |
|---|---|
| ~~Derived definition: snapshot or inherit?~~ **Decided: independent copy.** "Copy from base" only prefills the form; the result is its own definition with no link to the base (optional "derived from" note for provenance). | — |
| ~~Delete a custom definition that has instances or encounter entries~~ **Decided (DM, 2026-12-19): block**, naming where it is used (builder rulings: custom non-pet monsters only; never one that has been in a fight; its own rows (NPC sheet, triggers, macros) go with it) ([FR-ENT-14](../../specs/entities.md#6-functional-requirements)). | — |
| Modifier model (MVP needs none; temp HP and buffs are tier A) | **Design for later: instance → list of modifiers (field, op, value, source, duration)**; feeds conditions/durations ([ADR-0016](0016-domain-events-pending-actions.md)) |
| ~~Do PCs follow the same split?~~ **Decided: yes.** Character = definition owned by a player; its token/combatant = instance. **PC HP lives on the character** (damage in combat shows on the sheet). | — |
| Where does character sheet data sit? | See [ADR-0012](0012-character-derived-values.md) |
| Full-text search indexing | Deferred (search tier A) |

## Consequences

- Encounter builder, tokens and combat depend only on the **creature definition contract** + instance state.
- [ADR-0010](0010-compendium-design.md): imported entries immutable, edits only via derived customs → re-import never clobbers DM work.
- Combat log records the **effective** values used at the time (stats stay correct after later definition edits).
- No per-instance stat overrides to build, sync or explain.
- **Refined by [ADR-0024](0024-definition-visibility.md):** instances also carry read-only display copies (image, size) refreshed in the definition edit's transaction. The display name is the instance's own (e.g. "Goblin 1", or renamed "Hugo"); definition edits never overwrite it.
