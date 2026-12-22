// `cal.calendar` "Calendar" (CAL §7, FR-CAL-02), both clients, there only while the campaign's
// calendar is on: default 400 × 560, useful 400 × 400, min 320 × 280, launcher after Notes. The
// body is its own lazy chunk, loaded when the window first opens: a campaign without a calendar
// loads neither code nor data (ADR-0058).
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import { CalendarDaysIcon } from "lucide-react";
import { createElement, Suspense } from "react";
import { lazyChunk } from "../../lib/lazy-chunk";
import { isFeatureOn } from "../campaign-management/use-feature";
import { defineWindow } from "../play-shell/registry";
import { CALENDAR_WINDOW_KIND } from "./kind";
import { calendarUi } from "./ui";

const CalendarBody = lazyChunk(() => import("./CalendarWindow"), "window");

function LazyCalendarWindow() {
  return createElement(Suspense, { fallback: null }, createElement(CalendarBody));
}

export const calendarWindow = defineWindow({
  kind: CALENDAR_WINDOW_KIND,
  title: "Calendar",
  clients: ["dm", "player"],
  available: (store) => isFeatureOn(store, CALENDAR_FEATURE),
  defaultSize: { w: 400, h: 560 },
  usefulSize: { w: 400, h: 400 },
  minSize: { w: 320, h: 280 },
  defaultPosition: { anchor: "top-right" },
  defaultOpen: false,
  launcher: { icon: CalendarDaysIcon, label: "Calendar", order: 61 },
  // FR-SHELL-200: the body is gone with the window; the next open starts on today's month.
  onClose: () => calendarUi.getState().reset(),
  component: LazyCalendarWindow,
});
