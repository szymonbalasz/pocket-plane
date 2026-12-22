// A day's Stats fold (FR-TLINE-10, -11): "Stats · 3 fights" while closed; open, downs and net gold
// join that line and the Recap window's sections for this viewer follow, loot included. The query
// runs only while the fold is open and the tab in view.

import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import type { EventFrame } from "@shared/protocol/frames";
import { DmRecapResult, PlayerRecapResult } from "@shared/session-recap/schemas";
import { lootPlace } from "@shared/session-timeline/loot-ranges";
import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { useSync } from "../../sync/store";
import { coinsText, type Recap, refreshes } from "../session-recap/logic";
import { RecapSections } from "../session-recap/RecapWindow";
import { useRecapQuery } from "../session-recap/use-recap";
import { noSessionText, severalText, statsSession } from "./rows";
import type { SessionListView, TimelineSession } from "./sessions";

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

/** "3 fights", and once the recap is here "3 fights · 1 down · +420 gp". */
export function statsLine(fights: number, recap: Recap | null): string {
  const parts = [count(fights, "fight")];
  if (recap) {
    parts.push(count(downs(recap), "down"));
    const coins = recap.loot ? coinsText(recap.loot.totals.coins) : "";
    if (coins) parts.push(coins);
  }
  return parts.join(" · ");
}

export function DayStats({
  day,
  sessions,
  list,
  inView,
  live,
  open,
  onToggle,
}: {
  day: string;
  sessions: readonly TimelineSession[];
  list: SessionListView;
  inView: boolean;
  live: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const session = statsSession(sessions);
  const [recap, setRecap] = useState<Recap | null>(null);
  if (list.sessions === null) return null;
  if (session === null)
    return (
      <StatsNote>
        {noSessionText(day, { sessions: list.sessions, olderTo: list.olderTo })}
      </StatsNote>
    );
  const several = severalText(sessions);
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
        <span className="truncate text-muted-foreground tabular-nums">
          · {statsLine(session.fights, open ? recap : null)}
        </span>
      </button>
      {open && several ? <StatsNote>{several}</StatsNote> : null}
      {open ? (
        <StatsBody
          key={session.fromN}
          session={session}
          list={list}
          inView={inView}
          live={live}
          onRecap={setRecap}
        />
      ) : null}
    </section>
  );
}

const StatsNote = ({ children }: { children: ReactNode }) => (
  <p data-testid="tline-stats-note" className="px-3 pb-2 text-xs text-muted-foreground">
    {children}
  </p>
);

/** Loot that falls in this session's range (FR-TLINE-10). */
export const lootIn = (
  frame: Pick<EventFrame, "changes">,
  list: Pick<SessionListView, "ranges" | "olderTo">,
  fromN: number,
): boolean =>
  frame.changes.some((c) => {
    if (c.type !== LOOT_ENTRY_TYPE || c.op !== "upsert") return false;
    const at = (c.data as { createdAt?: string } | undefined)?.createdAt;
    if (!at) return false;
    const place = lootPlace(list.ranges, at, list.olderTo !== null);
    return place.kind === "session" && place.session.fromN === fromN;
  });

function StatsBody({
  session,
  list,
  inView,
  live,
  onRecap,
}: {
  session: TimelineSession;
  list: SessionListView;
  inView: boolean;
  live: boolean;
  onRecap(recap: Recap | null): void;
}) {
  const role = useSync((s) => (s.store.you?.role === "dm" ? "dm" : "player"));
  const newest = list.sessions?.at(-1)?.fromN === session.fromN;
  const range = list.ranges.find((r) => r.session.fromN === session.fromN);
  const { state, retry } = useRecapQuery<{ recap: Recap | null }>(
    { n: session.fromN },
    role === "dm" ? DmRecapResult.parse : PlayerRecapResult.parse,
    (f) => refreshes(f, newest) || lootIn(f, list, session.fromN),
    undefined,
    { inView, again: `${range?.fromAt}|${range?.toAt}|${session.from}|${session.to}` },
  );
  const recap = state.result?.recap ?? null;
  useEffect(() => onRecap(recap), [recap, onRecap]);
  if (live && state.status === "error")
    return (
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
    );
  if (!recap)
    return (
      <div className="flex flex-col gap-1.5" data-testid="tline-stats-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-6 w-full" />
        ))}
      </div>
    );
  return (
    <div className="@container">
      <RecapSections role={role} recap={recap} muted={!live} />
    </div>
  );
}
