// `upd.shown` "What's new" (UPD §7; protocol §220), both clients: no launcher entry; opened by a
// Show (players) and by the notification's Open. A reload doesn't reopen it: what it shows is page
// memory.
import { defineWindow } from "../play-shell/registry";
import { SHOWN_WINDOW_KIND, shownViews } from "./open";
import { ShownRuntime } from "./runtime";
import { ShownWindow } from "./ShownWindow";

export const shownWindow = defineWindow({
  kind: SHOWN_WINDOW_KIND,
  title: "What's new",
  clients: ["dm", "player"],
  defaultSize: { w: 400, h: 420 },
  minSize: { w: 320, h: 240 },
  usefulSize: { w: 360, h: 300 },
  defaultPosition: { anchor: "top-left", dx: 56 },
  defaultOpen: false,
  restoreOpen: false,
  mapReturns: true,
  companion: ShownRuntime,
  onClose: () => shownViews.reset(),
  component: ShownWindow,
});
