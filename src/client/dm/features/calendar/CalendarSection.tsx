// Settings → Campaign, "Calendar" (CAL §7), only while the campaign's calendar is on: one button
// that opens the Calendar window on its Edit calendar form (on the set-up form before that).
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { Button } from "@ui/components/ui/button";
import { CALENDAR_WINDOW_KIND } from "@ui/features/calendar/kind";
import { calendarUi } from "@ui/features/calendar/ui";
import { isFeatureOn } from "@ui/features/campaign-management/use-feature";
import { useOpenWindow } from "@ui/features/play-shell/ShellContext";
import { useSync } from "@ui/sync/store";
import { defineCampaignSection } from "../settings/types";

function EditCalendar() {
  const campaignId = useSync((s) => s.store.you?.campaignId);
  const live = useSync((s) => s.state === "live");
  const open = useOpenWindow();
  return (
    <Button
      type="button"
      data-testid="cal-settings-edit"
      size="sm"
      variant="outline"
      className="h-8 self-start"
      disabled={!live || !campaignId}
      onClick={() => {
        if (!campaignId) return;
        calendarUi.getState().requestEdit(campaignId);
        open(CALENDAR_WINDOW_KIND);
      }}
    >
      Edit calendar…
    </Button>
  );
}

export const calendarSection = defineCampaignSection({
  id: "cal.calendar",
  title: "Calendar",
  order: 25,
  line: "The in-game date, months and weekdays. Everyone sees the date; only you change it.",
  keywords: ["date", "months", "weekdays", "in-game calendar"],
  available: (store) => isFeatureOn(store, CALENDAR_FEATURE),
  Component: EditCalendar,
});
