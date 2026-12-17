// Traps' client memory (TRAP §8 "persisted runtime state: none"): Spring trap's hand-off to the
// Requests window's composer (FR-TRAP-15; `rev` bumps on each spring, so the same trap sprung
// twice refills), and the damage roll each Apply panel made (FR-TRAP-05: the roll may come back
// from the tray after the card re-rendered). Nothing here is sent.
import { create } from "zustand";
import type { ComposerPrefill } from "./logic";

interface TrapsUi {
  prefill: ComposerPrefill | null;
  rev: number;
  /** requestId → the DM damage roll's log entry. */
  rolled: Record<string, string>;
}

export const useTrapsUi = create<TrapsUi>(() => ({ prefill: null, rev: 0, rolled: {} }));

/** FR-TRAP-15: fill the composer (the caller opens the Requests window). */
export function springTrap(prefill: ComposerPrefill): void {
  useTrapsUi.setState((s) => ({ prefill, rev: s.rev + 1 }));
}

/** The composer took the prefill. */
export function takePrefill(): ComposerPrefill | null {
  const p = useTrapsUi.getState().prefill;
  if (p) useTrapsUi.setState({ prefill: null });
  return p;
}

export function setRolled(requestId: string, entryId: string): void {
  useTrapsUi.setState((s) => ({ rolled: { ...s.rolled, [requestId]: entryId } }));
}

/** Tests: back to nothing. */
export const resetTrapsUi = (): void => useTrapsUi.setState({ prefill: null, rev: 0, rolled: {} });
