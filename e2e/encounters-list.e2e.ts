// e2e-bundle: encounter-list
// The Encounters window's list (CBT FR-CBT-183–190): folders, drag to arrange, Show ended,
// search over creatures, Duplicate, This scene and the editor's Scene link; folder names never
// reach a player. Tests run in file order on one bundle: each starts from the one before.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { sceneRow } from "./support/scenes";
import { openWindow, shellWindow } from "./support/shell";

const names = (win: Locator) =>
  win.getByTestId("cbt-enc-tree").locator('[data-testid$="-row-name"]').allTextContents();

const encRow = (win: Locator, name: string) =>
  win.getByTestId("cbt-enc-item").filter({
    has: win.page().getByTestId("cbt-enc-row-name").getByText(name, { exact: true }),
  });

const folderRow = (win: Locator, name: string) =>
  win
    .locator("[data-list-row]")
    .filter({
      has: win.page().getByTestId("cbt-enc-folder-row-name").getByText(name, { exact: true }),
    })
    .locator("xpath=ancestor::li[1]");

const head = (row: Locator) => row.locator("[data-list-row]").first();

async function dragTo(page: Page, from: Locator, to: Locator, where: "before" | "into") {
  const a = await head(from).boundingBox();
  const b = await head(to).boundingBox();
  if (!a || !b) throw new Error("No row");
  await page.mouse.move(a.x + 40, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 6, { steps: 3 });
  await page.mouse.move(b.x + 40, b.y + (where === "into" ? b.height / 2 : 2), { steps: 6 });
  await page.mouse.up();
}

async function dmEncounters(browser: Parameters<typeof rolePage>[0]) {
  const { secret } = e2eEnv();
  const dm = await rolePage(browser);
  await loginDm(dm, secret);
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  return { dm, enc: await openWindow(dm, "cbt.encounters") };
}

test("FR-CBT-183 FR-CBT-185 FR-CBT-190 folders, rows and Show ended; folder names never reach a player", async ({
  browser,
}) => {
  const { link } = e2eEnv();
  const player = await rolePage(browser);
  const frames: string[] = [];
  player.on("websocket", (ws) => {
    ws.on("framereceived", (f) => frames.push(String(f.payload)));
  });
  await player.goto(link("Player 1"));
  await expect(player.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

  const { dm, enc } = await dmEncounters(browser);
  await expect
    .poll(() => names(enc))
    .toEqual(["Act 1", "Phandalin", "Redbrand Hideout", "Cragmaw Cave", "Act 2", "Road Ambush"]);
  // FR-CBT-190: difficulty, creatures, scene.
  const redbrand = encRow(enc, "Redbrand Hideout");
  await expect(redbrand.getByTestId("cbt-enc-row-count")).toHaveText("3 creatures");
  await expect(redbrand.getByTestId("cbt-enc-row-scene")).toHaveText("Goblin Ambush");
  await expect(redbrand.getByTestId("cbt-enc-row-rating")).not.toBeEmpty();

  // FR-CBT-185: the ended one is hidden and counted; the switch shows it and is remembered.
  await expect(enc.getByTestId("cbt-enc-hidden-ended")).toHaveAttribute("data-count", "1");
  await expect(encRow(enc, "Old Skirmish")).toHaveCount(0);
  await enc.getByTestId("cbt-enc-show-ended").click();
  await expect(encRow(enc, "Old Skirmish").getByTestId("cbt-enc-row-status")).toHaveText("Ended");
  await dm.reload();
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  const enc2 = shellWindow(dm, "cbt.encounters");
  await expect(encRow(enc2, "Old Skirmish")).toBeVisible();
  await enc2.getByTestId("cbt-enc-show-ended").click();
  await expect(encRow(enc2, "Old Skirmish")).toHaveCount(0);

  // FR-CBT-183: a new folder, by the button; DM only.
  await enc2.getByTestId("cbt-enc-folder-new").click();
  await dm.getByTestId("cbt-enc-folder-form-name").fill("Spoiler Lair");
  await dm.getByTestId("cbt-enc-folder-form-submit").click();
  await expect(folderRow(enc2, "Spoiler Lair")).toBeVisible();
  // Collapse a folder: its contents leave the screen.
  await head(folderRow(enc2, "Act 1")).getByTestId("cbt-enc-folder-toggle").click();
  await expect(encRow(enc2, "Cragmaw Cave")).toHaveCount(0);
  await head(folderRow(enc2, "Act 1")).getByTestId("cbt-enc-folder-toggle").click();
  await expect(encRow(enc2, "Cragmaw Cave")).toBeVisible();

  const raw = frames.join("\n");
  for (const s of ["Spoiler Lair", "Phandalin", "Act 1", "encounter-folder", "Redbrand Hideout"]) {
    expect({ s, leaked: raw.includes(s) }).toEqual({ s, leaked: false });
  }
  await player.context().close();
  await dm.context().close();
});

test("FR-CBT-184 drag into a folder and above it; the order survives a reload", async ({
  browser,
}) => {
  const { dm, enc } = await dmEncounters(browser);
  await dragTo(dm, encRow(enc, "Road Ambush"), folderRow(enc, "Act 2"), "into");
  await expect(folderRow(enc, "Act 2").getByText("Road Ambush", { exact: true })).toBeVisible();
  await dragTo(dm, encRow(enc, "Cragmaw Cave"), folderRow(enc, "Act 1"), "before");
  await expect
    .poll(() => names(enc))
    .toEqual([
      "Cragmaw Cave",
      "Act 1",
      "Phandalin",
      "Redbrand Hideout",
      "Act 2",
      "Road Ambush",
      "Spoiler Lair",
    ]);
  await dm.reload();
  const after = shellWindow(dm, "cbt.encounters");
  await expect.poll(() => names(after)).toContain("Cragmaw Cave");
  expect((await names(after))[0]).toBe("Cragmaw Cave");
  await dm.context().close();
});

test("FR-CBT-189 FR-CBT-186 search finds creatures; Duplicate from the right-click menu", async ({
  browser,
}) => {
  const { dm, enc } = await dmEncounters(browser);
  await enc.getByTestId("cbt-enc-search").fill("wolf");
  const results = enc.getByTestId("cbt-enc-search-results");
  await expect(results.getByTestId("cbt-enc-row-name")).toHaveText(["Cragmaw Cave"]);
  await enc.getByTestId("cbt-enc-search").fill("hideout");
  await expect(results.getByTestId("cbt-enc-row-path")).toHaveText("Act 1 › Phandalin");
  await enc.getByTestId("cbt-enc-search-clear").click();
  await expect(enc.getByTestId("cbt-enc-tree")).toBeVisible();

  await head(encRow(enc, "Redbrand Hideout")).click({ button: "right" });
  await dm.getByTestId("cbt-enc-row-menu-duplicate").click();
  const copy = encRow(enc, "Redbrand Hideout (copy)");
  await expect(copy).toBeVisible();
  await expect(copy.getByTestId("cbt-enc-row-count")).toHaveText("3 creatures");
  await expect(
    folderRow(enc, "Phandalin").getByText("Redbrand Hideout (copy)", { exact: true }),
  ).toBeVisible();
  await dm.context().close();
});

test("FR-CBT-187 FR-CBT-188 the editor's Scene link and the This scene switch", async ({
  browser,
}) => {
  const { dm, enc } = await dmEncounters(browser);
  // Link Cragmaw Cave to Town in its editor.
  await encRow(enc, "Cragmaw Cave").getByTestId("cbt-enc-row").click();
  await enc.getByTestId("cbt-enc-scene").click();
  await dm.getByTestId("cbt-enc-scene-option").getByText("Town", { exact: true }).click();
  await expect(enc.getByTestId("cbt-enc-scene")).toHaveText(/Town/);
  await enc.getByTestId("cbt-enc-editor-back").click();
  await expect(encRow(enc, "Cragmaw Cave").getByTestId("cbt-enc-row-scene")).toHaveText("Town");

  // View Goblin Ambush: This scene keeps Redbrand and its copy (newer, so first), in their folders.
  const scenes = await openWindow(dm, "map.scenes");
  await sceneRow(dm, "Goblin Ambush").locator("button").first().click();
  await expect(scenes).toBeVisible();
  await enc.getByTestId("cbt-enc-this-scene").click();
  await expect
    .poll(() => names(enc))
    .toEqual(["Act 1", "Phandalin", "Redbrand Hideout (copy)", "Redbrand Hideout"]);
  // New encounter while filtered: linked to the viewed scene.
  await enc.getByTestId("cbt-enc-new").click();
  await expect(enc.getByTestId("cbt-enc-scene")).toHaveText(/Goblin Ambush/);
  await enc.getByTestId("cbt-enc-editor-back").click();
  await expect(encRow(enc, "New encounter")).toBeVisible();
  await enc.getByTestId("cbt-enc-this-scene").click();
  await expect(encRow(enc, "Road Ambush")).toBeVisible();

  // Deleting a folder keeps its encounters (they move up a level).
  await head(folderRow(enc, "Act 2")).click({ button: "right" });
  await dm.getByTestId("cbt-enc-folder-menu-delete").click();
  await expect(folderRow(enc, "Act 2")).toHaveCount(0);
  await expect(encRow(enc, "Road Ambush")).toBeVisible();
  await dm.context().close();
});
