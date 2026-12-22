// Shared by the parts of Notes and the Sessions tab: live, players, one intent at a time.
import type { PlayerRecord } from "@shared/campaign-management/schemas";
import { useState } from "react";
import { toast } from "sonner";
import { useSync } from "../../sync/store";
import { intentFailure } from "../party-board/logic";

export const LOST = "Connection lost — check the note before trying again";

export function useLive(): boolean {
  return useSync((s) => s.state === "live");
}

export function usePlayers(): Record<string, PlayerRecord> {
  return (useSync((s) => s.store.records.player) ?? {}) as Record<string, PlayerRecord>;
}

/** One intent at a time per form; a reject shows inline, a lost one toasts. */
export function useIntent() {
  const connection = useSync((s) => s.connection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** `{result}` on an ack (a void ack too), undefined after a failure (already shown). */
  const send = async <R>(name: string, payload: unknown): Promise<{ result: R } | undefined> => {
    if (busy) return undefined;
    setBusy(true);
    setError(null);
    try {
      return { result: (await connection.sendIntent(name, payload)) as R };
    } catch (err) {
      const f = intentFailure(err, LOST);
      if (f.kind === "toast") toast.error(f.message);
      else setError(f.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, send };
}
