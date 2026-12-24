// Domain events of strongholds (HOLD §9). All logged; none undoable; every one is emitted
// `quietWhenUnchanged` (FR-HOLD-09): a change no player can see sends players no frame.
import { z } from "zod";
import { defineEvent } from "./types";

const Id = z.string().min(1).max(64);

export const STRONGHOLD_PARTS = ["header", "facility", "staff", "order", "defence"] as const;

/** `hold.create` (FR-HOLD-11): changes = `stronghold`, `stronghold-index` (before null). */
export const StrongholdCreated = defineEvent({
  type: "StrongholdCreated",
  payload: z.strictObject({ strongholdId: Id }),
  logged: true,
  undoable: false,
});

/**
 * `hold.update` / `saveFacility` / `saveStaff` / `removeStaff` / `moveRow` (FR-HOLD-12–16),
 * `startWork` / `finishWork` (FR-HREP-10, -12; `entryId` = its payment in the loot log, with
 * `stores-coin` or `party-pot`):
 * `saveDefence` / `removeDefence` (FR-HREP-48; changes = `stronghold-detail`):
 * changes = `stronghold`; a rename or `dmOnly` flip + `stronghold-index`; a flip also the linked
 * reminders, the Stores items, `stores-coin` and the loot entries inside the window.
 */
export const StrongholdUpdated = defineEvent({
  type: "StrongholdUpdated",
  payload: z.strictObject({
    strongholdId: Id,
    part: z.enum(STRONGHOLD_PARTS),
    facilityId: Id.optional(),
    staffId: Id.optional(),
    entryId: Id.optional(),
    defenceId: Id.optional(),
  }),
  logged: true,
  undoable: false,
});

/** `hold.removeFacility` (FR-HOLD-17): changes = `stronghold`, reminder deletes. */
export const FacilityRemoved = defineEvent({
  type: "FacilityRemoved",
  payload: z.strictObject({ strongholdId: Id, facilityId: Id, reminderIds: z.array(Id) }),
  logged: true,
  undoable: false,
});

/**
 * `hold.delete` (FR-HOLD-19): changes = `stronghold` / `stronghold-index` → null, reminder deletes,
 * the Stores moves (loot entries, `party-item`, `party-pot`, `stores-coin` → null).
 */
export const StrongholdDeleted = defineEvent({
  type: "StrongholdDeleted",
  payload: z.strictObject({
    strongholdId: Id,
    reminderIds: z.array(Id),
    entryIds: z.array(Id),
  }),
  logged: true,
  undoable: false,
});

/** `hold.savePlan` (FR-HREP-21): changes = `stronghold-plan`; the DM only. */
export const StrongholdPlanSaved = defineEvent({
  type: "StrongholdPlanSaved",
  payload: z.strictObject({ strongholdId: Id }),
  logged: true,
  undoable: false,
});

const reportPayload = { strongholdId: Id, reportId: Id };

/**
 * `hold.makeReport` / `editReport` / `saveReportLine` / `removeReportLine` / `askRolls`
 * (FR-HREP-23 – -31): changes = `stronghold-report` and / or `stronghold-report-body`.
 */
export const StrongholdReportSaved = defineEvent({
  type: "StrongholdReportSaved",
  payload: z.strictObject(reportPayload),
  logged: true,
  undoable: false,
});

/** `hold.rollIncome` (FR-HREP-27, -28): changes = the log entry, `stronghold-report-body`. */
export const StrongholdIncomeRolled = defineEvent({
  type: "StrongholdIncomeRolled",
  payload: z.strictObject({ ...reportPayload, lineId: Id, entryId: Id }),
  logged: true,
  undoable: false,
});

/** `hold.approveReport` (FR-HREP-32): changes = the report, its loot entries, `stores-coin`. */
export const StrongholdReportApproved = defineEvent({
  type: "StrongholdReportApproved",
  payload: z.strictObject({ ...reportPayload, entryIds: z.array(Id) }),
  logged: true,
  undoable: false,
});

/** `hold.deleteReport` (FR-HREP-31, -34): changes = the report → null. */
export const StrongholdReportDeleted = defineEvent({
  type: "StrongholdReportDeleted",
  payload: z.strictObject(reportPayload),
  logged: true,
  undoable: false,
});
