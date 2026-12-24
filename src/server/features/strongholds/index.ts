// strongholds (HOLD): record types `stronghold` (lazy `"all"`) and `stronghold-index` (derived,
// in the snapshot), the `hold.*` intents (DM). Stores live in party-loot / party-board (the
// `stores` holder, ADR-0066); `stores-coin` is party-loot's record type.
import type { Feature } from "../../services";
import { finishWork, startWork } from "./building";
import {
  createStronghold,
  deleteStronghold,
  moveRow,
  removeFacility,
  removeStaff,
  saveFacility,
  saveStaff,
  updateStronghold,
} from "./commands";
import { removeDefence, saveDefence } from "./defences";
import {
  approvedReportByName,
  saveDaysDoneByName,
  saveDefenceByName,
  saveFacilityByName,
  saveFacilityDetailByName,
  savePlanByName,
  saveReminderByName,
  saveStaffByName,
  saveStaffDetailByName,
} from "./fixture-commands";
import {
  strongholdDetailType,
  strongholdIndexType,
  strongholdPlanType,
  strongholdReportBodyType,
  strongholdReportType,
  strongholdType,
} from "./records";
import {
  approveReport,
  askRolls,
  deleteReport,
  editReport,
  makeReport,
  removeReportLine,
  rollIncome,
  savePlan,
  saveReportLine,
} from "./reports";

export const strongholds: Feature = {
  name: "strongholds",
  register(r) {
    r.recordType(strongholdType);
    r.recordType(strongholdIndexType);
    r.recordType(strongholdDetailType);
    r.recordType(strongholdPlanType);
    r.recordType(strongholdReportType);
    r.recordType(strongholdReportBodyType);
    r.command(createStronghold, { intent: true });
    r.command(updateStronghold, { intent: true });
    r.command(saveFacility, { intent: true });
    r.command(saveStaff, { intent: true });
    r.command(moveRow, { intent: true });
    r.command(removeStaff, { intent: true });
    r.command(removeFacility, { intent: true });
    r.command(deleteStronghold, { intent: true });
    r.command(startWork, { intent: true });
    r.command(finishWork, { intent: true });
    r.command(saveDefence, { intent: true });
    r.command(removeDefence, { intent: true });
    r.command(savePlan, { intent: true });
    r.command(makeReport, { intent: true });
    r.command(editReport, { intent: true });
    r.command(saveReportLine, { intent: true });
    r.command(removeReportLine, { intent: true });
    r.command(askRolls, { intent: true });
    r.command(rollIncome, { intent: true });
    r.command(approveReport, { intent: true });
    r.command(deleteReport, { intent: true });
    // Internal: fixture loader only. No route, no WS intent.
    r.command(saveFacilityByName);
    r.command(saveStaffByName);
    r.command(saveFacilityDetailByName);
    r.command(saveStaffDetailByName);
    r.command(saveDaysDoneByName);
    r.command(saveDefenceByName);
    r.command(savePlanByName);
    r.command(approvedReportByName);
    r.command(saveReminderByName);
  },
};
