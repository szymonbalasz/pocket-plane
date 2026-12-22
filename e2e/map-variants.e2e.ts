// e2e-bundle: map-variants
// Map variants (MVAR §13 E2E, variants part, thin): the DM opens the Map tool on Harbour (Day,
// Night, Roofs off), shows Night → both players' map image changes and their tokens stay; a
// rename commits on Enter; Add variant keeps the popover open; the palette's "Show map: Roofs off" switches again (no top-bar slot).
// Player switches (FR-MVAR-22, -23, -29 as built): from the Map tool's Players see section, Fog off
// → the fogged Goblin shows for both players; Tokens off → Mira's and the Goblin's nodes vanish for
// both and the Map rail button is marked; the palette's "Players: show tokens" → back; Fog back on
// → Goblin gone. Props + Structure off: the barrel and the door leave player-1; View as Player 1
// dims both on the DM canvas (FR-MVAR-28), View as DM doesn't.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { konvaNodes } from "./support/konva";

async function live(page: Page) {
  await expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
}

/** The drawn map image's URL (the `map-image` Konva node), or null. */
const mapSrc = (page: Page) =>
  page.evaluate(() => {
    type KNode = { image(): unknown };
    const K = (window as unknown as { Konva?: { stages: { find(s: string): KNode[] }[] } }).Konva;
    const el = K?.stages.flatMap((s) => s.find(".map-image"))[0]?.image();
    return el instanceof HTMLImageElement ? el.src : null;
  });

async function expectNames(page: Page, names: string[]) {
  const inputs = page.getByTestId("mvar-name");
  await expect(inputs).toHaveCount(names.length);
  for (const [i, n] of names.entries()) await expect(inputs.nth(i)).toHaveValue(n);
}

/** A Konva node attr of the first node named `name` on the map canvas, or null. */
const attrOf = (page: Page, name: string, attr: string) =>
  page.evaluate(
    ([name, attr]) => {
      type KNode = { getAttr(a: string): unknown };
      type KStage = { find(s: string): KNode[] };
      const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
      const n = K?.stages.flatMap((st) => st.find(`.${name}`))[0];
      return (n?.getAttr(attr) as unknown) ?? null;
    },
    [name, attr] as const,
  );

const showsAsset = (page: Page, assetId: string) =>
  expect
    .poll(async () => (await mapSrc(page)) ?? "", { timeout: 15_000 })
    .toContain(`/api/assets/${encodeURIComponent(assetId)}/`);

test("FR-MVAR-05 FR-MVAR-09 FR-MVAR-10 DM shows Night from the Map tool and Roofs off from the palette; both players' map changes, tokens stay", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const day = recordId("harbour", "asset", 0);
  const night = recordId("harbour", "asset", 1);
  const roofs = recordId("harbour", "asset", 2);
  const mira = recordId("harbour", "token", 0);

  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  const players: Page[] = [];
  for (const name of ["Player 1", "Player 2"]) {
    const p = await rolePage(browser);
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(link(name));
    await live(p);
    await showsAsset(p, day);
    players.push(p);
  }
  const [p1] = players as [Page, Page];
  await expect.poll(async () => (await konvaNodes(p1, "map-token", mira)).length).toBe(1);
  const miraBefore = (await konvaNodes(p1, "map-token", mira))[0];

  // Map tool: three variants, Day shown (check, remove off).
  await dm.getByTestId("mvar-tool").click();
  const items = dm.getByTestId("mvar-item");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toHaveAttribute("data-shown", "true");
  await expect(items.nth(0).getByTestId("mvar-remove")).toBeDisabled();
  await expectNames(dm, ["Day", "Night", "Roofs off"]);

  // Show Night.
  await items.nth(1).getByTestId("mvar-show").click();
  await expect(items.nth(1)).toHaveAttribute("data-shown", "true");
  await showsAsset(dm, night);
  for (const p of players) await showsAsset(p, night);
  // Same size: Mira stays where she was on screen (no camera move, same cell).
  const miraAfter = (await konvaNodes(p1, "map-token", mira))[0];
  expect([miraAfter?.x, miraAfter?.y]).toEqual([miraBefore?.x, miraBefore?.y]);

  // Rename Night → Dusk (Enter commits).
  const name = items.nth(1).getByTestId("mvar-name");
  await name.fill("Dusk");
  await name.press("Enter");
  await expectNames(dm, ["Day", "Dusk", "Roofs off"]);

  // Add variant from the library: back from the picker, the popover is still open.
  await dm.getByTestId("mvar-add").click();
  const picker = dm.getByRole("dialog", { name: "Add map variant" });
  await picker.locator(`[data-testid="asset-picker-item"][data-record-id="${night}"]`).click();
  await picker.getByTestId("asset-picker-select").click();
  await expect(picker).toHaveCount(0);
  await expect(dm.getByTestId("mvar-list")).toBeVisible();
  await expectNames(dm, ["Day", "Dusk", "Roofs off", "harbour-night"]);
  await dm.keyboard.press("Escape");

  // Palette: Show map: Roofs off.
  await dm.getByTestId("map-canvas").focus();
  await dm.keyboard.press("ControlOrMeta+k");
  await dm.keyboard.type("show map roofs");
  await expect(
    dm.locator('[data-testid="ui-palette-item"][data-record-id="mvar.show.2"]'),
  ).toBeVisible();
  await dm.keyboard.press("Enter");
  for (const p of players) await showsAsset(p, roofs);
  await dm.getByTestId("mvar-tool").click();
  await expect(items.nth(2)).toHaveAttribute("data-shown", "true");
  // Players never get the list (FR-MVAR-06): no Map tool.
  for (const p of players) await expect(p.getByTestId("mvar-tool")).toHaveCount(0);
});

test("FR-MVAR-22 FR-MVAR-23 FR-MVAR-29 Players see: Fog off shows the Goblin, Tokens off hides Mira and the Goblin from both players; on → back", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const mira = recordId("harbour", "token", 0);
  const goblin = recordId("harbour", "token", 1);

  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  const players: Page[] = [];
  for (const name of ["Player 1", "Player 2"]) {
    const p = await rolePage(browser);
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(link(name));
    await live(p);
    players.push(p);
  }
  const count = (p: Page, id: string) => async () => (await konvaNodes(p, "map-token", id)).length;
  const expectTokens = async (miraN: number, goblinN: number) => {
    for (const p of players) {
      await expect.poll(count(p, mira), { timeout: 15_000 }).toBe(miraN);
      await expect.poll(count(p, goblin), { timeout: 15_000 }).toBe(goblinN);
    }
  };
  await expectTokens(1, 0); // the Goblin is in fog

  const tool = dm.getByTestId("mvar-tool");
  await expect(tool).toHaveAttribute("data-marked", "false");
  await tool.click();
  const section = dm.getByTestId("mvar-switches");
  await expect(section).toHaveAttribute("data-label", "Players see: all");
  const sw = (k: string) => dm.locator(`[data-testid="mvar-switch"][data-value="${k}"]`);
  const flip = async (k: string, state: "checked" | "unchecked") => {
    await sw(k).click();
    await expect(sw(k)).toHaveAttribute("data-state", state);
  };

  await flip("fog", "unchecked");
  await expect(section).toHaveAttribute("data-label", "Players see: 3 / 4");
  await expectTokens(1, 1);
  await flip("tokens", "unchecked");
  await expect(section).toHaveAttribute("data-label", "Players see: 2 / 4");
  await expectTokens(0, 0);
  // The DM still sees both; the rail button is marked.
  await expect.poll(count(dm, mira)).toBe(1);
  await expect.poll(count(dm, goblin)).toBe(1);
  await dm.keyboard.press("Escape");
  await expect(tool).toHaveAttribute("data-marked", "true");

  // Palette: Players: show tokens.
  await dm.getByTestId("map-canvas").focus();
  await dm.keyboard.press("ControlOrMeta+k");
  await dm.keyboard.type("players show tokens");
  await expect(
    dm.locator('[data-testid="ui-palette-item"][data-record-id="mvar.players.tokens"]'),
  ).toBeVisible();
  await dm.keyboard.press("Enter");
  await expectTokens(1, 1);

  await tool.click();
  await flip("fog", "checked");
  await expect(section).toHaveAttribute("data-label", "Players see: all");
  await expectTokens(1, 0);
  await dm.keyboard.press("Escape");
  await expect(tool).toHaveAttribute("data-marked", "false");
});

test("FR-MVAR-24 FR-MVAR-25 FR-MVAR-28 Props and Structure off: barrel and door leave player-1; View as Player 1 dims both for the DM", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const player1 = recordId("player-1", "player");

  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1280, height: 800 });
  await p1.goto(link("Player 1"));
  await live(p1);
  const count = (page: Page, name: string) => async () => (await konvaNodes(page, name)).length;
  await expect.poll(count(p1, "scn-prop"), { timeout: 15_000 }).toBe(1);
  await expect.poll(count(p1, "scn-door"), { timeout: 15_000 }).toBe(1);

  await dm.getByTestId("mvar-tool").click();
  for (const k of ["props", "structure"]) {
    const sw = dm.locator(`[data-testid="mvar-switch"][data-value="${k}"]`);
    await sw.click();
    await expect(sw).toHaveAttribute("data-state", "unchecked");
  }
  await dm.keyboard.press("Escape");
  await expect.poll(count(p1, "scn-prop"), { timeout: 15_000 }).toBe(0);
  await expect.poll(count(p1, "scn-door"), { timeout: 15_000 }).toBe(0);
  // The DM keeps both, undimmed until View as.
  await expect.poll(count(dm, "scn-prop")).toBe(1);
  expect(await attrOf(dm, "scn-prop", "dimmed")).toBeNull();
  expect(await attrOf(dm, "scn-door", "dimmed")).toBeNull();

  await dm.getByTestId("fog-view-as-top").click();
  await dm.locator(`[data-testid="fog-view-as-option"][data-value="${player1}"]`).click();
  await expect(dm.getByTestId("fog-view-as-top")).toHaveAttribute("data-value", player1);
  await expect.poll(() => attrOf(dm, "scn-prop", "dimmed")).toBe(true);
  await expect.poll(() => attrOf(dm, "scn-door", "dimmed")).toBe(true);

  await dm.getByTestId("fog-view-as-top").click();
  await dm.locator('[data-testid="fog-view-as-option"][data-value="dm"]').click();
  await expect.poll(() => attrOf(dm, "scn-prop", "dimmed")).toBeNull();
  await expect.poll(() => attrOf(dm, "scn-door", "dimmed")).toBeNull();
});
