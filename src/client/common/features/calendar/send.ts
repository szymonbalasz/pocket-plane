// One `cal.*` intent in flight per form: a reject → inline message, an intent lost to a
// disconnect → a Toast. The new state comes back on the sync, never from here.
import { useState } from "react";
import { toast } from "sonner";
import { useSync } from "../../sync/store";
import { intentFailure } from "../party-board/logic";
import { LOST } from "./logic";

export const useLive = (): boolean => useSync((s) => s.state === "live");

export function useCalIntent() {
  const connection = useSync((s) => s.connection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The intent's result, or `undefined` after a failure (already shown). */
  const send = async (name: string, payload: unknown): Promise<{ result: unknown } | undefined> => {
    if (busy) return undefined;
    setBusy(true);
    setError(null);
    try {
      return { result: await connection.sendIntent(name, payload) };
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
