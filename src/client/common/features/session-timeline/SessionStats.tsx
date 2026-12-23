// The open session's Stats fold (FR-TLINE-10, FR-SESS-23): "Stats · 3 fights · 1 down · +420 gp";
// open, the Recap window's sections for this viewer, loot included. The query runs for the one open
// row, while the tab is in view.
import { LOOT_ENTRY_TYPE, type LootEntryRecord } from "@shared/party-loot/schemas";
import type { EventFrame } from "@shared/protocol/frames";
import {
  DmRecapResult,
  PlayerRecapResult,
  type RecapQueryInput,
} from "@shared/session-recap/schemas";
import { SessionRelinked } from "@shared/sessions/events";
import { SESSION_TYPE, type SessionView } from "@shared/sessions/schemas";
import { ChevronRightIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { useSync } from "../../sync/store";
import { coinsText, type Recap, refreshes } from "../session-recap/logic";
import { RecapSections } from "../session-recap/RecapWindow";
import { useRecapQuery } from "../session-recap/use-recap";
import type { SessionList } from "../sessions/store";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const NO_PLAY = "Nothing was rolled this session";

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

/** "3 fights · 1 down · +420 gp"; without play "Nothing was rolled this session". */
export function statsLine(played: boolean, recap: Recap | null): string {
  if (!played) return NO_PLAY;
  if (!recap) return "";
  const coins = recap.loot ? coinsText(recap.loot.totals.coins) : "";
  return [
    count(recap.fights.length + (recap.fightsMore ?? 0), "fight"),
    count(downs(recap), "down"),
    ...(coins ? [coins] : []),
  ].join(" · ");
}

/** `recap.query`'s input for a session: a line of its newest play. Null = it has none. */
export function recapInput(session: Pick<SessionView, "play">): RecapQueryInput | null {
  const newest = session.play.at(-1);
  return newest ? { n: newest.fromN } : null;
}

/** Loot that is in this session, or was until this change (FR-TLINE-10). */
export const lootIn = (
  frame: Pick<EventFrame, "changes">,
  list: Pick<SessionList, "ofLoot" | "ofAward">,
  sessionId: string,
): boolean =>
  frame.changes.some((c) => {
    if (c.type !== LOOT_ENTRY_TYPE) return false;
    const e = c.data as Partial<LootEntryRecord> | undefined;
    // Gone or hidden: a delete doesn't say where it was.
    if (c.op !== "upsert" || !e?.createdAt) return true;
    const { createdAt } = e;
    return [list.ofLoot({ createdAt, sessionId: e.sessionId }), list.ofAward(createdAt)].some(
      (s) => s?.id === sessionId,
    );
  });

export function SessionStats(props: {
  session: SessionView;
  list: Pick<SessionList, "ofLoot" | "ofAward">;
  inView: boolean;
  live: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const input = recapInput(props.session);
  if (input === null)
    return (
      <p data-testid="tline-stats-note" className="px-3 pb-2 text-xs text-muted-foreground">
        {NO_PLAY}
      </p>
    );
  return <Stats {...props} input={input} />;
}

function Stats({
  session,
  list,
  inView,
  live,
  open,
  onToggle,
  input,
}: Parameters<typeof SessionStats>[0] & { input: RecapQueryInput }) {
  const role = useSync((s) => (s.store.you?.role === "dm" ? "dm" : "player"));
  const newest = session.play.some((p) => p.toN === null);
  const { state, retry } = useRecapQuery<{ recap: Recap | null }>(
    input,
    role === "dm" ? DmRecapResult.parse : PlayerRecapResult.parse,
    (f) =>
      refreshes(f, newest) ||
      lootIn(f, list, session.id) ||
      // A fight or a day moved, another session's date changed: this one's numbers can too.
      f.cause.name === SessionRelinked.type ||
      f.changes.some((c) => c.type === SESSION_TYPE),
    undefined,
    { inView },
  );
  const recap = state.result?.recap ?? null;
  const line = statsLine(true, recap);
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
          <RecapSections role={role} recap={recap} muted={!live} />
        </div>
      ) : (
        <div className="flex flex-col gap-1.5" data-testid="tline-stats-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      )}
    </section>
  );
}
