// Which card a tab shows, and where its list was scrolled to: a card opens at its top, Back returns
// to the same place. A card that went away (removed, hidden, emptied) stays closed if it comes back.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function useCard(isThere: (id: string) => boolean, known: boolean) {
  const [id, setId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  const viewport = () =>
    root.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null;
  const there = id !== null && isThere(id);
  useEffect(() => {
    if (id !== null && known && !there) setId(null);
  }, [id, known, there]);
  const before = useRef(there);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `viewport` reads a ref
  useLayoutEffect(() => {
    if (before.current === there) return;
    before.current = there;
    const v = viewport();
    if (v) v.scrollTop = there ? 0 : listTop.current;
  }, [there]);
  return {
    /** On the tab's outer element. */
    root,
    cardId: id,
    open: (next: string) => {
      listTop.current = viewport()?.scrollTop ?? 0;
      setId(next);
    },
    close: () => setId(null),
  };
}
