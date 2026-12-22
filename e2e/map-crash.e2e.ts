// e2e-bundle: map-crash-e2e
// #489 (thin): a map layer that throws while drawing, in both clients, on an overview and on a battle
// scene. react-konva draws layers in a React root of its own, so this path only exists in a browser:
// "The map stopped" shows, the server gets the report, windows go on, Reload the map brings it back.
// Then the page's last resort. The products have no crash switch: the built chunks are patched on
// their way in, so one name inside a component throws while `window.__boom` asks for it.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { showToPlayers } from "./support/scenes";
import { openWindow } from "./support/shell";

/** Rendered by: the overview's pointer marks (canvas), the grid layer (canvas), the top bar (page). */
const SITES = ["pointers-layer", "grid-layer", "ui-topbar"] as const;
type Site = (typeof SITES)[number];

async function patchChunks(page: Page): Promise<Set<string>> {
  const patched = new Set<string>();
  await page.route(/\/assets\/[^/]+\.js(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    let body = await res.text();
    for (const site of SITES) {
      body = body.replace(new RegExp(`(["'\`])${site}\\1`, "g"), (literal) => {
        patched.add(site);
        return `(globalThis.__boom===${literal}?(()=>{throw Error("boom "+${literal})})():${literal})`;
      });
    }
    await route.fulfill({ status: 200, contentType: "text/javascript", body });
  });
  return patched;
}

const setBoom = (page: Page, site: Site | null) =>
  page.evaluate((s) => {
    (globalThis as unknown as { __boom: string | null }).__boom = s;
  }, site);

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

/** Waits for the error report the page sends and the server's answer to it. */
function reported(page: Page) {
  return page
    .waitForResponse((r) => r.url().endsWith("/api/client-errors"))
    .then((r) => ({ status: r.status(), body: r.request().postDataJSON() }));
}

async function crashAndReload(
  page: Page,
  client: "dm" | "player",
  site: Site,
  canvas: "ovw-canvas" | "map-canvas",
  layer: string,
  window: string,
) {
  await expect(page.getByTestId(canvas)).toBeVisible();
  await expect(page.getByTestId("ui-map-stopped")).toHaveCount(0);
  await setBoom(page, site);
  const report = reported(page);
  // The map was fine until now; a zoom draws it again.
  await page.getByTestId(canvas).hover();
  await page.mouse.wheel(0, -120);
  await expect(page.getByTestId("ui-map-stopped")).toContainText("The map stopped");
  await expect(page.getByTestId(canvas)).toHaveCount(0);
  const { status, body } = await report;
  expect(status).toBe(204);
  expect(body).toMatchObject({
    client,
    where: `map layer ${layer}`,
    message: `Error: boom ${site}`,
  });

  // Everything else goes on: the socket, the launcher, a window.
  await live(page);
  const win = await openWindow(page, window);
  await expect(win).not.toContainText("This window failed to render.");
  await win.getByTestId("ui-window-close").click();

  // Still broken: the card is back. Fixed: the map is.
  await page.getByTestId("ui-map-stopped-reload").click();
  await expect(page.getByTestId("ui-map-stopped")).toBeVisible();
  await setBoom(page, null);
  await page.getByTestId("ui-map-stopped-reload").click();
  await expect(page.getByTestId(canvas)).toBeVisible();
  await expect(page.locator(`[data-testid="${canvas}"] canvas`).first()).toBeVisible();
  await expect(page.getByTestId("ui-map-stopped")).toHaveCount(0);
}

test("#489 a layer that throws shows The map stopped and is reported, DM and player; the page's last resort", async ({
  browser,
}) => {
  const { secret, link } = e2eEnv();
  const dm = await rolePage(browser);
  const pc = await rolePage(browser);
  const patched = await patchChunks(dm);
  await patchChunks(pc);
  await loginDm(dm, secret);
  await pc.goto(link("Player 1"));
  await live(dm);
  await live(pc);

  // The shown overview.
  await crashAndReload(dm, "dm", "pointers-layer", "ovw-canvas", "overview", "party.board");
  await crashAndReload(pc, "player", "pointers-layer", "ovw-canvas", "overview", "party.board");

  // A battle scene.
  await showToPlayers(dm, "Goblin Ambush");
  await (await openWindow(dm, "map.scenes")).getByTestId("ui-window-close").click();
  await crashAndReload(dm, "dm", "grid-layer", "map-canvas", "grid", "party.board");
  await crashAndReload(pc, "player", "grid-layer", "map-canvas", "grid", "party.board");
  expect([...patched].toSorted()).toEqual([...SITES].toSorted());

  // Outside the map and every window: the page's card, and a reload brings the page back.
  await setBoom(pc, "ui-topbar");
  const report = reported(pc);
  await pc.setViewportSize({ width: 1200, height: 780 });
  await expect(pc.getByTestId("ui-page-stopped")).toBeVisible();
  expect(await report).toMatchObject({ status: 204, body: { client: "player", where: "page" } });
  await Promise.all([pc.waitForEvent("load"), pc.getByTestId("ui-page-stopped-reload").click()]);
  await live(pc);
  await expect(pc.getByTestId("map-canvas")).toBeVisible();

  // That reload may still be fetching chunks: without this, a handler reading one after the page has
  // closed fails the whole run.
  for (const page of [dm, pc]) await page.unrouteAll({ behavior: "ignoreErrors" });
});
