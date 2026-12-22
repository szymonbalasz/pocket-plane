// `upd.shown`'s companion (always mounted), both clients, live event frames only (never a snapshot,
// reload or resync: a Show made while offline waits in the notifications): a new `product-updates`
// notification opens the window on players' screens, once. Paused players: it opens at resume, the
// newest Show wins. While the player is typing it waits behind the Toast's Open (`openShown`). The
// DM has the tab's "Shown to players": no second Toast, the notification stays in their list.
import { NotificationCreated } from "@shared/events/notifications";
import type { NotificationRecord } from "@shared/notifications/schemas";
import { PRODUCT_UPDATES_KIND, ProductUpdatesPayload } from "@shared/product-updates/schemas";
import type { EventFrame } from "@shared/protocol/frames";
import { useEventFrame, useSync } from "../../sync/store";
import { NOTIFICATION_TYPE } from "../notifications/logic";
import { hideToast } from "../notifications/toasts";
import { type PauseGate, pauseGate } from "../pause/gate";
import { openShown } from "../play-shell/open-shown";
import { firstOpen } from "../stats/runtime";
import { type Shown, useOpenUpdates } from "./open";

/** The updates a notification holds, or null (another kind, or a payload this client can't read). */
export function shownOf(
  n: Pick<NotificationRecord, "kind" | "payload" | "createdAt">,
): Shown | null {
  if (n.kind !== PRODUCT_UPDATES_KIND) return null;
  const p = ProductUpdatesPayload.safeParse(n.payload);
  return p.success ? { updates: p.data.updates, at: n.createdAt } : null;
}

export interface ShownFrameDeps {
  role: "dm" | "player";
  open(shown: Shown): void;
  gate?: Pick<PauseGate, "deferUntilResume">;
  seen?: Set<string>;
  typing?: () => boolean;
  hide?(notificationId: string): void;
}

export function onShownFrame(
  frame: Pick<EventFrame, "cause" | "changes">,
  d: ShownFrameDeps,
): void {
  if (frame.cause.name !== NotificationCreated.type) return;
  for (const c of frame.changes) {
    if (c.type !== NOTIFICATION_TYPE || c.op !== "upsert") continue;
    const n = c.data as NotificationRecord;
    const shown = shownOf(n);
    if (!shown || !firstOpen(n.id, d.seen)) continue;
    if (d.role === "dm") {
      (d.hide ?? hideToast)(n.id);
      continue;
    }
    (d.gate ?? pauseGate).deferUntilResume("upd.show", () => {
      openShown(() => d.open(shown), d.typing);
    });
  }
}

export function ShownRuntime() {
  const role = useSync((s) => (s.store.you?.role === "dm" ? "dm" : "player"));
  const open = useOpenUpdates();
  useEventFrame((frame) => onShownFrame(frame, { role, open }));
  return null;
}
