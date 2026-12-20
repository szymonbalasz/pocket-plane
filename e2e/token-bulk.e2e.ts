// e2e-bundle: scenes
// Token menu on a selection (FR-MAP-152) and "Add to encounter" (FR-CBT-182), #487, DM only, on
// Goblin Ambush: Shift+click Mira, Goblin and Wolf (hidden) → Hide 3 tokens → Reveal 3 tokens;
// Add 2 to encounter ▸ New encounter (Mira skipped) opens the editor with Goblin ×1, Wolf ×1; a
// name typed with a pause after the space keeps it (FR-CBT-01); Add ▸ the open planned encounter
// adds again; Delete 2 tokens… asks, Cancel keeps them, Delete removes both.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { tokenNode } from "./support/konva";
import { openWindow, shellWindow } from "./support/shell";

async function rightClick(page: Page, tokenId: string) {
  const t = await tokenNode(page, tokenId);
  if (!t) throw new Error(`token ${tokenId} not on the map`);
  await page.mouse.click(t.x, t.y, { button: "right" });
  await expect(page.getByTestId("map-token-menu")).toBeVisible();
}

async function shiftClick(page: Page, tokenId: string) {
  const t = await tokenNode(page, tokenId);
  if (!t) throw new Error(`token ${tokenId} not on the map`);
  await page.keyboard.down("Shift");
  await page.mouse.click(t.x, t.y);
  await page.keyboard.up("Shift");
}

const qty = (win: Locator, definitionId: string) =>
  win.locator(`[data-testid="cbt-enc-entry"][data-record-id="${definitionId}"]`);

test("FR-MAP-152 / FR-CBT-182 selection: hide, reveal, add to encounter, delete with confirm", async ({
  browser,
}) => {
  const { secret, recordId } = e2eEnv();
  const ambush = recordId("battlemap", "scene");
  const mira = recordId("battlemap", "token", 0);
  const goblin = recordId("battlemap", "token", 1);
  const wolf = recordId("battlemap", "token", 2);
  const goblinDef = recordId("enemy-1", "imported-entity");
  const wolfDef = recordId("enemy-2", "imported-entity");

  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1600, height: 900 });
  await loginDm(dm, secret);
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  const scenes = await openWindow(dm, "map.scenes");
  await scenes
    .locator(`[data-testid="map-scene-row"][data-record-id="${ambush}"] button`)
    .first()
    .click();
  await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-scene-id", ambush);
  await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
  await scenes.getByTestId("ui-window-close").click();
  await shellWindow(dm, "dice.log").getByTestId("ui-window-minimise").click();
  await expect.poll(() => tokenNode(dm, wolf)).not.toBeNull();
  const opacity = async (id: string) => (await tokenNode(dm, id))?.opacity ?? null;

  // Select Mira, Goblin, Wolf (hidden).
  const m = (await tokenNode(dm, mira))!;
  await dm.mouse.click(m.x, m.y);
  await shiftClick(dm, goblin);
  await shiftClick(dm, wolf);

  // Goblin is visible: Hide covers all three.
  await rightClick(dm, goblin);
  await expect(dm.getByTestId("map-token-menu-count")).toHaveText("+2 selected");
  const hide = dm.getByTestId("map-token-menu-hide");
  await expect(hide).toHaveText(/Hide 3 tokens/);
  await hide.click();
  for (const id of [mira, goblin, wolf]) await expect.poll(() => opacity(id)).toBeLessThan(1);
  // Now hidden: Reveal covers all three (Wolf was hidden to start with).
  await rightClick(dm, goblin);
  await expect(hide).toHaveText(/Reveal 3 tokens/);
  await hide.click();
  for (const id of [mira, goblin, wolf]) await expect.poll(() => opacity(id)).toBe(1);

  // Add to encounter ▸ New encounter: Mira (a character) is skipped.
  await rightClick(dm, goblin);
  const add = dm.getByTestId("cbt-token-menu-add-encounter");
  await expect(add).toHaveText(/Add 2 to encounter/);
  await add.click();
  await dm.getByTestId("cbt-token-menu-add-encounter-new").press("Enter");
  const enc = shellWindow(dm, "cbt.encounters");
  await expect(enc.getByTestId("cbt-enc-editor")).toBeVisible();
  await expect(qty(enc, goblinDef)).toHaveAttribute("data-value", "1");
  await expect(qty(enc, wolfDef)).toHaveAttribute("data-value", "1");
  await expect(enc.getByTestId("cbt-enc-entry")).toHaveCount(2);
  const encId = (await enc.getByTestId("cbt-enc-editor").getAttribute("data-record-id")) as string;

  // FR-CBT-01: a pause after the space (the save lands) keeps it.
  const name = enc.getByTestId("cbt-enc-name");
  await name.fill("");
  await name.pressSequentially("Goblin ");
  await dm.waitForTimeout(900);
  await name.pressSequentially("Ambush");
  await dm.waitForTimeout(900);
  await expect(name).toHaveValue("Goblin Ambush");

  // Add ▸ the planned encounter (open in the editor, listed first): Goblin 2, Wolf 2.
  await rightClick(dm, goblin);
  await add.click();
  const target = dm.locator(
    `[data-testid="cbt-token-menu-add-encounter-to"][data-record-id="${encId}"]`,
  );
  await expect(target).toContainText("Goblin Ambush");
  await expect(target).toContainText("Open");
  await target.press("Enter");
  await expect(qty(enc, goblinDef)).toHaveAttribute("data-value", "2");
  await expect(qty(enc, wolfDef)).toHaveAttribute("data-value", "2");
  await expect(name).toHaveValue("Goblin Ambush");

  // Delete on two tokens asks first.
  await dm.keyboard.press("Escape");
  const g = (await tokenNode(dm, goblin))!;
  await dm.mouse.click(g.x, g.y);
  await shiftClick(dm, wolf);
  await rightClick(dm, goblin);
  await expect(dm.getByTestId("map-token-menu-delete")).toHaveText(/Delete 2 tokens…/);
  await dm.getByTestId("map-token-menu-delete").click();
  const dialog = dm.getByTestId("map-token-delete-dialog");
  await expect(dialog).toContainText("Delete 2 tokens?");
  await dialog.getByTestId("map-token-delete-cancel").click();
  await expect(dialog).toBeHidden();
  expect(await tokenNode(dm, goblin)).not.toBeNull();
  await rightClick(dm, goblin);
  await dm.getByTestId("map-token-menu-delete").click();
  await dialog.getByTestId("map-token-delete-confirm").click();
  await expect.poll(() => tokenNode(dm, goblin)).toBeNull();
  await expect.poll(() => tokenNode(dm, wolf)).toBeNull();
  expect(await tokenNode(dm, mira)).not.toBeNull();
});
