---
title: Traps
prefix: TRAP
status: complete
owner: spec-traps
phase: post-mvp
---

# Traps

> Five-minute read. Asked for by the DM in conversation, 2026-12-17, after using [map notes](map-notes.md) for traps: "maybe all I need is a quick roll to apply damage, with damage type, DC, save conditions". Decided by the DM then: **a roll request can carry an outcome** (damage and a condition, applied by the DM once the saves are in) and **a hidden DM map note can carry a trap** that pre-fills that request; **mostly out of combat, PCs only**. Every open question was then decided by the DM, each as suggested (§15); complete ([#483](../decisions-log.md)).

## 1. Summary

- A [roll request](dice-extras.md#6-functional-requirements) gains an optional **outcome**: damage dice and type, what a success does (half or nothing), and a condition on a fail.
- When the saves are in, the DM rolls the damage once and presses **Apply**: each PC takes full, half or none, with their resistances, and failed PCs get the condition.
- A DM map note can carry a **trap** (the save, DC and outcome). Its card gets **Spring trap**, which opens the request already filled in. Nothing fires by itself.

## 2. Scope

- Outcome on roll requests: composer fields, an Apply step on the DM's request card, one server command.
- Trap on DM map notes: form section, DM-only badge, **Spring trap** on the card and the pin menu.
- Works in or out of combat; never makes combat cards.

## 3. Goals

- A trap goes off in three clicks: Spring trap → Send → (saves come in) → Apply.
- Resistances, temp HP, 0 HP and concentration behave exactly as for any other damage.
- Players never learn a trap's details from a pin or a prompt before it is applied.

## 4. Non-goals

- Monsters, NPCs or companions as targets. Roll requests reach owned PCs only ([FR-DICEX-75](dice-extras.md#6-functional-requirements)).
- Traps that go off by themselves (token enters an area, a timer). The DM presses the button.
- Trap areas on the map. A kept AoE template with the Hatch look already shows one ([FR-SCN-69](scene-tools.md#6-functional-requirements)).
- "Fail by 5 or more" tiers, damage on a success other than half, per-target damage rolls (OQ-TRAP-02).
- Combat damage cards, combat Undo, MCP tools (later).

## 5. User stories

**DM**
- As the DM, I want to set up "Pressure plate: DEX save DC 15, 2d10 piercing, half on a save, prone on a fail" on a hidden pin before the session, so springing it costs me nothing at the table.
- As the DM, I want to ask "everyone, CON save DC 13, 3d6 poison, poisoned on a fail" for a gas cloud with no pin at all.
- As the DM, I want Mira's fire resistance counted without me remembering it.

**Player**
- As a player, I get a normal save prompt; once the DM applies it, I see what I took and why in the log.

## 6. Functional requirements

**Outcome on a roll request** (amends [dice-extras](dice-extras.md) roll requests)

| ID | Requirement | Notes |
|---|---|---|
| FR-TRAP-01 | `dicex.request` gains optional **`outcome {damage: {expression, type} \| null, onSuccess: "half" \| "none", condition: {key, level?} \| null}`**. At least one of `damage`, `condition`. Needs a `dc` (else `invalid` "An outcome needs a DC"). Any roll kind (save, check, skill, custom). `expression`: FR-DICE-01 grammar, dice only (no `d20` adv / dis), ≤ 20 characters; `type`: a damage type or null (untyped). `condition`: a [condition](combat-extras.md#6-functional-requirements) key; `level` 1–6 iff exhaustion. | One damage part (OQ-TRAP-07) |
| FR-TRAP-02 | **Composer** (DM Requests window): a fold **Outcome** under DC, enabled once a DC is set: Damage (dice Input + type Select), On a success (**Half** · None; disabled without damage), Condition on a fail (Select, None default; exhaustion shows a level). Folded and empty by default. | |
| FR-TRAP-03 | **Players never get the outcome before it is applied**: not in the prompt, not in any record or ack. The prompt reads as today ("DM: Pressure plate · Mira · DC 15" iff the DC is shown). | OQ-TRAP-04 |

**Apply**

| ID | Requirement | Notes |
|---|---|---|
| FR-TRAP-04 | **When:** the DM's request card shows **Apply outcome** once the request has an outcome, is **closed** (every target answered, declined or missed; or Close / Roll for missing) and isn't applied yet. | OQ-TRAP-10 |
| FR-TRAP-05 | **Apply panel** (in the card): **Damage** total, with a **Roll** button (the normal roll control: tray, physical dice, Alt; label "‹label› damage", purpose damage, the outcome's type; a DM-only line until applied) or typed by hand. One roll for every target. Then one row per target: name, result (total ✓ / ✗ / Declined / No roll), **Save** (Full · Half · None) and **Defense** (Normal · Half · None · Double), a **Condition** checkbox, and the HP it will take. | OQ-TRAP-02 |
| FR-TRAP-06 | **Presets:** Save = Full on a fail, **declined or missed**; on a success the outcome's `onSuccess`. Defense = the PC's defense for the type ([`defensePreset`](effect-modifiers.md#6-functional-requirements), hint "Half (Fire Ward)"). Condition = ticked on a fail, declined or missed. The DM may change any. | OQ-TRAP-01, -03 |
| FR-TRAP-07 | **Amount** per row = ⌊⌊total × save⌋ × defense⌋ (Half rounds down at each step; Double after Half). 0 → no HP change, only the line. | 5e order |
| FR-TRAP-08 | **`dicex.applyOutcome {requestId, damageTotal?, damageEntryId?, rows: [{characterId, save, defense, condition}]}`** (DM). One transaction: per row `hpRules.apply` with kind damage and the amount (temp HP, 0 HP, death saves, concentration cards as any damage, [FR-CBTX-02](combat-extras.md#6-functional-requirements)); `addEffects` for rows with `condition` (no duration; an existing condition is skipped, as FR-CBTX-04); the request stamped **applied**; the damage roll's line revealed per FR-TRAP-09; `RequestOutcomeApplied`. Refusals: not closed or no outcome → `conflict`; applied → `conflict` "Already applied"; rows ≠ the targets that exist → `invalid`; a PC deleted meanwhile → its row skipped. | ADR-0035 |
| FR-TRAP-09 | **Log:** one line per target, audience as that target's answer ([FR-DICEX-77](dice-extras.md#6-functional-requirements): public, or DM + that player): "Pressure plate: Mira takes 7 piercing (saved, Half (Fire Ward)) · prone". The damage roll line takes the request's audience (public → public; hidden → stays DM only). | |
| FR-TRAP-10 | **Not undoable**, as requests. A wrong amount is fixed from the sheet's HP. | OQ-TRAP-05 |
| FR-TRAP-11 | **In combat** it works the same; it makes no combat card and no `hp_change` row. | |

**Trap on a DM map note** (amends [map-notes](map-notes.md))

| ID | Requirement | Notes |
|---|---|---|
| FR-TRAP-12 | A **DM note** may carry **`trap {roll, dc, dcShown, mode, results, outcome}`** (the FR-DICEX-74 fields minus targets and label; `outcome` per FR-TRAP-01, required). Player notes never (`forbidden`). | |
| FR-TRAP-13 | **Form** (DM only): a fold **Trap** with the same fields as the composer (FR-TRAP-02): roll, DC, Show DC, mode, eye, outcome. Empty = no trap. `mapn.place` / `mapn.update` gain `trap?` (null clears). | |
| FR-TRAP-14 | **Never to players:** a player's `map-note` record has no `trap`, even when the note is shown. Only the DM sees a small trap badge on the pin and a "Trap: DEX save DC 15 · 2d10 piercing, half · prone" row on the card. | Leak test |
| FR-TRAP-15 | **Spring trap** (DM; card button and pin menu item): opens the Requests window with the composer filled from the trap, label = the note's title, targets **pre-ticked: PCs with a token on the note's scene** (none on an overview). The DM edits and sends as any request. Springing changes nothing on the note: it stays hidden, and may be sprung again. | OQ-TRAP-06 |
| FR-TRAP-16 | Duplicating a scene copies a DM note's trap with it ([FR-MAPN-24](map-notes.md#6-functional-requirements)). | |

## 7. UI/UX notes

Reference [visual-direction](../design/visual-direction.md). Kit Select, Input, ToggleGroup, Checkbox, Collapsible; no new styling.

```text
┌ Pressure plate · DEX save DC 15 ─────────── Closed ┐
│ Mira    17 ✓   Save [Full|Half|None]  Def [Half]  ☑ prone   3 │
│ Brakka   9 ✗   Save [Full]            Def [Normal] ☑ prone  14 │
│ Damage [ 14 ] [Roll 2d10 piercing]                 [Apply]    │
└────────────────────────────────────────────────────────────────┘
```

- **States:** Apply disabled until a damage total is set (when there is damage); "Applied 19:42" replaces the panel; offline → disabled, as every intent.
- **DM view:** composer fold, Apply panel, note form fold, pin badge, card row, Spring trap.
- **Player view:** unchanged prompt; after Apply, their log lines and HP / condition changes. Test IDs `trap-*` per §9.5 (`trap-outcome-damage`, `trap-apply`, `trap-row` + `data-record-id`, `trap-spring`, …).

## 8. Data model

New nullable columns only (AGENTS §3); old rows read as "no outcome" / "no trap".

| Entity | Field | Type | Notes |
|---|---|---|---|
| RollRequest | outcome | JSON leaf \| null | FR-TRAP-01 |
| | applied | JSON leaf \| null | `{at, damageTotal, damageEntryId, rows[{characterId, save, defense, condition, amount}]}` |
| MapNote | trap | JSON leaf \| null | FR-TRAP-12; DM notes only; stripped for players |

- **Derived values:** amount per row (FR-TRAP-07), pure in `@shared/dice-extras`, used by the panel and the server.
- **Persisted runtime state:** none new. The panel's edits are client memory until Apply.

## 9. API & events

**WS intents**

| Intent | Who | Validation |
|---|---|---|
| `dicex.request` + `outcome?` | DM | FR-TRAP-01 |
| `dicex.applyOutcome {…}` → `{applied}` | DM | FR-TRAP-08 |
| `mapn.place` / `mapn.update` + `trap?` | DM | FR-TRAP-12; a player sending it → `forbidden` |

**WS events**

| Event | Changes | Visibility |
|---|---|---|
| `RequestOutcomeApplied {requestId}` | `roll-request` upsert (DM only), `entity` upserts (HP), `effect` inserts, log entries | Each record by its own rule: request DM only; HP and effects as today; lines per FR-TRAP-09 |
| `MapNote*` | `map-note` with `trap` | DM full; players without `trap` (FR-TRAP-14) |

All logged.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Request with an outcome, Apply | Yes | No | Role |
| Set a trap on a note, Spring | DM notes | No | Role + `authorPlayerId` null |
| See an outcome or a trap | Yes | Only its log lines, after Apply | Redaction |

## 11. Edge cases & failure modes

- **Player disconnect:** as roll requests; an absent player's PC is "No roll" after Roll for missing / Close, preset Full.
- **DM disconnect / reconnect:** the panel's unsent edits are lost; the request and its outcome come back in the snapshot (open + newest 10 closed). A closed request older than the window can't be applied (it isn't shown).
- **Server crash:** Apply is one transaction: every HP change, condition, line and the stamp, or none. A crash after the damage roll but before Apply leaves a DM-only roll line; the DM applies with it or rolls again.
- **Concurrent:** two DM tabs Apply → the second gets `conflict` "Already applied". A PC's HP changed between preview and Apply → the server applies the amount to the HP as it is then.
- **PC changes owner mid-request:** its target becomes missed (FR-DICEX-65) → preset Full, like any miss.
- **Invalid input:** strict zod; another campaign's request or note → `not_found`; a player naming a request ID → `not_found`.

## 12. Performance & bandwidth

- Outcome ≤ 200 B per request; applied ≤ 12 rows × 80 B ≈ 1 KB; both DM only, in a 15-row window.
- Trap ≤ 300 B per DM note, DM only: ≤ 100 notes per map → ≤ 30 KB per map in the DM snapshot. Players: 0 B. Re-run the DM CON-44 test.
- Apply: ≤ 12 HP upserts + ≤ 12 effects + ≤ 13 lines in one event, ≈ 10 KB.

## 13. Test plan

Bundle **`traps`** (on `base`): `char-mira` (Fire Ward: fire resistance, concentrating on Bless), `char-brakka` (temp HP 5), `player-2` owning Brakka; a battle scene with both tokens and a hidden DM note "Pressure plate" with trap DEX save DC 15, 2d10 piercing, half, prone; a second hidden note "Fire jet" with 3d6 fire.

| Level | What |
|---|---|
| Unit | `FR-TRAP-07 amount` (fail / half / none × each defense, rounding, Double after Half); outcome schema (needs DC, one of damage / condition, exhaustion level); presets (fail, declined, missed, success). |
| Integration | `FR-TRAP-08 apply` (HP, temp HP, 0 HP death saves, concentration card, condition skipped if present, stamp, second Apply conflict, not closed conflict); `FR-TRAP-09 lines` audience public / hidden; `FR-TRAP-03`, `-14` **leak scan** (no `outcome`, `applied`, `trap` in any player frame or ack); crash before commit → nothing; `upgrade:check` boots an old DB. |
| E2E | `traps.e2e.ts`: Spring trap → send → both players roll → Apply → HP and prone on both clients. |

**Walkthrough** (DM A, players B = Mira, C = Brakka; bundle `traps`):

1. A: pin "Fire jet" → card shows the trap row; B, C: no pin, no trap.
2. A: show "Fire jet" → B sees the pin and the title, no trap row (leak check in the record).
3. A: "Pressure plate" → Spring trap → Mira and Brakka pre-ticked → Send. B, C: normal DEX save prompts, DC 15.
4. B rolls 17, C declines. A: card closed; Apply panel presets Mira Half, Brakka Full + prone.
5. A: Roll 2d10 → 14 → Apply. Mira 7 down, Bless concentration card; Brakka loses 5 temp HP then 9 HP, prone. B, C: their lines, HP, prone icon.
6. A: Apply again from a second tab → "Already applied".
7. A: Spring "Fire jet" on Mira only, she fails → Defense preset Half (Fire Ward).
8. A: Requests → CON save DC 13, outcome 3d6 poison + poisoned, no note → works the same.
9. Reload B mid-step 4 → prompt still there; reload A after Apply → "Applied".

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [dice-extras](dice-extras.md) | Roll requests: record, composer, card; amended here | complete |
| [combat-extras](combat-extras.md) | `hpRules.apply`, `addEffects` out of combat | complete |
| [effect-modifiers](effect-modifiers.md) | `defensePreset` for PCs | complete |
| [map-notes](map-notes.md) | DM notes, form, card, pin menu; amended here | complete |

## 15. Open questions

Every pick decided by the DM as suggested, 2026-12-17 ([#483](../decisions-log.md)).

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-TRAP-01 | A PC who declined or didn't roll | **A. Treated as a fail (Full, condition ticked)**; the DM can change it · B. Skipped | — · decided (#483) | FR-TRAP-06 |
| OQ-TRAP-02 | Damage dice | **A. One roll for everyone (5e)** · B. A roll per PC | — · decided (#483) | FR-TRAP-05 |
| OQ-TRAP-03 | Save and resistance together | **A. Two steps per row (Save, then Defense), rounding down each** · B. One multiplier the DM picks | — · decided (#483) | FR-TRAP-06, -07 |
| OQ-TRAP-04 | Players see the outcome before rolling? | **A. No, only after Apply** · B. "On a fail: 2d10 piercing" on the prompt | — · decided (#483) | FR-TRAP-03 |
| OQ-TRAP-05 | Undo for Apply | **A. None; fix from the sheet** · B. An Undo on the card | — · decided (#483) | FR-TRAP-10 |
| OQ-TRAP-06 | Who Spring trap pre-ticks | **A. PCs with a token on the note's scene** · B. Nobody · C. All PCs | — · decided (#483) | FR-TRAP-15 |
| OQ-TRAP-07 | Damage parts | **A. One part** · B. Up to 3 (2d10 piercing + 2d6 poison) | — · decided (#483) | FR-TRAP-01 |
| OQ-TRAP-08 | Apply before every answer is in | **A. Only once closed** (Roll for missing / Close first) · B. Any time; open rows count as missed | — · decided (#483) | FR-TRAP-04 |
| OQ-TRAP-09 | Glossary: **Outcome** (a roll request's damage and condition, applied by the DM) and **Trap** (a DM map note's stored request, sprung by the DM) | **Add both** | — · decided (#483) | glossary |
| OQ-TRAP-10 | Amendment notes at merge: dice-extras (outcome, Apply, record columns) and map-notes (§4 "notes that trigger anything" gets "except a DM-sprung trap", data model `trap`) | **Integrator adds both** | — · decided (#483) | dice-extras, map-notes |
