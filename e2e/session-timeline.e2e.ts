// e2e-bundle: sessions
// Party Manager's Sessions tab, its live editor (session-timeline §13, sessions §6.4; FR-TLINE-05,
// -08 – -10, -23, FR-SESS-15, -17): Write recap makes one note that both clients type in, Stats show
// the session's numbers without the DM's names, Set session moves a note up, typing left offline
// arrives. Managing sessions: sessions.e2e.ts. Rows, texts and visibility: bun test.
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { docText, expandGroups } from "./support/notes";
import { openWindow, shellWindow } from "./support/shell";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function sessions(browser: Browser, who: "dm" | "Player 1" | "Player 2") {
  const { secret, link } = e2eEnv();
  const page = await rolePage(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  if (who === "dm") await loginDm(page, secret);
  else await page.goto(link(who));
  await live(page);
  return { page, tab: await openTab(page) };
}

async function openTab(page: Page): Promise<Locator> {
  const win = await openWindow(page, "party.board");
  await win.locator('[data-testid="party-tab"][data-value="sessions"]').click();
  return win.getByTestId("tline-tab");
}

const row = (tab: Locator, text: string) =>
  tab.getByTestId("tline-row").filter({ hasText: text }).first();
const openRow = (tab: Locator) => tab.locator('[data-testid="tline-row"][data-state="open"]');
/** The sessions' dates on the screen, top to bottom; null = a note without a session. */
const days = (tab: Locator) =>
  tab
    .getByTestId("tline-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-day") ?? null));
const editor = (at: Locator) => at.locator(".cm-content");

test("FR-SESS-15 FR-TLINE-08 FR-TLINE-10 Write recap opens one note both type in; Stats show the day's numbers, never the DM's fight name to a player", async ({
  browser,
}) => {
  const { page: dm, tab: dmTab } = await sessions(browser, "dm");
  const { page: p1, tab: p1Tab } = await sessions(browser, "Player 1");

  // The newest recap is open; the sessions without one read so; no row for the prep night.
  for (const tab of [dmTab, p1Tab]) {
    await expect(openRow(tab)).toContainText("The burnt ledger");
    await expect(editor(openRow(tab))).toContainText("We broke into the Duke's office");
    await expect(tab.getByTestId("tline-row")).toHaveCount(4);
    await expect(row(tab, "Session 3")).toContainText("No recap yet");
  }
  // Only the DM gives an old note its session.
  await expect(row(dmTab, "The first job").getByTestId("sess-set-note")).toBeVisible();
  await expect(p1Tab.locator('[data-testid^="sess-"]')).toHaveCount(0);
  const [newest, ledgerDay, oldest] = (await days(p1Tab)) as string[];
  await expect(p1Tab.getByTestId("tline-write")).toHaveAttribute("data-day", newest as string);

  // Stats: the ledger's session, per viewer; the closed line has the numbers already.
  await expect(openRow(p1Tab).getByTestId("tline-stats")).toContainText(
    "1 fight · 1 down · +420 gp",
  );
  await openRow(p1Tab).getByTestId("tline-stats").click();
  await expect(openRow(p1Tab).getByTestId("recap-fight")).toHaveCount(1);
  await expect(openRow(p1Tab)).not.toContainText("TLINE-SECRET");
  await openRow(dmTab).getByTestId("tline-stats").click();
  await expect(openRow(dmTab).getByTestId("recap-fight")).toContainText("TLINE-SECRET-CELLAR");

  // The DM presses Write recap: the cursor is in the text. Player 1 opens the same session's row.
  // (Both pressing at once is a command test: the button moves on as soon as the note arrives.)
  await dmTab.getByTestId("tline-write").click();
  await expect(editor(openRow(dmTab))).toBeFocused();
  const theirs = p1Tab.locator(`[data-testid="tline-row"][data-day="${newest}"][data-note-id]`);
  await theirs.getByTestId("tline-row-toggle").click();
  for (const tab of [dmTab, p1Tab]) {
    await expect(openRow(tab)).toHaveAttribute("data-day", newest as string);
    await expect(openRow(tab).getByTestId("notes-here")).toHaveCount(2);
    await expect(tab.getByTestId("tline-row")).toHaveCount(4);
    // The button moved to the next session without a recap.
    await expect(tab.getByTestId("tline-write")).toHaveAttribute("data-day", oldest as string);
  }
  await dm.keyboard.type("We rode at dawn. ", { delay: 10 });
  await expect(editor(openRow(p1Tab))).toContainText("We rode at dawn.");
  await editor(openRow(p1Tab)).click();
  await p1.keyboard.type("It rained. ", { delay: 10 });
  for (const tab of [dmTab, p1Tab]) {
    await expect(editor(openRow(tab))).toContainText("We rode at dawn.");
    await expect(editor(openRow(tab))).toContainText("It rained.");
  }
  // FR-TLINE-23: the same note in Notes too: listed once, and closing Notes keeps the tab's editor.
  await openRow(p1Tab).getByTestId("tline-open-notes").click();
  const notes = shellWindow(p1, "notes.main");
  await expect(editor(notes)).toContainText("It rained.");
  await expect(notes.getByTestId("notes-here")).toHaveCount(2);
  // Typing crosses between the two editors on this page, and to the DM, in both directions.
  await editor(notes).click();
  await p1.keyboard.type("From Notes. ", { delay: 10 });
  for (const at of [openRow(p1Tab), openRow(dmTab)])
    await expect(editor(at)).toContainText("From Notes.");
  await editor(openRow(p1Tab)).click();
  await p1.keyboard.type("From the tab. ", { delay: 10 });
  for (const at of [notes, openRow(dmTab)]) await expect(editor(at)).toContainText("From the tab.");
  await expect
    .poll(async () => {
      const all = [notes, openRow(p1Tab), openRow(dmTab)].map(docText);
      return new Set(await Promise.all(all)).size;
    })
    .toBe(1);
  await notes.getByTestId("ui-window-close").click();
  await expect(notes).toHaveCount(0);
  await editor(openRow(p1Tab)).click();
  await p1.keyboard.type("Still here. ", { delay: 10 });
  await expect(editor(openRow(dmTab))).toContainText("Still here.");
  expect(ledgerDay).not.toBe(newest);
});

test("FR-SESS-17 FR-TLINE-08 Set session makes an old note a session's recap for everyone, its editor open all along; Take off session brings it back", async ({
  browser,
}) => {
  const { page: dm, tab: dmTab } = await sessions(browser, "dm");
  const { page: p1, tab: p1Tab } = await sessions(browser, "Player 1");
  const oldest = (await days(dmTab)).filter((d) => d !== null).at(-1) as string;
  await row(p1Tab, "The first job").getByTestId("tline-row-toggle").click();
  await expect(editor(openRow(p1Tab))).toBeVisible();
  // The same element on the way up: marked now, still marked there.
  await editor(openRow(p1Tab)).evaluate((el) => el.setAttribute("data-e2e-mark", "same"));

  await row(dmTab, "The first job").getByTestId("sess-set-note").click();
  const dialog = dm.getByTestId("sess-move-dialog");
  // Only sessions without a recap are offered.
  await expect(dialog.getByText("The burnt ledger", { exact: true })).toHaveCount(0);
  await dialog.getByText("Session 1", { exact: true }).click();
  await dialog.getByTestId("sess-move-confirm").click();
  await expect(openRow(p1Tab)).toHaveAttribute("data-day", oldest);
  await expect(openRow(p1Tab).getByTestId("tline-row-toggle")).toContainText("Session 1");
  await expect(editor(openRow(p1Tab))).toHaveAttribute("data-e2e-mark", "same");
  // Its old title heads the text.
  await expect.poll(() => docText(openRow(p1Tab))).toMatch(/^## The first job/);

  const linked = dmTab.locator(`[data-testid="tline-row"][data-day="${oldest}"]`);
  await linked.getByTestId("tline-row-toggle").click();
  await linked.getByTestId("sess-more").click();
  await dm.getByTestId("sess-take-off").click();
  await expect(linked).toContainText("No recap yet");
  await expect(openRow(p1Tab)).not.toHaveAttribute("data-day", /./);
  // Without a session it is a note like any other: a player names it.
  await openRow(p1Tab).getByTestId("tline-rename").click();
  await p1.getByTestId("notes-title-input").fill("The first job");
  await p1.getByTestId("notes-title-save").click();
  await expect(row(dmTab, "The first job")).toBeVisible();
});

test("FR-TLINE-09 typing offline, then closing Party Manager: it reaches the others after the reconnect", async ({
  browser,
}) => {
  const { tab: dmTab } = await sessions(browser, "dm");
  const { page: p1, tab: p1Tab } = await sessions(browser, "Player 1");
  for (const tab of [dmTab, p1Tab]) {
    if ((await openRow(tab).count()) === 0 || !(await openRow(tab).innerText()).includes("ledger"))
      await row(tab, "The burnt ledger").getByTestId("tline-row-toggle").click();
    await expect(openRow(tab)).toContainText("The burnt ledger");
    await expect(openRow(tab).getByTestId("notes-status")).toHaveText("Saved");
  }
  await p1.context().setOffline(true);
  await expect(openRow(p1Tab).getByTestId("notes-status")).toHaveText("Offline", {
    timeout: 15_000,
  });
  await editor(openRow(p1Tab)).click();
  await p1.keyboard.type("LEFT-OFFLINE ", { delay: 10 });
  const win = shellWindow(p1, "party.board");
  await win.getByTestId("ui-window-close").click();
  await expect(win).toHaveCount(0);
  await expect(editor(openRow(dmTab))).not.toContainText("LEFT-OFFLINE");
  await p1.context().setOffline(false);
  await live(p1);
  await expect(editor(openRow(dmTab))).toContainText("LEFT-OFFLINE");
  await expect(openRow(dmTab).getByTestId("notes-here")).toHaveCount(1);
});

test("FR-SESS-15 FR-TLINE-08 an open session without a recap offers Write recap too; a long recap scrolls under its header, and the caret never hides behind it", async ({
  browser,
}) => {
  const { page: p1, tab } = await sessions(browser, "Player 1");
  const bare = tab.locator('[data-testid="tline-row"]:not([data-note-id])').last();
  const day = (await bare.getAttribute("data-day")) as string;
  await bare.getByTestId("tline-row-toggle").click();
  await expect(bare.getByTestId("tline-write")).toHaveAttribute("data-day", day);
  await bare.getByTestId("tline-write").click();
  const row = openRow(tab);
  await expect(row).toHaveAttribute("data-note-id", /./);
  await expect(row.getByTestId("tline-row-toggle")).not.toContainText("No recap yet");
  await expect(editor(row)).toBeFocused();
  await p1.keyboard.type(Array.from({ length: 40 }, (_x, i) => `line ${i + 1}`).join("\n"));
  await expect(row.getByTestId("notes-status")).toHaveText("Saved");
  // At the last line: the header with the title and the status is at the list's top.
  const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);
  const header = row.getByTestId("tline-row-toggle");
  expect(await top(row)).toBeLessThan((await top(tab)) - 100);
  await expect(header).toBeInViewport();
  await expect(row.getByTestId("notes-status")).toBeInViewport();
  expect((await top(header)) - (await top(tab))).toBeLessThan(12);
  // Up again line by line: the caret's line stays below the header.
  for (let i = 0; i < 25; i++) await p1.keyboard.press("ArrowUp");
  const caret = row.locator(".cm-line", { hasText: /^line 15$/ });
  const under = await row
    .getByTestId("tline-open-notes")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  // (The editor scrolls in the frame after the key.)
  await expect.poll(() => top(caret)).toBeGreaterThanOrEqual(under - 1);
});

test("FR-TLINE-09 a note deleted while its writer was away: the toast names it, though no window has loaded the notes again", async ({
  browser,
}) => {
  const { page: dm } = await sessions(browser, "dm");
  const { page: p1, tab: p1Tab } = await sessions(browser, "Player 1");
  if ((await row(p1Tab, "The first job").getAttribute("data-state")) !== "open")
    await row(p1Tab, "The first job").getByTestId("tline-row-toggle").click();
  await expect(openRow(p1Tab).getByTestId("notes-status")).toHaveText("Saved");
  await p1.context().setOffline(true);
  await expect(openRow(p1Tab).getByTestId("notes-status")).toHaveText("Offline", {
    timeout: 15_000,
  });
  await editor(openRow(p1Tab)).click();
  await p1.keyboard.type("LOST-WORDS ", { delay: 10 });
  await shellWindow(p1, "party.board").getByTestId("ui-window-close").click();

  // Notes gets the room to itself: beside Party Manager it opens narrow, with a dropdown for a list.
  await shellWindow(dm, "party.board").getByTestId("ui-window-close").click();
  const notes = await openWindow(dm, "notes.main");
  await expandGroups(notes);
  await notes.getByTestId("notes-list-item").filter({ hasText: "The first job" }).click();
  await notes.getByTestId("notes-delete").click();
  await dm.getByTestId("notes-delete-confirm").click();
  await p1.context().setOffline(false);
  await live(p1);
  await expect(p1.getByText('Your changes to "The first job" couldn\'t be saved')).toBeVisible();
});
