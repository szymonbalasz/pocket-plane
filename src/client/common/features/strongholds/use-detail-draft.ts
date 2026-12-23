// The detail half of an editor's draft (FR-HREP-03). Details load on their own, so the form may be
// open before they are known: `draft` is null until then, and nothing of them is sent. Taken over
// once per opening: a later load (a room added elsewhere, a reconnect) keeps what was typed.
import { useEffect, useState } from "react";
import { sameDraft } from "./logic";

export function useDetailDraft<T extends object>(o: {
  open: boolean;
  /** The row's id; undefined = a new one. */
  id: string | undefined;
  known: boolean;
  /** The details as they are now. */
  now: T;
}) {
  const [held, setHeld] = useState<{ id: string | undefined; base: T; draft: T } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `now` is read when they become known
  useEffect(() => {
    setHeld((h) => {
      if (!o.open) return null;
      if (h && h.id === o.id) return h;
      return o.known ? { id: o.id, base: o.now, draft: o.now } : null;
    });
  }, [o.open, o.id, o.known]);
  return {
    draft: held?.draft ?? null,
    dirty: held !== null && !sameDraft(held.draft, held.base),
    changedElsewhere: held !== null && o.known && !sameDraft(o.now, held.base),
    set: (patch: Partial<T>) => setHeld((h) => h && { ...h, draft: { ...h.draft, ...patch } }),
  };
}
