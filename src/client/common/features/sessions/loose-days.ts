// The days with play that are in no session (`sessions.days`), the DM's client only. Asked when the
// Sessions tab is first in view, after each snapshot and session change, and per log line while the
// fold is open; rate, retry and one-request-at-a-time are `createStatsQuery`'s.
import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import type { EventFrame } from "@shared/protocol/frames";
import { SESSION_TYPE, SESSIONS_INTENTS, SessionDaysResult } from "@shared/sessions/schemas";
import { useCallback, useEffect, useRef, useState } from "react";
import { useEventFrame, useSync } from "../../sync/store";
import { createStatsQuery, type QueryState, type StatsQuery } from "../stats/refresh";

type Input = Record<string, never>;

/** Can this frame change the days in no session? */
export const movesDays = (frame: Pick<EventFrame, "changes">, foldOpen: boolean): boolean =>
  frame.changes.some(
    (c) => c.type === SESSION_TYPE || (foldOpen && c.type === GAME_LOG_ENTRY_TYPE),
  );

export interface LooseDays {
  /** Null until the first answer; the last one stays while asking again. */
  result: SessionDaysResult | null;
  failed: boolean;
  retry(): void;
}

export function useLooseDays(o: { inView: boolean; foldOpen: boolean }): LooseDays {
  const connection = useSync((s) => s.connection);
  const generation = useSync((s) => s.lazy.generation);
  const [state, setState] = useState<Pick<
    QueryState<Input, SessionDaysResult>,
    "status" | "result"
  > | null>(null);
  const query = useRef<StatsQuery<Input, SessionDaysResult> | null>(null);
  const first = useRef({ inView: o.inView, generation });
  useEffect(() => {
    const q = createStatsQuery<Input, SessionDaysResult>({
      send: (input) =>
        connection
          .sendIntent(SESSIONS_INTENTS.days, input)
          .then((ack) => SessionDaysResult.parse(ack)),
      onChange: setState,
    });
    query.current = q;
    q.setShown(first.current.inView);
    q.set({});
    return () => q.dispose();
  }, [connection]);
  useEffect(() => query.current?.setShown(o.inView), [o.inView]);
  useEffect(() => {
    if (first.current.generation === generation) return;
    first.current.generation = generation;
    query.current?.snapshot();
  }, [generation]);
  useEventFrame((frame) => {
    if (movesDays(frame, o.foldOpen)) query.current?.poke();
  });
  const retry = useCallback(() => query.current?.retry(), []);
  return { result: state?.result ?? null, failed: state?.status === "error", retry };
}
