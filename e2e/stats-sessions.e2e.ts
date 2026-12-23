// e2e-bundle: stats-sessions-e2e
// Stored sessions in Stats and the Recap (sessions FR-SESS-20, -21, -22), DM on `sessions-managed`
// with Session 2 renamed to the longest name there is: at Stats' smallest width (320) every session
// picker is one line inside the window, cut with "…", its whole text in the tooltip; the list has the
// played sessions, newest first, never the upcoming one. Numbers per role and leaks: bun test.
import { expect, type Locator, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow, shellWindow } from "./support/shell";
import { brokenWords, dmIntent, pastTheEdge, resizeTo } from "./support/text-fit";

const LONG = "The long night under the old mill, and everything we found there "
  .repeat(2)
  .slice(0, 99);

/** One line, inside `win`, with nothing drawn past the box's own edge. */
async function expectOneLine(win: Locator, testId: string, text: string) {
  const picker = win.getByTestId(testId);
  await expect(picker).toContainText(text);
  const m = await picker.evaluate((el) => {
    const own = el.getBoundingClientRect();
    const cut = el.querySelector("span") as HTMLElement;
    return {
      height: Math.round(own.height),
      textRight: cut.getBoundingClientRect().right,
      right: own.right,
      cut: getComputedStyle(cut).textOverflow,
      textHeight: cut.getBoundingClientRect().height,
    };
  });
  expect(m.height, `${testId}: height`).toBeLessThanOrEqual(36);
  expect(m.textHeight, `${testId}: one line of text`).toBeLessThanOrEqual(24);
  expect(m.textRight, `${testId}: text in its box`).toBeLessThanOrEqual(m.right);
  expect(m.cut).toBe("ellipsis");
  const at = await win.boundingBox();
  expect(m.right, `${testId}: in the window`).toBeLessThanOrEqual((at?.x ?? 0) + (at?.width ?? 0));
}

test("FR-SESS-20 FR-SESS-21 session pickers at the smallest width: one line whatever the name, the played sessions newest first", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { secret, recordId } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  const id = recordId("sess-two", "session");
  await dmIntent(dm, secret, "sessions.save", { id, name: LONG });

  const stats = await openWindow(dm, "stats.board");
  const tab = (value: string) =>
    stats.locator(`[data-testid="stats-tab"][data-value="${value}"]`).click();
  await tab("session");
  await expect(stats.getByTestId("stats-session-picker")).toHaveAttribute(
    "title",
    new RegExp(`^${LONG} · `),
  );
  await resizeTo(dm, stats, 320, 412);
  await expectOneLine(stats, "stats-session-picker", "The long night");
  for (const button of ["stats-show-awards", "stats-session-recap"])
    await expect(stats.getByTestId(button)).toBeInViewport({ ratio: 1 });
  await dm.screenshot({ path: test.info().outputPath("session-tab-320.png") });
  // The Party table too: nothing scrolls sideways, no name is broken.
  expect((await pastTheEdge(stats)).scrolls).toEqual([]);
  expect(await brokenWords(stats.getByTestId("recap-party-row").first())).toEqual([]);
  // The Campaign tab's table may scroll in its own box (FR-STATS-88), but breaks no name either.
  await tab("campaign");
  await expect(stats.getByTestId("stats-campaign-row").first()).toBeVisible();
  expect(await brokenWords(stats.getByTestId("stats-campaign-party"))).toEqual([]);
  await dm.screenshot({ path: test.info().outputPath("campaign-tab-320.png") });
  await tab("session");

  await test.step("FR-SESS-21 the list: newest first, no upcoming session; a pick without play says so", async () => {
    await stats.getByTestId("stats-session-picker").click();
    const options = dm.getByTestId("stats-session-option");
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toContainText("Session 3 · ");
    await expect(options.nth(1)).toContainText(LONG);
    await expect(options.nth(2)).toContainText("Session 1 · ");
    await options.nth(0).click();
    await expect(stats).toContainText("Nothing was rolled this session");
  });

  await tab("fight");
  await expectOneLine(stats, "stats-fight-picker", "SESS-SECRET-CELLAR · Session 1");
  await tab("luck");
  await stats.getByTestId("stats-luck-scope").click();
  await dm.locator(`[data-testid="stats-luck-scope-option"][data-record-id="${id}"]`).click();
  await expectOneLine(stats, "stats-luck-scope", "The long night");
  await stats.getByTestId("stats-luck-chart").click();
  await expectOneLine(shellWindow(dm, "stats.dice", "chart"), "stats-dice-scope", "The long night");

  await tab("session");
  await stats.getByTestId("stats-session-picker").click();
  await dm.locator(`[data-testid="stats-session-option"][data-record-id="${id}"]`).click();
  // A fight's label has its session's date in the tooltip.
  const detail = stats.getByTestId("stats-award-detail").first();
  await expect(detail).toContainText("SESS-SECRET-CELLAR · Session 1");
  // Radix can close one that just opened, and a resting pointer never reopens it: hover again then.
  await expect(async () => {
    await dm.mouse.move(0, 0);
    await detail.hover();
    await expect(dm.locator('[data-testid="ui-tooltip"]:not([data-state="closed"])')).toContainText(
      /^Session 1 · \d/,
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 10_000 });
  await dm.mouse.move(0, 0);
  await stats.getByTestId("stats-session-recap").click();
  const recap = shellWindow(dm, "recap.session");
  await expect(recap.getByTestId("recap-window")).toHaveAttribute("data-state", "ok");
  await resizeTo(dm, recap, 340, 412);
  await expectOneLine(recap, "recap-session-picker", "The long night");
  await dm.screenshot({ path: test.info().outputPath("recap-340.png") });
});
