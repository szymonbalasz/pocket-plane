---
title: Area spells against monsters
prefix: AREA
status: complete
owner: spec-area-spells
phase: post-mvp
---

# Area spells against monsters

> Complete 2026-12-22 ([#492](../decisions-log.md)): the orchestrator's picks under #489, for the DM's review.

## 1. Summary

- For a Fireball on eight goblins, the DM's damage popup gets two buttons. **Targets in area** takes the creatures under a template. **Roll saves** rolls every monster's save at once and fills each row with Full, Half or None.
- A save and a defense both count, one after the other: 28 → half on the save → half again for resistance = 7.
- A spell says **what a success does**: half or nothing. Monsters with Magic Resistance roll with advantage.

## 2. Scope

- The DM's damage popup, on **save cards** (a damage card with a save DC, made by a sheet spell with `roll: save`) of characters, DM-run ones included. A monster's or NPC's spell makes no save card (§16).
- Targets in area also works on any other damage card without a to-hit, a monster's included.
- One new spell setting, one server command, one game log line per group of saves.

## 3. Goals

- Fireball on eight goblins in three clicks: Targets in area → Roll saves → Apply.
- The DM can overrule every row before Apply.
- Players never learn about a hidden creature, a trait or a save they shouldn't see.

## 4. Non-goals

- Rolling for player characters. They are listed, and the DM sets their result by hand.
- Traits other than Magic Resistance (Evasion, Legendary Resistance). The DM changes the row.
- Resistances printed in a monster's stat block. Defense presets from active effects only, as today ([effect-modifiers](effect-modifiers.md), OQ-AREA-05).
- Conditions on a failed save, cover, walls between the origin and a target.
- Anything outside a started encounter: damage cards exist only there.

## 5. User stories

**DM**
- As the DM, I want the creatures under the player's template as targets, so I don't click eight tokens.
- As the DM, I want all their saves rolled at once and the damage worked out, so an area spell takes seconds.
- As the DM, I want Sacred Flame to do nothing on a success without me remembering it.

**Player**
- As a player, I draw my template, roll my damage, and see what each creature took.

## 6. Functional requirements

**Targets in area** (DM client; a selection, no server state)

| ID | Requirement | Notes |
|---|---|---|
| FR-AREA-01 | Damage cards without a to-hit show **Targets in area** in the popup. It works on the scene the DM views, with the templates the DM's map draws there now: kept ones, and the **ephemeral templates** of players, other DM tabs and this tab ([FR-SCN-23](scene-tools.md#6-functional-requirements)). None → disabled, Tooltip "No template on this scene"; Templates layer off → "Templates layer is off". | OQ-AREA-02 |
| FR-AREA-02 | **Which template.** The first rule that finds exactly one: (a) the one the attacker's active effect with this card's spell was cast into (`fx.spellId`, `fx.templateId`, [FR-VFX-40](spell-fx.md#6-functional-requirements)); (b) the roller's own ephemeral template (a player's card: that player's; a DM card: this tab's); (c) the one whose label is the spell's name (case ignored); (d) the only one. Otherwise the button opens a list: label or shape, size, who placed it, "N creatures". A line under the buttons names the template taken, while a token of it is still a target: "Fog Cloud, by DM". | OQ-AREA-01 |
| FR-AREA-03 | **Who is in it:** a token with at least one of its squares among the template's affected squares (`templateCells`, the campaign's diagonal rule). Left out: the attacker, and monsters at 0 HP. Hidden creatures are included. | Same squares as drawn |
| FR-AREA-04 | The button **replaces the map selection** with those tokens; rows follow it as today ([FR-CBT-33](combat-tracker.md#6-functional-requirements)). Rows from Add target stay. Rows can be added and removed by hand afterwards. Tokens not in the fight show in the existing "N selected not in combat". Moving the template later changes nothing until the button is pressed again. | |
| FR-AREA-05 | More than 20 rows: the existing "Max 20 targets" shows; **Roll saves** and **Apply** stay disabled until the DM removes some. Rows below the edge show as "↓ N more", as in Initiative. | OQ-AREA-08 |
| FR-AREA-24 | **The DM's own template stays while the popup is open.** Opening it forces the Select tool ([FR-MAP-33](scenes-map.md#6-functional-requirements)), which would clear this tab's ephemeral template; held, it stays drawn and sent as before. A scene switch, leaving the map or going not live still ends it. On close the AoE tool returns with it and its Keep / Clear, so Later and Undo still find it. | Client only |

**What a success does**

| ID | Requirement | Notes |
|---|---|---|
| FR-AREA-06 | A spell row gains optional **`onSuccess: "half" \| "none"`**, allowed only with `roll: save`. The sheet's spell form shows **On a success** beside the save ability: **From its text** (absent, default) · Half · Nothing. Same editors as the row. | OQ-AREA-03 |
| FR-AREA-07 | When a save card is made, the server stamps `saveDc.onSuccess`: the row's value; else from the texts of every compendium spell of that exact name the roller may read (matched as [FR-CMP-77](compendium.md#6-functional-requirements)); else **half**. So rows with a save set work without an edit. Old cards without the field read as half. | Texts come from a reader given to the command at registration |
| FR-AREA-08 | **Text rule** (pure, shared; reads the entry's rendered text, SRD and 5etools alike). "half as much" or "half damage" → half. Else "succeed on a … saving throw or take ‹dice›", or "On a failed save, … takes ‹dice› … damage" → none. Else unknown → half. Several entries that disagree → half. | SRD, 53 spells matched: 37 half, 8 none, 8 unknown |
| FR-AREA-09 | The popup's save line reads "DC 15 DEX ·" and a **Half \| Nothing** switch "on a success", preset from the card. Changing it re-presets every row the DM hasn't set by hand. It changes this card's popup only, not the spell. A spell's damage-only card without a save shows a muted "No save DC on this card" instead, and no Roll saves. | Replaces the fixed text |

**Roll saves**

| ID | Requirement | Notes |
|---|---|---|
| FR-AREA-10 | **`cbt.rollSaves {cardId, targets: [{targetId, mode: "normal" \| "advantage", replaces?}]}`** (DM; 1–20 unique targets). In one transaction it rolls `1d20 + save bonus` per target with the card's ability, as [`cbt.rollAbility`](combat-tracker.md#6-functional-requirements) does (overrides and active effects such as Bless count), compares it with the card's DC (total ≥ DC = success) and stores the result (FR-AREA-13). | Dice from `ctx.dice` |
| FR-AREA-11 | **Refusals**, nothing rolled: no started encounter or card not pending → `conflict`; card without a save, or a target that is a PC or the attacker → `invalid`; unknown or removed target → `not_found`; a target that already has a save not named in `replaces` (its roll id) → `conflict` "Saves were just rolled". A monster without ability scores is skipped and returned in `skipped`; its row reads "No ability scores". | |
| FR-AREA-12 | **Button:** "Roll saves (8)" counts the monster rows without a current save and rolls only those, so a row added later rolls alone. None left → disabled "Saves rolled". Disabled until FR-AREA-14's read returns or fails. Companions count as monsters. | OQ-AREA-06 |
| FR-AREA-13 | **Stored per card, DM only:** record `card-saves` (§8). It survives Later, a reload, a restart and a second DM tab. It leaves the wire when the card is applied, dismissed or its encounter ends; **Undo** brings it back with the card, so nobody rolls twice. | As `hit-ruling` (FR-CBT-91) |
| FR-AREA-14 | **Magic Resistance** = a trait of that name (case and a trailing bracket ignored). Imported monster: its compendium entry's traits. Custom monster: its sheet's Features rows; with no Features rows, the entry it derives from. It applies only to cards made by a **spell**. DM read: `GET /api/encounters/:id/magic-resistance`. | 31 SRD monsters |
| FR-AREA-15 | **adv switch** on every monster row. Default: what its stored save was asked with (so a reload or a second tab keeps it), else on where FR-AREA-14 applies. Switching a rolled row marks its save as not current ("Roll saves (1)" rolls it again); switching back restores it. Effects may still add disadvantage: the row shows the mode actually rolled. | |

**Rows, amounts and Apply**

| ID | Requirement | Notes |
|---|---|---|
| FR-AREA-16 | **Row on a save card:** name, save result ("✓ 17" / "✗ 9" / "—"), adv, **Save** (Full · Half · None), **Defense** (Normal · Half · None · Double), HP preview. No AC, no Hit / Miss: Save None replaces Miss, and Apply sends `hit: true` for every row. Save and Defense start at the same place on every row. | §7 |
| FR-AREA-17 | **Presets:** Save = Full on a fail; on a success what FR-AREA-09 says; Full with no roll. A PC's row shows no pick until the DM sets one, and beside Apply reads "Thorn: set the save"; Apply still works and counts it as Full. Defense = the target's defense for the type, as today ([FR-MOD-25](effect-modifiers.md#6-functional-requirements)). A Save the DM sets by hand stays when that row is rolled later; its roll still shows. | |
| FR-AREA-18 | **Amount** = ⌊⌊damage × save⌋ × defense⌋, by the traps' `outcomeAmount` ([FR-TRAP-07](traps.md#6-functional-requirements)). Extra damage parts and trigger parts take the same save step, then their own defense; the parts are summed. A trigger part's default target is the first row whose Save isn't None: there it would spend its charge for 0. | 28 → 14 → 7 |
| FR-AREA-19 | `cbt.applyCard` targets gain optional **`save: "full" \| "half" \| "none"`**, only on save cards (else `invalid`); absent = full. `multiplier` is then the defense step. The server computes the amount, stores the step on the `hp_change` row, and applies the DM's steps, whatever was rolled. `raw` keeps its meaning (FR-CBT-138). | |
| FR-AREA-20 | **Outcome line** per target as today; a save step adds "(half on a save)" or "(none on a save)", with a defense "(half on a save, then half)". **Players get these words**, in the line and on the roller's resolved card, **only while a saves line of this card that lists the creature is public when Apply is pressed** (FR-AREA-22; hiding that line hides the words too), attacker and creature not hidden. A creature without a roll goes by the card's lines; without any saves line there are no words. Lines already written stay as they are. Otherwise the step stays in `dmPayload`, and they see the amount and today's defense suffix. Undo is unchanged ([FR-CBT-35](combat-tracker.md#6-functional-requirements)). | Also for steps set by hand |

**Game log**

| ID | Requirement | Notes |
|---|---|---|
| FR-AREA-21 | **One line per press** of Roll saves: kind `cbt.saves`, category saving throw. DM: "Fireball, DEX saves, DC 15: Goblin 1 ✗ 9 · Goblin 2 ✓ 17 · Quasit ✓ 16 adv", with dice. | |
| FR-AREA-22 | **Players** get the line only if the DM shows saving throws ([FR-DICE-13](dice-roll-log.md#6-functional-requirements)) and the attacker isn't hidden. It holds each creature's name, total and ✓ / ✗: no DC, dice, bonus or adv. Creatures the roll guard keeps from players (hidden or renamed) are left out, with no count or gap: `payload` holds only the listed ones, whatever `public` is. None left → DM only, and the DM can't reveal it (`conflict` "No creature players may see"). | |
| FR-AREA-23 | The entry's `rollIds` holds only the listed creatures' d20 rolls (≤ 20, the entry limit). Left-out creatures' and bonus dice's roll ids go in `dmPayload`, so the command runs the roll guard per creature. An id gives a player nothing more: roll rows never go on the wire. Left-out d20s don't count in stats. The line can't be rerolled. | As FR-MOD-57 |

## 7. UI/UX notes

Reference [visual-direction](../design/visual-direction.md). Kit Button, ToggleGroup, Select, Popover, Tooltip; no new styling.

```text
┌─ Mira — Fireball ────────────────────────────────────────┐
│ Damage, fire [8d6]                                  [28] │
│ DC 15 DEX · [Half|Nothing] on a success                  │
│ [Targets in area]  [Roll saves (8)]                      │
├──────────────────────────────────────────────────────────┤
│ Goblin 1  ✗  9  adv  [Full|Half|None]  [Normal ▾]  7 → 0 │
│ Quasit    ✓ 16 [adv] [Full|Half|None]  [Half ▾]    7 → 0 │
│ Thorn     —          [Full|Half|None]  [Normal ▾] 31 → 3 │
├──────────────────────────────────────────────────────────┤
│ Dismiss                                       [Apply 28] │
└──────────────────────────────────────────────────────────┘
```

- **Width stays 440** (FR-KIT-66). A row stays one line: the name truncates in its chip with a Tooltip, and Defense is a compact Select instead of four buttons. Hint and trigger chips wrap below, as today.
- **20 rows:** the list keeps today's height (288 px, about eight rows) and scrolls; the save line, both buttons and Apply stay in view.
- **Off the party:** the popup is placed once, when it opens. For cards with Targets in area, placement counts the **full list height**, not one added row, and keeps the spot inside the work area at that height, so filling the list neither grows it over PC tokens nor pushes it up onto them (amends FR-NOTE-81). Best effort, as today, when no spot is free.
- **States:** no template, no rows, more than 20 → buttons disabled with the reason; while rolling → disabled; offline → disabled, as every intent.
- **DM view:** all of the above. **Player view:** no new controls except On a success on their spell; their card, the outcome lines and the saves line if shown.
- Test IDs `area-*` (§9.5): `area-targets`, `area-template-option`, `area-roll-saves`, `area-on-success`, `area-save-result`, `area-save`, `area-adv` (+ `data-record-id`). Defense keeps `cbt-popup-target-mult`.

## 8. Data model

New table and nullable column only (AGENTS §3).

| Entity | Field | Type | Notes |
|---|---|---|---|
| **CardSaves** (`card_saves`, new) | id, campaignId, encounterId, cardId (unique), createdAt | | One per card; deleted with its encounter |
| | targets | JSON leaf | 1–40 × `{targetId, rollId, asked, mode, total, success}`; oldest dropped over 40 |
| HpChange | saveStep | `full \| half \| none` \| null | Null = not a save card |
| Spell row (`creature_sheet.spells` JSON) | onSuccess? | `half \| none` | FR-AREA-06 |
| Damage card payload (JSON) | saveDc.onSuccess? | `half \| none` | FR-AREA-07 |
| Damage card resolution (JSON) | targets[].save? | `half \| none` | Only where FR-AREA-20 lets players read it |

- **Derived values:** the amount; Save and Defense presets; who is in the area; Magic Resistance.
- **Persisted runtime state:** `card_saves`. The DM's edits stay client memory until Apply, as today (FR-CBT-90).

## 9. API & events

**REST**

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/encounters/:id/magic-resistance` | DM | `{combatantIds}`; read when a spell's save card opens and when combatants change |

**WS intents**

| Intent | Who | Validation |
|---|---|---|
| `cbt.rollSaves {…}` → `{entryId, skipped}` | DM | FR-AREA-10, -11 |
| `cbt.applyCard` + `targets[].save?` | DM | FR-AREA-19 |
| `char.putRow` + `onSuccess?` | DM, owner unless locked | FR-AREA-06 |

**WS events**

| Event | Changes | Visibility |
|---|---|---|
| `SavesRolled {cardId, encounterId, entryId}` | `card-saves` upsert, log entry | `card-saves` DM only; the entry per FR-AREA-22 |
| `AttackApplied`, `NotificationDismissed`, `CombatEntryUndone` | as today, + `card-saves` delete / upsert (FR-AREA-13) | DM only |

All logged. `SavesRolled` is not undoable: rolls are facts (FR-CBT-52).

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| Roll saves, set save steps, read Magic Resistance | Yes | No (`forbidden`) | Role |
| Set On a success on a spell | Yes | Own sheet, unless locked | As `char.putRow` |
| See `card-saves` | Yes | Never | Record visibility |

## 11. Edge cases & failure modes

- **Player disconnect:** their ephemeral template goes after 3 s; targets already taken stay.
- **Spell added from the compendium:** its row has no save until someone sets one ([FR-CMP-28](compendium.md#6-functional-requirements)); the popup says so (FR-AREA-09).
- **DM disconnect / reconnect:** rolled saves return in the snapshot. Unsent edits survive a reconnect, not a reload. The DM's own ephemeral template goes (FR-AREA-24).
- **Server crash:** Roll saves and Apply are one transaction each: all or nothing.
- **Two DM tabs:** the second Roll saves gets `conflict` and shows the first one's results.
- **The caster in its own area:** never a target of its own card (FR-CBT-33); the DM uses direct damage.
- **Damage on a success too** (Heat Metal): the DM sets Full.
- **Physical dice:** Roll saves always rolls on the server. A DM who rolls by hand sets the row, or uses the Initiative row's save (FR-CBT-44).
- **Invalid input:** strict zod; another campaign's card → `not_found`.

## 12. Performance & bandwidth

- `card-saves` ≤ 5 KB, DM only, pending cards only. The log line ≤ 1.5 KB for players, ≤ 5 KB for the DM. Re-run the DM CON-44 test with 20 saves on a card.
- Who is in the area is computed on the DM's client: one template's squares against ≤ 200 tokens.
- One transaction rolls ≤ 20 saves. Players get at most one frame per press.

## 13. Test plan

Bundle **`area-spells`** (on `base`): `player-2`; a started encounter on a battle scene. Mira (`player-1`, DC 15, rows Fireball 8d6 fire and Sacred Flame 1d8, neither with `onSuccess`), Thorn (`player-2`), Goblin 1–6, a **hidden** Goblin 7, a **renamed** goblin ("Cloaked figure"), a Goblin with a fire-resistance effect, and a custom Quasit with a Magic Resistance Features row. A kept template "Fog Cloud" covers two goblins.

| Level | What |
|---|---|
| Unit | `FR-AREA-02` each rule in order, the DM's own on a DM card, list when none; `FR-AREA-03` part-covered large token, attacker and 0 HP left out; `FR-AREA-08` the SRD list 37 / 8 / 8 by name; `FR-AREA-15` current / not current, default from the stored save; `FR-AREA-17` presets; `FR-AREA-18` each save × each defense, odd totals, extra and trigger parts, trigger default skips None; `FR-AREA-24` held: tool switch keeps it; scene switch, unmount, not live end it; close restores the tool |
| Integration | `FR-AREA-08` on 5etools-rendered text; `FR-AREA-07` row value, text, unknown, old card; `FR-AREA-10`, `-11` every refusal, second roll, skipped; `FR-AREA-13` restart, apply, dismiss, end, undo; `FR-AREA-14` the bundled SRD's Quasit imported, one derived without copied text, a custom one, not a spell; `FR-AREA-19` amounts, `save` on another card refused, old callers unchanged; `FR-AREA-22` a line listing nobody can't be revealed; crash before commit → nothing; `upgrade:check` |
| Leak scan | Both players' frames, snapshots and acks, with saving throws **shown** and **hidden**: no `card-saves`; no name, total or roll id of Goblin 7 or "Cloaked figure", nor its real name; no dice, bonus, `advantage` or DC in the saves line; hidden attacker → no line. Outcome lines and the resolved card: no save words for Goblin 7, "Cloaked figure", or anyone with saving throws hidden. Again after the DM reveals the line |
| E2E | `area-spells.e2e.ts`: player's template → Targets in area → Roll saves → presets match the shown rolls → Apply → HP → Undo → saves still there; 20 rows at 1280×720: Apply in view, no PC token covered (tokens laid out so a spot is free) |

**Walkthrough** (DM A; players B = Mira, C = Thorn). Dice are real, so check the rule, not a number.

1. B: draw a 20 ft sphere over the goblins, the Quasit and Thorn, don't keep it; roll Fireball's damage.
2. A: open the card → "DC 15 DEX", Half set. Targets in area → every creature in the sphere, no list shown, despite Fog Cloud.
3. A: the Quasit's adv is on, the goblins' off; Thorn has "—" and Full. Roll saves → each monster row filled; the fire-resistant goblin has Defense Half; Thorn unchanged.
4. A: set the Quasit's Defense to Half and Thorn's Save to Half. Previews: a saved, resisting creature takes a quarter, rounded down twice.
5. B, C: the saves line lists the visible goblins and the Quasit without DC or adv; nothing about Goblin 7 or "Cloaked figure". With saving throws switched off, a second card gives them no line.
6. A: reload → saves still there. Apply → HP drops; B, C see "(half on a save)" for the visible goblins, only an amount for "Cloaked figure", no line for Goblin 7; B's card gives Goblin 7 a nameless amount, no save words.
7. A: Undo → HP back; the card reopens with its saves and no new roll.
8. B: Sacred Flame on one goblin → A: "Nothing" is preset; a success gives None and 0 damage.
9. B: remove the sphere; A: on the next Fireball card, Targets in area takes Fog Cloud (the only one). B draws again and A keeps a third template: B's is still taken.
10. A: draw a sphere, don't keep it; a goblin's Attack ▸ Damage → the popup opens, the sphere stays, Targets in area takes it, no Roll saves. Later → the AoE tool and the sphere are still there.

## 14. Dependencies

No ADR changes.

| On | What we need | Status |
|---|---|---|
| [combat-tracker](combat-tracker.md) | Amends FR-CBT-33 (Targets in area sets the selection), FR-CBT-34 and -82 (save step before each multiplier), FR-CBT-72 (the fixed "Half on a successful save" hint; rows without Hit on save cards), FR-CBT-24, -42 and -73 (line and card words, FR-AREA-20's limit for players) | complete |
| [effect-modifiers](effect-modifiers.md) | Amends FR-MOD-38, -39 (trigger parts take the save step first, default target); FR-MOD-25 unchanged | complete |
| [character-sheet-full](character-sheet-full.md) | Amends §8.2 spell row (`onSuccess`) and its form | complete |
| [kit-parity](post-mvp/kit-parity.md) | Amends FR-KIT-64 (row controls on save cards); FR-KIT-66 kept | complete |
| [notifications](notifications.md) | Amends FR-NOTE-81 (counted height on these cards) | complete |
| [scene-tools](scene-tools.md), [scenes-map](scenes-map.md) | Amends FR-SCN-22 and FR-MAP-33 (FR-AREA-24's hold); drawn templates and `templateCells` read only | complete |
| [dice-roll-log](dice-roll-log.md) | Amends FR-DICE-100 (a saves line listing nobody can't be revealed) | complete |
| [spell-fx](spell-fx.md) | Read only: `fx.templateId` ([ADR-0071](../architecture/adr/0071-spell-fx.md)) | complete |
| [compendium](compendium.md) | Read only: name match, entry text and traits; FR-CMP-28 unchanged | complete |
| [traps](traps.md) | Reuses `outcomeAmount`, `SaveStep`, `OnSuccess` | complete |

## 15. Open questions

Every row: **Decided: orchestrator pick under [#489](../decisions-log.md), for the DM's review.** Bold = the pick.

| ID | Question | Options (pick marked) and reason | Blocking? | Affects |
|---|---|---|---|---|
| OQ-AREA-01 | Which template is "the spell's own"? | **A. Cast into it, else the rolling player's ephemeral one, else one labelled with the spell's name** · B. Only a cast link. Reason: only one spell has a cast link today | No · decided | FR-AREA-02 |
| OQ-AREA-02 | Targets in area on damage cards without a save | **A. Yes, any card without a to-hit** · B. Save cards only. Reason: free, and helps with breath weapons | No · decided | FR-AREA-01 |
| OQ-AREA-03 | How imported spells learn what a success does | **A. Read from the text when the card is made; the row's setting wins** · B. Written by Add to sheet. Reason: B misses every spell already on a sheet | No · decided | FR-AREA-06, -07 |
| OQ-AREA-04 | A monster's own area attacks (breath weapons) | **A. Not now: their damage cards get Targets in area, no Roll saves** · B. A save on attack rows · C. DC typed in the popup. Reason: not free (attack rows have no save), and the targets are mostly PCs | No · decided | §16 |
| OQ-AREA-05 | Resistances printed in a stat block | **A. The DM sets Defense by hand, as today** · B. Read them from the stat block. Reason: B changes every damage card; worth its own request | No · decided | FR-AREA-17 |
| OQ-AREA-06 | Companions in the area | **A. Rolled with the monsters** · B. By hand, as PCs. Reason: the DM rolls their saves today | No · decided | FR-AREA-12 |
| OQ-AREA-07 | Where rolled saves are kept | **A. A DM-only record per card** · B. The popup's memory · C. On the card. Reason: B loses them on reload and Undo, C sends them to the player who owns the card | No · decided | FR-AREA-13 |
| OQ-AREA-08 | More than 20 creatures | **A. Keep the limit of 20** · B. Raise it. Reason: also the log entry's roll limit | No · decided | FR-AREA-05 |
| OQ-AREA-09 | What players read in the saves line | **A. Name, total, ✓ / ✗** · B. Also DC and adv. Reason: adv reveals a trait | No · decided | FR-AREA-22 |
| OQ-AREA-10 | Glossary: **Save step** (what a target takes after its save: Full, Half or None, before its defense) and **Save card** (a damage card with a save DC) | **Add both** | No · decided | glossary |

## 16. Out of scope

- **Save cards for monsters' and NPCs' spells**, a later request: NPC sheet spells roll plainly in combat ([FR-CHARX-131](character-sheet-full.md#6-functional-requirements)). Targets in area works on their damage card.
- Breath weapons and other attack rows with a save (OQ-AREA-04); saves on cards made from the tray without a sheet row.
- Printed resistances (OQ-AREA-05), other traits, conditions on a failed save, saves for PCs ([roll requests](dice-extras.md#6-functional-requirements), [traps](traps.md)).
- Add to sheet filling in a spell's save, DC or damage.
- MCP tools for Roll saves.

## 17. Build slices

In order; 3 can run beside 2, and 5 beside 4 except for its one line in `attack-popup.tsx`. Existing tests that read a save card: `charx-routes.test.ts`, `split-attack.test.ts` (server), `kit-card.test.tsx`, `late-fill.test.tsx` (popup). **S** = shared file.

| # | Slice | Files |
|---|---|---|
| 1 | **Two steps at Apply:** `save` per target, `saveStep`, trigger parts, line and card words. Lands every schema change of this feature | **S** `src/server/db/schema.ts` (table and column), `src/shared/events/combat-tracker.ts`, `src/shared/character-sheet/sheet.ts` (`onSuccess`), protocol §221, data model §169. `src/shared/combat-tracker/{schemas,log-kinds}.ts`; `src/shared/combat-tracker/rules.ts` and `src/client/player/features/combat-tracker/card-view.tsx` (resolved card); `src/server/features/combat-tracker/{hp,rows}.ts`; `damage.ts` and `index.ts` there (the spell-text reader's seam, empty until slice 3); `src/server/features/dice-roll-log/roll-guard.ts` (guard a creature without a roll); `src/server/features/effect-modifiers/apply-hook.ts` |
| 2 | **Roll saves on the server:** command, `card-saves` life cycle, log line, Magic Resistance read, bundle | **S** `src/shared/dice-roll-log/kinds.ts`, `fixtures/bundles/index.ts` (one line each). `src/server/features/combat-tracker/`: new `saves.ts`, `magic-resistance.ts`; `records.ts`, `rows.ts`, `hp.ts` (undo), `card-kind.ts`, `routes.ts`, `index.ts`. `src/server/features/dice-roll-log/hidden.ts` (FR-AREA-22). `fixtures/units/area-spells/` |
| 3 | **On a success:** text rule, stamp on the card, form field | new `src/shared/compendium/on-success.ts`, `src/server/features/compendium/spell-texts.ts` (the reader); `src/server/features/combat-tracker/damage.ts`; `src/client/common/features/character-sheet/ActionsTab.tsx` |
| 4 | **Popup:** save rows, Roll saves, adv, placement height | `src/client/dm/features/combat-tracker/`: new `save-rows.tsx`; `attack-popup.tsx`, `targets.ts`, `popup-store.ts`, `popup-placement.ts`, **S** `popup-parts.ts` (the row view gains the save step); `src/client/dm/features/effect-modifiers/popup-triggers.tsx` |
| 5 | **Targets in area**, the template hold | `src/client/dm/features/combat-tracker/`: new `area-targets.ts`, `area-button.tsx`; one line in `attack-popup.tsx`. Assigned to this slice for the hold: `src/client/common/features/scene-tools/{aoe-store.ts, layers/TemplatesLayer.tsx}`, `src/client/dm/features/scenes-map/selection.ts`. **No edit to `MapCanvas.tsx`** (being split) |
| 6 | **E2E, walkthrough, product update entry** | `e2e/area-spells.e2e.ts` |
