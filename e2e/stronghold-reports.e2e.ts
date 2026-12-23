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
  if (player) await page.goto(e2eEnv().link(player));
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
  await pWin.getByTestId("hold-card-image").click();
  await expect(pWin.getByTestId("hold-card-image")).toHaveAttribute("data-zoom", "whole");
  await pWin.getByTestId("hold-card-image").click();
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
