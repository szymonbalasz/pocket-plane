// e2e-bundle: overview-scenes
// Walk to… on an overview (FR-WALK-01, -02, -09, -10, -11, -14, -15), DM + player-1: right-click Mira →
// Walk to… → a Ctrl-click for a stop and a click for the end: they glide there waddling on both
// screens, the path on the DM's only; Pause, Resume, Stop here; Esc drops a pick.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { konvaNodes } from "./support/konva";
import { drawn, watch } from "./support/walk";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

test("FR-WALK-01 FR-WALK-02 FR-WALK-10 a miniature walks over a stop, waddling, on both screens; pause, resume, stop", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);
  // The Sword Coast's items 5 and 6 are the miniatures Mira and Thorn.
  const id = recordId("ovw-sword-coast", "overview-item", 5);
  const miraOf = async () => (await konvaNodes(dm, "ovw-item", id))[0] ?? null;
  await expect.poll(miraOf).not.toBeNull();
  const at = (page: Page) => drawn(page, "ovw-item", id);
  const start = await at(dm);
  if (!start) throw new Error("Mira not drawn");

  const openPick = async () => {
    const n = await miraOf();
    if (!n) throw new Error("Mira not on the overview");
    await dm.mouse.click(n.x, n.y, { button: "right" });
    await dm.getByTestId("ovw-item-menu-walk").click();
    await expect(dm.getByTestId("walk-pick-panel")).toBeVisible();
    return n;
  };

  // Esc drops the pick.
  await openPick();
  await dm.keyboard.press("Escape");
  await expect(dm.getByTestId("walk-pick-panel")).toHaveCount(0);
  await expect(dm.getByTestId("ovw-tool-select")).toHaveAttribute("data-state", "on");

  // A stop on the way, then the end.
  const n = await openPick();
  await expect(dm.getByTestId("walk-pick-go")).toBeDisabled();
  await dm.keyboard.down("Control");
  await dm.mouse.click(n.x - 120, n.y - 60);
  await dm.keyboard.up("Control");
  await expect(dm.getByTestId("walk-pick-go")).toBeEnabled();
  await dm.mouse.move(n.x - 240, n.y + 40, { steps: 3 });
  await expect.poll(async () => (await konvaNodes(dm, "walk-pick-path")).length).toBe(1);
  await dm.screenshot({ path: test.info().outputPath("pick-dm.png") });
  await dm.mouse.click(n.x - 240, n.y + 40);
  await expect(dm.getByTestId("walk-pick-panel")).toHaveCount(0);
  await expect(dm.getByTestId("walk-bar")).toBeVisible();
  await expect(dm.getByTestId("walk-row-label")).toHaveText("Mira");

  // Gliding and waddling on the player's screen, with no path there.
  const seen = await watch(p1, "ovw-item", id, 1500);
  expect(new Set(seen.map((s) => Math.round(s.x))).size).toBeGreaterThan(15);
  expect(Math.max(...seen.map((s) => s.tilt))).toBeGreaterThan(4);
  expect(Math.min(...seen.map((s) => s.tilt))).toBeLessThan(-4);
  for (let i = 1; i < seen.length; i++)
    expect((seen[i]?.x ?? 0) - (seen[i - 1]?.x ?? 0)).toBeLessThanOrEqual(0.01);
  expect(await konvaNodes(dm, "walk-path")).toHaveLength(1);
  expect(await konvaNodes(p1, "walk-path")).toHaveLength(0);
  await Promise.all([
    dm.screenshot({ path: test.info().outputPath("walking-dm.png") }),
    p1.screenshot({ path: test.info().outputPath("walking-player.png") }),
  ]);

  // Something happens on the way.
  await dm.getByTestId("walk-pause").click();
  await expect(dm.getByTestId("walk-resume")).toBeVisible();
  await dm.waitForTimeout(900);
  const held = await at(p1);
  await dm.waitForTimeout(600);
  expect(await at(p1)).toEqual(held);
  expect(held?.tilt).toBe(0);
  await dm.screenshot({ path: test.info().outputPath("paused-dm.png") });
  await dm.getByTestId("walk-resume").click();
  await expect.poll(async () => (await at(p1))?.x).not.toBe(held?.x);
  await dm.getByTestId("walk-stop").click();
  await expect(dm.getByTestId("walk-bar")).toHaveCount(0);
  await dm.waitForTimeout(900);
  const stopped = await at(dm);
  expect(await at(p1)).toEqual(stopped);
  expect(stopped?.x).toBeLessThan(start.x);
});

test("FR-WALK-04 two selected ones walk together and keep their places", async ({ browser }) => {
  const { secret, link, recordId } = e2eEnv();
  const ids = [5, 6].map((i) => recordId("ovw-sword-coast", "overview-item", i)) as [
    string,
    string,
  ];
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);
  await expect.poll(() => drawn(p1, "ovw-item", ids[1])).not.toBeNull();
  const nodeOf = async (id: string) => {
    const n = (await konvaNodes(dm, "ovw-item", id))[0];
    if (!n) throw new Error(`${id} not on the overview`);
    return n;
  };
  const gap = async (page: Page) => {
    const [a, b] = await Promise.all(ids.map((id) => drawn(page, "ovw-item", id)));
    return { x: Math.round((b?.x ?? 0) - (a?.x ?? 0)), y: Math.round((b?.y ?? 0) - (a?.y ?? 0)) };
  };
  const before = await gap(dm);
  const [a, b] = [await nodeOf(ids[0]), await nodeOf(ids[1])];
  const from = await drawn(dm, "ovw-item", ids[0]);
  await dm.mouse.click(a.x, a.y);
  await dm.keyboard.down("Shift");
  await dm.mouse.click(b.x, b.y);
  await dm.keyboard.up("Shift");
  await dm.mouse.click(a.x, a.y, { button: "right" });
  await dm.getByTestId("ovw-item-menu-walk").click();
  await expect(dm.getByTestId("walk-pick-panel")).toContainText("Mira and Thorn");
  await dm.mouse.click(a.x - 60, a.y - 60);
  await expect(dm.getByTestId("walk-row-label")).toHaveText("Mira and Thorn");
  await dm.waitForTimeout(700);
  await dm.screenshot({ path: test.info().outputPath("group-dm.png") });
  await expect(dm.getByTestId("walk-bar")).toHaveCount(0, { timeout: 20_000 });
  await dm.waitForTimeout(900);
  expect(await gap(dm)).toEqual(before);
  expect(await gap(p1)).toEqual(before);
  expect((await drawn(p1, "ovw-item", ids[0]))?.x).toBeLessThan(from?.x ?? 0);
});
