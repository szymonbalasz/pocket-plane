// The open session's Stats fold (FR-TLINE-10, FR-SESS-23): "Stats · 3 fights · 1 down · +420 gp";
// open, the Recap window's sections for this viewer, loot included. The query runs for the one open
// row, while the tab is in view.
import { DmRecapResult, PlayerRecapResult } from "@shared/session-recap/schemas";
import type { SessionView } from "@shared/sessions/schemas";
import { CalendarClockIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { useSync } from "../../sync/store";
import { coinsText, NOT_PLAYED, type Recap, refreshes } from "../session-recap/logic";
import { RecapSections } from "../session-recap/RecapWindow";
import { useRecapQuery } from "../session-recap/use-recap";
import { MoveDialog } from "../sessions/dialogs";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Downs as the sections below show them: everyone in the fights' Downs lists, allies too. A character
 * can also go down outside a fight, which only the party table counts.
 */
function downs(recap: Recap): number {
  let inFights = 0;
  for (const f of recap.fights) inFights += f.downed.events.length + (f.downed.more ?? 0);
  const characters = (recap.party ?? []).reduce((n, r) => n + r.downed, 0);
  return Math.max(inFights, characters);
}

/** "3 fights · 1 down · +420 gp"; without play "Nothing was rolled this session"; "" = not known yet. */
export function statsLine(session: Pick<SessionView, "play">, recap: Recap | null): string {
  if (!(recap ? recap.played : session.play.length > 0)) return NOT_PLAYED;
  if (!recap) return "";
  const coins = recap.loot ? coinsText(recap.loot.totals.coins) : "";
  return [
    count(recap.fights.length + (recap.fightsMore ?? 0), "fight"),
    count(downs(recap), "down"),
    ...(coins ? [coins] : []),
  ].join(" · ");
}

/** Without play and without loot the line says it all: nothing to open. */
export const hasSections = (recap: Recap | null): boolean =>
  recap === null || recap.played || (recap.loot?.rows.length ?? 0) > 0;

export function SessionStats({
  session,
  inView,
  live,
  open,
  onToggle,
}: {
  session: SessionView;
  inView: boolean;
  live: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const role = useSync((s) => (s.store.you?.role === "dm" ? "dm" : "player"));
  /** The encounter the DM moves (FR-SESS-13). Here: its card can go while the dialog closes. */
  const [moving, setMoving] = useState<string | null>(null);
  const newest = session.play.some((p) => p.toN === null);
  const { state, retry } = useRecapQuery<{ recap: Recap | null }>(
    { sessionId: session.id },
    role === "dm" ? DmRecapResult.parse : PlayerRecapResult.parse,
    (f) => refreshes(f, newest),
    undefined,
    { inView },
  );
  const recap = state.result?.recap ?? null;
  const line = statsLine(session, recap);
  if (!hasSections(recap))
    return (
      <p data-testid="tline-stats-note" className="px-3 pb-2 text-xs text-muted-foreground">
        {line}
      </p>
    );
  return (
    <section className="flex flex-col gap-2 px-3 pb-2" aria-label="Stats">
      <button
        type="button"
        aria-expanded={open}
        data-testid="tline-stats"
        className="flex h-7 w-fit max-w-full items-center gap-1 rounded-md pr-2 text-sm hover:bg-accent"
        onClick={onToggle}
      >
        <ChevronRightIcon className={`size-4 shrink-0 ${open ? "rotate-90" : ""}`} />
        <span className="font-medium">Stats</span>
        {line && <span className="truncate text-muted-foreground tabular-nums">· {line}</span>}
      </button>
      {!open ? null : live && state.status === "error" ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          Couldn't load the stats
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2"
            data-testid="tline-stats-retry"
            onClick={retry}
          >
            Retry
          </Button>
        </div>
      ) : recap ? (
        <div className="@container">
          <RecapSections
            role={role}
            recap={recap}
            muted={!live}
            fightAction={
              role === "dm"
                ? (fight) => (
                    <Tip content="Move to session…" off={!live}>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        aria-label="Move to session…"
                        data-testid="sess-move-fight"
                        data-record-id={fight.key}
                        disabled={!live}
                        onClick={() => setMoving(fight.key)}
                      >
                        <CalendarClockIcon className="size-3.5" />
                      </Button>
                    </Tip>
                  )
                : undefined
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-1.5" data-testid="tline-stats-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      )}
      {role === "dm" && moving && (
        <MoveDialog open onOpenChange={() => setMoving(null)} target={{ fight: moving }} />
      )}
    </section>
  );
}
