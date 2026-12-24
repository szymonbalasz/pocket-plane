---
title: Stronghold upgrades and reports
prefix: HREP
status: in-review
owner: spec-stronghold-reports
phase: post-mvp
---

# Stronghold upgrades and reports

> Asked for by the DM, 2026-12-23. Builds on [strongholds](strongholds.md) and the [calendar](calendar.md), and **reverses** two earlier choices: no reports ([HOLD §4](strongholds.md#4-non-goals)), no automatic payment ([OQ-HOLD-03](strongholds.md#15-open-questions)). **Nothing counts days** (DM, 2026-12-24, [#503](../decisions-log.md)): the DM does, outside the app. What the DM has said and what is still a pick is marked in §15. "Room" = the glossary's **Facility**.

## 1. Summary

- **Rooms get a full card:** picture, description, whole rules text, requirements, staffing, income such as "1d4 × 90 gp", and a bonus to other rooms' income (**morale**).
- **Rooms are built and upgraded.** The DM starts the work and says when it is done.
- **When the DM asks for it, a report is drafted:** income, costs, the steward's share. A player rolls the income, the DM approves, the gold lands in the Stores.
- **All of it works over MCP too.**

## 2. Scope

- Room and staff details, build and upgrade, morale, reports, income rolls, payment through the Stores, MCP tools for strongholds.

## 3. Goals

- A month's report takes under two minutes at the table, and nothing changes the gold before the DM approves.
- No player learns of a DM-only room, staff member, stronghold or draft.

## 4. Non-goals

- Days that pass, due dates, building progress (DM: dropped).
- Events or random trouble, a morale score with its own effects, resident headcount and living costs (DM: dropped), crafting, room benefits applied to sheets (use a [reminder](reminders.md) or a preset).
- Players starting work or approving a report.
- A catalogue of rooms (licence, [FR-HOLD-40](strongholds.md#6-functional-requirements)): the DM's own rooms are data in the DM's campaign.

## 5. User stories

- **DM:** I pick Upgrade on the smithy, see the cost and what is needed, and start it. The old smithy works until the new one is done.
- **DM:** A month is over. I press Make report, ask one player for the income rolls, add a few lines in the castellan's voice, and approve.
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
| FR-HREP-10 | `hold.startWork`: the room becomes `building`; paid from the Stores → one ledger entry to Outside, "‹Room›: building"; from the pot → one negative loot entry with that text (the pot has no move to Outside, [FR-LOOT-06](party-loot.md#6-functional-requirements)). Only a `planned` room; one that replaces another needs that one `built`, else `conflict` "Build ‹Room› first". One successor in work per room → `conflict`. |
| FR-HREP-11 | While building, the row reads "Takes 12 days"; nothing counts them. **Finish now** (`hold.finishWork`, asks once) ends the work, when the DM says so. 0 days is done at the start. |
| FR-HREP-12 | **Finished:** the room is `built`, and the room it replaces becomes `replaced` in the same transaction. Until then the old one keeps its income, upkeep and bonus. Its staff, and any bonus aimed at it, move to the new room (the new room's own bonus for the old one is then for itself). A **DM-only** new room isn't shown by finishing: players see the old one replaced, not by what, and the dialogs say so. |
| FR-HREP-13 | The editor may still set any state by hand, as today; that pays nothing and replaces nothing. |

### 6.3 Days passing

**Dropped** (DM, 2026-12-24, [#503](../decisions-log.md)): FR-HREP-14 – -20. No calendar link, no counter, nothing falls due. The numbers aren't used again.

### 6.4 Reports

| ID | Requirement |
|---|---|
| FR-HREP-21 | **Report settings** per stronghold (DM only), all optional: **steward** (a staff member), the steward's share 0–50 % of the profit, who rolls the income (a character with a player), and up to 10 **extra costs** (label ≤ 60; whole gp or dice, e.g. `1d100+50`; every so many days, 30 by default). A new report starts from them; a later change of the settings changes no report. |
| FR-HREP-22 | *Dropped with §6.3.* |
| FR-HREP-23 | **Make report…** (DM): for how many days (1–999, starts at 30) and an optional **when** (≤ 60, e.g. "Days 28–58"). It makes a **draft**, DM only. **One open report** per stronghold: a second → `conflict` "Report 3 is still open". Numbers run 1, 2, 3 without a gap players could see: a discarded draft's number is used again. |
| FR-HREP-24 | **Lines of a draft:** one per built room with income, per built room with upkeep, per staff row with a wage (every head counted), per extra cost. Each has its own **days**, at first the report's: a room that stood for only part of the time gets fewer, by hand. Changing the report's days changes the lines that still had them. **DM-only rooms and staff get no line**; the draft says "DM-only rooms and staff are left out" when there are any. |
| FR-HREP-25 | **An amount** = roll × times × (100 + bonuses) % × days ÷ the line's period, rounded down once; a line without dice is the same with a roll of 1 (a wage: gp × heads, period 1). So 10 days pay a third of a 30-day roll. Shown in full: "3 × 90 = 270, +20 % = 324 gp". Bonuses are those of the moment the draft is made. A number the DM types stands instead, marked "typed". One pure function for the server, both clients and MCP. |
| FR-HREP-26 | **Ask for rolls** (DM): the chosen character's player gets one notification, "Greystone Keep: 2 income rolls for you to make", that opens the Money tab. Players see the income lines only; that player has a **Roll** button on each (own dice, tray and physical dice as usual), the others read "Waiting for Mira's rolls". Asking again is possible, also for another character. |
| FR-HREP-27 | `hold.rollIncome`: that player or the DM, once per line (`conflict` after). One log line with the roll and the sum of FR-HREP-25, public for a player's roll. The DM's follows the Hidden / Public switch as any roll, but stays DM only while players can't see the report (a draft, a hidden stronghold). The sum shows when the dice have stopped. For a DM-only stronghold rolls can't be asked for (`conflict` "Show the stronghold first"). No reroll and no gem, as a roll request's answer. The DM can type a number instead, or clear a line so it can be rolled again. **The app never rolls income by itself.** |
| FR-HREP-28 | Dice in an extra cost: the DM rolls (DM-only log line) or types the number. |
| FR-HREP-29 | **Profit** = income − costs. **Share** = the steward's percent of a profit above 0, rounded down; its label is the steward's name, or "Steward" without one or while that staff member is DM only. **Net** = profit − share. Building costs are in none of them: they were paid when the work started. |
| FR-HREP-30 | **Text** (≤ 4,000) is the DM's, or an agent's over MCP: staffing, building work, incidents, the steward's voice. The app fills in nothing (DM: no list of building work). |
| FR-HREP-31 | Until approval the DM changes days, when, share, text and any line, adds and removes lines (≤ 120), and may **Discard** (asks once). Each line and the text are saved by themselves, so a player's roll never refuses the DM's edit nor the other way round. Later room edits don't change a draft, but one: **hiding a room or staff member takes their lines, and a hidden steward's name, out** of the open report, in the same transaction. |
| FR-HREP-32 | **Approve** is off while a line has no number. The confirm shows what will move; another total by then → `conflict`. In one transaction: income Outside → Stores, costs with the share Stores → Outside (one entry each, "costs and share", none for 0), the report is locked and players may read it. A loss may leave the Stores below zero; the confirm says so. |
| FR-HREP-33 | An approved report never changes, whatever happens to its rooms or staff: it holds finished text. A mistake is put right with an ordinary coin move. |
| FR-HREP-34 | At most 120 reports a stronghold, then `conflict`; the DM can delete old ones. Deleting a report moves no gold. |

### 6.5 Visibility

| ID | Requirement |
|---|---|
| FR-HREP-35 | Details follow their room or staff member, reports their stronghold: hidden with it, by a server-written `hidden` copy, rewritten in the same transaction as every flip (as reminders' `linkHidden`). |
| FR-HREP-36 | A player gets a report's income lines once rolls are asked for (no costs, share, text or totals), all of it once approved, before that nothing: no frame, count or number gap. Report settings, `creatureId` and that rows were left out never reach players. |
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
| FR-HREP-41 | `stronghold_report_settings {id, …}` | FR-HREP-21: only the given fields change |
| | `stronghold_report_get {id, reportId?}` | One report whole, the newest without `reportId`; `stronghold_get` lists them all, and the settings |
| | `stronghold_report_make {id, days?, when?}` | FR-HREP-23 |
| | `stronghold_report_write {id, reportId, days?, when?, text?, sharePercent?, lines?, removeLines?, askRolls?}` | Change it; `askRolls` names the character |
| | `stronghold_report_approve {id, reportId, name, net}` | FR-HREP-32; `name` must match the stronghold's, `net` the total the DM saw. Only when the DM asks |
| FR-HREP-42 | — | *Dropped with §6.3: no calendar tools* |
| FR-HREP-43 | — | **No tool** removes a room, staff member, reminder, stronghold or report, or rolls income or costs: the DM does that in the app |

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
│ Report 3 · 30 days · Days 28–58                Draft  │
│  Forge Hall   2d6 × 20       [Roll]                   │
│  Herb Beds    3 × 90 = 270, +20 %             324 gp  │
│  Upkeep, wages, extra costs, each a line     −310 gp  │
│  Steward's share, 10 %                             –  │
│  The text, in the steward's voice                     │
│ [Ask for rolls]              [Discard]  [Approve…]    │
└───────────────────────────────────────────────────────┘
```

- **Room card:** a click on a room's name opens its card in the window, with Back: picture, then the text. Without details the name isn't a link.
- **DM view:** as drawn; **Make report…** and **Report settings…** stand on top of the Money tab.
- **Player view:** approved reports, newest first, and one with rolls asked for on top. Another player sees "Waiting for Mira's rolls". No reports → only the table.
- **States:** skeleton, Retry, "No reports yet" (DM), offline: readable, buttons disabled.
- **Test IDs:** `hold-card-*`, `hold-build-*`, `hold-morale`, `hold-report-*`, `hold-plan-*`, `hold-money-*`, `hold-defence-*`.

## 8. Data model

New tables only; the `stronghold` record keeps its shape and its 48 KB bound ([proposed ADR](../architecture/adr/proposed-stronghold-details-and-days.md)). No column is renamed or dropped.

| Entity | Field | Type | Notes |
|---|---|---|---|
| **Stronghold detail** | id | text | The room's or staff member's ID; the stronghold's for `hold` |
| | campaignId, strongholdId, kind | text | `facility` \| `staff` \| `hold` |
| | description, rules, requirements, staffing / about | text | FR-HREP-01, -02 |
| | imageAssetId, creatureId | text \| null | |
| | incomeTimes, incomeDays, bonus | integer ×2, JSON leaf | |
| | daysDone | integer \| null | Unused since [#503](../decisions-log.md): kept, not shown |
| | count | integer \| null | Staff: heads; null = 1 |
| | fights | boolean \| null | Staff; null = no |
| | defences | JSON leaf \| null | `hold`: `[{id, name, count, stats, notes, better, dmOnly, betterHidden}]`, ≤ 8 |
| | hidden | boolean | FR-HREP-35 |
| **Stronghold plan** | id | text | The stronghold's ID; no row = no settings |
| | campaignId | text | |
| | stewardId, rollerId | text \| null | Staff member, character |
| | sharePercent | integer | 0–50 |
| | costs | JSON leaf | `[{label, gp \| null, dice \| null, everyDays}]`, ≤ 10 |
| **Stronghold report** | id, campaignId, strongholdId, number | text, integer | Number 1, 2, 3 … per stronghold |
| | state | `draft` \| `rolling` \| `approved` | |
| | days, when | integer, text | |
| | sharePercent, stewardId, steward | integer, text \| null, text | `steward` = the name, copied |
| | rollerId | text \| null | Who was asked |
| | income, costs, share | integer \| null | Totals, written at approval |
| | lines | JSON leaf | `[{id, kind: income \| cost, label, source \| null, dice \| null, times, percent, period, days, roll \| null, typed \| null}]`, ≤ 120 |
| | text | text | |
| | hidden | boolean | FR-HREP-35 |

- **Relations:** stronghold 1–n details, 1–1 plan, 1–n reports; all deleted with it. Removing a room removes its detail and every bonus pointing at it.
- **Derived:** morale, every line's amount, the totals of an open report. **Old strongholds:** no row = defaults, so nothing is copied at start.
- **Runtime state:** none.

## 9. API & events

No REST. DM only, but for `hold.rollIncome`.

| Intent | Validation | Result |
|---|---|---|
| `hold.saveFacility`, `hold.saveStaff` `{…, detail?}` | FR-HREP-01, -02; image and creature of this campaign | as before |
| `hold.startWork {strongholdId, facilityId, pay?: {from: stores \| party, gp}}` | FR-HREP-10 | — |
| `hold.finishWork {strongholdId, facilityId}` | `building`, else `conflict` | — |
| `hold.saveDefence {strongholdId, defence}` | FR-HREP-48; the room is in this stronghold, else `not_found` | `{defenceId}` |
| `hold.removeDefence {strongholdId, defenceId}` | — | — |
| `hold.savePlan {strongholdId, plan}` | FR-HREP-21; a steward of this stronghold, else `not_found`; a character with a player, else `invalid` | — |
| `hold.makeReport {strongholdId, days, when?}` | FR-HREP-23 | `{reportId}` |
| `hold.editReport {reportId, days?, when?, text?, sharePercent?}` | Open, else `conflict` | — |
| `hold.saveReportLine {reportId, line}` | Open; without `id` a new line, else the given fields; ≤ 120 | `{lineId}` |
| `hold.removeReportLine {reportId, lineId}` | Open | — |
| `hold.askRolls {reportId, characterId}` | Open; a character with a player; an unrolled income line; the stronghold is shown | — |
| `hold.rollIncome {reportId, lineId, mode?, manual?}` | FR-HREP-27, -28 | `{rollId, entryId}` |
| `hold.approveReport {reportId, net}` | FR-HREP-32 | — |
| `hold.deleteReport {reportId}` | Discard or delete | — |

| Domain event (logged, not undoable) | Changes | Visibility |
|---|---|---|
| `StrongholdUpdated` | plus `stronghold-detail`, and the ledger entry when paid | FR-HOLD-08, FR-HREP-35 |
| `StrongholdPlanSaved` | plan | DM only |
| `StrongholdReportSaved`, `…Deleted` | report | FR-HREP-36 |
| `StrongholdIncomeRolled` | report, log entry | The log line: public, or DM only for a DM-only stronghold |
| `StrongholdReportApproved` | report, report body, loot entries, `stores-coin` | As the Stores ([FR-LOOT-32](party-loot.md#6-functional-requirements)) |

- Every event is `quietWhenUnchanged` ([FR-HOLD-09](strongholds.md#6-functional-requirements)).
- Record types, all campaign scope, none in the snapshot: `stronghold-detail` and `stronghold-report-body` lazy `"ids"`; `stronghold-report` (header) and `stronghold-plan` (DM only) lazy `"all"`.

## 10. Permissions

| Action | DM | Player | Server check |
|---|---|---|---|
| See details and approved reports | All | Of what they see | Visibility rule |
| Build, upgrade, settings, make, edit, approve | Yes | `forbidden` | Role |
| Roll an income line | Yes | The chosen character's player | Owner, state, line not rolled |

## 11. Edge cases & failure modes

- **Player disconnect / reconnect:** open tabs load again; an unrolled line is still there. **DM disconnect:** the player can still roll.
- **Server crash:** approval is one transaction: both ledger entries and the lock.
- **Concurrent edits:** two rolls on one line → the second gets `conflict`. The DM edits while the player rolls → both count, each line is saved by itself.
- **The roller's character is deleted or changes player:** the DM asks someone else; rolled lines stay.
- **Stronghold hidden while rolls are open:** the player loses it at once; a late roll → `not_found`.
- **Feature or campaign switch:** each campaign has its own.
- **Invalid input:** strict zod; IDs of another stronghold or campaign → `not_found`. Text is drawn as text, never HTML.

## 12. Performance & bandwidth

Slice 1 measured the details, slice 3 measures the reports (CON-44).

- **Snapshot:** 0 B. The `stronghold` record is unchanged, so ≤ 48 KB per edit and the ≤ 380 KB load hold.
- **Details:** ≈ 1.5 KB a room, loaded when a stronghold opens: ≈ 15 KB for 10 rooms, ≤ 190 KB at 24 rooms and 40 staff with full texts.
- **Show / hide:** showing sends each player every detail, loaded or not ([FR-SYNC-34](live-sync.md)): ≈ 15 KB for a real stronghold, 187 KB at the caps with every text and defence full (measured). Hiding sends players deletes only, 6 KB at the caps; the DM gets the changed copies either way. On top of [FR-HOLD-12](strongholds.md#6-functional-requirements)'s frame.
- **Reports:** headers ≈ 250 B each, ≤ 240 KB at every cap. A body ≈ 3 KB, 31 KB at the caps (measured). Showing or hiding a stronghold sends every header but only the 4 newest bodies (121 KB at the caps, measured), as the loot window does; an older one is loaded when it is opened.

## 13. Test plan

**Bundle `stronghold-reports`** (`reminders-strongholds` + a plan and details; rooms are the fixtures' own, no published names): report settings (Brenna is steward at 10 %, Mira rolls, extra costs 100 gp and `1d100+50`) and one approved report; Herb Beds building; Forge Hall `2d6` × 20; Steam Rooms give +10 % to every room; a planned Great Forge (15 days) replaces Forge Hall; ten porters in one staff row; wall bows better with the Great Forge, a gate the vault improves, a DM-only pit; Brenna can fight; the DM-only vault has a bonus of +50 %. E2E alias `hrep-e2e`.

| Level | What |
|---|---|
| Unit | `FR-HREP-05 bonuses` add up, stop while not built. `FR-HREP-24 lines` and their own days. `FR-HREP-25 amount`: rounding, 10 and 60 days on a 30-day roll, a wage, a typed number; the same sum as the Money tab's but rounded down. `FR-HREP-12 bonus follows an upgrade`. `FR-HREP-29 loss`: no share |
| Integration | `FR-HREP-10 start`: payment, order of upgrades, a DM-only room with `pay` → `invalid`. `FR-HREP-12 finish replaces`. `FR-HREP-23 one open`, a number used again. `FR-HREP-27 once`, by the wrong player → `forbidden`. `FR-HREP-32 approve`: conservation ([FR-LOOT-39](party-loot.md#6-functional-requirements)), crash before and after commit. `upgrade:check` |
| Money, defence | `FR-HREP-46 average`, kept dice included; `FR-HREP-47` an upgrade of an upgrade; `FR-HREP-48 better`, `FR-HREP-49` heads and names, `FR-HREP-50` rows, rooms and silent edits |
| **Leak check** | Raw frames, acks and loads of a player: no vault, nor its +50 % in any sum, no draft, no settings, no cost, share or text while rolls are asked for, no `creatureId`, no image ID of a hidden room; none after show → hide. `FR-HREP-31 hidden after the draft`: a room, a staff member and the steward hidden between draft and approval are in no player frame |
| MCP | `FR-HREP-38 – -43`: each tool, its checker, the allow-list ([FR-AGENT-14](agent-api.md#6-functional-requirements) unchanged) |
| E2E | `stronghold-reports.e2e.ts`: Make report → player rolls → approve → Stores for both |

**Walkthrough** (DM A, player-1 B, player-2 C; bundle `stronghold-reports`):

1. A, B: open Greystone Keep → "Morale +10 %" for both, the vault in neither tooltip. B opens Herb Beds' card.
2. A: Upgrade… on Forge Hall → Great Forge, Paid from the Stores → "Takes 15 days"; Forge Hall still built; the Stores are down by the cost for both. Finish now → Forge Hall is replaced.
3. A: Money → Report settings…: steward, 10 %, Mira, two extra costs. Make report… 30 days → a draft with every line; B sees nothing of it.
4. A: Ask for rolls, Mira → B gets the notification and sees income lines only. C sees "Waiting for Mira's rolls".
5. B rolls → the sum matches FR-HREP-25 in the log and in A's draft; a second roll isn't offered. A types text meanwhile: nothing is lost.
6. A: gives one room 10 days, adds a line, rolls the extra cost, Approve… → B, C read the report; Stores and loot log agree.
7. A: Make report… again, hides a room → its lines are gone. Discard → the next one has the same number.
8. Hard kill and restart with rolls open → everything as before.
9. A, B: Money → the same table but for the DM-only rows. Defence → A adds one, B sees it; A makes it DM only, it is gone for B.
10. Agent over `mcp:call`: read the stronghold, make a report, write its text, ask for rolls.

## 14. Dependencies

| On | What we need | Status |
|---|---|---|
| [strongholds](strongholds.md) | **Amends** FR-HOLD-04 ("no rule links state and replaces"), -13, -14, -17, -19, -20 (two notices), -24, -25, -27, -31, -33; §4, §16 and OQ-HOLD-03 reversed | complete, built |
| [notifications](notifications.md) | One more kind: income rolls asked for | complete, built |
| [agent-api](agent-api.md) | The tools of §6.6 in its list and allow-list | complete, built |
| Assets | A room's image counts as in use; players may load it with its card | built, one more holder |

**Build slices**

| # | Slice | Gives the DM |
|---|---|---|
| 1 | Details, morale, room card; MCP tools for strongholds, rooms, staff and Stores | The real stronghold can be entered |
| 2 | Build, upgrade, Finish now, payment | Upgrades |
| 2b | The Money and Defence tabs (§6.7) | What it earns, what defends it |
| 3 | Reports: settings, drafts, rolls, approval; their MCP tools | The monthly report |

Shared files, for the orchestrator: `schema.ts`, `src/shared/events/`, `src/server/features/index.ts`, `kinds.ts`, `fixtures/bundles/index.ts`, protocol, data model.

## 15. Open questions

**Said by the DM (2026-12-23), not open:** rooms can be upgraded; staff need no creature; a player rolls the income, never the app; no living costs; better records and a steward's report; **days are counted outside the app, reports are made by hand, rooms are finished by hand (2026-12-24)**. Nothing about one campaign's steward is built in: who it is, the share, the period, the fixed costs and who rolls are settings of each stronghold, all optional.

Picks for the DM's review (bold). None blocks.

| ID | Question | Options (pick marked) | Blocking? | Affects |
|---|---|---|---|---|
| OQ-HREP-01 | Does a long rest move the date? | **Dropped with §6.3** (DM, 2026-12-24) | — · decided | — |
| OQ-HREP-02 | Who pays for building? | **Decided (DM, 2026-12-23): from wherever, not strict.** The DM picks where the gold came from; nothing is blocked | — · decided | FR-09 |
| OQ-HREP-03 | A room that stood for part of the period | **Its line gets fewer days, by hand** · Earns all | no | FR-24, -25 |
| OQ-HREP-04 | What is the steward's share taken from? | **Decided (DM, 2026-12-23): from the profit.** Building costs aren't part of it, as they may be paid from anywhere | — · decided | FR-29 |
| OQ-HREP-05 | Do several bonuses add up or multiply? | **Add: 10 % + 25 % = 35 %** · Multiply: 37.5 % | no | FR-05 |
| OQ-HREP-06 | The player's income roll | **A Roll button in the report, with a notification** · A roll-request prompt: at most 5 open at once, and its answers know no report | no | FR-26 |
| OQ-HREP-07 | May players read the whole report? | **Yes, once approved** · Only income and net | no | FR-36 |
| OQ-HREP-08 | Removing rooms and staff over MCP | **No, in the app only** (as [#378](../decisions-log.md) (4)) · Yes, by matching name | no | FR-43 |
| OQ-HREP-09 | Staff linked to a creature | **Optional, DM only** · No link | no | FR-02 |
| OQ-HREP-10 | Glossary | **Add "Morale", "Steward", "Stronghold report"** · None | no | glossary |

## 16. Out of scope

- Later if missed: random events, staff who join or leave noted by themselves, crafting orders, days counted by the app.
- Entering the DM's own stronghold: done over MCP after slice 1, never in this repo.
