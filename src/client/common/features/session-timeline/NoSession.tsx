// The DM's part of No session (SESS §7): the days with play that no session holds, in a fold that is
// closed at first, and the notice of a failed upgrade (FR-SESS-19).
import { dayText } from "@shared/session-timeline/days";
import {
  type LooseDay,
  type SaveSessionInput,
  type SaveSessionResult,
  SESSIONS_INTENTS,
} from "@shared/sessions/schemas";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { useIntent } from "../linked-notes/intent";
import { MoveDialog } from "../sessions/dialogs";
import type { LooseDays } from "../sessions/loose-days";

/** SESS §7: the newest days listed. */
export const LOOSE_DAYS_MAX = 20;

/** "14 lines, DM only", "30 lines, 1 player". */
export const dayMeta = (d: Pick<LooseDay, "lines" | "players">): string =>
  `${d.lines} line${d.lines === 1 ? "" : "s"}, ${
    d.players === 0 ? "DM only" : `${d.players} player${d.players === 1 ? "" : "s"}`
  }`;

export const UpgradeNotice = () => (
  <p
    role="alert"
    data-testid="sess-upgrade-failed"
    className="mx-3 my-1 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm"
  >
    Your earlier recaps and play couldn't be turned into sessions. Nothing is lost: the app tries
    again at its next start.
  </p>
);

export function DaysFold({
  days,
  open,
  onToggle,
  live,
  openSession,
}: {
  days: LooseDays;
  open: boolean;
  onToggle(): void;
  live: boolean;
  openSession(sessionId: string): void;
}) {
  const all = days.result?.days ?? null;
  if (all?.length === 0 || (all === null && !days.failed)) return null;
  return (
    <div className="flex flex-col" data-testid="sess-days">
      <button
        type="button"
        aria-expanded={open}
        data-testid="sess-days-toggle"
        className="flex h-8 w-fit items-center gap-2 rounded-md px-1 text-left text-sm hover:bg-accent"
        onClick={onToggle}
      >
        <ChevronRightIcon className={`size-4 shrink-0 ${open ? "rotate-90" : ""}`} />
        Days in no session
        {all && <span className="text-muted-foreground tabular-nums">{all.length}</span>}
      </button>
      {open && all === null && live && (
        <div role="alert" className="flex items-center gap-2 px-3 py-1 text-sm text-destructive">
          Couldn't load the days
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2"
            data-testid="sess-days-retry"
            onClick={days.retry}
          >
            Retry
          </Button>
        </div>
      )}
      {open &&
        all
          ?.slice(0, LOOSE_DAYS_MAX)
          .map((d) => <DayRow key={d.day} day={d} live={live} openSession={openSession} />)}
    </div>
  );
}

function DayRow({
  day: d,
  live,
  openSession,
}: {
  day: LooseDay;
  live: boolean;
  openSession(sessionId: string): void;
}) {
  const make = useIntent();
  const [adding, setAdding] = useState(false);
  return (
    <div
      data-testid="sess-day"
      data-day={d.day}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 pl-7 text-sm"
    >
      <span className="tabular-nums">{dayText(d.day, new Date().getFullYear())}</span>
      <span className="min-w-24 flex-1 text-muted-foreground">{dayMeta(d)}</span>
      <span className="ml-auto flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="sess-day-make"
          disabled={!live || make.busy}
          onClick={async () => {
            // The server names it (FR-SESS-02).
            const input: SaveSessionInput = { date: d.day };
            const r = await make.send<SaveSessionResult>(SESSIONS_INTENTS.save, input);
            if (r) openSession(r.result.sessionId);
          }}
        >
          Make session
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="sess-day-add"
          disabled={!live}
          onClick={() => setAdding(true)}
        >
          Add to…
        </Button>
      </span>
      {make.error && (
        <p role="alert" className="w-full text-xs text-destructive">
          {make.error}
        </p>
      )}
      <MoveDialog
        open={adding}
        onOpenChange={setAdding}
        target={{ day: d.day }}
        onMoved={(id) => id !== null && openSession(id)}
      />
    </div>
  );
}
