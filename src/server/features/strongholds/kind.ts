// Notification kind `hold-income` (FR-HREP-26): info, no action, payload `{strongholdId, reportId}`;
// created only by `hold.askRolls` for the asked character's player; never by `note.resolve`.
import { HOLD_INCOME_KIND, HoldIncomePayload } from "@shared/strongholds/reports";
import { defineNotificationKind } from "../notifications/kind";

export const holdIncomeKind = defineNotificationKind({
  kind: HOLD_INCOME_KIND,
  ownerSpec: "stronghold-reports",
  payload: HoldIncomePayload,
  genericResolve: false,
});
