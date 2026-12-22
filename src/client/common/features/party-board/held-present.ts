// A popup the DM opens on a player's screen (a handout, a Compendium entry) waits while the player
// is typing (`openShown`): a Toast with Open stands in for it, sticky, because a present has no
// notification of its own. Decided once per present, when it could first show. Page memory only: a
// reload asks again. Closing the Toast leaves the present waiting for the next load.
import { useEffect, useLayoutEffect } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { openShown } from "../play-shell/open-shown";
import { presentOpens, setPresentOpen } from "./present-logic";

/** `open` or `held` for a present met for the first time. */
export function decidePresent(id: string, typing?: () => boolean): void {
  if (!openShown(() => setPresentOpen(id, "open"), typing)) setPresentOpen(id, "held");
}

/** `present` once it may show; null while undecided or held behind its Toast (`text`, `testId`). */
export function useOpenedPresent<R extends { id: string }>(
  present: R | null,
  text: string,
  testId: string,
): R | null {
  const id = present?.id ?? null;
  const state = useStore(presentOpens, (s) => (id ? s.opens[id] : undefined));
  useLayoutEffect(() => {
    if (id && !state) decidePresent(id);
  }, [id, state]);
  const held = id !== null && state === "held";
  useEffect(() => {
    if (!held) return;
    const key = `${testId}:${id}`;
    toast(text, {
      id: key,
      testId,
      duration: Number.POSITIVE_INFINITY,
      action: { label: "Open", onClick: () => setPresentOpen(id, "open") },
    });
    // Opened, taken back by the DM, replaced or paused.
    return () => {
      toast.dismiss(key);
    };
  }, [held, id, text, testId]);
  return state === "open" ? present : null;
}
