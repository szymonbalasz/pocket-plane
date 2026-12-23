// FR-PARTY-46: the chosen tab stays in sight where the strip scrolls: after the window got narrower,
// and when a tab is opened from elsewhere (a session's name). Scrolling by hand is left alone.
import { type RefObject, useLayoutEffect } from "react";

/** The strip's faded ends (`TabStrip`): a tab under one isn't in sight. */
const FADE_PX = 28;

interface Span {
  left: number;
  width: number;
}

/** How far the strip has to scroll for the whole tab to show; 0 = it does. Its start wins. */
export function scrollToTab(strip: Span, tab: Span): number {
  const before = tab.left - FADE_PX - strip.left;
  const after = tab.left + tab.width + FADE_PX - (strip.left + strip.width);
  if (before < 0) return before;
  return after > 0 ? Math.min(after, before) : 0;
}

/** `list` = the `TabsList`; its parent scrolls. `tab` = the chosen one. */
export function useTabInView(list: RefObject<HTMLElement | null>, tab: string): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tab` = another one is chosen
  useLayoutEffect(() => {
    const strip = list.current?.parentElement;
    if (!strip) return;
    const show = () => {
      const chosen = list.current?.querySelector('[role="tab"][data-state="active"]');
      // Minimised: no width.
      if (chosen && strip.clientWidth > 0)
        strip.scrollLeft += scrollToTab(
          strip.getBoundingClientRect(),
          chosen.getBoundingClientRect(),
        );
    };
    show();
    const ro = new ResizeObserver(show);
    ro.observe(strip);
    return () => ro.disconnect();
  }, [list, tab]);
}
