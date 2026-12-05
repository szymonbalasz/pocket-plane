// e2e-bundle: prop-tools
// Prop tools (PROPX §13 E2E, thin), DM + player-1 + player-2 in separate contexts on Harbour: the
// map-covering canopy draws over the tokens (`scn-props-over`) for everyone, taking pointer events
// only with the DM's Props tool; the DM opens Props, its ⋯ menu (Stop covering map, Rotate off),
// the list shows canopy, chest, barrel (canopy first); the DM selects the chest from the list and
// deletes it (gone for both players); the canopy's Players eye off → gone for both players, still on
// the DM canvas; Me off → gone on the DM canvas too.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { konvaNodes } from "./support/konva";

async function live(page: Page) {
  await expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
}

const has = async (page: Page, id: string) => (await konvaNodes(page, "scn-prop", id)).length > 0;

/** The `scn-prop` node's Konva attr and the name of the layer group it sits in. */
const propInfo = (page: Page, id: string) =>
  page.evaluate((id) => {
    type KNode = {
      id(): string;
      name(): string;
      getAttr(a: string): unknown;
      findAncestor(s: string): KNode | undefined;
    };
    type KStage = { find(s: string): KNode[] };
    const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
    const n = K?.stages.flatMap((s) => s.find(".scn-prop")).find((x) => x.id() === id);
    if (!n) return null;
    return {
      overhead: n.getAttr("overhead") === true,
      covers: n.getAttr("covers") === true,
      over: n.findAncestor(".scn-props-over") !== undefined,
    };
  }, id);

/** FR-PROPX-32: whether the `scn-prop` node takes pointer events. */
const listens = (page: Page, id: string) =>
  page.evaluate((id) => {
    type KNode = { id(): string; listening(): boolean };
    type KStage = { find(s: string): KNode[] };
    const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
    return K?.stages
      .flatMap((s) => s.find(".scn-prop"))
      .find((x) => x.id() === id)
      ?.listening();
  }, id);

test("FR-PROPX-20 FR-PROPX-23 FR-PROPX-11 FR-PROPX-31 list select + delete; canopy over tokens; Players and Me eyes (DM + 2 players)", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const barrel = recordId("harbour", "scene-prop", 0);
  const chest = recordId("propx-canopy", "scene-prop", 0);
  const canopy = recordId("propx-canopy", "scene-prop", 1);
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
    players.push(p);
  }

  // Everyone: the canopy covers the map and draws in the over-token layer; Mira is under it.
  for (const page of [dm, ...players]) {
    await expect.poll(() => has(page, canopy)).toBe(true);
    await expect.poll(() => has(page, chest)).toBe(true);
    expect(await propInfo(page, canopy)).toEqual({ overhead: true, covers: true, over: true });
    expect(await propInfo(page, chest)).toMatchObject({ over: false });
  }
  await expect
    .poll(async () => (await konvaNodes(players[0] as Page, "map-token", mira)).length)
    .toBe(1);

  // FR-PROPX-32: the over-token canopy takes pointer events only with the DM's Props tool.
  expect(await listens(players[0] as Page, canopy)).toBe(false);
  expect(await listens(dm, canopy)).toBe(false);

  // Props list: top of the draw order first.
  await dm.getByTestId("map-tool-props").click();
  await expect.poll(() => listens(dm, canopy)).toBe(true);
  const rows = dm.getByTestId("propx-row");
  await expect(rows).toHaveCount(3);
  const order = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-record-id")));
  expect(order).toEqual([canopy, chest, barrel]);
  const row = (id: string) => dm.locator(`[data-testid="propx-row"][data-record-id="${id}"]`);
  await expect(row(canopy).getByTestId("propx-row-over")).toBeVisible();

  // ⋯ opens the canopy's menu: covering, so Stop covering map and Rotate disabled (FR-PROPX-40).
  await row(canopy).getByTestId("propx-row-more").click();
  const menu = dm.getByTestId("scn-prop-menu");
  await expect(menu).toHaveAttribute("data-record-id", canopy);
  await expect(menu.getByTestId("scn-prop-menu-fit")).toHaveText(/Stop covering map/);
  await expect(menu.getByTestId("scn-prop-menu-over")).toHaveText(/Draw under tokens/);
  await expect(menu.getByTestId("scn-prop-menu-rotate")).toHaveAttribute("data-disabled", "");
  await dm.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // Select the chest from the list (the canopy covers it), then delete it: gone for both players.
  await row(chest).click();
  await expect(row(chest)).toHaveAttribute("data-selected", "true");
  await row(chest).getByTestId("propx-row-delete").click();
  await expect(rows).toHaveCount(2);
  for (const page of [dm, ...players]) await expect.poll(() => has(page, chest)).toBe(false);

  // Players eye off: the canopy leaves both players, stays on the DM canvas.
  await row(canopy).getByTestId("propx-row-players").click();
  await expect(row(canopy).getByTestId("propx-row-players")).toHaveAttribute("data-state", "off");
  for (const p of players) await expect.poll(() => has(p, canopy)).toBe(false);
  expect(await has(dm, canopy)).toBe(true);

  // Me eye off: gone on the DM canvas too; the row stays.
  await row(canopy).getByTestId("propx-row-me").click();
  await expect(row(canopy).getByTestId("propx-row-me")).toHaveAttribute("data-state", "off");
  await expect.poll(() => has(dm, canopy)).toBe(false);
  await expect(rows).toHaveCount(2);
});
