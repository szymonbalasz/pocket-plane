// View of kind `hold-income` (FR-HREP-26), both clients: the text and an Open button that opens the
// stronghold on its Money tab, where the report with the rolls stands on top.
import type { NotificationRecord } from "@shared/notifications/schemas";
import { HOLD_INCOME_KIND, HoldIncomePayload } from "@shared/strongholds/reports";
import { CastleIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { defineNotificationView } from "../notifications/views";
import { useHoldSelection, useOpenStronghold } from "./memory";

function HoldIncome({ notification: n }: { notification: NotificationRecord }) {
  const open = useOpenStronghold();
  const { chooseTab } = useHoldSelection();
  const payload = HoldIncomePayload.safeParse(n.payload);
  return (
    <span className="flex flex-col items-start gap-1">
      <span>{n.text}</span>
      {payload.success && (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1.5"
          data-testid="hold-note-open"
          data-record-id={payload.data.reportId}
          onClick={() => {
            open(payload.data.strongholdId);
            chooseTab("money");
          }}
        >
          Open
        </Button>
      )}
    </span>
  );
}

export const holdIncomeView = defineNotificationView({
  kind: HOLD_INCOME_KIND,
  icon: CastleIcon,
  render: HoldIncome,
});
