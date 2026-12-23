// e2e-bundle: sessions-managed
// Sessions the DM manages (sessions §13; FR-SESS-08 – -20): the Sessions tab per viewer, New session
// and Set session reach a player at once, names follow in Loot, Inventory and the Game log, loot and
// days move, merge, delete, the DM note. A player's page never holds the upcoming session or a DM
// note, before or after a reconnect. Rules, midnight, refusals: bun test.
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { docText } from "./support/notes";
import { openWindow } from "./support/shell";

const SECRETS = ["SESS-SECRET", "2099-01-10"];

async function join(browser: Browser, who: "dm" | "Player 1") {
  const { secret, link } = e2eEnv();
  const page = await rolePage(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  const frames: string[] = [];
  page.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  if (who === "dm") await loginDm(page, secret);
  else await page.goto(link(who));
  await live(page);
  return { page, frames };
}
const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function boardOn(page: Page, tab: string): Promise<Locator> {
  const board = await openWindow(page, "party.board");
  const button = board.locator(`[data-testid="party-tab"][data-value="${tab}"]`);
  await button.click();
  await expect(button).toHaveAttribute("aria-selected", "true");
  return board;
}
/** By its header: a recap's text can hold another session's name. */
const rowOf = (board: Locator, name: string) =>
  board.getByTestId("tline-row").filter({
    has: board.page().getByTestId("tline-row-toggle").getByText(name, { exact: true }),
  });
const openRow = (board: Locator) => board.locator('[data-testid="tline-row"][data-state="open"]');
async function open(board: Locator, name: string): Promise<Locator> {
  const row = rowOf(board, name);
  if ((await row.getAttribute("data-state")) !== "open")
    await row.getByTestId("tline-row-toggle").click();
  await expect(row).toHaveAttribute("data-state", "open");
  return row;
}
async function pick(page: Page, name: string) {
  await page.getByTestId("sess-move-dialog").getByText(name, { exact: true }).click();
  await page.getByTestId("sess-move-confirm").click();
  await expect(page.getByTestId("sess-move-dialog")).toHaveCount(0);
}
const headings = (board: Locator) => board.getByTestId("loot-session");
const editor = (at: Locator) => at.locator(".cm-content");

test("FR-SESS-08 FR-SESS-09 FR-SESS-16 FR-SESS-20 the DM sees what is coming, a player never does; a new session and a new name reach both at once", async ({
  browser,
}) => {
  const { page: dm } = await join(browser, "dm");
  const { page: p1, frames } = await join(browser, "Player 1");
  const dmBoard = await boardOn(dm, "sessions");
  const p1Board = await boardOn(p1, "sessions");

  // Upcoming first, for the DM; the player's list starts at the newest played one.
  await expect(dmBoard.getByTestId("tline-row")).toHaveCount(4);
  await expect(dmBoard.getByTestId("tline-row").first()).toContainText("SESS-SECRET-NEXT");
  await expect(p1Board.getByTestId("tline-row")).toHaveCount(3);
  await expect(p1Board.getByTestId("tline-row").first()).toContainText("Session 3");
  await expect(p1Board.locator('[data-testid^="sess-"]')).toHaveCount(0);
  // The newest recap is open, with its text and its numbers.
  await expect(editor(openRow(p1Board))).toContainText("The cellar is ours.");
  await expect(openRow(p1Board).getByTestId("tline-stats")).toContainText("1 fight");

  await dmBoard.getByTestId("sess-new").click();
  const dialog = dm.getByTestId("sess-new-dialog");
  await expect(dialog.getByTestId("sess-name")).toHaveValue("Session 4");
  await expect(dialog.getByTestId("sess-name")).toBeFocused();
  await dialog.getByTestId("sess-save").click();
  await expect(openRow(dmBoard)).toContainText("Session 4");
  await expect(rowOf(p1Board, "Session 4")).toBeVisible();

  // Its date is held now: a second session on it is refused, and nothing closes.
  await dmBoard.getByTestId("sess-new").click();
  await dialog.getByTestId("sess-save").click();
  await expect(dialog.getByTestId("sess-dialog-error")).toContainText("Session 4 is already on");
  await dm.keyboard.press("Escape");

  // Set session: the recap's title, Loot, Inventory and the Game log follow the name.
  const two = await open(dmBoard, "Session 2");
  await two.getByTestId("sess-set").click();
  await dm.getByTestId("sess-set-dialog").getByTestId("sess-name").fill("The cellar");
  await dm.getByTestId("sess-set-dialog").getByTestId("sess-save").click();
  await expect(rowOf(p1Board, "The cellar")).toBeVisible();
  await expect(editor(openRow(p1Board))).toContainText("The cellar is ours.");
  const log = await openWindow(p1, "dice.log");
  await expect(log.getByTestId("sess-log-divider").last()).toHaveText(/^The cellar · \d+ [A-Z]/);
  await boardOn(p1, "loot");
  await expect(headings(p1Board).first()).toHaveText("The cellar");
  await boardOn(p1, "inventory");
  const potion = p1Board.getByTestId("party-item-session");
  await expect(potion).toHaveText("The cellar");
  // Its name leads to its row.
  await potion.getByTestId("tline-label").click();
  await expect(openRow(p1Board)).toContainText("The cellar");

  // FR-SESS-08: nothing of it on the player's wire, before or after a reconnect.
  await p1.context().setOffline(true);
  await expect(p1.getByTestId("sync-connection-status")).not.toHaveAttribute("data-state", "live", {
    timeout: 15_000,
  });
  await p1.context().setOffline(false);
  await live(p1);
  await expect(p1Board.getByTestId("tline-row")).toHaveCount(4);
  expect(frames.length).toBeGreaterThan(5);
  for (const secret of SECRETS) {
    expect(frames.filter((f) => f.includes(secret))).toEqual([]);
    expect(await p1.content()).not.toContain(secret);
  }
});

test("FR-SESS-18 the DM note saves itself, survives a reload and warns when another page changed it", async ({
  browser,
}) => {
  const { page: dm } = await join(browser, "dm");
  const { page: other } = await join(browser, "dm");
  const board = await boardOn(dm, "sessions");
  const note = (await open(board, "Session 1")).getByTestId("sess-dm-note");
  await note.getByTestId("sess-dm-note-text").fill("The smuggler knows the Duke.");
  await expect(note.getByTestId("sess-dm-note-status")).toHaveText("Saved");
  const theirs = (await open(await boardOn(other, "sessions"), "Session 1")).getByTestId(
    "sess-dm-note",
  );
  await expect(theirs.getByTestId("sess-dm-note-text")).toHaveValue("The smuggler knows the Duke.");

  // Both type on the same version: the second save is refused, its text stays.
  await dm.context().setOffline(true);
  await note.getByTestId("sess-dm-note-text").fill("Typed away from the table.");
  await expect(note.getByTestId("sess-dm-note-status")).toHaveText("Offline", { timeout: 15_000 });
  await theirs.getByTestId("sess-dm-note-text").fill("The other page's words.");
  await expect(theirs.getByTestId("sess-dm-note-status")).toHaveText("Saved");
  await dm.context().setOffline(false);
  await live(dm);
  await expect(note.getByTestId("sess-dm-note-error")).toContainText("changed somewhere else");
  await expect(note.getByTestId("sess-dm-note-text")).toHaveValue("Typed away from the table.");
  await expect(note.getByTestId("sess-dm-note-copy")).toBeVisible();
  await note.getByTestId("sess-dm-note-reload").click();
  await expect(note.getByTestId("sess-dm-note-text")).toHaveValue("The other page's words.");
});

test("FR-SESS-11 FR-SESS-12 FR-SESS-13 FR-SESS-17 loot and a day move, a recap comes off and back, sessions merge and go", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { page: dm } = await join(browser, "dm");
  const { page: p1 } = await join(browser, "Player 1");
  const p1Board = await boardOn(p1, "loot");
  const dmBoard = await boardOn(dm, "loot");
  await expect(headings(p1Board).first()).toBeVisible();
  const held = (await headings(p1Board).first().innerText()).trim();

  // The strongbox moves to Session 1, for everyone; By date brings it back.
  const strongbox = (b: Locator) =>
    b.getByTestId("loot-entry").filter({ hasText: "Smugglers' strongbox" });
  await strongbox(dmBoard).getByTestId("sess-move-loot").click();
  await pick(dm, "Session 1");
  await expect(headings(p1Board)).toHaveText([held, "Session 1"]);
  await strongbox(dmBoard).getByTestId("sess-move-loot").click();
  await pick(dm, "By date");
  await expect(headings(p1Board)).toHaveText([held]);

  // The fight moves to Session 3, where nothing was rolled, with its numbers; By date undoes it.
  await boardOn(dm, "sessions");
  await boardOn(p1, "sessions");
  const statsOf = async (b: Locator, name: string) =>
    (await open(b, name)).getByTestId("tline-stats");
  await open(p1Board, "Session 3");
  await expect(openRow(p1Board)).toContainText("Nothing was rolled this session");
  await (await statsOf(dmBoard, held)).click();
  await openRow(dmBoard).getByTestId("sess-move-fight").click();
  await expect(dm.getByTestId("sess-move-confirm")).toBeDisabled();
  await pick(dm, "Session 3");
  await expect(openRow(dmBoard).getByTestId("tline-stats")).toContainText("0 fights");
  await expect(openRow(p1Board).getByTestId("tline-stats")).toContainText("1 fight ");
  await openRow(p1Board).getByTestId("tline-stats").click();
  await expect(openRow(p1Board).getByTestId("recap-fight")).toHaveCount(1);
  await expect(p1Board.locator('[data-testid^="sess-"]')).toHaveCount(0);
  await (await statsOf(dmBoard, "Session 3")).click();
  await openRow(dmBoard).getByTestId("sess-move-fight").click();
  await pick(dm, "By date");
  await expect(openRow(p1Board)).toContainText("Nothing was rolled this session");
  await expect(await statsOf(dmBoard, held)).toContainText("1 fight ");

  // The DM's rolls three days ago: in no session, then added to one.
  await boardOn(dm, "sessions");
  await boardOn(p1, "sessions");
  await dmBoard.getByTestId("sess-days-toggle").click();
  const day = dmBoard.getByTestId("sess-day");
  await expect(day).toHaveCount(1);
  await expect(day).toContainText("2 lines, DM only");
  await day.getByTestId("sess-day-add").click();
  await pick(dm, "Session 3");
  await expect(openRow(dmBoard).getByTestId("sess-linked-day")).toHaveCount(1);
  await expect(day).toHaveCount(0);
  await openRow(dmBoard).getByTestId("sess-unlink-day").click();
  await expect(day).toHaveCount(1);

  // Session 1's recap comes off, and back on.
  const one = await open(dmBoard, "Session 1");
  await one.getByTestId("sess-more").click();
  await dm.getByTestId("sess-take-off").click();
  await expect(rowOf(p1Board, "Session 1")).toHaveCount(2);
  await expect(one.first()).toContainText("No recap yet");
  await dmBoard.getByTestId("sess-set-note").click();
  await pick(dm, "Session 1");
  await expect(rowOf(p1Board, "Session 1")).toHaveCount(1);
  await expect(rowOf(p1Board, "Session 1")).not.toContainText("No recap yet");

  // Merged: one row, both recaps in one text.
  await open(dmBoard, "Session 1");
  await openRow(dmBoard).getByTestId("sess-more").click();
  await dm.getByTestId("sess-merge").click();
  const merge = dm.getByTestId("sess-merge-dialog");
  await merge.getByText(held, { exact: true }).click();
  await expect(merge.getByTestId("sess-dialog-says")).toContainText("added under");
  await merge.getByTestId("sess-merge-confirm").click();
  await expect(rowOf(p1Board, "Session 1")).toHaveCount(0);
  await open(p1Board, held);
  await expect(editor(openRow(p1Board))).toContainText("The fight isn't over.");
  const text = await docText(openRow(p1Board));
  expect(text.indexOf("The cellar is ours.")).toBeLessThan(text.indexOf("The fight isn't over."));

  // Deleted: the row goes, its recap (none here) and everything else stays.
  await open(dmBoard, "Session 3");
  await openRow(dmBoard).getByTestId("sess-more").click();
  await dm.getByTestId("sess-delete").click();
  await expect(dm.getByTestId("sess-delete-dialog")).toContainText("Its DM note is deleted.");
  await dm.getByTestId("sess-delete-confirm").click();
  await expect(rowOf(p1Board, "Session 3")).toHaveCount(0);
  await expect(rowOf(p1Board, held)).toHaveCount(1);
});

test("SESS §7 at the useful width a row's buttons sit beside or under its title, never over it, inside the window", async ({
  browser,
}) => {
  const { page: dm } = await join(browser, "dm");
  const board = await boardOn(dm, "sessions");
  const grip = await board.boundingBox();
  if (!grip) throw new Error("no window");
  await dm.mouse.move(grip.x + grip.width - 2, grip.y + grip.height - 2);
  await dm.mouse.down();
  await dm.mouse.move(grip.x + 440, grip.y + grip.height - 2, { steps: 5 });
  await dm.mouse.up();
  await expect.poll(async () => (await board.boundingBox())?.width).toBeLessThan(460);
  const row = openRow(board);
  const more = row.getByTestId("sess-more");
  await expect(more).toBeInViewport({ ratio: 1 });
  const [box, win, title] = await Promise.all([
    more.boundingBox(),
    board.boundingBox(),
    row.getByTestId("tline-row-toggle").boundingBox(),
  ]);
  if (!box || !win || !title) throw new Error("not on the screen");
  expect(box.x + box.width).toBeLessThanOrEqual(win.x + win.width);
  const beside = box.x >= title.x + title.width - 1;
  const under = box.y >= title.y + title.height - 1;
  expect(beside || under).toBe(true);
});
