// e2e-bundle: base
// Settings (SET §13): the DM's gear opens Settings on Campaign; You holds Preferences; the search
// lists every section, found by an option's name, and lands on its first control. A close starts
// over on Campaign.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { shellWindow } from "./support/shell";

/** Runs the search's "Settings: …" command for `sectionId`, found by `query`. */
async function searchSettings(page: Page, query: string, sectionId: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type(query);
  await page.locator(`[data-record-id="set.${sectionId}"]`).click();
}

/** The Settings section the focus is in. */
const focusedSection = (page: Page) =>
  page.evaluate(() =>
    document.activeElement?.closest("section[data-record-id]")?.getAttribute("data-record-id"),
  );

test("FR-SET-01 FR-SET-03 FR-SET-05 FR-SET-14 the gear opens Settings on Campaign; the search shows a section and focuses its first control; a close starts over", async ({
  browser,
}) => {
  const { secret } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const win = shellWindow(dm, "shell.prefs");
  const body = win.getByTestId("set-window");
  await dm.getByTestId("ui-prefs-open").click();
  await expect(body).toHaveAttribute("data-value", "set.campaign");
  await expect(win.getByTestId("set-campaign-name")).toHaveText("Fixture Campaign");

  // You: the last section's button, scrolled into view; then back to Campaign by an option's name.
  await searchSettings(dm, "log out", "camp.account");
  await expect(body).toHaveAttribute("data-value", "set.you");
  await expect(win.getByTestId("camp-logout")).toBeFocused();
  await expect(win.getByTestId("camp-logout")).toBeInViewport();
  await searchSettings(dm, "gems", "camp.features");
  await expect(body).toHaveAttribute("data-value", "set.campaign");
  await expect.poll(() => focusedSection(dm)).toBe("camp.features");

  await win.locator('[data-testid="set-tab"][data-value="set.you"]').click();
  await win.getByTestId("ui-window-close").click();
  await dm.getByTestId("ui-prefs-open").click();
  await expect(body).toHaveAttribute("data-value", "set.campaign");
});
