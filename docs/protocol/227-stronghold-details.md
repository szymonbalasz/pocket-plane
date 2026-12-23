# Protocol: stronghold details

Part of the [protocol](README.md): the section index and how to add one are there.

## 227. Stronghold details, morale and MCP tools (build/stronghold-details)

From [stronghold-reports](../specs/stronghold-reports.md) FR-HREP-01 – -07, -35, -37 – -40, -43 (slice 1). Columns: [data model §172](../data-model/172-stronghold-details.md). The `stronghold` record is unchanged ([§149](149-reminders-and-strongholds.md)).

| Piece | Contract | Source |
|---|---|---|
| Record `stronghold-detail`, lazy `"ids"` | id = the room's or staff member's, or the stronghold's own (`hold`). DM, `kind: "facility"`: `{description, rules, requirements, staffing, imageAssetId, incomeTimes, incomeDays, bonus: {percent, facilityId} \| null, daysDone \| null, hidden, bonusHidden}`; `kind: "staff"`: `{about, creatureId, count, fights, hidden}`; `kind: "hold"`: `{defences: [{id, name, count, stats, notes, better: {facilityId, stats} \| null, dmOnly, betterHidden}], hidden}`; each + `campaignId`, `strongholdId`. **No record = the defaults** | FR-HREP-01, -02 |
| Players | Hidden while `hidden`. Else without `hidden`, `bonusHidden`, `creatureId`; `bonus` null while `bonusHidden`; no `dmOnly` defence, `better` null while `betterHidden`, neither flag. Nothing but a secret left → no record at all | FR-HREP-35, -37 |
| `hold.saveFacility`, `hold.saveStaff` | + optional `detail`: the full replacement; absent = unchanged. An unknown image, creature (a custom one of the campaign) or bonus room → `not_found`, nothing written | FR-HREP-03 |
| `hold.startWork {strongholdId, facilityId, pay?: {from: "stores" \| "party", gp 1–999 999}}` (DM) | `planned` → `building`; 0 build days → finished at once. Paid → one loot entry "‹Room›: building" with `stores-coin` or `party-pot`. Wrong state, or an old room that isn't built or has a successor in work → `conflict`; a payment that would name something hidden → `invalid` | FR-HREP-09, -10 |
| `hold.finishWork {strongholdId, facilityId}` (DM) | `building` → `built`; the room it replaces → `replaced`, its staff and the bonuses for it move to the new one. Not building → `conflict` | FR-HREP-11, -12 |
| `hold.saveDefence {strongholdId, defence: {id?, name, count?, stats?, notes?, better?, dmOnly?}}` (DM) → `{defenceId}` | Append without `id`, else the full replacement. Unknown `id` or room → `not_found`; a ninth → `conflict` | FR-HREP-48 |
| `hold.removeDefence {strongholdId, defenceId}` (DM) | The last one drops the record | FR-HREP-48 |
| Event | `StrongholdUpdated`, `part: "defence"`, `defenceId` | FR-HREP-48 |
| Money (pure, client and MCP: `moneyOf`, `moneyWith`, `daysCovered`) | From the records the viewer holds; nothing sent or stored | FR-HREP-46, -47 |
| `detail` never holds `daysDone` | It stays as stored through edits, and is emptied when the room isn't building | FR-HREP-13 |
| `StrongholdUpdated`, `FacilityRemoved`, `StrongholdDeleted`, `EntityDeleted` | `changes` may hold `stronghold-detail`: saved, its DM-only copies after a flip, a bonus whose room went, deleted with its row, a creature link emptied | FR-HREP-02, -03, -35 |
| Asset uses | Kind `stronghold room`, named by the stronghold: the image can't be deleted while a room has it | FR-HREP-01 |
| Morale (client and MCP, pure: `bonusSources`, `bonusSum`) | Sum of the bonuses for every room from rooms that are built and not DM only, for the DM too | FR-HREP-05, -06 |

**MCP tools** (`src/mcp/tools/strongholds.ts`, over existing intents; each answer + `campaign`):

| Tool | Input | Reaches | Answer |
|---|---|---|---|
| `strongholds_list` (read) | `{}` | `sync.load` | `{strongholds: [{id, name, dmOnly, defenders, rooms, staff, morale, coins}]}` |
| `stronghold_get` (read) | `{id}` | `sync.load` | `{stronghold}`: header, `rooms` and `staff` with details, `morale`, `money: {averageIncome, costs, left, costsPerDay}` (30 days), `defences` + `statsNow`, `stores`, `reminders` |
| `stronghold_save` | `{id?, name?, notes?, notesDmOnly?, defenders?, defendersDmOnly?, dmOnly?}` | `hold.create`, `hold.update` | `{stronghold}` header |
| `stronghold_put_room` | `{id, room}`: the facility's and its detail's fields, flat | `hold.saveFacility` | `{room}` |
| `stronghold_put_staff` | `{id, staff}`: likewise | `hold.saveStaff` | `{staff}` |
| `stronghold_put_defence` | `{id, defence}`: changed fields only | `hold.saveDefence` | `{defence}` |
| `stronghold_build` | `{id, facilityId, action: "start" \| "finish", pay?}` | `hold.startWork`, `hold.finishWork` | `{room, stores}` |
| `stronghold_put_reminder` | `{id, reminderId?, facilityId?, characterId?, text?, source?, rolls?, dmOnly?}` | `rem.save` | `{reminder}` |
| `stronghold_stores` | `{id, from, to, coins + text? \| item}`; an end is `"stores"`, `"party"`, `"outside"` or `{characterId}`, exactly one `"stores"` | `loot.move`, `party.addItem`, `party.moveItem` | `{stores}` |

- **Edits** read first and send the fields not given as stored: the intents replace whole rows. A concurrent edit between the two loses, as with the editors.
- **Items:** in from outside, or between the Stores and the party inventory (out to a character too). Out of the campaign, or off a sheet: in the app.
- **`plan_check`:** `PlanWorld.strongholds()`, `defences(id)`, `reminders()`, `partyItems()` (`sync.load`, cached). It doesn't check images.
- **Reconnect:** the DM's window keeps its last rows until the reload is in, so an open editor stays; a player's never does ([FR-SYNC-37](../specs/live-sync.md)).
- **Test IDs:** `hold-morale` + `data-value`; `hold-facility-open`, `hold-staff-open`; `hold-card` + `data-record-id`, `hold-card-*` (`back`, `edit`, `name`, `image` + `data-zoom`, `lines`, `description`, `effect`, `rules`, `requirements`, `staffing`, `about`, `creature`); `hold-facility-form-*` and `hold-staff-form-*` for the new fields and `blocked`. Slice 2: `hold-facility-thumb`; `hold-facility-build`, `-upgrade`, `-finish` and the same on `hold-card-*`; `hold-build` + `-pick`, `-new`, `-lines`, `-needs`, `-staffing`, `-from`, `-from-option`, `-gp`, `-below`, `-hidden`, `-secret`, `-start`, `-error`; `hold-finish-*`; `hold-staff-form-count`. Slice 2b: `hold-money`, `hold-money-row`, `-total`, `-day`, `-planned`, `-plan`, `-empty`; `hold-defence-tab`, `hold-defence` + `-stats`, `-would`, `-edit`, `-remove`, `-add`, `-empty`, `-full`, `-defenders`, `-fighters`, `-form-*`; `hold-staff-fights`, `hold-staff-form-fights`; `hold-details-loading`, `-retry`.
- **Fixtures / E2E:** units `hold-greystone-details`, `hold-greystone-upgrade`, `hold-greystone-defences`, bundle `stronghold-reports`; `stronghold-reports.e2e.ts` (`hrep-e2e`).
