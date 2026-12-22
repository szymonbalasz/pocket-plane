// CAL §13, Client (DM): the Settings section, the launcher with the calendar on, where the window
// opens and no event in the search.
import { expect, mock, test } from "bun:test";
import { DM, EVENTS, recordStore } from "@ui/features/calendar/test-store";
import { launcherFitWith, launcherKindsWith, opensOver } from "@ui/features/calendar/window-checks";
import { COMMANDS, PROVIDERS } from "@ui/features/play-shell/commands";
import { LAUNCHER_GUTTER } from "@ui/features/play-shell/launcher-fit";
import { shownSections } from "@ui/features/play-shell/PreferencesWindow";
import { campaignSections } from "../../campaign-sections";

// The players panel pulls in the DM session, which needs a DOM at import.
mock.module("../campaign-management/PlayersPanel", () => ({ PlayersPanel: () => null }));
const { dmWindows } = await import("../../windows");

test("CAL §7 Settings → Campaign: the Calendar section, order 25, only while the feature is on", () => {
  expect(campaignSections.find((s) => s.id === "cal.calendar")).toMatchObject({
    title: "Calendar",
    order: 25,
    line: "The in-game date, months and weekdays. Everyone sees the date; only you change it.",
  });
  const ids = (on: boolean) =>
    shownSections(campaignSections, recordStore(DM, { on })).map((s) => s.id);
  expect(ids(false)).not.toContain("cal.calendar");
  const shown = ids(true);
  expect(shown[shown.indexOf("cal.calendar") - 1]).toBe("camp.features");
});

test("FR-CAL-02 window (DM): a launcher button after Notes only while the calendar is on; at 1280 px every button is still in the bar", () => {
  expect(launcherKindsWith(dmWindows, DM, false)).not.toContain("cal.calendar");
  const kinds = launcherKindsWith(dmWindows, DM, true);
  expect(kinds[kinds.indexOf("cal.calendar") - 1]).toBe("notes.main");
  const fit = launcherFitWith(dmWindows, DM, 1280);
  expect(fit.overflow).toEqual([]);
  expect(fit.gutter).toBeGreaterThanOrEqual(LAUNCHER_GUTTER);
});

test("FR-CAL-02 window (DM): it opens over no character's token while a clear spot exists, alone or beside the Game log and Initiative, never under its minimum size", () => {
  for (const open of [[], ["dice.log", "cbt.initiative"]])
    for (const { rect, party, covers, unavoidable } of opensOver(dmWindows, DM, open)) {
      if (party === 2) expect(covers).toBe(false);
      else expect(covers && !unavoidable).toBe(false);
      expect(rect.w).toBeGreaterThanOrEqual(320);
      expect(rect.h).toBeGreaterThanOrEqual(280);
    }
});

test("FR-CAL-13 search: no provider or command knows an event; the window itself is found like any other", () => {
  expect(dmWindows.get("cal.calendar")?.title).toBe("Calendar");
  const all = JSON.stringify([
    COMMANDS.map((c) => [c.id, c.title, c.keywords]),
    PROVIDERS.map((p) => [p.id, p.group, p.feature]),
  ]);
  for (const e of EVENTS) expect(all).not.toContain(e.title);
  const ctx = { store: recordStore(DM), live: true } as never;
  for (const p of PROVIDERS)
    for (const item of p.items?.(ctx) ?? [])
      expect(EVENTS.map((e) => e.title)).not.toContain(item.title);
  expect(PROVIDERS.some((p) => p.feature === "calendar" || p.id.startsWith("cal"))).toBe(false);
});
