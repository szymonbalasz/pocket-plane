// e2e-bundle: spell-fx
// Walk to… on a battle map (FR-WALK-01, -02, -06, -12), DM + player-1: right-click Mira → Walk to… →
// Shift-click a stop, Go: they walk it cell by cell on both screens, with no drag line; dragging a
// walking token takes it out; players have no token menu.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { konvaNodes, tokenNode } from "./support/konva";
import { mapPoint } from "./support/map";
import { drawn, watch } from "./support/walk";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

test("FR-WALK-01 FR-WALK-06 FR-WALK-12 a token walks its path on both screens; a drag stops it", async ({
  browser,
}) => {
  const { secret, link } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);
  const idOf = async () =>
    (await konvaNodes(dm, "map-token-label")).find((l) => l.text === "Mira")?.id ?? null;
  await expect.poll(idOf).not.toBeNull();
  const mira = (await idOf()) as string;
  await expect.poll(() => tokenNode(p1, mira)).not.toBeNull();
  const at = async (page: Page) => {
    const d = await drawn(page, "map-token", mira);
    return d && { x: d.x, y: d.y };
  };
  const openPick = async () => {
    const t = await tokenNode(dm, mira);
    if (!t) throw new Error("Mira not on the DM's map");
    await dm.mouse.click(t.x, t.y, { button: "right" });
    await dm.getByTestId("map-token-menu-walk").click();
    await expect(dm.getByTestId("walk-pick-panel")).toBeVisible();
  };

  await openPick();
  // Its own cell keeps picking.
  const own = await tokenNode(dm, mira);
  if (!own) throw new Error("Mira not on the DM's map");
  await dm.mouse.click(own.x, own.y);
  await expect(dm.getByTestId("walk-pick-panel")).toBeVisible();
  const target = await mapPoint(dm, 4, 4);
  await dm.keyboard.down("Shift");
  await dm.mouse.click(target.x, target.y);
  await dm.keyboard.up("Shift");
  await dm.screenshot({ path: test.info().outputPath("pick-dm.png") });
  await dm.getByTestId("walk-pick-go").click();
  await expect(dm.getByTestId("walk-bar")).toBeVisible();
  const seen = await watch(p1, "map-token", mira, 900);
  expect(new Set(seen.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`)).size).toBeGreaterThan(
    10,
  );
  expect(Math.max(...seen.map((s) => Math.abs(s.tilt)))).toBeGreaterThan(4);
  expect(await konvaNodes(p1, "walk-path")).toHaveLength(0);
  expect(await konvaNodes(p1, "map-drag-path")).toHaveLength(0);
  await Promise.all([
    dm.screenshot({ path: test.info().outputPath("walking-dm.png") }),
    p1.screenshot({ path: test.info().outputPath("walking-player.png") }),
  ]);
  const there = { x: 4 * 70, y: 4 * 70 };
  await expect.poll(() => at(dm), { timeout: 15_000 }).toEqual(there);
  await expect.poll(() => at(p1), { timeout: 15_000 }).toEqual(there);
  await expect(dm.getByTestId("walk-bar")).toHaveCount(0);

  // A drag of the walking token wins, and ends the walk as it starts.
  await openPick();
  const far = await mapPoint(dm, 9, 2);
  await dm.mouse.click(far.x, far.y);
  await expect(dm.getByTestId("walk-bar")).toBeVisible();
  const t = await tokenNode(dm, mira);
  if (!t) throw new Error("Mira not on the DM's map");
  await dm.mouse.move(t.x, t.y);
  await dm.mouse.down();
  const drop = await mapPoint(dm, 3, 5);
  await dm.mouse.move(drop.x, drop.y, { steps: 8 });
  await expect(dm.getByTestId("walk-bar")).toHaveCount(0);
  await dm.mouse.up();
  await dm.waitForTimeout(1200);
  await expect.poll(() => at(p1)).toEqual({ x: 3 * 70, y: 5 * 70 });

  // Players get no token menu, so no Walk to….
  const seenOwn = await tokenNode(p1, mira);
  if (!seenOwn) throw new Error("Mira not on the player's map");
  await p1.mouse.click(seenOwn.x, seenOwn.y, { button: "right" });
  await expect(p1.getByTestId("map-token-menu-walk")).toHaveCount(0);
});
