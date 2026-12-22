// CAL §13, Client (players): the launcher with the calendar on and where the window opens, in the
// middle of play too.
import { expect, test } from "bun:test";
import { P1 } from "@ui/features/calendar/test-store";
import { launcherFitWith, launcherKindsWith, opensOver } from "@ui/features/calendar/window-checks";
import { LAUNCHER_GUTTER } from "@ui/features/play-shell/launcher-fit";
import { playerWindows } from "../../windows";

test("FR-CAL-02 window (player): a launcher button after Notes only while the calendar is on; at 1280 px every button is still in the bar", () => {
  expect(launcherKindsWith(playerWindows, P1, false)).not.toContain("cal.calendar");
  const kinds = launcherKindsWith(playerWindows, P1, true);
  expect(kinds[kinds.indexOf("cal.calendar") - 1]).toBe("notes.main");
  const fit = launcherFitWith(playerWindows, P1, 1280);
  expect(fit.overflow).toEqual([]);
  expect(fit.gutter).toBeGreaterThanOrEqual(LAUNCHER_GUTTER);
});

test("FR-CAL-02 window (player): it opens over no character's token while a clear spot exists, alone or beside the sheet and the Game log, at least useful size for a party of two", () => {
  for (const open of [[], ["dice.log"], ["char.sheet", "dice.log"]])
    for (const { rect, party, covers, unavoidable } of opensOver(playerWindows, P1, open)) {
      if (party === 2) expect(covers).toBe(false);
      else expect(covers && !unavoidable).toBe(false);
      expect(rect.w).toBeGreaterThanOrEqual(party === 2 ? 400 : 320);
      expect(rect.h).toBeGreaterThanOrEqual(party === 2 ? 400 : 280);
    }
});
