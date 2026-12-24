// e2e-bundle: hrep-e2e
// Stronghold reports slice 1 (HREP walkthrough step 1; FR-HREP-01 – -07, -35, -37): both see the
// same morale and only the rooms they may know; a room's card opens from its name and follows the
// DM's edit live; a staff card, with the creature button for the DM only.
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow, shellWindow } from "./support/shell";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function openGreystone(page: Page): Promise<Locator> {
  const board = await openWindow(page, "party.board");
  await board.locator('[data-testid="party-tab"][data-value="strongholds"]').click();
  const row = board.getByTestId("hold-row").filter({ hasText: "Greystone Keep" });
  await row.getByTestId("hold-row-open").click();
  const win = shellWindow(page, "hold.stronghold");
  await expect(win.getByTestId("hold-name")).toHaveText("Greystone Keep");
  return win;
}

async function open(browser: Browser, player?: string) {
  const page = await rolePage(browser);
  await page.setViewportSize({ width: 1600, height: 900 });
  if (player && player !== "DM") await page.goto(e2eEnv().link(player));
  else await loginDm(page, e2eEnv().secret);
  await live(page);
  return { page, win: await openGreystone(page) };
}

const room = (win: Locator, name: string) =>
  win.getByTestId("hold-facility").filter({ has: win.page().getByText(name, { exact: true }) });

/** Tabs stay mounted: the one on the chosen tab. */
const shown = (win: Locator, id: string) => win.getByTestId(id).filter({ visible: true });

test("FR-HREP-01 FR-HREP-02 FR-HREP-06 FR-HREP-35 cards, morale and staff for the DM and a player", async ({
  browser,
}, info) => {
  const { page: dm, win: dmWin } = await open(browser);
  const { page: p1, win: pWin } = await open(browser, "Player 1");

  for (const win of [dmWin, pWin]) {
    await expect(win.getByTestId("hold-morale")).toHaveText("Morale +10 %");
    await expect(room(win, "Forge Hall").getByTestId("hold-facility-figures")).toContainText(
      "Income 2d6 × 20 gp every 30 days",
    );
  }
  await dmWin.getByTestId("hold-morale").hover();
  await expect(dm.getByRole("tooltip")).toContainText("Steam Rooms +10 %");
  await expect(dm.getByRole("tooltip")).not.toContainText("SECRET");
  await dm.screenshot({ path: info.outputPath("dm-rooms.png") });

  // The player opens Herb Beds' card; the DM changes it while it is open.
  await room(pWin, "Herb Beds").getByTestId("hold-facility-open").click();
  await expect(pWin.getByTestId("hold-card-rules")).toContainText("basket of fresh herbs");
  await expect(pWin.getByTestId("hold-card-image").locator("img")).toBeVisible();
  // The whole picture at first; a click folds it, another opens it again.
  const picture = pWin.getByTestId("hold-card-image");
  await expect(picture).toHaveAttribute("data-zoom", "whole");
  await picture.click();
  await expect(picture).toHaveAttribute("data-zoom", "band");
  await picture.click();
  await expect(picture).toHaveAttribute("data-zoom", "whole");
  await expect(pWin.getByTestId("hold-card-edit")).toHaveCount(0);
  await p1.screenshot({ path: info.outputPath("player-card.png") });

  await room(dmWin, "Herb Beds").getByTestId("hold-facility-open").click();
  await dmWin.getByTestId("hold-card-edit").click();
  const form = dm.getByTestId("hold-facility-form");
  await form.getByTestId("hold-facility-form-state").click();
  await dm.locator('[data-testid="hold-facility-form-state-option"][data-value="built"]').click();
  await form.getByTestId("hold-facility-form-bonusPercent").fill("5");
  await form.getByTestId("hold-facility-form-rules").fill("Two baskets a month.");
  await expect(form.getByTestId("hold-facility-form-save")).toBeEnabled();
  await form.getByTestId("hold-facility-form-rules").blur();
  await dm.screenshot({ path: info.outputPath("dm-form.png"), animations: "disabled" });
  await form.getByTestId("hold-facility-form-save").click();
  await expect(form).toHaveCount(0);
  await expect(pWin.getByTestId("hold-card-rules")).toHaveText("Two baskets a month.");
  await expect(pWin.getByTestId("hold-card-staffing")).toHaveText("One gardener");
  for (const win of [dmWin, pWin])
    await expect(win.getByTestId("hold-morale")).toHaveText("Morale +15 %");
  await pWin.getByTestId("hold-card-back").click();
  await expect(room(pWin, "Herb Beds")).toBeVisible();

  // A room without a card gets one while both windows are open.
  await expect(room(pWin, "Old Bathhouse").getByTestId("hold-facility-open")).toHaveCount(0);
  await dmWin.getByTestId("hold-card-back").click();
  await room(dmWin, "Old Bathhouse").getByTestId("hold-facility-menu").click();
  await dm.getByTestId("hold-facility-edit").click();
  await form.getByTestId("hold-facility-form-rules").fill("Closed since the spring flood.");
  await form.getByTestId("hold-facility-form-save").click();
  await expect(room(pWin, "Old Bathhouse").getByTestId("hold-facility-open")).toBeVisible();
  await p1.screenshot({ path: info.outputPath("player-rooms.png") });
  await room(pWin, "Old Bathhouse").getByTestId("hold-facility-open").click();
  await expect(pWin.getByTestId("hold-card-rules")).toHaveText("Closed since the spring flood.");

  // Staff: the DM writes About and links a creature; the player reads About, sees no creature.
  for (const win of [dmWin, pWin])
    await win.locator('[data-testid="hold-tab"][data-value="staff"]').click();
  await dmWin.getByTestId("hold-staff-open").filter({ hasText: "Brenna" }).click();
  await shown(dmWin, "hold-card-edit").click();
  const staffForm = dm.getByTestId("hold-staff-form");
  await staffForm.getByTestId("hold-staff-form-about").fill("Hates waste.");
  await staffForm.getByTestId("hold-staff-form-creature-input").fill("Elite");
  await dm.getByTestId("cbt-lookup-option").filter({ hasText: "Elite Goblin Warrior" }).click();
  await expect(staffForm.getByTestId("hold-staff-form-creature")).toHaveText(
    "Elite Goblin Warrior",
  );
  await dm.screenshot({ path: info.outputPath("dm-staff-form.png") });
  await staffForm.getByTestId("hold-staff-form-save").click();
  await pWin.getByTestId("hold-staff-open").filter({ hasText: "Brenna" }).click();
  await expect(pWin.getByTestId("hold-card-about")).toHaveText("Hates waste.");
  await expect(pWin.getByTestId("hold-card-creature")).toHaveCount(0);
  await dmWin.getByTestId("hold-card-creature").click();
  await expect(shellWindow(dm, "char.sheet")).toContainText("Elite Goblin Warrior");

  // The vault: a card for the DM, no trace for the player.
  await dmWin.locator('[data-testid="hold-tab"][data-value="facilities"]').click();
  await room(dmWin, "HOLD-SECRET-VAULT").getByTestId("hold-facility-open").click();
  await expect(dmWin.getByTestId("hold-card-rules")).toContainText("HOLD-SECRET-RULES");
  expect(await p1.content()).not.toContain("HOLD-SECRET");
});

test("FR-HREP-03 FR-HOLD-34 typed text survives a dropped connection and a click beside the editor", async ({
  browser,
}) => {
  const dm = await rolePage(browser);
  const drops: (() => Promise<void>)[] = [];
  await dm.routeWebSocket(/\/ws/, (ws) => {
    ws.connectToServer();
    drops.push(() => ws.close());
  });
  // Low enough for the room list to scroll.
  await dm.setViewportSize({ width: 1600, height: 620 });
  await loginDm(dm, e2eEnv().secret);
  await live(dm);
  const win = await openGreystone(dm);

  // Back returns to where the list was.
  const list = win.locator('[data-slot="scroll-area-viewport"]').filter({ visible: true }).first();
  const top = () => list.evaluate((el) => el.scrollTop);
  await list.evaluate((el) => {
    el.scrollTop = 60;
  });
  await win.getByTestId("hold-facility-open").last().click();
  await expect(win.getByTestId("hold-card")).toBeVisible();
  expect(await top()).toBe(0);
  await win.getByTestId("hold-card-back").click();
  await expect.poll(top).toBeGreaterThan(0);

  await room(win, "Forge Hall").getByTestId("hold-facility-menu").click();
  await dm.getByTestId("hold-facility-edit").click();
  const form = dm.getByTestId("hold-facility-form");
  const rules = form.getByTestId("hold-facility-form-rules");
  await rules.fill("Half typed");
  await dm.mouse.click(5, 300);
  await expect(rules).toHaveValue("Half typed");

  const before = drops.length;
  await drops[before - 1]?.();
  await expect.poll(() => drops.length).toBeGreaterThan(before);
  await live(dm);
  await expect(rules).toHaveValue("Half typed");

  // A field out of sight keeps Save off: the reason stands beside the button.
  await form.getByTestId("hold-facility-form-incomeDays").fill("0");
  await expect(form.getByTestId("hold-facility-form-save")).toBeDisabled();
  await expect(form.getByTestId("hold-facility-form-blocked")).toContainText("every … days");
  await form.getByTestId("hold-facility-form-incomeDays").fill("30");
  await form.getByTestId("hold-facility-form-save").click();
  await expect(form).toHaveCount(0);

  // Nothing typed: a click beside it closes it.
  await room(win, "Forge Hall").getByTestId("hold-facility-menu").click();
  await dm.getByTestId("hold-facility-edit").click();
  await expect(form.getByTestId("hold-facility-form-rules")).toHaveValue("Half typed");
  await expect(form.getByTestId("hold-facility-form-save")).toBeDisabled();
  // The dialog listens for outside clicks a moment after it is drawn.
  await expect(async () => {
    await dm.mouse.click(5, 300);
    await expect(form).toHaveCount(0, { timeout: 500 });
  }).toPass();
});

test("FR-HREP-01 FR-ASSET-48 a picture uploaded in the room editor is in the library, tagged Strongholds", async ({
  browser,
}) => {
  const { page: dm, win } = await open(browser);
  await room(win, "Map Room").getByTestId("hold-facility-menu").click();
  await dm.getByTestId("hold-facility-edit").click();
  const form = dm.getByTestId("hold-facility-form");
  const attach = form.locator('[data-testid="asset-attach"][data-context="stronghold"]');
  await attach.getByTestId("asset-attach-file-input").setInputFiles({
    name: "Map Room.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#357"/></svg>',
    ),
  });
  await expect(form.getByTestId("hold-facility-form-image-remove")).toBeVisible();
  // Taken off again, it is still in the library under its tag.
  await form.getByTestId("hold-facility-form-image-remove").click();
  await attach.getByTestId("asset-attach-library").click();
  const picker = dm.getByTestId("asset-picker");
  await picker.locator('[data-testid="asset-picker-tag-chip"][data-tag="strongholds"]').click();
  await expect(picker.getByTestId("asset-picker-item")).toHaveCount(1);
  await expect(picker.getByTestId("asset-picker-item")).toContainText("Map Room");
});

test("FR-HREP-46 FR-HREP-47 FR-HREP-48 FR-HREP-49 FR-HREP-50 the money table and what defends the keep, for the DM and a player", async ({
  browser,
}, info) => {
  const { page: dm, win: dmWin } = await open(browser);
  const { page: p1, win: pWin } = await open(browser, "Player 1");
  const tab = (win: Locator, value: string) =>
    win.locator(`[data-testid="hold-tab"][data-value="${value}"]`).click();

  for (const win of [dmWin, pWin]) await tab(win, "money");
  const row = (win: Locator, name: string) =>
    win.getByTestId("hold-money-row").filter({ hasText: name });
  for (const win of [dmWin, pWin]) {
    await expect(row(win, "Forge Hall")).toContainText("2d6 × 20 gp");
    await expect(row(win, "Porters ×10")).toContainText("300");
    // What it earns on average, and what a planned room would bring, is for the players to find out.
    await expect(win.getByTestId("hold-money").locator("thead th")).toHaveText([
      "What",
      "Costs",
      "Room",
      "Cost",
      "Days",
    ]);
    await expect(win.getByTestId("hold-money-day")).toContainText("The Stores pay for");
    await expect(
      win.getByTestId("hold-money-plan").filter({ hasText: "Great Forge" }),
    ).toContainText("900");
  }
  await expect(dmWin.getByTestId("hold-money-total")).toContainText("incl. DM only");
  await expect(pWin.getByTestId("hold-money-total")).not.toContainText("incl. DM only");
  // Below the reports.
  for (const win of [dmWin, pWin])
    await win
      .getByTestId("hold-money-planned")
      .evaluate((el) => el.scrollIntoView({ block: "end" }));
  await dm.screenshot({ path: info.outputPath("dm-money.png") });
  await p1.screenshot({ path: info.outputPath("player-money.png") });

  for (const win of [dmWin, pWin]) await tab(win, "defence");
  const defence = (win: Locator, name: string) =>
    win.getByTestId("hold-defence").filter({ hasText: name });
  for (const win of [dmWin, pWin]) {
    await expect(defence(win, "Wall bow ×4")).toContainText("+5 to hit");
    await expect(defence(win, "Wall bow").getByTestId("hold-defence-would")).toHaveText(
      "With Great Forge: +7 to hit, 80/320 ft, 3d10 piercing",
    );
    await expect(win.getByTestId("hold-defence-fighters")).toContainText("Brenna");
  }
  await expect(pWin.getByTestId("hold-defence")).toHaveCount(2);
  await expect(dmWin.getByTestId("hold-defence")).toHaveCount(3);
  await expect(pWin.getByTestId("hold-defence-add")).toHaveCount(0);

  // Added, changed and removed while the player looks on; one that is DM only stays unseen.
  const form = dm.getByTestId("hold-defence-form");
  await dmWin.getByTestId("hold-defence-add").click();
  await form.getByTestId("hold-defence-form-name").fill("Oil cauldron");
  await form.getByTestId("hold-defence-form-count").fill("");
  await expect(form.getByTestId("hold-defence-form-save")).toBeDisabled();
  await form.getByTestId("hold-defence-form-count").fill("");
  await form.getByTestId("hold-defence-form-count").pressSequentially("1000");
  await expect(form).toContainText("A whole number, 1 to 999");
  await expect(form.getByTestId("hold-defence-form-save")).toBeDisabled();
  await form.getByTestId("hold-defence-form-count").fill("2");
  await dm.screenshot({ path: info.outputPath("dm-defence-form.png"), animations: "disabled" });
  await form.getByTestId("hold-defence-form-save").click();
  await expect(form).toHaveCount(0);
  await expect(defence(pWin, "Oil cauldron ×2")).toBeVisible();
  await dm.screenshot({ path: info.outputPath("dm-defence.png") });
  await p1.screenshot({ path: info.outputPath("player-defence.png") });
  await defence(dmWin, "Oil cauldron").getByTestId("hold-defence-edit").click();
  await form.getByTestId("hold-defence-form-dmOnly").click();
  await form.getByTestId("hold-defence-form-save").click();
  await expect(defence(pWin, "Oil cauldron")).toHaveCount(0);
  await defence(dmWin, "Oil cauldron").getByTestId("hold-defence-remove").click();
  await dm.getByTestId("hold-defence-remove-confirm").click();
  await expect(defence(dmWin, "Oil cauldron")).toHaveCount(0);
  expect(await p1.content()).not.toContain("HOLD-SECRET");
});

test("FR-HREP-21 FR-HREP-26 FR-HREP-27 FR-HREP-31 FR-HREP-32 FR-HREP-36 a report: made, rolled by a player, approved", async ({
  browser,
}, info) => {
  const { page: dm, win: dmWin } = await open(browser);
  const { page: p1, win: pWin } = await open(browser, "Player 1");
  const { win: otherWin } = await open(browser, "Player 2");
  const tab = (win: Locator, value: string) =>
    win.locator(`[data-testid="hold-tab"][data-value="${value}"]`).click();
  const line = (win: Locator, name: string) =>
    win.getByTestId("hold-report-line").filter({ hasText: name });
  for (const win of [dmWin, otherWin]) await tab(win, "money");

  // The first report is there for everyone who opens the tab.
  await expect(otherWin.getByTestId("hold-report-text")).toContainText("A quiet month");
  await expect(otherWin.getByTestId("hold-plan-open")).toHaveCount(0);

  // Settings: another share.
  await dmWin.getByTestId("hold-plan-open").click();
  const settings = dm.getByTestId("hold-plan-form");
  await expect(settings.getByTestId("hold-plan-steward")).toHaveText("Brenna");
  await expect(settings.getByTestId("hold-plan-cost-amount").nth(1)).toHaveValue("1d100+50");
  await settings.getByTestId("hold-plan-share").fill("60");
  await expect(settings.getByTestId("hold-plan-save")).toBeDisabled();
  await settings.getByTestId("hold-plan-share").fill("20");
  await dm.screenshot({ path: info.outputPath("dm-settings.png"), animations: "disabled" });
  await settings.getByTestId("hold-plan-save").click();
  await expect(settings).toHaveCount(0);

  // A draft: the DM's alone.
  await dmWin.getByTestId("hold-report-make").click();
  await dm.getByTestId("hold-report-make-when").fill("Days 31–60");
  await dm.getByTestId("hold-report-make-save").click();
  const draft = dmWin.locator('[data-testid="hold-report"][data-value="draft"]');
  await expect(draft.getByTestId("hold-report-title")).toHaveText(
    "Report 2 · 30 days · Days 31–60",
  );
  await expect(draft.getByTestId("hold-report-left-out")).toBeVisible();
  await expect(draft.getByTestId("hold-report-approve")).toBeDisabled();
  await dm.screenshot({ path: info.outputPath("dm-draft.png") });
  await expect(otherWin.getByTestId("hold-report")).toHaveCount(1);

  // The forge stood for 15 days only.
  await line(draft, "Forge Hall").first().getByTestId("hold-report-line-edit").click();
  const form = dm.getByTestId("hold-report-line-form");
  await form.getByTestId("hold-report-line-form-days").fill("15");
  await form.getByTestId("hold-report-line-form-save").click();
  await expect(form).toHaveCount(0);
  const sum = line(draft, "Forge Hall").first().getByTestId("hold-report-sum");
  await expect(sum).toHaveText(/^2d6 × 20, \+\d+ %, 15 of 30 days$/);
  const percent = Number(/\+(\d+) %/.exec((await sum.textContent()) ?? "")?.[1]);

  await draft.getByTestId("hold-report-ask").click();
  await dm.getByTestId("hold-report-ask-send").click();
  await expect(otherWin.getByTestId("hold-report-waiting")).toHaveText("Waiting for Mira's rolls");
  await expect(otherWin.getByTestId("hold-report-roll")).toHaveCount(0);

  // The asked player comes in through the notification.
  await p1.getByTestId("hold-note-open").first().click();
  const mine = pWin.locator('[data-testid="hold-report"][data-value="rolling"]');
  await expect(mine.getByTestId("hold-report-line")).toHaveCount(1);
  await p1.screenshot({ path: info.outputPath("player-rolling.png") });

  // A line goes only after a question.
  await dmWin.getByTestId("hold-report-line-add").click();
  await form.getByTestId("hold-report-line-form-label").fill("Bribe");
  await form.getByTestId("hold-report-line-form-typed").fill("1 000");
  await form.getByTestId("hold-report-line-form-save").click();
  await expect(line(dmWin, "Bribe")).toHaveAttribute("data-value", "1000");
  await line(dmWin, "Bribe").getByTestId("hold-report-line-edit").click();
  await form.getByTestId("hold-report-line-form-remove").click();
  await expect(line(dmWin, "Bribe")).toHaveCount(1);
  await dm.getByTestId("hold-report-line-remove-confirm").click();
  await expect(form).toHaveCount(0);
  await expect(line(dmWin, "Bribe")).toHaveCount(0);

  // The DM is typing while the roll comes in.
  const rolling = dmWin.locator('[data-testid="hold-report"][data-value="rolling"]');
  await rolling.getByTestId("hold-report-text-edit").fill("Cold, but dry.");
  await mine.getByTestId("hold-report-roll").click();
  await expect(mine.getByTestId("hold-report-roll")).toHaveCount(0);
  await expect(mine.getByTestId("hold-report-waiting")).toContainText("Everything is rolled");
  const rolled = Number(await line(mine, "Forge Hall").getAttribute("data-value"));
  const dice = Number(
    /^(\d+) ×/.exec(
      (await line(mine, "Forge Hall").getByTestId("hold-report-sum").textContent()) ?? "",
    )?.[1],
  );
  expect(rolled).toBe(Math.floor((dice * 20 * (100 + percent)) / 200));
  await expect(line(rolling, "Forge Hall").first()).toHaveAttribute("data-value", String(rolled));
  await expect(rolling.getByTestId("hold-report-text-edit")).toHaveValue("Cold, but dry.");
  // Text not saved yet is still there after the window was closed; a disabled button says why.
  await dmWin.getByTestId("ui-window-close").click();
  await expect(dmWin).toHaveCount(0);
  await openGreystone(dm);
  await tab(dmWin, "money");
  await expect(rolling.getByTestId("hold-report-text-edit")).toHaveValue("Cold, but dry.");
  await rolling.getByTestId("hold-report-text-save").click();
  await rolling.getByTestId("hold-report-approve").locator("..").hover();
  await expect(dm.getByRole("tooltip")).toContainText("Some lines have no number yet");

  // The extra cost is the DM's roll, and nothing of it reaches a player before the approval.
  await line(rolling, "HOLD-SECRET-COST").getByTestId("hold-report-roll").click();
  await expect(rolling.getByTestId("hold-report-open")).toHaveCount(0);
  expect(await p1.content()).not.toContain("HOLD-SECRET");
  expect(await p1.content()).not.toContain("Cold, but dry.");
  await line(rolling, "HOLD-SECRET-COST").getByTestId("hold-report-line-edit").click();
  await form.getByTestId("hold-report-line-form-label").fill("Raw materials");
  await form.getByTestId("hold-report-line-form-typed").fill("60");
  await form.getByTestId("hold-report-line-form-save").click();
  await expect(line(rolling, "Raw materials")).toHaveAttribute("data-value", "60");
  await dm.screenshot({ path: info.outputPath("dm-rolled.png") });

  // Upkeep 240, wages 390, repairs 100, materials 60. A gift makes up for the loss, so the Stores
  // keep what the next test counts on.
  await rolling.getByTestId("hold-report-line-add").click();
  await form.getByTestId("hold-report-line-form-kind").click();
  await dm
    .locator('[data-testid="hold-report-line-form-kind-option"][data-value="Income"]')
    .click();
  await form.getByTestId("hold-report-line-form-label").fill("A gift");
  await form.getByTestId("hold-report-line-form-typed").fill(String(790 - rolled));
  await form.getByTestId("hold-report-line-form-save").click();
  await expect(rolling.getByTestId("hold-report-net")).toHaveText("0 gp");
  await rolling.getByTestId("hold-report-approve").click();
  await expect(dm.getByTestId("hold-report-approve-summary")).toContainText(
    "790 gp go into the Stores, 790 gp come out of them (0). That leaves 120 gp there.",
  );
  await dm.screenshot({ path: info.outputPath("dm-approve.png"), animations: "disabled" });
  await dm.getByTestId("hold-report-approve-confirm").click();
  for (const win of [dmWin, pWin, otherWin]) {
    await expect(win.getByTestId("hold-report")).toHaveCount(2);
    await expect(win.getByTestId("hold-report-text")).toHaveText("Cold, but dry.");
    await expect(win.getByTestId("hold-report-net")).toHaveText("0 gp");
  }
  await p1.screenshot({ path: info.outputPath("player-report.png") });
  await tab(pWin, "stores");
  await expect(pWin.getByTestId("loot-stores-coin")).toContainText("120");
});

test("FR-HREP-08 FR-HREP-10 FR-HREP-12 the DM upgrades a room from the Stores; the player follows it live", async ({
  browser,
}, info) => {
  const { page: dm, win: dmWin } = await open(browser);
  const { page: p1, win: pWin } = await open(browser, "Player 1");
  const state = (win: Locator, name: string) => room(win, name).getByTestId("hold-facility-state");
  const menu = async (name: string, item: string) => {
    await room(dmWin, name).getByTestId("hold-facility-menu").click();
    await dm.getByTestId(`hold-facility-${item}`).click();
  };

  // Pictures stand beside the names; a room without one gets a stand-in, and one opens its card.
  await expect(room(pWin, "Herb Beds").getByTestId("hold-facility-thumb")).toBeVisible();
  await expect(room(pWin, "Great Forge").getByTestId("hold-facility-thumb")).toHaveCount(0);
  await dm.screenshot({ path: info.outputPath("dm-list.png") });

  await menu("Forge Hall", "upgrade");
  const dialog = dm.getByTestId("hold-build");
  await dialog.getByTestId("hold-build-pick").filter({ hasText: "Great Forge" }).click();
  await expect(dialog).toContainText("Upgrade Forge Hall to Great Forge");
  await expect(dialog.getByTestId("hold-build-needs")).toContainText("chimney");
  await dialog.getByTestId("hold-build-from").click();
  await dm.locator('[data-testid="hold-build-from-option"][data-value="stores"]').click();
  await expect(dialog.getByTestId("hold-build-gp")).toHaveValue("900");
  await expect(dialog.getByTestId("hold-build-below")).toContainText("−780 gp");
  const [from, gp] = await Promise.all(
    ["hold-build-from", "hold-build-gp"].map((id) => dialog.getByTestId(id).boundingBox()),
  );
  expect((from?.x ?? 0) + (from?.width ?? 0)).toBeLessThanOrEqual(gp?.x ?? 0);
  await dm.screenshot({ path: info.outputPath("dm-build.png"), animations: "disabled" });
  await dialog.getByTestId("hold-build-gp").fill("100");
  await expect(dialog.getByTestId("hold-build-below")).toHaveCount(0);
  await dialog.getByTestId("hold-build-start").click();
  await expect(dialog).toHaveCount(0);

  for (const win of [dmWin, pWin]) {
    await expect(state(win, "Forge Hall")).toHaveText("Built");
    await expect(room(win, "Great Forge").getByTestId("hold-facility-figures")).toContainText(
      "Takes 15 days",
    );
    await expect(room(win, "Forge Hall").getByTestId("hold-facility-replaces")).toHaveText(
      "Upgrade: Great Forge",
    );
  }
  await pWin.locator('[data-testid="hold-tab"][data-value="stores"]').click();
  await expect(pWin.getByTestId("loot-stores-coin")).toContainText("20");
  await pWin.locator('[data-testid="hold-tab"][data-value="facilities"]').click();

  await menu("Great Forge", "finish");
  await expect(dm.getByTestId("hold-finish-summary")).toContainText("Brenna will work there");
  await dm.getByTestId("hold-finish-confirm").click();
  for (const win of [dmWin, pWin]) {
    await expect(state(win, "Great Forge")).toHaveText("Built");
    await expect(state(win, "Forge Hall")).toHaveText("Replaced");
    await expect(room(win, "Great Forge").getByTestId("hold-facility-staff")).toHaveText("Brenna");
  }

  // The wall bows are better from now on (FR-HREP-48).
  for (const win of [dmWin, pWin]) {
    await win.locator('[data-testid="hold-tab"][data-value="defence"]').click();
    await expect(win.getByTestId("hold-defence").filter({ hasText: "Wall bow" })).toContainText(
      "Improved by Great Forge",
    );
    await win.locator('[data-testid="hold-tab"][data-value="facilities"]').click();
  }

  // New room… opens the editor with Replaces filled in, then the Build dialog for it.
  await menu("Great Forge", "upgrade");
  await dialog.getByTestId("hold-build-new").click();
  const form = dm.getByTestId("hold-facility-form");
  await expect(form.getByTestId("hold-facility-form-replacesId")).toHaveText("Great Forge");
  await form.getByTestId("hold-facility-form-name").fill("Star Forge");
  await form.getByTestId("hold-facility-form-save").click();
  await expect(dialog).toContainText("Upgrade Great Forge to Star Forge");
  await dialog.getByTestId("hold-build-start").click();
  await expect(state(pWin, "Star Forge")).toHaveText("Building");

  // Ten porters in one row, each paid.
  for (const win of [dmWin, pWin])
    await win.locator('[data-testid="hold-tab"][data-value="staff"]').click();
  const porters = pWin.getByTestId("hold-staff").filter({ hasText: "Porters ×10" });
  await expect(porters.getByTestId("hold-staff-wage")).toHaveText("1 gp a day each");
  await expect(pWin.getByTestId("hold-totals")).toContainText("Wages 13 gp a day");
  await dmWin
    .getByTestId("hold-staff")
    .filter({ hasText: "Porters" })
    .getByTestId("hold-staff-edit")
    .click();
  await dm.getByTestId("hold-staff-form-count").fill("12");
  await dm.getByTestId("hold-staff-form-save").click();
  await expect(pWin.getByTestId("hold-totals")).toContainText("Wages 15 gp a day");
  await p1.screenshot({ path: info.outputPath("player-staff.png") });
});

test("FR-HREP-21 FR-HREP-27 FR-HREP-35 the DM's Hidden / Public switch, settings changed in two windows, an old report after hiding the keep", async ({
  browser,
}, info) => {
  const { page: dm, win: dmWin } = await open(browser);
  const { page: dm2, win: dm2Win } = await open(browser, "DM");
  const { page: p2, win: pWin } = await open(browser, "Player 2");
  const money = (win: Locator) =>
    win.locator('[data-testid="hold-tab"][data-value="money"]').click();
  for (const win of [dmWin, dm2Win, pWin]) await money(win);
  const settings = (page: Page) => page.getByTestId("hold-plan-form");

  // A share saved in the other window stays when only a cost's name is changed here.
  await dmWin.getByTestId("hold-plan-open").click();
  await dm2Win.getByTestId("hold-plan-open").click();
  await settings(dm).getByTestId("hold-plan-cost-label").first().fill("Roof repairs");
  await settings(dm2).getByTestId("hold-plan-share").fill("15");
  await settings(dm2).getByTestId("hold-plan-save").click();
  await expect(settings(dm2)).toHaveCount(0);
  await expect(settings(dm).getByTestId("hold-plan-share")).toHaveValue("15");
  await expect(settings(dm).getByTestId("hold-plan-cost-label").first()).toHaveValue(
    "Roof repairs",
  );
  await settings(dm).getByTestId("hold-plan-save").click();
  await expect(settings(dm)).toHaveCount(0);
  await dm2.close();

  // A click beside the form keeps what is typed.
  await dmWin.getByTestId("hold-report-make").click();
  await dm.getByTestId("hold-report-make-when").fill("Days 61–90");
  await dm.mouse.click(1590, 890);
  await expect(dm.getByTestId("hold-report-make-when")).toHaveValue("Days 61–90");
  await dm.getByTestId("hold-report-make-save").click();
  const openReport = dmWin.locator(
    '[data-testid="hold-report"]:is([data-value="draft"], [data-value="rolling"])',
  );
  await expect(openReport).toHaveCount(1);

  // In a draft the switch isn't offered; once players see the line it decides who reads the roll.
  const income = openReport.getByRole("region", { name: "Income" });
  const roll = income.getByTestId("hold-report-roll").first();
  const eye = dm.getByTestId("dicex-tray-public");
  await roll.click({ modifiers: ["Alt"] });
  await expect(dm.getByTestId("dicex-tray-roll")).toBeVisible();
  await expect(eye).toHaveCount(0);
  await dm.getByTestId("dicex-tray-clear").click();
  await openReport.getByTestId("hold-report-ask").click();
  await dm.getByTestId("hold-report-ask-send").click();
  await expect(pWin.getByTestId("hold-report-waiting")).toBeVisible();
  const log = (page: Page) => page.getByTestId("dice-log-entry").last();
  for (const want of ["hidden", "public"]) {
    const before = await p2.getByTestId("dice-log-entry").count();
    await roll.click({ modifiers: ["Alt"] });
    await expect(eye).toBeVisible();
    if ((await eye.getAttribute("data-state")) !== want) await eye.click();
    await expect(eye).toHaveAttribute("data-state", want);
    await dm.screenshot({ path: info.outputPath(`dm-tray-${want}.png`) });
    await dm.getByTestId("dicex-tray-roll").click();
    await expect(income.getByTestId("hold-report-roll")).toHaveCount(0);
    await expect(log(dm)).toHaveAttribute("data-public", String(want === "public"));
    await expect(p2.getByTestId("dice-log-entry")).toHaveCount(
      want === "public" ? before + 1 : before,
    );
    if (want === "public") break;
    await income.getByTestId("hold-report-line-edit").first().click();
    await dm.getByTestId("hold-report-line-form-clear").click();
    await expect(income.getByTestId("hold-report-roll")).toHaveCount(1);
  }

  // Finishes the open report; then two more, so that the first is older than what showing sends.
  const approve = async () => {
    const left = openReport.getByTestId("hold-report-roll");
    for (let n = await left.count(); n > 0; n--) {
      await left.first().click();
      await expect(left).toHaveCount(n - 1);
    }
    await openReport.getByTestId("hold-report-approve").click();
    await dm.getByTestId("hold-report-approve-confirm").click();
    await expect(openReport).toHaveCount(0);
  };
  await approve();
  for (let n = 0; n < 2; n++) {
    await dmWin.getByTestId("hold-report-make").click();
    await dm.getByTestId("hold-report-make-save").click();
    await expect(openReport).toHaveCount(1);
    await approve();
  }
  await expect(pWin.getByTestId("hold-report")).toHaveCount(5);
  const first = pWin.getByTestId("hold-report").last();
  await first.getByTestId("hold-report-toggle").click();
  await expect(first.getByTestId("hold-report-text")).toContainText("A quiet month");

  // Hidden and shown again: the player's first report is loaded once more, not lost.
  const shownSwitch = dmWin.getByRole("switch", { name: "Shown to players" });
  await shownSwitch.click();
  await expect(pWin.getByTestId("hold-report")).toHaveCount(0);
  await shownSwitch.click();
  if (!(await pWin.getByTestId("hold-name").isVisible())) await openGreystone(p2);
  await money(pWin);
  await expect(pWin.getByTestId("hold-report")).toHaveCount(5);
  const text = first.getByTestId("hold-report-text");
  if ((await text.count()) === 0) await first.getByTestId("hold-report-toggle").click();
  await expect(text).toContainText("A quiet month");
  await expect(first.getByTestId("hold-report-retry")).toHaveCount(0);
});
