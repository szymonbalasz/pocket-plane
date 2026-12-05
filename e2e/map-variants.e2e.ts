// e2e-bundle: map-variants
// Map variants (MVAR §13 E2E, variants part, thin): the DM opens the Map tool on Harbour (Day,
// Night, Roofs off), shows Night → both players' map image changes and their tokens stay; a
// rename commits on Enter; Add variant keeps the popover open; the palette's "Show map: Roofs off" switches again (no top-bar slot).
// Player switches: the player-switches build adds its own steps.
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
  await dm.keyboard.press("Control+k");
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
