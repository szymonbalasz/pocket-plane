---
title: Stronghold upgrades and reports
prefix: HREP
status: in-review
owner: spec-stronghold-reports
phase: post-mvp
---

# Stronghold upgrades and reports

> Asked for by the DM, 2026-12-23. Builds on [strongholds](strongholds.md) and the [calendar](calendar.md), and **reverses** three earlier choices: no reports or build countdowns ([HOLD §4](strongholds.md#4-non-goals)), no automatic payment ([OQ-HOLD-03](strongholds.md#15-open-questions)), nothing tied to dates ([CAL §4](calendar.md#4-non-goals)). What the DM has said and what is still a pick is marked in §15. "Room" = the glossary's **Facility**.

## 1. Summary

- **Rooms get a full card:** picture, description, whole rules text, requirements, staffing, income such as "1d4 × 90 gp", and a bonus to other rooms' income (**morale**).
- **Rooms are built and upgraded over in-game days.** Passing days in the calendar moves the work on.
- **Every so many days a report is drafted:** income, costs, the steward's share, building work. A player rolls the income, the DM approves, the gold lands in the Stores.
- **All of it works over MCP too.**

## 2. Scope

- Room and staff details, build and upgrade, days passing, morale, reports, income rolls, payment through the Stores, MCP tools for strongholds and the calendar.

## 3. Goals

- "The party travels for five days" takes the DM one form: date, building work and report move together.
- A month's report takes under two minutes at the table, and nothing changes the gold before the DM approves.
- No player learns of a DM-only room, staff member, stronghold or draft.

## 4. Non-goals

- Events or random trouble, a morale score with its own effects, resident headcount and living costs (DM: dropped), crafting, room benefits applied to sheets (use a [reminder](reminders.md) or a preset).
- Players starting work or approving a report.
- A catalogue of rooms (licence, [FR-HOLD-40](strongholds.md#6-functional-requirements)): the DM's own rooms are data in the DM's campaign.

## 5. User stories

- **DM:** I pick Upgrade on the smithy, see the cost and what is needed, and start it. The old smithy works until the new one is done.
- **DM:** I pass 30 days. The report is there; I ask one player for the income rolls, add a few lines in the castellan's voice, and approve.
- **Player:** I roll the herb beds' income and see "3 × 90 = 270 gp", then read the report.

## 6. Functional requirements

### 6.1 Room and staff details

| ID | Requirement |
|---|---|
| FR-HREP-01 | **Room details**, all optional: `description` ≤ 600, `rules` ≤ 2,000, `requirements` ≤ 400, `staffing` ≤ 300 (plain text), one image, `incomeTimes` 1–999 (default 1), `incomeDays` 1–999 (default 30: one roll is worth 30 days), `bonus` (FR-HREP-05). The room's `effect` (≤ 600) stays as the short text in the list. |
| FR-HREP-02 | **Staff details**, optional: `about` ≤ 2,000, seen by whoever sees the staff member; `creatureId`, a custom creature of the campaign, **DM only**: a button opens its sheet. No creature is ever needed or made. A deleted creature empties the link. |
| FR-HREP-44 | **Head count:** a staff row may stand for several people, `count` 1–999 (default 1): "Porters ×10", "1 gp a day each". The totals count every head. (DM, 2026-12-23) |
| FR-HREP-45 | **Pictures in the list:** once a room of the list has a picture, each row starts with a small one; a click opens the card. A room without one gets a stand-in, so the names line up. (DM, 2026-12-23) |
| FR-HREP-03 | Details are saved with their room or staff member in one transaction (`hold.saveFacility` / `hold.saveStaff` gain `detail?`; absent = unchanged) and deleted with it. What the DM typed in an editor outlives a reconnect and a click beside it; beside a Save that is off stand the fields to check. |
| FR-HREP-04 | **Income** reads "1d4 × 90 gp every 30 days". The multiplier is a field, not dice notation: [FR-DICE-01](dice-roll-log.md#6-functional-requirements) stays. The room's Income button ([FR-HOLD-33](strongholds.md#6-functional-requirements)) still only rolls; its label adds "× 90 gp". |
| FR-HREP-05 | **Bonus** `{percent 1–200, facilityId \| null}`: null = every room with income, itself included; else that room only. It counts while the giving room is **built and not DM only**, for the DM too, so no sum can tell of a hidden room. Bonuses add up: 10 % + 10 % = 20 %. |
| FR-HREP-06 | **Morale** = the sum of the bonuses for every room, shown beside the totals as "Morale +20 %" (the DM's header has no room left on one line), the giving rooms in its tooltip; none → not shown. Everyone sees the same number. A room with a bonus of its own reads "Income +50 %" in its row. |
| FR-HREP-07 | **Upkeep and wages are gp a day** (they had no unit before). Labels and totals say so: "Upkeep 6 gp a day · Wages 5 gp a day". Stored numbers aren't changed; the product update tells the DM to check them. Only **built** rooms count in the upkeep total: a planned upgrade costs nothing yet, a replaced room no longer. |

### 6.2 Building and upgrading

| ID | Requirement |
|---|---|
| FR-HREP-08 | **Build…** on a planned room, **Upgrade…** on a built one (DM). Upgrade lists the planned rooms that replace this one, and **New room…**, which opens the editor with Replaces filled in; while one is in work, only that is said. |
| FR-HREP-09 | The dialog shows cost, days, requirements and staffing, and **Paid from**: **Already paid** (the start value, moves no gold) · the Stores · the party pot. The amount starts at the room's cost and can be changed. Below zero it warns but allows, as every coin move ([#150](../decisions-log.md)). Requirements are text: the DM judges them. A DM-only room offers only Already paid: a ledger entry would name it. A DM-only stronghold doesn't offer the party pot, for the same reason; a payment from its Stores stays the DM's, also once it is shown. |
| FR-HREP-10 | `hold.startWork`: the room becomes `building` with 0 days done; paid from the Stores → one ledger entry to Outside, "‹Room›: building"; from the pot → one negative loot entry with that text (the pot has no move to Outside, [FR-LOOT-06](party-loot.md#6-functional-requirements)). Only a `planned` room; one that replaces another needs that one `built`, else `conflict` "Build ‹Room› first". One successor in work per room → `conflict`. |
| FR-HREP-11 | While building, the row reads "5 of 12 days". **Finish now** (`hold.finishWork`, asks once) ends it at once. A room without build days waits for Finish now; 0 days is done at the start. |
| FR-HREP-12 | **Finished:** the room is `built`, and the room it replaces becomes `replaced` in the same transaction. Until then the old one keeps its income, upkeep and bonus. Its staff, and any bonus aimed at it, move to the new room (the new room's own bonus for the old one is then for itself). A **DM-only** new room isn't shown by finishing: players see the old one replaced, not by what, and the dialogs say so. |
| FR-HREP-13 | The editor may still set any state by hand, as today; that pays nothing and replaces nothing. |

### 6.3 Days passing

| ID | Requirement |
|---|---|
| FR-HREP-14 | Moving the date **on** by N days (`cal.move`, any way) moves every stronghold on by N, DM-only ones too, in the same transaction: work gets N days, finished rooms finish on their own day, the report counter runs. Long jumps are worked out per change, not per day. |
| FR-HREP-15 | **Going back** changes no stronghold. It remembers the days it is ahead, and later days count only once the date has caught up. So 30 typed instead of 3, then 27 back, never counts a day twice. |
| FR-HREP-16 | The date form shows a tick **Strongholds too** (on) while the campaign has a stronghold. Off = only the date changes. |
| FR-HREP-17 | **Pass days…** becomes a button beside +1 day and +1 week: a number and an optional **What for** (≤ 60). The log line reads "5 days pass: travel to the coast. It is …" ([FR-CAL-08](calendar.md#6-functional-requirements)). |
| FR-HREP-18 | **Long rest:** "Rest the party…" ([FR-PARTY-79](party-board.md#6-functional-requirements)) shows **A day passes** (on) for a long rest while the calendar is on and set up. One transaction with the rest. Resting from a single sheet never moves the date. |
| FR-HREP-19 | The shared date line never names strongholds. What finished or fell due is a toast to the DM: "Herb Beds is finished", "Report 3 is ready". |
| FR-HREP-20 | **Calendar off:** building ends with Finish now, reports with Make report (FR-HREP-23). Nothing else is lost. |

### 6.4 Reports

| ID | Requirement |
|---|---|
| FR-HREP-21 | **Report settings** per stronghold (DM only): every N days (1–999, or none; starts at none), **steward** (a staff member), steward's share 0–50 % of the profit, who rolls the income (a character), and up to 10 **fixed costs** (label ≤ 60; whole gp or dice, e.g. `1d100+50`; every so many days, 30 by default), and the **days counted so far**, so a stronghold can start in the middle of a period. |
| FR-HREP-22 | Every N days a **draft** is made, DM only. A jump over several due days makes one draft each, at most 12, else `invalid` "That is more than 12 reports. Pass fewer days or untick Strongholds too". |
| FR-HREP-23 | **Make report…**: now, for the days since the last one, or for a number typed in (1–999; every built room then counts for all of them). It restarts the counter. |
| FR-HREP-24 | **Lines of a draft:** one per room with income, per room with upkeep, per staff member with a wage, per fixed cost. Room lines go by the days the room stood in the period, so an upgrade halfway counts both rooms for their part; wages and fixed costs go by the days of the period. **DM-only rooms and staff get no line**; the draft tells the DM "2 DM-only rows are left out". |
| FR-HREP-25 | **An income line** = roll × multiplier × (100 % + bonuses) × days stood in the period ÷ the room's `incomeDays`, rounded down once. So a 10-day report pays a third of a 30-day roll. Shown in full: "3 × 90 = 270, +20 % = 324 gp". Bonuses are those on the day the draft is made. |
| FR-HREP-26 | **Ask for rolls** (DM): the chosen character's player gets one notification, "Greystone Keep: 2 income rolls", that opens the report. They see the income lines only, each with a **Roll** button (own dice, tray and physical dice as usual). |
| FR-HREP-27 | `hold.rollIncome`: that player or the DM, once per line (`conflict` after). One public log line with the sum of FR-HREP-25. For a DM-only stronghold rolls can't be asked for (`conflict` "Show the stronghold first"), and the DM's own roll there is DM only. No reroll and no gem, as a roll request's answer. The DM can type a number instead, or clear a line so it can be rolled again. **The app never rolls income by itself.** |
| FR-HREP-28 | Dice in a fixed cost: the DM rolls (DM-only log line) or types the number. |
| FR-HREP-29 | **Profit** = income − costs. **Share** = the steward's percent of a profit above 0, rounded down; its label is the steward's name, or "Steward" without one or while that staff member is DM only. **Net** = profit − share. Building costs are listed for information and counted in none of them. |
| FR-HREP-30 | **Work** is filled in: what finished, what is in work and how far, DM-only rooms left out. **Text** (≤ 4,000) is the DM's, or an agent's over MCP: staffing, incidents, the steward's voice. |
| FR-HREP-31 | Until approval the DM changes any amount or label, adds and removes lines, and may **Discard** (asks once). Later room edits don't change a draft, but one: **hiding a room or staff member takes their lines, work and name out** of every report not yet approved, in the same transaction. A stale edit (`rev`) → `conflict` "This report changed. Open it again". |
| FR-HREP-32 | **Approve** is off while an income or cost line has no number. In one transaction: income Outside → Stores, costs with the share Stores → Outside (one entry each, none for 0), the report is locked and players may read it. A loss may leave the Stores below zero; the confirm says so. |
| FR-HREP-33 | An approved report never changes, whatever happens to its rooms or staff: it holds finished text. A mistake is put right with an ordinary coin move. |
| FR-HREP-34 | At most 120 reports a stronghold. At the limit no draft is made and the Money tab says so; the DM can delete old ones. Deleting a report moves no gold. |

### 6.5 Visibility

| ID | Requirement |
|---|---|
| FR-HREP-35 | Details follow their room or staff member, reports their stronghold: hidden with it, by a server-written `hidden` copy, rewritten in the same transaction as every flip (as reminders' `linkHidden`). |
| FR-HREP-36 | A player gets a report's income lines once rolls are asked for, all of it once approved, before that nothing: no frame, count or number gap. Report settings, `creatureId` and the left-out count never reach players. |
| FR-HREP-37 | A `bonus` for a DM-only room goes to players as if there were none. A room's image ID reaches a player only inside details they may see; that ID is the permission to load it ([FR-ASSET-11, -12](assets-pipeline.md#6-functional-requirements)). |

### 6.6 MCP

Over the client's own intents ([ADR-0072](../architecture/adr/0072-agent-mcp-server.md) D4); each write has a `plan_check` checker.

| ID | Tool | Does |
|---|---|---|
| FR-HREP-38 | `strongholds_list`, `stronghold_get {id}` | Names, states, morale, Stores gold; or everything: rooms, staff, details, Stores, settings, report headers |
| FR-HREP-39 | `stronghold_save {id?, …}` | New, or edit: name, notes, defenders, shown or DM only, report settings |
| | `stronghold_put_room`, `stronghold_put_staff` | Add, or change by ID: only the given fields change |
| | `stronghold_put_reminder {id, facilityId?, …}` | A room's benefit as a [reminder](reminders.md) for the party or a character: add, or change by ID |
| FR-HREP-40 | `stronghold_build {id, facilityId, action: start \| finish, pay?}` | FR-HREP-10, -11 |
| | `stronghold_stores {id, coins? \| item?, from, to}` | Gold and items in or out; one end is always these Stores |
| FR-HREP-41 | `stronghold_report_get`, `stronghold_report_write` | Read; make, change lines and text, ask for rolls |
| | `stronghold_report_approve {id, name}` | FR-HREP-32; `name` must match the stronghold's. Only when the DM asks |
| FR-HREP-42 | `calendar_get`, `calendar_pass_days {days, reason?, strongholds?}`, `calendar_put_event` | Date, months and events; days on, or back below 0; an event |
| FR-HREP-43 | — | **No tool** removes a room, staff member, reminder, stronghold, report or event, rolls income, or sets up the months: the DM does that in the app |

### 6.7 Money and Defence

Asked for by the DM, 2026-12-23. Both tabs are for everyone, over what each may see.

| ID | Requirement |
|---|---|
| FR-HREP-46 | **Money tab:** a table for **an average 30 days** in gp: per built room with income or upkeep, then per staff row with a wage: Income · Costs · Left, and a total. Income = the average roll × multiplier × (100 % + bonuses) for 30 days; under the name stands the roll, "1d4 × 90 gp, +20 %". Below: the costs of a day, and how many days the Stores pay for them without income (all coins at their worth in gp). The steward's share isn't in it. DM-only rows are in the DM's table only, with eye-off and "(incl. DM only)". It only calculates: nothing is rolled, stored or paid. |
| FR-HREP-47 | **Planned rooms**, in work too: cost, days and **what the 30 days change by** once the room is built: its own income and upkeep, what its bonuses add to the others, less the room it replaces (all of them, for an upgrade of an upgrade). New staff's wages aren't known, and the tab says so. |
| FR-HREP-48 | **Defence tab:** the DM's list of what defends the stronghold, ≤ 8: name ≤ 60, count 1–999, stats ≤ 160 and notes ≤ 160 (plain text), and optionally **better** `{facilityId, stats}`: those stats count while that room is built ("Improved by ‹Room›"), before that the row says what it would bring ("With ‹Room›: …"). A room that takes the other's place takes this over; a removed room ends it. DM: Add, Edit, Remove (asks once). No catalogue of weapons ([FR-HOLD-40](strongholds.md#6-functional-requirements)). |
| FR-HREP-49 | **Who can fight:** a staff row has `fights` (off by default), "can fight" in its row. The Defence tab says "1 of 13: Brenna", every head counted, and the Defenders number of the header, which stays the DM's own and is left out while it is DM only. |
| FR-HREP-50 | A defence may be **DM only**. Players get neither it nor a count or gap, and an improvement by a DM-only room as if there were none. A change they can't see sends them no frame. |
| FR-HREP-51 | **MCP:** `stronghold_put_defence {id, defence}` adds, or changes by ID; `stronghold_get` gains `defences` (with `statsNow`) and `money`; `stronghold_put_staff` gains `fights`. No tool removes a defence (FR-HREP-43). |

## 7. UI/UX notes

[Visual-direction](../design/visual-direction.md) and the kit only. The Stronghold window keeps its size and gains two tabs after Staff: **Money** and **Defence** (§6.7). **The reports stand in the Money tab** (DM, 2026-12-23), above its table; there is no Reports tab.

```text
┌ Stronghold ───────────────────────────────────── – × ┐
│ Greystone Keep   Defenders 12                     [⋯] │
│ Facilities Staff Money Defence Stores Reminders Notes │
│ Report 3 · 30 days · 14 Deepfrost 1492         Draft  │
│  Forge Hall   2d6 × 20       [Roll]                   │
│  Herb Beds    3 × 90 = 270, +20 %             324 gp  │
│  Upkeep, wages, fixed costs                  −310 gp  │
│  Steward's share, 10 %                             –  │
│  Finished: Herb Beds · In work: Baths, 5 of 12 days   │
│ [Ask for rolls]              [Discard]  [Approve…]    │
└───────────────────────────────────────────────────────┘
```

- **Room card:** a click on a room's name opens its card in the window, with Back: picture, then the text. Without details the name isn't a link.
- **DM view:** as drawn; ⋯ gains Report settings… and Make report…. "Next report in 12 days" stands above the list.
- **Player view:** approved reports, newest first, and one with rolls asked for on top. Another player sees "Waiting for Mira's rolls". No reports → only the table.
- **States:** skeleton, Retry, "No reports yet" (DM), offline: readable, buttons disabled.
- **Test IDs:** `hold-card-*`, `hold-build-*`, `hold-morale`, `hold-report-*`, `hold-plan-*`, `cal-pass-*`, `party-rest-day`, `hold-money-*`, `hold-defence-*`.

## 8. Data model

New tables only; the `stronghold` record keeps its shape and its 48 KB bound ([proposed ADR](../architecture/adr/proposed-stronghold-details-and-days.md)). No column is renamed or dropped.

| Entity | Field | Type | Notes |
|---|---|---|---|
| **Stronghold detail** | id | text | The room's or staff member's ID; the stronghold's for `hold` |
| | campaignId, strongholdId, kind | text | `facility` \| `staff` \| `hold` |
| | description, rules, requirements, staffing / about | text | FR-HREP-01, -02 |
| | imageAssetId, creatureId | text \| null | |
| | incomeTimes, incomeDays, bonus | integer ×2, JSON leaf | |
| | daysDone | integer \| null | Work so far; null = 0 while building. The server's own: no editor or tool writes it |
| | count | integer \| null | Staff: heads; null = 1 |
| | fights | boolean \| null | Staff; null = no |
| | defences | JSON leaf \| null | `hold`: `[{id, name, count, stats, notes, better, dmOnly, betterHidden}]`, ≤ 8 |
| | hidden | boolean | FR-HREP-35 |
| **Stronghold plan** | id | text | The stronghold's ID |
| | reportEvery, sharePercent | integer | 0 = none |
| | stewardId, rollerId | text \| null | Staff member, character |
| | costs | JSON leaf | `[{id, label, gp \| dice, everyDays}]`, ≤ 10 |
| | sinceReport, ahead | integer | Days counted; FR-HREP-15 |
| | stood | JSON leaf | Days each room stood since the last report |
| **Stronghold report** | id, campaignId, strongholdId, number | text, integer | Number 1, 2, 3 … per stronghold |
| | state | `draft` \| `rolling` \| `approved` | |
| | rev, days, dateText | integer, integer, text | `dateText` empty without a calendar |
| | income, costs, share | integer \| null | Totals, for the list |
| | lines, work, text | JSON leaf ×2, text | Loaded per report |
| | rollerId, hidden | text \| null, boolean | |

- **Relations:** stronghold 1–n details, 1–1 plan, 1–n reports; all deleted with it. Removing a room removes its detail and every bonus pointing at it.
- **Derived:** morale, income sums, days to the next report. **Old strongholds:** no row = defaults, so nothing is copied at start.
- **Runtime state:** none; every counter is stored.

## 9. API & events

No REST. DM only, but for `hold.rollIncome`.

| Intent | Validation | Result |
|---|---|---|
| `hold.saveFacility`, `hold.saveStaff` `{…, detail?}` | FR-HREP-01, -02; image and creature of this campaign | as before |
| `hold.startWork {strongholdId, facilityId, pay?: {from: stores \| party, gp}}` | FR-HREP-10 | — |
| `hold.finishWork {strongholdId, facilityId}` | `building`, else `conflict` | — |
| `hold.saveDefence {strongholdId, defence}` | FR-HREP-48; the room is in this stronghold, else `not_found` | `{defenceId}` |
| `hold.removeDefence {strongholdId, defenceId}` | — | — |
| `hold.savePlan {strongholdId, …}` | FR-HREP-21 | — |
| `hold.makeReport {strongholdId, days?}` | FR-HREP-23 | `{reportId}` |
| `hold.saveReport {reportId, rev, lines, text}` | Not approved; FR-HREP-31 | `{rev}` |
| `hold.askRolls {reportId, characterId}` | A character with a player; an unrolled income line | — |
| `hold.rollIncome {reportId, lineId, manual?}` | FR-HREP-27 | — |
| `hold.approveReport {reportId, rev}` | FR-HREP-32 | — |
| `hold.deleteReport {reportId}` | — | — |
| `cal.move {…, strongholds?, reason?}` | FR-HREP-14 – -17 | — |
| `char.rest {…, passDay?}` | Long rest, calendar set up | — |

| Domain event (logged, not undoable) | Changes | Visibility |
|---|---|---|
| `StrongholdUpdated` | plus `stronghold-detail`, and the ledger entry when paid | FR-HOLD-08, FR-HREP-35 |
| `StrongholdDaysPassed` | stronghold, details, plan, drafts | Players: shown rooms only |
| `StrongholdPlanSaved` | plan | DM only |
| `StrongholdReportSaved`, `…Deleted` | report | FR-HREP-36 |
| `StrongholdIncomeRolled` | report, log entry | The log line: public, or DM only for a DM-only stronghold |
| `StrongholdReportApproved` | report, loot entries, `stores-coin` | As the Stores ([FR-LOOT-32](party-loot.md#6-functional-requirements)) |

- Every event is `quietWhenUnchanged` ([FR-HOLD-09](strongholds.md#6-functional-requirements)).
- Record types, all campaign scope, none in the snapshot: `stronghold-detail` and `stronghold-report-body` lazy `"ids"`; `stronghold-report` (header) and `stronghold-plan` lazy `"all"`.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| See details and approved reports | All | Of what they see | Visibility rule |
| Build, upgrade, pass days, settings, edit, approve | Yes | `forbidden` | Role |
| Roll an income line | Yes | The chosen character's player | Owner, state, line not rolled |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** open tabs load again; an unrolled line is still there. **DM disconnect:** the player can still roll.
- **Server crash:** date, building work and drafts are one transaction; so are approval, both ledger entries and the lock.
- **Concurrent edits:** two rolls on one line → the second gets `conflict`. The DM edits while the player rolls → `rev` refuses the edit, never the roll.
- **The roller's character is deleted or changes player:** the DM asks someone else; rolled lines stay.
- **Stronghold hidden while rolls are open:** the player loses it at once; a late roll → `not_found`.
- **Feature or campaign switch:** counters stand still; each campaign has its own.
- **Invalid input:** strict zod; IDs of another stronghold or campaign → `not_found`. Text is drawn as text, never HTML.

## 12. Performance & bandwidth

Estimates; slices 1 and 3 measure them (CON-44).

- **Snapshot:** 0 B. The `stronghold` record is unchanged, so ≤ 48 KB per edit and the ≤ 380 KB load hold.
- **Details:** ≈ 1.5 KB a room, loaded when a stronghold opens: ≈ 15 KB for 10 rooms, ≤ 190 KB at 24 rooms and 40 staff with full texts.
- **Show / hide:** showing sends each player every detail, loaded or not ([FR-SYNC-34](live-sync.md)): ≈ 15 KB for a real stronghold, 187 KB at the caps with every text and defence full (measured). Hiding sends players deletes only, 6 KB at the caps; the DM gets the changed copies either way. On top of [FR-HOLD-12](strongholds.md#6-functional-requirements)'s frame.
- **Reports:** headers ≈ 250 B each, ≤ 240 KB at every cap. A body ≈ 3 KB, ≤ 20 KB at the caps.
- **Passing days:** one frame with the changed rooms, ≈ 5 KB for a real stronghold.

## 13. Test plan

**Bundle `stronghold-reports`** (`reminders-strongholds` + `calendar` + a plan and details; rooms are the fixtures' own, no published names): report every 30 days with 25 counted; Herb Beds building, 10 of 20 days; Forge Hall `2d6` × 20; Steam Rooms give +10 % to every room; a planned Great Forge (15 days) replaces Forge Hall; ten porters in one staff row; wall bows better with the Great Forge, a gate the vault improves, a DM-only pit; Brenna can fight; the DM-only vault has a bonus of +50 %, and earns and costs from slice 4 on. E2E alias `hrep-e2e`.

| Level | What |
|---|---|
| Unit | `FR-HREP-05 bonuses` add up, stop while not built. `FR-HREP-14 days`: a jump over a finish and two reports = the same days one by one. `FR-HREP-15 back and on again`. `FR-HREP-24 days stood`, upgrade halfway. `FR-HREP-25 income`: rounding, 10 and 60 days on a 30-day roll. `FR-HREP-12 bonus follows an upgrade`. `FR-HREP-29 loss`: no share |
| Integration | `FR-HREP-10 start`: payment, order of upgrades, a DM-only room with `pay` → `invalid`. `FR-HREP-12 finish replaces`. `FR-HREP-18 rest` with the calendar off, on, not set up. `FR-HREP-22 twelve`. `FR-HREP-27 once`, by the wrong player → `forbidden`. `FR-HREP-32 approve`: conservation ([FR-LOOT-39](party-loot.md#6-functional-requirements)), crash before and after commit. `upgrade:check` |
| Money, defence | `FR-HREP-46 average`, kept dice included; `FR-HREP-47` an upgrade of an upgrade; `FR-HREP-48 better`, `FR-HREP-49` heads and names, `FR-HREP-50` rows, rooms and silent edits |
| **Leak check** | Raw frames, acks and loads of a player: no vault, nor its +50 % in any sum, no draft, no settings, no `creatureId`, no image ID of a hidden room; none after show → hide. `FR-HREP-31 hidden after the draft`: a room, a staff member and the steward hidden between draft and approval are in no player frame |
| MCP | `FR-HREP-38 – -43`: each tool, its checker, the allow-list ([FR-AGENT-14](agent-api.md#6-functional-requirements) unchanged) |
| E2E | `stronghold-reports.e2e.ts`: pass 5 days → draft → player rolls → approve → Stores for both |

**Walkthrough** (DM A, player-1 B, player-2 C; bundle `stronghold-reports`):

1. A, B: open Greystone Keep → "Morale +10 %" for both, the vault in neither tooltip. B opens Herb Beds' card.
2. A: Upgrade… on Forge Hall → Great Forge, Paid from the Stores → "0 of 15 days"; Forge Hall still built; the Stores are down by the cost for both.
3. A: Calendar → Pass days… 5, "travel" → the log line for all; toast "Report 1 is ready"; B sees no report in the Money tab.
4. A: Ask for rolls, Mira → B gets the notification and sees income lines only. C sees "Waiting for Mira's rolls".
5. B rolls → the sum matches FR-HREP-25 in the log and in A's draft; a second roll isn't offered.
6. A: add a line and text, Approve… → B, C read the report; Stores and loot log agree.
7. A: Pass days 10 → Great Forge and Herb Beds are built, Forge Hall is replaced. Go back 10, pass 10 → nothing counts twice.
8. A: Rest the party…, Long rest, A day passes → one day on. Untick it → the date stays.
9. Hard kill and restart → everything as before. Calendar off → Finish now and Make report… still work.
10. A, B: Money → the same table but for the DM-only rows. Defence → A adds one, B sees it; A makes it DM only, it is gone for B.
11. Agent over `mcp:call`: read the stronghold, add a room, pass a day, write a report's text.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [strongholds](strongholds.md) | **Amends** FR-HOLD-04 ("no rule links state and replaces"), -13, -14, -17, -19, -20 (two notices), -24, -25, -27, -31, -33; §4, §16 and OQ-HOLD-03 reversed | complete, built |
| [calendar](calendar.md) | **Amends** FR-CAL-06, -07, -08; §4 reversed for strongholds and long rests | complete, built, not yet used at the table |
| [party-board](party-board.md), [character-sheet-full](character-sheet-full.md) | **Amends** FR-PARTY-79, FR-CHARX-121 (`passDay`) | complete, built |
| [notifications](notifications.md) | One more kind: income rolls asked for | complete, built |
| [agent-api](agent-api.md) | The tools of §6.6 in its list and allow-list | complete, built |
| Assets | A room's image counts as in use; players may load it with its card | built, one more holder |

**Build slices**

| # | Slice | Gives the DM |
|---|---|---|
| 1 | Details, morale, room card; MCP tools for strongholds, rooms, staff and Stores | The real stronghold can be entered |
| 2 | Build, upgrade, Finish now, payment | Upgrades |
| 2b | The Money and Defence tabs (§6.7) | What it earns, what defends it |
| 3 | Days: calendar link, Pass days…, long rest; calendar MCP tools | Travel time counts |
| 4 | Reports: settings, drafts, rolls, approval; their MCP tools | The monthly report |

Shared files, for the orchestrator: `schema.ts`, `src/shared/events/`, `src/server/features/index.ts`, `kinds.ts`, `fixtures/bundles/index.ts`, protocol, data model.

## 15. Open questions

**Said by the DM (2026-12-23), not open:** rooms can be upgraded; staff need no creature; a player rolls the income, never the app; no living costs; better records and a steward's report; days pass through the calendar. Nothing about one campaign's steward is built in: who it is, the share, the period, the fixed costs and who rolls are settings of each stronghold, all optional.

Picks for the DM's review (bold). None blocks.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-HREP-01 | Does a long rest move the date? | **A tick in Rest the party…, on** · The same, off · Never | no | FR-18 |
| OQ-HREP-02 | Who pays for building? | **Decided (DM, 2026-12-23): from wherever, not strict.** The DM picks where the gold came from; nothing is blocked | — · decided | FR-09 |
| OQ-HREP-03 | A room that stood for part of the period | **Earns its part by days** · Earns all · Earns from the next period on | no | FR-24, -25 |
| OQ-HREP-04 | What is the steward's share taken from? | **Decided (DM, 2026-12-23): from the profit.** Building costs aren't part of it, as they may be paid from anywhere | — · decided | FR-29 |
| OQ-HREP-05 | Do several bonuses add up or multiply? | **Add: 10 % + 25 % = 35 %** · Multiply: 37.5 % | no | FR-05 |
| OQ-HREP-06 | The player's income roll | **A Roll button in the report, with a notification** · A roll-request prompt: at most 5 open at once, and its answers know no report | no | FR-26 |
| OQ-HREP-07 | May players read the whole report? | **Yes, once approved** · Only income and net | no | FR-36 |
| OQ-HREP-08 | Removing rooms and staff over MCP | **No, in the app only** (as [#378](../decisions-log.md) (4)) · Yes, by matching name | no | FR-43 |
| OQ-HREP-09 | Staff linked to a creature | **Optional, DM only** · No link | no | FR-02 |
| OQ-HREP-10 | Glossary | **Add "Morale", "Steward", "Stronghold report"** · None | no | glossary |

## 16. Out of scope

- Later if missed: random events, staff who join or leave noted by themselves, crafting orders, report dates shown in the calendar.
- Entering the DM's own stronghold: done over MCP after slice 1, never in this repo.
