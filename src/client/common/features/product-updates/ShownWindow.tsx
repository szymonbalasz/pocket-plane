// `upd.shown` "What's new" body, both clients (FR-UPD-17, UPD §7): what the DM showed, newest first,
// as plain text. It asks the server for nothing: everything is in the notification (FR-UPD-19).
import { dayOf, dayText } from "@shared/session-timeline/days";
import { useSyncExternalStore } from "react";
import { useSync } from "../../sync/store";
import { viewKey } from "../stats/view";
import { KindBadge } from "./KindBadge";
import { type Shown, shownViews } from "./open";

export function ShownWindow() {
  const you = useSync((s) => s.store.you);
  const key = you ? viewKey(you) : null;
  const read = () => shownViews.get(key);
  return <ShownBody shown={useSyncExternalStore(shownViews.state.subscribe, read, read)} />;
}

/** Pure, for render tests; `now` = today (tests pin it). */
export function ShownBody({ shown, now = new Date() }: { shown: Shown | null; now?: Date }) {
  if (!shown) {
    return (
      <p data-testid="upd-window" className="text-sm text-muted-foreground">
        Open what was shown from your notifications.
      </p>
    );
  }
  return (
    <div data-testid="upd-window" className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
      <p className="text-xs text-muted-foreground">
        Shown {dayText(dayOf(shown.at), now.getFullYear())}
      </p>
      <ul className="flex flex-col gap-3">
        {shown.updates.map((u) => (
          <li key={u.title} data-testid="upd-shown-row" className="flex flex-col gap-0.5">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-sm font-medium break-words">{u.title}</span>
              <KindBadge kind={u.kind} />
            </span>
            <span className="text-sm break-words text-muted-foreground">{u.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
