// e2e-bundle: map-notes
// Map notes (MAPN §13 E2E), DM + player-1 in their own contexts: the DM places a hidden note, the
// player doesn't see it, the DM shows it and the player does; the player adds a note and the DM
// sees it in the player's colour. On the overview the player hovers the mill's pin (the first
// picture large), opens its card, hovers a thumb (the large preview) and opens the lightbox.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { mapPoint } from "./support/map";
import { confirmShow, sceneRow, showToPlayers } from "./support/scenes";
import { openWindow, shellWindow } from "./support/shell";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

interface PinInfo {
  id: string;
  hidden: boolean;
  title: string;
  by: string;
  /** The tip, in page px. */
  x: number;
  y: number;
}

/** Every drawn pin (`mapn-pin`, id = note id) on the page's canvas. */
function pins(page: Page): Promise<PinInfo[]> {
  return page.evaluate(() => {
    type KNode = {
      id(): string;
      isVisible(): boolean;
      getAttr(a: string): unknown;
      findOne(s: string): KNode | undefined;
      getAbsolutePosition(): { x: number; y: number };
    };
    type KStage = { container(): HTMLElement; find(s: string): KNode[] };
    const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
    const out: PinInfo[] = [];
    for (const stage of K?.stages ?? []) {
      const box = stage.container().getBoundingClientRect();
      for (const n of stage.find(".mapn-pin")) {
        if (!n.isVisible()) continue;
        const at = n.getAbsolutePosition();
        out.push({
          id: n.id(),
          hidden: n.getAttr("hidden") === true,
          title: String(n.findOne(".mapn-pin-title")?.getAttr("text") ?? ""),
          by: String(n.getAttr("by") ?? ""),
          x: box.left + at.x,
          y: box.top + at.y,
        });
      }
    }
    return out;
  });
}

/** Sideways overflow of a note panel's scroll body, in px (0 = no horizontal scrollbar). */
const xOverflow = (panel: Locator, testId: string) =>
  panel.getByTestId(testId).evaluate((el) => el.scrollWidth - el.clientWidth);

const pinNamed = async (page: Page, title: string) =>
  (await pins(page)).find((p) => p.title === title) ?? null;

/**
 * Whether the pin at `p` (its icon and a title's width to the right) is on a canvas with nothing
 * over it; otherwise the nearest clear point (24 px raster) or null.
 */
function clearOrNearest(page: Page, p: { x: number; y: number }) {
  return page.evaluate((p) => {
    const canvas = document.querySelector('[data-testid="map-canvas"], [data-testid="ovw-canvas"]');
    if (!canvas) return { clear: false, near: null };
    const r = canvas.getBoundingClientRect();
    const free = (x: number, y: number) => {
      if (x < r.left + 2 || y < r.top + 2 || x > r.right - 2 || y > r.bottom - 2) return false;
      if (x > window.innerWidth - 2 || y > window.innerHeight - 2) return false;
      const el = document.elementFromPoint(x, y);
      return el !== null && el.tagName === "CANVAS" && canvas.contains(el);
    };
    const clearAt = (x: number, y: number) =>
      [-30, 0, 60, 140].every((dx) => [-40, -12, 10].every((dy) => free(x + dx, y + dy)));
    if (clearAt(p.x, p.y)) return { clear: true, near: null };
    let near: { x: number; y: number } | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (let x = r.left + 12; x < r.right; x += 24)
      for (let y = r.top + 12; y < r.bottom; y += 24) {
        const d = (x - p.x) ** 2 + (y - p.y) ** 2;
        if (d < best && clearAt(x, y)) {
          best = d;
          near = { x, y };
        }
      }
    return { clear: false, near };
  }, p);
}

/** A point on the pin's icon (12 px above its tip), panned clear of every window first. */
async function onPin(page: Page, title: string): Promise<{ x: number; y: number }> {
  await expect.poll(async () => (await pinNamed(page, title)) !== null).toBe(true);
  for (let i = 0; i < 6; i++) {
    const p = (await pinNamed(page, title)) as PinInfo;
    const { clear, near } = await clearOrNearest(page, p);
    if (clear) return { x: p.x, y: p.y - 12 };
    if (!near) throw new Error(`onPin: no clear spot for "${title}"`);
    // A middle drag pans every canvas (FR-MAP-12, FR-OVW-11): the pin goes to the clear spot.
    const from = near;
    const to = { x: near.x + (near.x - p.x), y: near.y + (near.y - p.y) };
    const vp = page.viewportSize() ?? { width: 1280, height: 800 };
    to.x = Math.min(vp.width - 2, Math.max(2, to.x));
    to.y = Math.min(vp.height - 2, Math.max(2, to.y));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    for (let k = 1; k <= 4; k++)
      await page.mouse.move(from.x + ((to.x - from.x) * k) / 4, from.y + ((to.y - from.y) * k) / 4);
    await page.mouse.up({ button: "middle" });
    await expect.poll(async () => (await pinNamed(page, title))?.x).not.toBe(p.x);
  }
  throw new Error(`onPin: "${title}" still covered after 6 pans`);
}

test("FR-MAPN-01 FR-MAPN-09 FR-MAPN-10 FR-MAPN-11 FR-MAPN-13 a hidden DM note, shown; a player's note", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const p1Id = recordId("player-1", "player");
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);

  // The fixtures: the trap is the DM's hidden note; player-1's chest everyone sees.
  await expect.poll(async () => (await pinNamed(dm, "Pressure plate"))?.hidden).toBe(true);
  await expect.poll(async () => (await pinNamed(p1, "Locked chest"))?.by).toBe(p1Id);
  expect(await pinNamed(p1, "Pressure plate")).toBeNull();

  // DM: Note tool → a cell → title, Enter: a hidden note (FR-MAPN-09 default).
  await dm.getByTestId("mapn-tool").click();
  const cell = await mapPoint(dm, 3, 2);
  await dm.mouse.click(cell.x, cell.y);
  const form = dm.getByTestId("mapn-form");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("mapn-form-shown")).toHaveAttribute("data-state", "unchecked");
  expect(await xOverflow(form, "mapn-form-body")).toBe(0);
  await form.getByTestId("mapn-form-title").fill("Secret lever");
  await form.getByTestId("mapn-form-text").fill("Behind the barrel.\nOpens the cellar.");
  await form.locator('[data-testid="mapn-form-icon"][data-value="eye"]').click();
  // FR-MAPN-14: a picture From library; Esc in the picker closes only the picker.
  await form.getByTestId("asset-attach-library").click();
  await expect(dm.getByTestId("asset-picker-item").first()).toBeVisible();
  await dm.keyboard.press("Escape");
  await expect(dm.getByTestId("asset-picker-item")).toHaveCount(0);
  await expect(form.getByTestId("mapn-form-title")).toHaveValue("Secret lever");
  await form.getByTestId("asset-attach-library").click();
  await dm.getByTestId("asset-picker-item").first().click();
  await dm.getByTestId("asset-picker-select").click();
  await expect(form.getByTestId("mapn-form-image-remove")).toHaveCount(1);
  await form.getByTestId("mapn-form-title").press("Enter");
  await expect(form).toHaveCount(0);
  await expect.poll(async () => (await pinNamed(dm, "Secret lever"))?.hidden).toBe(true);
  expect(await pinNamed(p1, "Secret lever")).toBeNull();
  await dm.screenshot({ path: test.info().outputPath("dm-hidden-note.png") });

  // DM: Select → click the pin → card → Show to players: the player gets it (FR-MAPN-13).
  await dm.getByTestId("map-tool-select").click();
  const lever = await onPin(dm, "Secret lever");
  await dm.mouse.click(lever.x, lever.y);
  const card = dm.getByTestId("mapn-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("mapn-author")).toHaveText("DM · Hidden");
  await expect(card.getByTestId("mapn-image")).toHaveCount(1);
  // No sideways scrollbar on a plain card (its close button once stuck out past the body).
  expect(await xOverflow(card, "mapn-card-body")).toBe(0);
  await card.getByTestId("mapn-visibility").click();
  await expect.poll(async () => (await pinNamed(p1, "Secret lever"))?.hidden).toBe(false);
  await expect(card.getByTestId("mapn-author")).toHaveText("DM · Shown");

  // Player: the DM's note has no Edit / Delete for them (FR-MAPN-05).
  const leverP1 = await onPin(p1, "Secret lever");
  await p1.mouse.click(leverP1.x, leverP1.y);
  const p1Card = p1.getByTestId("mapn-card");
  await expect(p1Card).toBeVisible();
  await expect(p1Card.getByTestId("mapn-card-text")).toContainText("Behind the barrel.");
  await expect(p1Card.getByTestId("mapn-edit")).toHaveCount(0);
  await expect(p1Card.getByTestId("mapn-delete")).toHaveCount(0);
  await p1.keyboard.press("Escape");
  await expect(p1Card).toHaveCount(0);

  // Player: Note tool → "We came from here": the DM sees it in the player's colour.
  await p1.getByTestId("mapn-tool").click();
  const spot = await mapPoint(p1, 5, 2);
  await p1.mouse.click(spot.x, spot.y);
  const pForm = p1.getByTestId("mapn-form");
  await expect(pForm.getByTestId("mapn-form-shown")).toHaveCount(0);
  await pForm.getByTestId("mapn-form-title").fill("We came from here");
  await pForm.getByTestId("mapn-form-save").click();
  await expect(pForm).toHaveCount(0);
  await expect.poll(async () => (await pinNamed(dm, "We came from here"))?.by).toBe(p1Id);
  const colors = await dm.evaluate(() => {
    type KStage = { find(s: string): { getAttr(a: string): unknown }[] };
    const st = (window as unknown as { Konva: { stages: KStage[] } }).Konva.stages[0] as KStage;
    return st.find(".mapn-pin").map((n) => [n.getAttr("by"), n.getAttr("color")]);
  });
  const p1Colors = new Set(colors.filter(([by]) => by === p1Id).map(([, c]) => c));
  expect(p1Colors.size).toBe(1);
  expect(colors.find(([by]) => by === "dm")?.[1]).not.toBe([...p1Colors][0]);

  // DM: right-click the player's note → Delete… → confirm (FR-MAPN-07, -20).
  const came = await onPin(dm, "We came from here");
  await dm.mouse.click(came.x, came.y, { button: "right" });
  await dm.getByTestId("mapn-menu-delete").click();
  await dm.getByTestId("mapn-card").getByTestId("mapn-delete-confirm").click();
  await expect.poll(async () => await pinNamed(p1, "We came from here")).toBeNull();
  await p1.screenshot({ path: test.info().outputPath("player-notes.png") });
});

test("FR-MAPN-15 FR-MAPN-18 FR-MAPN-19 the overview's mill: hover → picture, card → preview, lightbox", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const phandalin = recordId("ovw-phandalin", "overview");
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);

  const scenes = await openWindow(dm, "map.scenes");
  const row = scenes.locator(`[data-testid="ovw-scene-row"][data-record-id="${phandalin}"]`);
  await row.getByTestId("ovw-scene-show").click();
  await confirmShow(dm);
  await expect(p1.getByTestId("ovw-canvas")).toHaveAttribute("data-overview-id", phandalin);

  // Hover the pin: the peek, its first picture large (FR-MAPN-15).
  const mill = await onPin(p1, "The Old Mill");
  // A real approach (Konva's enter needs a move over the canvas first).
  await p1.mouse.move(mill.x - 60, mill.y + 60);
  await p1.mouse.move(mill.x, mill.y, { steps: 5 });
  const peek = p1.getByTestId("mapn-peek");
  await expect(peek).toBeVisible();
  await expect(peek.getByTestId("mapn-peek-image").locator("img")).toBeVisible();
  await p1.screenshot({ path: test.info().outputPath("player-peek.png") });

  // Click: the card, two thumbs; hover one → the large preview; click → the lightbox.
  await p1.mouse.click(mill.x, mill.y);
  const card = p1.getByTestId("mapn-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("mapn-image")).toHaveCount(2);
  // FR-MAPN-16 (#478): a DM note's [[…]] stays literal text, no chip.
  await expect(card.getByTestId("mapn-link")).toHaveCount(0);
  await expect(card.getByTestId("mapn-card-text")).toContainText("See [[Hilda]].");
  await card.getByTestId("mapn-image").nth(1).hover();
  await expect(p1.getByTestId("mapn-image-preview").locator("img")).toBeVisible();
  await p1.screenshot({ path: test.info().outputPath("player-preview.png") });
  await card.getByTestId("mapn-image").nth(1).click();
  const box = p1.getByTestId("mapn-lightbox");
  await expect(box).toBeVisible();
  await expect(box.getByTestId("cmp-lightbox-count")).toHaveText("2 / 2");
  await p1.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(p1.getByTestId("mapn-card")).toBeVisible();
});

test("FR-MAPN-21 Show map notes off hides every pin for that person only", async ({ browser }) => {
  const { secret, link } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(dm);
  await live(p1);
  // The tests share one server: Town back on, as the earlier test showed the overview.
  await showToPlayers(dm, "Town");
  await sceneRow(dm, "Town").getByTestId("map-scene-row-name").click();
  await expect(p1.getByTestId("map-canvas")).toBeVisible();
  await expect.poll(async () => (await pins(dm)).length).toBeGreaterThan(0);
  await expect.poll(async () => (await pins(p1)).length).toBeGreaterThan(0);
  const p1Count = (await pins(p1)).length;

  // DM: the Layers popover's switch.
  await dm.getByTestId("map-tool-layers").click();
  await dm.getByTestId("scn-layers").getByTestId("mapn-layers-switch").click();
  await expect.poll(async () => (await pins(dm)).length).toBe(0);
  expect(await pins(p1)).toHaveLength(p1Count);

  // Player: the Note tool's panel; kept for the next page load (per browser per campaign).
  await p1.getByTestId("mapn-tool").click();
  await p1.getByTestId("mapn-tool-panel").getByTestId("mapn-layers-switch").click();
  await expect.poll(async () => (await pins(p1)).length).toBe(0);
  await p1.reload();
  await live(p1);
  await expect(p1.getByTestId("map-canvas")).toBeVisible();
  await p1.getByTestId("mapn-tool").click();
  await expect(p1.getByTestId("mapn-layers-switch")).toHaveAttribute("data-state", "unchecked");
  expect(await pins(p1)).toHaveLength(0);
  await p1.getByTestId("mapn-layers-switch").click();
  await expect.poll(async () => (await pins(p1)).length).toBe(p1Count);

  // FR-MAPN-14: a player's form has no pictures; Esc closes it.
  const cell = await mapPoint(p1, 6, 9);
  await p1.mouse.click(cell.x, cell.y);
  const form = p1.getByTestId("mapn-form");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("asset-attach-library")).toHaveCount(0);
  await expect(form.getByTestId("mapn-form-shown")).toHaveCount(0);
  await form.getByTestId("mapn-form-title").press("Escape");
  await expect(form).toHaveCount(0);
  // The title bar's × closes it, and Esc closes it with the × focused too.
  await p1.mouse.click(cell.x, cell.y);
  await form.getByTestId("mapn-form-close").click();
  await expect(form).toHaveCount(0);
  await p1.mouse.click(cell.x, cell.y);
  await form.getByTestId("mapn-form-close").focus();
  await p1.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
});

const LOOT = [
  "# Loot",
  "| d4 | Find |",
  "|---|---|",
  "| 1 | 2d6 gold pieces in a leather pouch under the loose floorboards |",
  "| 2 | A cut gem |",
  "| 3 | A map |",
  "See [[Hilda]] and **bold**.",
  "1. one",
  "2. two",
].join("\n");

test("FR-MAPN-03 FR-MAPN-16 FR-MAPN-19 FR-MAPN-27 FR-MAPN-28 FR-MAPN-29 FR-MAPN-30 a player's Markdown note: rendered, Raw kept, dice as 'Map note'", async ({
  browser,
}) => {
  const { link } = e2eEnv();
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1440, height: 900 });
  await p1.goto(link("Player 1"));
  await live(p1);
  await expect(p1.getByTestId("map-canvas")).toBeVisible();

  // Place it: the form's text is raw Markdown.
  await p1.getByTestId("mapn-tool").click();
  const cell = await mapPoint(p1, 14, 2);
  await p1.mouse.click(cell.x, cell.y);
  const form = p1.getByTestId("mapn-form");
  await form.getByTestId("mapn-form-title").fill("Loot table");
  await form.getByTestId("mapn-form-text").fill(LOOT);

  // #481: the form moves by its header, then resizes from its corner keeping that corner; the
  // text field takes the height; the size is kept per browser.
  const drag = await form.getByTestId("mapn-form-drag").boundingBox();
  if (!drag) throw new Error("no form header");
  await p1.mouse.move(drag.x + 40, drag.y + drag.height / 2);
  await p1.mouse.down();
  await p1.mouse.move(240, 200, { steps: 6 });
  await p1.mouse.up();
  const before = await form.boundingBox();
  if (!before) throw new Error("no form box");
  expect(before.x).toBeLessThan(400);
  const textBefore = await form.getByTestId("mapn-form-text").boundingBox();
  await p1.mouse.move(before.x + before.width - 4, before.y + before.height - 4);
  await p1.mouse.down();
  await p1.mouse.move(before.x + before.width + 196, before.y + before.height + 96, { steps: 5 });
  await p1.mouse.up();
  const after = await form.boundingBox();
  const textAfter = await form.getByTestId("mapn-form-text").boundingBox();
  expect(after?.width).toBeCloseTo(before.width + 200, -1);
  expect(after?.x).toBeCloseTo(before.x, 0);
  expect(after?.y).toBeCloseTo(before.y, 0);
  expect(textAfter?.height).toBeGreaterThan((textBefore?.height ?? 0) + 50);
  await expect
    .poll(async () =>
      JSON.parse((await p1.evaluate(() => localStorage.getItem("pp.mapn.formSize"))) ?? "{}"),
    )
    .toMatchObject({ w: Math.round(after?.width ?? 0) });
  await form.getByTestId("mapn-form-save").click();
  await expect(form).toHaveCount(0);
  // #481: a saved new note hands the rail back to Select.
  await expect(p1.getByTestId("map-tool-select")).toHaveAttribute("data-state", "on");

  // FR-MAPN-19 (#480): the peek renders the whole note; the pointer moves onto it and it stays.
  const pin = await onPin(p1, "Loot table");
  await p1.mouse.move(pin.x - 60, pin.y + 60);
  await p1.mouse.move(pin.x, pin.y, { steps: 5 });
  const peek = p1.getByTestId("mapn-peek-text");
  await expect(peek.locator("h3")).toHaveText("Loot");
  await expect(peek.locator("tbody tr")).toHaveCount(3);
  await expect(peek.locator("ol li")).toHaveCount(2);
  const box = await peek.boundingBox();
  if (!box) throw new Error("no peek box");
  await p1.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await p1.waitForTimeout(400); // past the 250 ms leave delay: still open on the peek
  await expect(peek).toBeVisible();
  await expect(peek).toHaveCSS("overflow-y", "auto");
  await p1.mouse.move(pin.x - 200, pin.y + 200, { steps: 3 });
  await expect(p1.getByTestId("mapn-peek")).toHaveCount(0);

  // The card: rendered by default; heading, table, numbered list, chip; wider for the table.
  await p1.mouse.click(pin.x, pin.y);
  const card = p1.getByTestId("mapn-card");
  const text = card.getByTestId("mapn-card-text");
  await expect(card.getByTestId("mapn-text-mode")).toHaveAttribute("data-value", "rendered");
  await expect(text.locator("h3")).toHaveText("Loot");
  await expect(text.locator("tbody tr")).toHaveCount(3);
  await expect(text.locator("ol li")).toHaveCount(2);
  await expect(text.getByTestId("mapn-link")).toHaveAttribute("data-title", "Hilda");
  const width = (await card.boundingBox())?.width ?? 0;
  expect(width).toBeGreaterThan(330);
  expect(width).toBeLessThanOrEqual(562);
  await p1.screenshot({ path: test.info().outputPath("player-markdown-card.png") });

  // FR-MAPN-30: dice in the text stage the tray labelled "Map note".
  // The head's "d4" is dice too; the first row's "2d6".
  const dice = text.locator('[data-testid="dicex-notation"][data-value="2d6"]');
  await expect(dice).toHaveCount(1);
  await dice.click();
  await p1.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  const tray = shellWindow(p1, "dicex.tray");
  await tray.getByTestId("dicex-tray-options").click();
  await expect(tray.getByTestId("dicex-tray-label")).toHaveValue("Map note");

  // FR-MAPN-28: Raw shows the text as stored; the choice holds for this browser after a reload.
  await p1.mouse.click(pin.x, pin.y);
  await card.getByTestId("mapn-text-mode").locator('[data-value="raw"]').click();
  const raw = card.getByTestId("mapn-text-raw");
  await expect(raw).toContainText("# Loot");
  await expect(raw).toContainText("See [[Hilda]] and **bold**.");
  await expect(card.getByTestId("mapn-link")).toHaveCount(0);
  await p1.reload();
  await live(p1);
  const again = await onPin(p1, "Loot table");
  await p1.mouse.click(again.x, again.y);
  await expect(card.getByTestId("mapn-text-mode")).toHaveAttribute("data-value", "raw");
  await card.getByTestId("mapn-text-mode").locator('[data-value="rendered"]').click();
  await expect(card.getByTestId("mapn-card-text").locator("h3")).toHaveText("Loot");
  // #481: the card moves by its header and resizes from its corner; once moved, a click on the
  // map leaves it open (Esc still closes it).
  const head = await card.getByTestId("mapn-card-drag").boundingBox();
  if (!head) throw new Error("no card header");
  await p1.mouse.move(head.x + 30, head.y + 10);
  await p1.mouse.down();
  await p1.mouse.move(300, 160, { steps: 6 });
  await p1.mouse.up();
  const moved = await card.boundingBox();
  if (!moved) throw new Error("no card box");
  expect(moved.x).toBeLessThan(head.x - 100);
  await p1.mouse.move(moved.x + moved.width - 4, moved.y + moved.height - 4);
  await p1.mouse.down();
  await p1.mouse.move(moved.x + moved.width + 96, moved.y + moved.height + 146, { steps: 5 });
  await p1.mouse.up();
  const grown = await card.boundingBox();
  expect(grown?.height).toBeGreaterThan(moved.height + 100);
  await expect(card).toHaveAttribute("data-sized", "true");
  const elsewhere = await mapPoint(p1, 20, 12);
  await p1.mouse.click(elsewhere.x, elsewhere.y);
  await expect(card).toBeVisible();
  await p1.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});
