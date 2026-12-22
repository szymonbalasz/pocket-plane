// A tab strip whose tabs don't always fit: it scrolls sideways, with arrows and a fade at an end
// with hidden tabs. The character sheet's (FR-CHARX-115), shared with Party Manager (FR-PARTY-76).
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { Tip } from "./tip";

/** FR-CHARX-115: which tab-strip arrows show (an end with hidden tabs); 1 px of rounding slack. */
export function tabArrows(
  scrollLeft: number,
  scrollWidth: number,
  clientWidth: number,
): { prev: boolean; next: boolean } {
  const max = scrollWidth - clientWidth;
  if (max <= 1) return { prev: false, next: false };
  return { prev: scrollLeft > 1, next: scrollLeft < max - 1 };
}

/**
 * FR-CHARX-115: how far a wheel turn scrolls the tab strip sideways; null = leave it to the
 * browser (a sideways gesture already, or nothing to scroll).
 */
export function wheelScroll(deltaX: number, deltaY: number, overflows: boolean): number | null {
  if (!overflows || Math.abs(deltaY) <= Math.abs(deltaX)) return null;
  return deltaY;
}

/** FR-CHARX-115: one arrow press scrolls the strip this far. */
export const TAB_ARROW_STEP_PX = 120;

/** K13: which ends of the tab strip fade (an end with hidden tabs); none without overflow. */
export function fadeOf(a: { prev: boolean; next: boolean }): "start" | "end" | "both" | undefined {
  if (a.prev && a.next) return "both";
  if (a.next) return "end";
  return a.prev ? "start" : undefined;
}

/** K13: the fade, a 28-px mask at each end with hidden tabs. */
const TAB_FADE = cn(
  "data-[fade=end]:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]",
  "data-[fade=start]:[mask-image:linear-gradient(to_left,#000_calc(100%-28px),transparent)]",
  "data-[fade=both]:[mask-image:linear-gradient(to_right,transparent,#000_28px,#000_calc(100%-28px),transparent)]",
);

/**
 * FR-CHARX-115: the tab strip scrolls sideways only (the active marker sits inside the tab): the
 * wheel turns into sideways scroll, arrows (the kit's ‹ ›) show at an end with hidden tabs, a
 * thin scrollbar stays. The arrows sit beside the strip, never over a tab. K11: while the strip
 * overflows both arrows are drawn, as the kit's, the one at an end with nothing hidden disabled;
 * scrolling never shifts the tabs under the pointer.
 */
export function TabStrip({
  name,
  slot,
  testId,
  children,
}: {
  /** The arrows' test IDs: `<name>-prev`, `<name>-next`. */
  name: string;
  /** `data-slot` of the whole strip (a theme hook). */
  slot?: string;
  /** Test ID of the part that scrolls. */
  testId?: string;
  /** The `TabsList`. */
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState({ prev: false, next: false, overflow: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      const next = {
        ...tabArrows(el.scrollLeft, el.scrollWidth, el.clientWidth),
        overflow: el.scrollWidth - el.clientWidth > 1,
      };
      setArrows((a) =>
        a.prev === next.prev && a.next === next.next && a.overflow === next.overflow ? a : next,
      );
    };
    // React's wheel listener is passive; turning the wheel sideways needs `preventDefault`.
    const wheel = (e: WheelEvent) => {
      const dx = wheelScroll(e.deltaX, e.deltaY, el.scrollWidth > el.clientWidth);
      if (dx === null) return;
      e.preventDefault();
      el.scrollLeft += dx;
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", sync);
      el.removeEventListener("wheel", wheel);
      ro?.disconnect();
    };
  }, []);
  const step = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * TAB_ARROW_STEP_PX });
  const arrow = (dir: 1 | -1, shown: boolean) => (
    <Tip content={dir < 0 ? "Earlier tabs" : "More tabs"} off={!shown}>
      <button
        type="button"
        data-slot="tabs-arrow"
        data-testid={`${name}-${dir < 0 ? "prev" : "next"}`}
        aria-label={dir < 0 ? "Earlier tabs" : "More tabs"}
        disabled={!shown}
        className="mb-1.5 flex w-[22px] shrink-0 items-center justify-center rounded-[3px] border text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground disabled:opacity-40"
        onClick={() => step(dir)}
      >
        {dir < 0 ? (
          <ChevronLeftIcon className="size-3.5" />
        ) : (
          <ChevronRightIcon className="size-3.5" />
        )}
      </button>
    </Tip>
  );
  return (
    <div data-slot={slot} className="flex shrink-0 items-stretch gap-1">
      {arrows.overflow && arrow(-1, arrows.prev)}
      {/* K13 (round-2 gap 9): an end with hidden tabs fades out (a mask, paint only) instead of
          cutting a word ("Inv") at the strip's edge. */}
      <div
        ref={ref}
        data-testid={testId}
        data-fade={fadeOf(arrows)}
        className={cn(
          "min-w-0 flex-1 overflow-x-auto overflow-y-hidden pb-1 [scrollbar-width:thin]",
          TAB_FADE,
        )}
      >
        {children}
      </div>
      {arrows.overflow && arrow(1, arrows.next)}
    </div>
  );
}
