// e2e-bundle: sessions-loot-e2e
// Loot by session (session-timeline §13; FR-TLINE-04, -19 – -22): Loot's headings and Inventory's
// labels name the session, new loot reads "Since last session" until someone rolls, then today, for
// everyone. An item out of a DM-only Stores reads the day players got it. Rules and leaks: bun test.
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow, shellWindow } from "./support/shell";

const LEDGER = /^The burnt ledger · \d+ [A-Z][a-z]{2}( \d{4})?$/;
const SINCE = "Since last session";

async function join(browser: Browser, who: "dm" | "Player 1"): Promise<Page> {
  const { secret, link } = e2eEnv();
  const page = await rolePage(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  if (who === "dm") await loginDm(page, secret);
  else await page.goto(link(who));
  await expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  return page;
}
const partyTab = (board: Locator, id: string) =>
  board.locator(`[data-testid="party-tab"][data-value="${id}"]`);
async function boardOn(page: Page, tab: string): Promise<Locator> {
  const board = await openWindow(page, "party.board");
  await partyTab(board, tab).click();
  await expect(partyTab(board, tab)).toHaveAttribute("aria-selected", "true");
  return board;
}
const headings = (board: Locator) => board.getByTestId("loot-session");
const itemRow = (board: Locator, name: string) =>
  board.getByTestId("party-item-row").filter({ hasText: name });
const itemSession = (board: Locator, name: string) =>
  itemRow(board, name).getByTestId("party-item-session");

async function addItem(board: Locator, name: string) {
  await board.getByTestId("party-item-add-name").fill(name);
  await board.getByTestId("party-item-add-submit").click();
  await expect(itemRow(board, name)).toBeVisible();
}
/** A DM's page with only the Stronghold window open; `asked()` = its requests for the sessions. */
async function strongholdOnly(browser: Browser) {
  const { secret } = e2eEnv();
  const page = await rolePage(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  let asked = 0;
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) => {
      if (String(f.payload).includes('"scope":"sessions"')) asked++;
    }),
  );
  await loginDm(page, secret);
  const board = await boardOn(page, "strongholds");
  await board.getByTestId("hold-row-open").first().click();
  const hold = shellWindow(page, "hold.stronghold");
  await expect(hold.getByTestId("hold-name")).toBeVisible();
  await board.getByTestId("ui-window-close").click();
  const tab = (id: string) => hold.locator(`[data-testid="hold-tab"][data-value="${id}"]`).click();
  return { hold, tab, asked: () => asked };
}
async function publicRoll(page: Page) {
  const log = await openWindow(page, "dice.log");
  await log.getByTestId("dice-roll-expression").fill("1d20");
  await log.getByTestId("dice-roll-expression").press("Enter");
}

test("FR-TLINE-20 FR-TLINE-21 FR-TLINE-19 FR-TLINE-04 Loot and Inventory name the sessions; new loot reads Since last session, then today once someone rolls; a hidden Stores tab stays quiet", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const dm = await join(browser, "dm");
  const p1 = await join(browser, "Player 1");

  // The log under its two sessions, no clock time; a row's tooltip has the full date and time.
  const p1Board = await boardOn(p1, "loot");
  await expect(headings(p1Board)).toHaveCount(2);
  await expect(headings(p1Board).first()).toHaveText(LEDGER);
  const [ledgerDay, firstDay] = await headings(p1Board).evaluateAll((els) =>
    els.map((e) => e.getAttribute("data-day")),
  );
  const strongbox = p1Board.getByTestId("loot-entry").filter({ hasText: "Duke's strongbox" });
  await expect(strongbox).not.toContainText(/\d:\d\d/);
  await strongbox.getByTestId("loot-entry-text").hover();
  await expect(p1.getByTestId("ui-tooltip").first()).toContainText(/\d:\d\d/);

  // The potions' latest session on the row, both in its tooltip.
  await boardOn(p1, "inventory");
  const potion = itemSession(p1Board, "Potion of healing");
  await expect(potion).toHaveText(LEDGER);
  await expect(potion).toHaveAttribute("data-day", ledgerDay as string);
  await potion.getByTestId("tline-label").hover();
  const tip = p1.getByTestId("ui-tooltip").first();
  await expect(tip).toContainText("The burnt ledger");
  const lines = tip.locator("span > span");
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(1)).toContainText(String(Number(firstDay?.slice(8))));

  // A Stronghold window whose Stores tab was looked at once, then hidden (FR-TLINE-04).
  const quiet = await strongholdOnly(browser);
  expect(quiet.asked()).toBe(0);
  await quiet.tab("stores");
  await expect.poll(quiet.asked).toBe(1);
  await quiet.tab("facilities");

  // The DM hands out loot before anyone rolled, and is correcting an entry meanwhile.
  const dmBoard = await boardOn(dm, "inventory");
  await addItem(dmBoard, "Moonblade");
  await expect(itemSession(dmBoard, "Moonblade")).toHaveText(SINCE);
  await expect(itemSession(p1Board, "Moonblade")).toHaveText(SINCE);
  await expect(itemSession(p1Board, "Moonblade").getByTestId("tline-label")).toHaveCount(0);
  await boardOn(dm, "loot");
  await dmBoard.getByTestId("loot-add-text").fill("Pouch");
  await dmBoard.getByTestId("loot-add-coin").first().fill("3");
  await dmBoard.getByTestId("loot-add-submit").click();
  await expect(headings(dmBoard).first()).toHaveText(SINCE);
  const pouch = dmBoard.getByTestId("loot-entry").filter({ hasText: "Pouch" });
  await pouch.getByTestId("loot-entry-edit").click();
  const editing = dmBoard.locator('[data-testid="loot-entry"][data-editing="true"]');
  await editing.getByTestId("loot-add-text").fill("Pouch of the Duke");

  // A public roll: today for everyone; the half-typed edit stays.
  await publicRoll(p1);
  await expect(headings(dmBoard).first()).toHaveAttribute("data-day", /^\d{4}-\d\d-\d\d$/, {
    timeout: 5_000,
  });
  await expect(headings(dmBoard)).toHaveCount(3);
  await expect(editing.getByTestId("loot-add-text")).toHaveValue("Pouch of the Duke");
  const today = (await headings(dmBoard).first().getAttribute("data-day")) as string;
  expect([ledgerDay, firstDay]).not.toContain(today);
  await expect(itemSession(p1Board, "Moonblade")).toHaveAttribute("data-day", today);

  // The loot and the roll made every list in view ask again (above); the hidden tab waits for a look.
  expect(quiet.asked()).toBe(1);
  await quiet.tab("stores");
  await expect.poll(quiet.asked).toBe(2);

  // The Crown out of the DM's hidden Stores: not awarded there, so no label; then today for both.
  await boardOn(dm, "strongholds");
  await dmBoard.getByTestId("hold-row-open").first().click();
  const hold = shellWindow(dm, "hold.stronghold");
  await hold.locator('[data-testid="hold-tab"][data-value="stores"]').click();
  await expect(itemRow(hold, "Crown")).toBeVisible();
  await expect(itemSession(hold, "Crown")).toHaveCount(0);
  await itemRow(hold, "Crown").getByTestId("party-item-take").click();
  await hold.getByTestId("party-item-submit").click();
  await expect(itemSession(p1Board, "Crown")).toHaveAttribute("data-day", today);

  // The DM stocks the hideout, then shows it: players find the Idol today, and their log has no
  // line about when it was put there.
  await addItem(hold, "Idol");
  await expect(itemSession(hold, "Idol")).toHaveCount(0);
  await hold.getByTestId("hold-show").click();
  await expect(itemSession(hold, "Idol")).toHaveAttribute("data-day", today);
  await boardOn(p1, "loot");
  await expect(p1Board.getByTestId("loot-entry").filter({ hasText: "Crown" })).toContainText(
    "Stores",
  );
  await expect(p1Board.getByTestId("loot-entry").filter({ hasText: "Idol" })).toHaveCount(0);
  await boardOn(p1, "inventory");

  // A click on a label opens that day in Sessions.
  await itemSession(p1Board, "Potion of healing").getByTestId("tline-label").click();
  await expect(partyTab(p1Board, "sessions")).toHaveAttribute("aria-selected", "true");
  const opened = p1Board.locator('[data-testid="tline-row"][data-state="open"]');
  await expect(opened).toHaveCount(1);
  await expect(opened).toHaveAttribute("data-day", ledgerDay as string);
});
