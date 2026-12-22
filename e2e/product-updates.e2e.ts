// e2e-bundle: product-updates-e2e
// Product updates (UPD §13): the DM's What's new tab lists the three since the last session, copies
// and shows the ticked ones; the player's window opens with them, a reload closes it, and a player
// who joins later opens it from the notifications. The 30-day range isn't here: e2e loads at a
// fixed date. The DM-only update's name is on no player's page and in no built client file.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { UPD } from "@fixtures/units/product-updates/upd";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow, shellWindow } from "./support/shell";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function playerPage(browser: Browser, name: string) {
  const page = await rolePage(browser);
  await page.goto(e2eEnv().link(name));
  await live(page);
  return page;
}

test("FR-UPD-11 FR-UPD-13 FR-UPD-14 FR-UPD-15 FR-UPD-17 FR-UPD-18 the DM's tab shows three, unticks one and shows the rest; the player's window opens with it; a player who joins later opens it from the notifications", async ({
  browser,
}) => {
  const p1 = await playerPage(browser, "Player 1");
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const dm = await ctx.newPage();
  await dm.setViewportSize({ width: 1600, height: 900 });
  await loginDm(dm, e2eEnv().secret);
  await live(dm);

  await dm.getByTestId("ui-prefs-open").click();
  const settings = shellWindow(dm, "shell.prefs");
  await settings.locator('[data-testid="set-tab"][data-value="upd.news"]').click();
  const tab = settings.getByTestId("upd-tab");
  await expect(tab.getByTestId("upd-range")).toContainText("Since last session (");
  const row = (id: string) => tab.locator(`[data-testid="upd-row"][data-record-id="${id}"]`);
  await expect(tab.getByTestId("upd-row")).toHaveCount(3);
  await expect(row(UPD.dmOnly)).toContainText(UPD.secret);
  await expect(row(UPD.dmOnly)).toContainText("DM only");
  await expect(row(UPD.dmOnly).getByTestId("upd-tick")).toHaveCount(0);
  await expect(row(UPD.seals).getByTestId("upd-tick")).toBeChecked();
  await expect(row(UPD.doors).getByTestId("upd-tick")).toBeChecked();

  // UPD §9: another tab and back reads the list again; the ticks stay.
  await row(UPD.seals).getByTestId("upd-tick").click();
  await settings.locator('[data-testid="set-tab"][data-value="set.you"]').click();
  const again = dm.waitForResponse((r) => new URL(r.url()).pathname === "/api/updates");
  await settings.locator('[data-testid="set-tab"][data-value="upd.news"]').click();
  expect((await again).status()).toBe(200);
  await expect(row(UPD.seals).getByTestId("upd-tick")).not.toBeChecked();
  await row(UPD.seals).getByTestId("upd-tick").click();

  await tab.getByTestId("upd-copy").click();
  await expect(dm.getByText("Copied", { exact: true })).toBeVisible();
  const copied = await dm.evaluate(() => navigator.clipboard.readText());
  expect(copied.split("\n")).toHaveLength(3);
  expect(copied).toContain("• Quieter doors: Opening a door");
  expect(copied).not.toContain(UPD.secret);

  await row(UPD.seals).getByTestId("upd-tick").click();
  await tab.getByTestId("upd-show").click();
  await expect(dm.getByText("Shown to players", { exact: true })).toBeVisible();
  const shown = shellWindow(p1, "upd.shown");
  await expect(shown.getByTestId("upd-shown-row")).toHaveCount(1);
  await expect(shown.getByTestId("upd-shown-row")).toContainText("Quieter doors");
  await expect(shown.getByTestId("upd-shown-row")).toContainText("Changed");
  await expect(shellWindow(dm, "upd.shown")).toHaveCount(0);

  await p1.reload();
  await live(p1);
  await expect(shown).toHaveCount(0);

  const p2 = await playerPage(browser, "Player 2");
  await expect(shellWindow(p2, "upd.shown")).toHaveCount(0);
  const history = await openWindow(p2, "note.history");
  await expect(history).toContainText("What's new: Quieter doors");
  await history.getByTestId("note-product-updates-open").click();
  await expect(shellWindow(p2, "upd.shown").getByTestId("upd-shown-row")).toContainText(
    "Quieter doors",
  );
  for (const p of [p1, p2]) expect(await p.content()).not.toContain(UPD.secret);
});

test("FR-UPD-17 a Show never interrupts a player who is typing a note at 1280 × 720: the whole sentence is in the note, no shortcut fires; the Toast's Open shows it", async ({
  browser,
}) => {
  const p1 = await playerPage(browser, "Player 1");
  await p1.setViewportSize({ width: 1280, height: 720 });
  const notes = await openWindow(p1, "notes.main");
  await notes.getByTestId("notes-new").click();
  const dialog = p1.getByTestId("notes-new-dialog");
  await dialog.getByTestId("notes-new-title").fill("The duke");
  await dialog.locator('[data-testid="notes-category-pick"][data-category="other"]').click();
  await dialog.getByTestId("notes-title-save").click();
  await expect(notes.getByTestId("notes-title")).toHaveText("The duke");
  await notes.locator(".cm-content").click();
  await p1.keyboard.type("The duke said ", { delay: 15 });
  const windows = () =>
    p1
      .locator('[data-testid="ui-window"]:visible')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-record-id")).sort());
  const before = await windows();

  const dm = await rolePage(browser);
  await loginDm(dm, e2eEnv().secret);
  await live(dm);
  await dm.getByTestId("ui-prefs-open").click();
  const settings = shellWindow(dm, "shell.prefs");
  await settings.locator('[data-testid="set-tab"][data-value="upd.news"]').click();
  await settings.getByTestId("upd-show").click();
  await expect(dm.getByText("Shown to players", { exact: true })).toBeVisible();
  await expect(dm.getByTestId("note-toast")).toHaveCount(0); // one Toast per Show
  const open = p1.getByTestId("note-toast").getByTestId("note-product-updates-open");
  await expect(open).toBeVisible();
  // Letters that are shortcuts outside a text field.
  await p1.keyboard.type("he would pay, Lord Nib can check", { delay: 15 });
  await expect(notes.locator(".cm-content")).toHaveText(
    "The duke said he would pay, Lord Nib can check",
  );
  expect(await windows()).toEqual(before);

  await open.click();
  const shown = shellWindow(p1, "upd.shown");
  await expect(shown.getByTestId("upd-shown-row")).toHaveCount(2);
});

test("UPD §13 leak: no built client file holds an update's name, the DM-only one or a real one", () => {
  const dist = path.join(process.cwd(), "dist/client");
  const files = (readdirSync(dist, { recursive: true }) as string[]).filter(
    (f) => /\.(js|html|css|json)$/.test(f) && statSync(path.join(dist, f)).isFile(),
  );
  expect(files.length).toBeGreaterThan(10);
  const names = [UPD.secret, "Wax seals on handouts", "Griffon's Saddlebag items stand apart"];
  for (const f of files) {
    const text = readFileSync(path.join(dist, f), "utf8");
    for (const name of names)
      expect(`${f} ${name}: ${text.includes(name)}`).toBe(`${f} ${name}: false`);
  }
});
