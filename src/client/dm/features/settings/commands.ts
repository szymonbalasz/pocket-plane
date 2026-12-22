// Settings in the search (FR-SET-14): one command per section, "Settings: ‹heading›", made from the
// tabs' `sections`; a tab without sections gets one for itself. Running it shows the tab, scrolls
// the section into view and focuses its first control. It changes no setting by itself.
import type { CommandCtx, PaletteCommand } from "@ui/features/play-shell/commands";
import { openSettings } from "./tab-store";
import type { SettingsSection, SettingsTab } from "./types";

/** Marks a tab's scrolling body (`SettingsWindow`). */
export const SCROLL_ATTR = "data-settings-scroll";

const CONTROLS = "button, input, select, textarea, a[href], [tabindex]";

/** The first control in `section` that can take the focus now. */
function firstControl(section: HTMLElement): HTMLElement | undefined {
  return [...section.querySelectorAll<HTMLElement>(CONTROLS)].find(
    (el) =>
      el.getAttribute("tabindex") !== "-1" &&
      !el.matches(":disabled") &&
      el.getClientRects().length > 0,
  );
}

/**
 * Scrolls `sectionId` to the top of its tab and focuses its first control, once on screen (the
 * window may still be opening, a control still loading), for up to 1 s. Moves the tab's own
 * scroller only: `scrollIntoView` could shift the page behind the windows.
 */
export function revealSection(sectionId: string, timeoutMs = 1000): void {
  if (typeof requestAnimationFrame === "undefined") return;
  const t0 = performance.now();
  let scrolled = false;
  const tick = () => {
    if (typeof document === "undefined") return; // no page (a test's may be gone by the next frame)
    const el = document.querySelector<HTMLElement>(
      `[data-testid="set-window"] section[data-record-id="${sectionId}"]`,
    );
    if (el && el.getClientRects().length > 0) {
      const scroller = el.closest<HTMLElement>(`[${SCROLL_ATTR}]`);
      if (scroller && !scrolled) {
        scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scrolled = true;
      }
      const control = firstControl(el);
      if (control) {
        control.focus({ preventScroll: true });
        return;
      }
    }
    if (performance.now() - t0 < timeoutMs) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const show = (ctx: CommandCtx, tab: string) =>
  openSettings(tab, { you: ctx.store.you, open: ctx.shell.openWindow });

const sectionCommand = (tab: SettingsTab, section: SettingsSection): PaletteCommand => ({
  id: `set.${section.id}`,
  title: `Settings: ${section.title}`,
  keywords: section.keywords,
  group: "Commands",
  clients: ["dm"],
  when: (ctx) => (section.available ? section.available(ctx.store) : true),
  run(ctx) {
    show(ctx, tab.id);
    revealSection(section.id);
  },
});

const tabCommand = (tab: SettingsTab): PaletteCommand => ({
  id: `set.${tab.id}`,
  title: `Settings: ${tab.title}`,
  group: "Commands",
  clients: ["dm"],
  run: (ctx) => show(ctx, tab.id),
});

export const settingsCommands = (tabs: readonly SettingsTab[]): PaletteCommand[] =>
  tabs.flatMap((t) => (t.sections ? t.sections.map((s) => sectionCommand(t, s)) : [tabCommand(t)]));
