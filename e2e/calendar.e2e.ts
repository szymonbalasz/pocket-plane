// e2e-bundle: calendar-e2e
// In-game calendar (CAL §13), DM + player-1 at 1280 × 720: the button, the grid and the first
// Coming up row at the window's useful size, no sideways scroll at its smallest; +1 week on both
// clients and in the log, copied without the DM's part; an event shown, hidden, moved, deleted;
// Pass days; changed months with their list; the search; a campaign switch drops an open form;
// ten weekdays at the smallest size.
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { pickSelect } from "./support/select";
import { openCampaignSettings, openWindow, shellWindow } from "./support/shell";

const KIND = "cal.calendar";
const LAPTOP = { width: 1280, height: 720 };

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function dmPage(browser: Browser) {
  const dm = await rolePage(browser);
  await dm.setViewportSize(LAPTOP);
  await loginDm(dm, e2eEnv().secret);
  await live(dm);
  return dm;
}

async function playerPage(browser: Browser) {
  const p1 = await rolePage(browser);
  await p1.setViewportSize(LAPTOP);
  await p1.goto(e2eEnv().link("Player 1"));
  await live(p1);
  return p1;
}

/** Drags the window's corner until it is `w` × `h`. */
async function resizeTo(page: Page, win: Locator, w: number, h: number) {
  const box = await win.boundingBox();
  const handle = await win.getByTestId("ui-window-resize").boundingBox();
  if (!box || !handle) throw new Error("window not shown");
  const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w - box.width, y + h - box.height, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const b = await win.boundingBox();
      return b && [Math.round(b.width), Math.round(b.height)];
    })
    .toEqual([w, h]);
}

/** Whether `el` is whole inside the window's body. */
async function wholeIn(win: Locator, el: Locator) {
  const [b, r] = await Promise.all([
    win.getByTestId("ui-window-body").boundingBox(),
    el.boundingBox(),
  ]);
  return !!b && !!r && r.y >= b.y - 1 && r.y + r.height <= b.y + b.height + 1;
}

/** Elements in the window's body that need more width than they have. */
const sideways = (win: Locator) =>
  win.getByTestId("ui-window-body").evaluate((body) =>
    [body, ...body.querySelectorAll("*")]
      .filter((el) => {
        const o = getComputedStyle(el).overflowX;
        return (o === "auto" || o === "scroll") && el.scrollWidth > el.clientWidth;
      })
      .map((el) => el.getAttribute("data-testid") ?? el.className),
  );

const event = (win: Locator, title: string) =>
  win.getByTestId("cal-event").filter({ hasText: title });
const dayNamed = (win: Locator, date: string) =>
  win.getByTestId("cal-grid").getByRole("button", { name: new RegExp(` ${date}(,|$)`) });
const date = (win: Locator) => win.getByTestId("cal-date");

/** Sets the in-game date to a day of Early Winter 1492: every test runs alone on a fresh bundle. */
async function setToday(dm: Page, win: Locator, day: number) {
  await expect(date(win)).toContainText("Early Winter 1492");
  if ((await date(win).textContent())?.includes(` ${day} Early Winter`)) return;
  await win.getByTestId("cal-set-date").click();
  await dm.getByTestId("cal-set-date-form").getByTestId("cal-date-day").fill(String(day));
  await dm.getByTestId("cal-set-date-save").click();
  await expect(date(win)).toContainText(` ${day} Early Winter 1492`);
}

/** Weekday names and days whose text is wider than their column. */
const cutCells = (win: Locator) =>
  win
    .locator('[data-testid="cal-weekday"], [data-testid="cal-day"]')
    .evaluateAll((els) =>
      els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent),
    );

test("FR-CAL-02 FR-CAL-04 FR-CAL-05 FR-CAL-07 FR-CAL-09 the window at its useful and smallest size; +1 week reaches both clients and the log; the DM copies the public part", async ({
  browser,
}) => {
  const dm = await dmPage(browser);
  const p1 = await playerPage(browser);
  const wins = [await openWindow(dm, KIND), await openWindow(p1, KIND)] as const;
  const [dmWin, p1Win] = wins;
  for (const [page, win] of [
    [dm, dmWin],
    [p1, p1Win],
  ] as const) {
    await expect(date(win)).toHaveText("Millday 14 Early Winter 1492");
    await resizeTo(page, win, 400, 400);
    await expect(win.getByTestId("cal-day")).toHaveCount(30);
    expect(await wholeIn(win, win.getByTestId("cal-day").last())).toBe(true);
    expect(await wholeIn(win, win.getByTestId("cal-event").first())).toBe(true);
    expect(await sideways(win)).toEqual([]);
    await resizeTo(page, win, 320, 280);
    expect(await sideways(win)).toEqual([]);
    expect(await cutCells(win)).toEqual([]);
    await resizeTo(page, win, 400, 400);
  }
  await expect(dmWin.getByTestId("cal-event")).toHaveCount(3);
  await expect(p1Win.getByTestId("cal-event")).toHaveCount(2);

  // The keyboard: from today one day right and one week down, Enter picks; ‹ month › and Today.
  await dayNamed(p1Win, "14 Early Winter 1492").focus();
  await p1.keyboard.press("ArrowRight");
  await p1.keyboard.press("ArrowDown");
  await p1.keyboard.press("ArrowDown");
  await p1.keyboard.press("ArrowDown"); // the 36th: over the month's edge
  await expect(p1Win.getByTestId("cal-month")).toHaveText("Mid Winter 1492");
  await p1.keyboard.press("Enter");
  await expect(p1Win.getByTestId("cal-picked")).toContainText("6 Mid Winter 1492");
  await expect(p1Win.getByTestId("cal-picked-distance")).toHaveText("in 22 days");
  await p1Win.getByTestId("cal-today").click();
  await expect(p1Win.getByTestId("cal-month")).toHaveText("Early Winter 1492");
  await expect(p1Win.getByTestId("cal-coming")).toBeVisible();

  await dmWin.getByTestId("cal-week-on").click();
  for (const win of wins) await expect(date(win)).toHaveText("Millday 21 Early Winter 1492");
  const line = (page: Page) =>
    page.getByTestId("dice-log-entry").filter({ hasText: "It is 21 Early Winter 1492" });
  await openWindow(dm, "dice.log");
  await openWindow(p1, "dice.log");
  await expect(line(dm)).toContainText("CAL-SECRET");
  await expect(line(p1)).toContainText("Harvest fair");
  expect(await p1.locator("body").innerHTML()).not.toContain("CAL-SECRET");

  // Copy: from the row menu, then by selecting the row.
  await dm.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const clip = () => dm.evaluate(() => navigator.clipboard.readText());
  await line(dm).click({ button: "right" });
  await dm.locator('[data-testid="dice-log-menu-item"][data-value="copy"]').click();
  await expect.poll(clip).toContain("Harvest fair");
  expect(await clip()).not.toContain("CAL-SECRET");
  await dm.evaluate(() => navigator.clipboard.writeText(""));
  await line(dm).evaluate((li) => {
    const r = document.createRange();
    r.selectNodeContents(li);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
  });
  await dm.keyboard.press("ControlOrMeta+c");
  await expect.poll(clip).toContain("Harvest fair");
  expect(await clip()).not.toContain("CAL-SECRET");

  for (const page of [dm, p1]) await page.context().close();
});

test("FR-CAL-06 FR-CAL-11 FR-CAL-12 FR-CAL-13 an event starts hidden, is shown, hidden, moved and deleted; Pass days there and back; the search knows no event", async ({
  browser,
}) => {
  const dm = await dmPage(browser);
  const p1 = await playerPage(browser);
  const dmWin = await openWindow(dm, KIND);
  const p1Win = await openWindow(p1, KIND);
  await setToday(dm, dmWin, 21);

  // Pass 11 days over the month's edge, then back; a too large number can't be sent.
  await dmWin.getByTestId("cal-set-date").click();
  const setDate = dm.getByTestId("cal-set-date-form");
  await setDate.getByTestId("cal-pass-days").fill("10000");
  await expect(setDate.getByTestId("cal-pass")).toBeDisabled();
  await setDate.getByTestId("cal-pass-days").fill("11");
  await setDate.getByTestId("cal-pass").click();
  await expect(date(p1Win)).toContainText("2 Mid Winter 1492");
  await dmWin.getByTestId("cal-set-date").click();
  await setDate.getByTestId("cal-pass-days").fill("11");
  await setDate.getByTestId("cal-go-back").click();
  await expect(date(p1Win)).toContainText("21 Early Winter 1492");

  await dayNamed(dmWin, "25 Early Winter 1492").click();
  await dmWin.getByTestId("cal-event-add").click();
  const form = dmWin.getByTestId("cal-event-form");
  await expect(form.getByTestId("cal-date-day")).toHaveValue("25");
  await expect(form.getByTestId("cal-event-shown")).toHaveAttribute("data-state", "unchecked");
  await form.getByTestId("cal-event-title").fill("Duke's wedding");
  await form.getByTestId("cal-event-text-input").fill("Bring a gift.");
  await form.getByTestId("cal-event-save").click();
  await expect(dmWin.getByTestId("cal-picked")).toContainText("Duke's wedding");
  await expect(dmWin.getByTestId("cal-picked")).toContainText("DM only");
  await expect(event(p1Win, "Duke's wedding")).toHaveCount(0);

  const edit = async () => {
    await dmWin.getByRole("button", { name: "Edit Duke's wedding" }).click();
    await expect(form).toBeVisible();
  };
  await edit();
  await form.getByTestId("cal-event-shown").click();
  await form.getByTestId("cal-event-save").click();
  await expect(event(p1Win, "Duke's wedding")).toContainText("in 4 days");
  await edit();
  await form.getByTestId("cal-date-day").fill("23");
  await form.getByTestId("cal-event-save").click();
  await expect(event(p1Win, "Duke's wedding")).toContainText("in 2 days");
  await expect(dmWin.getByTestId("cal-picked")).toContainText("23 Early Winter 1492");

  // FR-CAL-13: the search finds the window, not the event.
  const palette = p1.getByTestId("ui-palette");
  const found = palette.getByTestId("ui-palette-item");
  await p1.keyboard.press("ControlOrMeta+k");
  await palette.getByTestId("ui-palette-input").fill("calendar");
  await expect(found.filter({ hasText: "Calendar" }).first()).toBeVisible();
  await palette.getByTestId("ui-palette-input").fill("wedding");
  await expect(found.filter({ hasText: "Calendar" })).toHaveCount(0);
  await expect(found.filter({ hasText: "Duke's wedding" })).toHaveCount(0);
  await p1.keyboard.press("Escape"); // clears the text
  await expect(palette.getByTestId("ui-palette-input")).toHaveValue("");
  await p1.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  await expect(p1Win).toBeVisible();

  await edit();
  await form.getByTestId("cal-event-shown").click();
  await form.getByTestId("cal-event-save").click();
  await expect(event(p1Win, "Duke's wedding")).toHaveCount(0);
  await edit();
  await form.getByTestId("cal-event-delete").click();
  await form.getByTestId("cal-event-delete-confirm").click();
  await expect(form).toHaveCount(0);
  await expect(event(dmWin, "Duke's wedding")).toHaveCount(0);

  // Show all: past ones too, for the player the shared ones only.
  await p1Win.getByTestId("cal-show-all").click();
  await expect(p1Win.getByTestId("cal-all")).toHaveAttribute("data-count", "2");
  await expect(event(p1Win, "Harvest fair")).toContainText("5 days ago");
  await event(p1Win, "Founding day").click();
  await expect(p1Win.getByTestId("cal-picked")).toContainText("Every year");

  for (const page of [dm, p1]) await page.context().close();
});

test("FR-CAL-08 FR-CAL-09 FR-CAL-11 after the walkthrough: the date line shows whole for both; a cut title shows on hover; a form left open in another tab can't show a hidden event again", async ({
  browser,
}) => {
  const dm = await dmPage(browser);
  const p1 = await playerPage(browser);
  const dmWin = await openWindow(dm, KIND);
  const p1Win = await openWindow(p1, KIND);
  await setToday(dm, dmWin, 14);

  // 16 days on: both shared events and the DM's own, the new day's first.
  await openWindow(dm, "dice.log");
  await openWindow(p1, "dice.log");
  await setToday(dm, dmWin, 30);
  const text =
    "16 days pass. It is 30 Early Winter 1492. Founding day, Harvest fair (16 Early Winter).";
  for (const [name, page, whole] of [
    ["dm", dm, `${text} DM only: CAL-SECRET cult strikes (15 Early Winter).`],
    ["player", p1, text],
  ] as const) {
    const row = page.getByTestId("dice-log-entry").filter({ hasText: text }).last();
    const line = row.getByTestId("dice-log-entry-text");
    await expect(line).toHaveText(whole);
    const fits = await line.evaluate((el) => {
      const [a, li] = [el.getBoundingClientRect(), el.closest("li")?.getBoundingClientRect()];
      return {
        cut: el.scrollWidth > el.clientWidth || getComputedStyle(el).whiteSpace === "nowrap",
        inRow: !!li && a.top >= li.top && a.bottom <= li.bottom,
      };
    });
    expect(fits).toEqual({ cut: false, inRow: true });
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/log-${name}.png` });
  }
  await setToday(dm, dmWin, 14);

  // The other tab hides the event while this one's form is open.
  const add = async (title: string, day: number) => {
    await dayNamed(dmWin, `${day} Early Winter 1492`).click();
    await dmWin.getByTestId("cal-event-add").click();
    await dmWin.getByTestId("cal-event-title").fill(title);
    await dmWin.getByTestId("cal-event-shown").click();
    await dmWin.getByTestId("cal-event-save").click();
    await expect(dmWin.getByTestId("cal-picked")).toContainText(title);
  };
  await add("Masked ball", 20);
  await expect(event(p1Win, "Masked ball")).toHaveCount(1);
  await dmWin.getByRole("button", { name: "Edit Masked ball" }).click();
  await dmWin.getByTestId("cal-event-text-input").fill("Typed in the first tab");
  const tab2 = await dmPage(browser);
  const win2 = await openWindow(tab2, KIND);
  await event(win2, "Masked ball").click();
  await win2.getByRole("button", { name: "Edit Masked ball" }).click();
  await win2.getByTestId("cal-event-shown").click();
  await win2.getByTestId("cal-event-save").click();
  await expect(event(p1Win, "Masked ball")).toHaveCount(0);
  await expect(dmWin.getByTestId("cal-event-error")).toHaveText(
    "This event changed. Close this form and open it again.",
  );
  await expect(dmWin.getByTestId("cal-event-save")).toBeDisabled();
  await dmWin.getByTestId("cal-event-cancel").click();
  await expect(dmWin.getByTestId("cal-picked")).toContainText("DM only");
  await expect(event(p1Win, "Masked ball")).toHaveCount(0);

  // The calendar form in the same place: says what to do.
  await dmWin.getByTestId("cal-menu").click();
  await dm.getByTestId("cal-edit").click();
  await win2.getByTestId("cal-menu").click();
  await tab2.getByTestId("cal-edit").click();
  await win2.getByTestId("cal-form-suffix").fill("DR");
  await win2.getByTestId("cal-form-save").click();
  await expect(dmWin.getByTestId("cal-form-error")).toHaveText(
    "The calendar changed. Close this form and open it again.",
  );
  await dmWin.getByTestId("cal-form-cancel").click();
  await win2.getByTestId("cal-menu").click();
  await tab2.getByTestId("cal-edit").click();
  await win2.getByTestId("cal-form-suffix").fill("");
  await win2.getByTestId("cal-form-save").click();
  await expect(date(dmWin)).toHaveText("Millday 14 Early Winter 1492");
  await tab2.context().close();

  // A title too long for its row is whole on hover.
  const long = "The long procession of the lantern makers through the town";
  await add(long, 15);
  await dmWin.getByTestId("cal-today").click();
  const title = event(dmWin, long).getByTestId("cal-event-row-title");
  await expect(title).toHaveAttribute("data-cut", "true");
  if (process.env.E2E_SHOTS)
    await dmWin.screenshot({ path: `${process.env.E2E_SHOTS}/coming-dm.png` });
  await title.hover();
  await expect(dm.getByTestId("ui-tooltip").filter({ hasText: long })).toBeVisible();
  await expect(event(dmWin, "Harvest fair").getByTestId("cal-event-row-title")).toHaveAttribute(
    "data-cut",
    "false",
  );
  for (const page of [dm, p1]) await page.context().close();
});

// Runs last: changes the months, then switches the active campaign.
test("FR-CAL-14 FR-CAL-16 FR-CAL-02 Settings opens the form, it lists what moves; a campaign switch drops it; the second campaign's set-up with ten weekdays fits the smallest window", async ({
  browser,
}) => {
  const dm = await dmPage(browser);
  const p1 = await playerPage(browser);
  const p1Win = await openWindow(p1, KIND);
  await setToday(dm, await openWindow(dm, KIND), 21);
  const settings = await openCampaignSettings(dm);
  await settings.getByTestId("cal-settings-edit").click();
  const win = shellWindow(dm, KIND);
  const form = win.getByTestId("cal-form");
  await expect(form).toHaveAttribute("data-first", "false");
  await expect(form.getByTestId("cal-form-save")).toBeDisabled(); // nothing changed yet
  const days = form.locator('[data-testid="cal-form-month-days"][data-index="9"]');
  await days.fill("20");
  await expect(form.getByTestId("cal-moves-today")).toHaveText("Today: 21 → 20 Early Winter");
  await expect(form.getByTestId("cal-moves")).toContainText("Founding day, 30 → 20 Early Winter");
  await days.fill("28");
  await expect(form.getByTestId("cal-moves-today")).toHaveCount(0);
  await form.getByTestId("cal-form-save").click();
  await expect(form).toHaveCount(0);
  await expect(event(p1Win, "Founding day")).toContainText("28 Early Winter");
  await expect(date(p1Win)).toHaveText("Millday 21 Early Winter 1492");
  await p1.context().close();

  // An open form is gone with its campaign; the new one has no calendar yet.
  await dayNamed(win, "25 Early Winter 1492").click();
  await win.getByTestId("cal-event-add").click();
  await win.getByTestId("cal-event-title").fill("Half typed");
  await expect(dm.getByTestId("ui-presence-badge")).toHaveAttribute("data-online", "0");
  await dm.getByTestId("camp-campaign-switcher").click();
  await dm.getByTestId("camp-campaign-option").filter({ hasText: "Second Campaign" }).click();
  await expect(dm.getByTestId("camp-campaign-name")).toHaveText("Second Campaign");
  await expect(win).toHaveCount(0);
  const second = await openCampaignSettings(dm);
  await expect(second.getByTestId("cal-settings-edit")).toHaveCount(0);
  await second.locator('[data-testid="camp-feature-switch"][data-value="calendar"]').click();
  await second.getByTestId("cal-settings-edit").click();
  await expect(form).toHaveAttribute("data-first", "true");
  await expect(win.getByTestId("cal-event-title")).toHaveCount(0);

  await form.locator('[data-testid="cal-preset"][data-value="ours"]').click();
  for (const name of ["Eighthday", "Ninthday", "Tenthday"]) {
    await form.getByTestId("cal-form-weekday-add").click();
    await form.getByTestId("cal-form-weekday-name").last().fill(name);
  }
  await expect(form.getByTestId("cal-form-weekday-add")).toBeDisabled();
  await pickSelect(form, "cal-date-month", { label: "February" });
  await pickSelect(form, "cal-form-weekday", { label: "Tenthday" });
  await resizeTo(dm, win, 320, 280);
  expect(await sideways(win)).toEqual([]);
  await form.getByTestId("cal-form-save").click();
  await expect(date(win)).toHaveText("Tenthday 1 February 1");
  await expect(win.getByTestId("cal-weekday")).toHaveCount(10);
  await expect(win.getByTestId("cal-day")).toHaveCount(28);
  expect(await sideways(win)).toEqual([]);
  expect(await cutCells(win)).toEqual([]);
  if (process.env.E2E_SHOTS) await win.screenshot({ path: `${process.env.E2E_SHOTS}/ten.png` });
  await resizeTo(dm, win, 400, 400);
  expect(await sideways(win)).toEqual([]);
  expect(await wholeIn(win, win.getByTestId("cal-day").last())).toBe(true);
  await dm.context().close();
});
