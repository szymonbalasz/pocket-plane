// e2e-bundle: settings-e2e
// Settings (SET §13): the DM's gear opens Settings on Campaign; gems switched on there reach the
// player's sheet; Party vision follows between Settings and the fog bar, Diagonals and the roll
// kinds between Settings and the Ruler panel / Game log gear; the search lands on a section's first
// control; a campaign switch closes Settings and drops a half-typed folder path. The built player
// bundle holds none of it.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { pickSheet } from "./support/sheet";
import { openCampaignSettings, openWindow, shellWindow } from "./support/shell";
import { storedTheme } from "./support/theme";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

async function dmPage(browser: Browser, secret: string) {
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1600, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  return dm;
}

/** Runs the search's "Settings: …" command for `sectionId`, found by `query`. */
async function searchSettings(page: Page, query: string, sectionId: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type(query);
  await page.locator(`[data-record-id="set.${sectionId}"]`).click();
}

/** The Settings section the focus is in. */
const focusedSection = (page: Page) =>
  page.evaluate(() =>
    document.activeElement?.closest("section[data-record-id]")?.getAttribute("data-record-id"),
  );

/** The gems row of Optional features (one row per feature). */
const gemsOf = (win: Locator) => win.locator('[data-testid="camp-feature"][data-value="gems"]');

test("FR-SET-01 FR-SET-03 FR-SET-05 FR-SET-14 the gear opens Settings on Campaign; the search shows a section and focuses its first control; a close starts over", async ({
  browser,
}) => {
  const dm = await dmPage(browser, e2eEnv().secret);
  const win = shellWindow(dm, "shell.prefs");
  const body = win.getByTestId("set-window");
  await dm.getByTestId("ui-prefs-open").click();
  await expect(body).toHaveAttribute("data-value", "set.campaign");
  await expect(win.getByTestId("set-campaign-name")).toHaveText("Fixture Campaign");
  await expect(win.getByTestId("set-section").first()).toHaveAttribute(
    "data-record-id",
    "camp.name",
  );

  await searchSettings(dm, "log out", "camp.account");
  await expect(body).toHaveAttribute("data-value", "set.you");
  await expect(win.getByTestId("camp-logout")).toBeFocused();
  await expect(win.getByTestId("camp-logout")).toBeInViewport();
  for (const [query, section] of [
    ["diagonals", "scn.diagonals"],
    ["party", "fog.party-vision"],
    ["attack", "dice.public"],
    ["your turn", "camp.sounds"],
    ["gems", "camp.features"],
    ["5 ft", "scn.diagonals"],
    ["assistant", "camp.reference"],
  ] as const) {
    await searchSettings(dm, query, section);
    await expect(body).toHaveAttribute("data-value", "set.campaign");
    await expect.poll(() => focusedSection(dm)).toBe(section);
  }

  await win.locator('[data-testid="set-tab"][data-value="set.you"]').click();
  await win.getByTestId("ui-window-close").click();
  await dm.getByTestId("ui-prefs-open").click();
  await expect(body).toHaveAttribute("data-value", "set.campaign");
});

test("FR-SET-09 FR-SET-10 FR-SET-13 gems on in Settings reach the player's sheet; Party vision, Diagonals and the roll kinds agree with the fog bar, the Ruler panel and the Game log's gear, both ways", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const dm = await dmPage(browser, secret);
  const p = await rolePage(browser);
  await p.goto(link("Player 1"));
  await live(p);
  const sheet = await openWindow(p, "char.sheet");
  await pickSheet(sheet, recordId("char-mira", "entity"));
  await expect(sheet.getByTestId("gem-block")).toHaveCount(0);

  // The campaign menu's way in; the search's focus and the tab survive the switch's resync.
  const win = await openCampaignSettings(dm);
  const gemsRow = gemsOf(win);
  const gems = gemsRow.getByTestId("camp-feature-switch");
  const folder = win.getByTestId("camp-reference-input");
  await folder.fill("/srv/half-typed");
  await gems.click();
  await expect(sheet.getByTestId("gem-block")).toBeVisible();
  await expect(win.getByTestId("set-window")).toHaveAttribute("data-value", "set.campaign");
  await expect(folder).toHaveValue("/srv/half-typed"); // SET §11: unsaved text outlives the resync
  await gems.click();
  await gemsRow.getByTestId("camp-feature-confirm").click();
  await expect(sheet.getByTestId("gem-block")).toHaveCount(0);

  await dm.getByTestId("map-tool-fog").click();
  const bar = dm.getByTestId("fog-party-vision");
  const party = win.getByTestId("set-party-vision");
  await expect(bar).toHaveAttribute("data-state", "unchecked");
  await party.click();
  await expect(bar).toHaveAttribute("data-state", "checked");
  await bar.click();
  await expect(party).toHaveAttribute("data-state", "unchecked");

  await dm.getByTestId("map-tool-ruler").click();
  const line = win.locator('[data-record-id="scn.diagonals"]').getByTestId("set-section-line");
  await expect(line).toHaveText(/^Every second diagonal counts 10 ft\. /);
  await win.getByTestId("set-diagonals-5").click();
  await expect(line).toHaveText(/^Every diagonal counts 5 ft\. /);
  await expect(dm.getByTestId("scn-diagonal-rule")).toHaveAttribute("data-value", "5");
  await dm.getByTestId("scn-diagonal-rule-5-10-5").click();
  await expect(win.getByTestId("set-diagonals")).toHaveAttribute("data-value", "5-10-5");
  await dm.getByTestId("map-tool-select").click();

  const kind = win.locator('[data-testid="set-log-category"][data-value="attack"]');
  const before = (await kind.getAttribute("data-state")) as string;
  await kind.click();
  await expect(kind).not.toHaveAttribute("data-state", before);
  const after = (await kind.getAttribute("data-state")) as string;
  const log = await openWindow(dm, "dice.log");
  await log.getByTestId("dice-roll-options").click();
  await log.getByTestId("dice-settings-open").click();
  await expect(
    dm.locator('[data-testid="dice-settings-category"][data-value="attack"]'),
  ).toHaveAttribute("data-state", after);
  await p.context().close(); // the last test switches campaign: nobody online to warn about
});

test("SET §7 the Campaign tab's headings look like the You tab's in both themes; gold in Gilt & Stone, unlike the lines", async ({
  browser,
}) => {
  const look = (page: Page, selector: string) =>
    page
      .locator(selector)
      .evaluateAll((els) => [
        ...new Set(
          els.map((el) => `${getComputedStyle(el).color} ${getComputedStyle(el).fontFamily}`),
        ),
      ]);
  for (const theme of ["gilt", "default"] as const) {
    const dm = await rolePage(browser);
    await storedTheme(dm, theme);
    await loginDm(dm, e2eEnv().secret);
    const win = await openCampaignSettings(dm);
    const campaign = await look(dm, '[data-testid="set-section"] h3');
    const lines = await look(dm, '[data-testid="set-section-line"]');
    await win.locator('[data-testid="set-tab"][data-value="set.you"]').click();
    await win.getByTestId("ui-prefs-section").first().waitFor();
    expect(campaign).toHaveLength(1);
    expect(campaign).toEqual(await look(dm, '[data-testid="ui-prefs-section"] > h3'));
    if (theme === "gilt") expect(lines).not.toContain(campaign[0]);
    await dm.context().close();
  }
});

/** The JS a client's page can load: its HTML's scripts and every chunk they name, transitively. */
function clientJs(client: "dm" | "player"): string {
  const dist = path.join(process.cwd(), "dist/client");
  const all = readdirSync(path.join(dist, "assets")).filter((f) => f.endsWith(".js"));
  const names = (text: string) => all.filter((f) => text.includes(f));
  const seen = new Map<string, string>();
  const next = names(readFileSync(path.join(dist, client, "index.html"), "utf8"));
  for (let f = next.pop(); f !== undefined; f = next.pop()) {
    if (seen.has(f)) continue;
    const text = readFileSync(path.join(dist, "assets", f), "utf8");
    seen.set(f, text);
    next.push(...names(text));
  }
  return [...seen.values()].join("\n");
}

test("SET §13 leak: the built player bundle holds no Settings test ID, no reference folder and neither secret line; the DM's does", () => {
  const player = clientJs("player");
  const dm = clientJs("dm");
  expect(player.length).toBeGreaterThan(100_000);
  for (const text of [
    "set-window",
    "set-section",
    "camp-reference",
    "Ticked kinds show in the players' Game log",
    "A folder on the game's computer",
  ]) {
    expect(`dm ${text}: ${dm.includes(text)}`).toBe(`dm ${text}: true`);
    expect(`player ${text}: ${player.includes(text)}`).toBe(`player ${text}: false`);
  }
});

// Runs last: switches the active campaign.
test("FR-SET-03 SET §11 a campaign switch closes Settings; it opens on Campaign with the new campaign's values; a half-typed folder path is gone and saved nowhere", async ({
  browser,
}) => {
  const dm = await dmPage(browser, e2eEnv().secret);
  let win = await openCampaignSettings(dm);
  await expect(gemsOf(win)).toHaveAttribute("data-state", "off");
  await win.getByTestId("camp-reference-input").fill("/srv/half-typed");
  // Another tab and back: the typed text stays while the window is open.
  await win.locator('[data-testid="set-tab"][data-value="set.you"]').click();
  await win.locator('[data-testid="set-tab"][data-value="set.campaign"]').click();
  await expect(win.getByTestId("camp-reference-input")).toHaveValue("/srv/half-typed");
  await win.locator('[data-testid="set-tab"][data-value="set.you"]').click();

  await expect(dm.getByTestId("ui-presence-badge")).toHaveAttribute("data-online", "0");
  await dm.getByTestId("camp-campaign-switcher").click();
  await dm.getByTestId("camp-campaign-option").filter({ hasText: "Second Campaign" }).click();
  await expect(dm.getByTestId("camp-campaign-name")).toHaveText("Second Campaign");
  await expect(win).toHaveCount(0);

  await dm.getByTestId("ui-prefs-open").click();
  win = shellWindow(dm, "shell.prefs");
  await expect(win.getByTestId("set-window")).toHaveAttribute("data-value", "set.campaign");
  await expect(win.getByTestId("set-campaign-name")).toHaveText("Second Campaign");
  await expect(gemsOf(win)).toHaveAttribute("data-state", "on");
  await expect(win.getByTestId("camp-reference-input")).toBeEnabled();
  await expect(win.getByTestId("camp-reference-input")).toHaveValue("");
  await expect(win.getByTestId("camp-reference-status")).toHaveAttribute("data-state", "none");

  // FR-SET-08: Rename… from Settings; the top bar follows.
  await win.getByTestId("set-campaign-rename").click();
  await dm.getByTestId("set-campaign-rename-name").fill("Curse of the Vale");
  await dm.getByTestId("set-campaign-rename-submit").click();
  await expect(dm.getByTestId("camp-campaign-name")).toHaveText("Curse of the Vale");
  await expect(win.getByTestId("set-campaign-name")).toHaveText("Curse of the Vale");
});
