// e2e-bundle: area-spells
// Area spells against monsters (AREA §13), DM + player-1 (Mira) on "Warren Raid": her unkept
// Fireball sphere → Targets in area → Roll saves → presets as rolled → Apply → HP → Undo → the
// saves still there; then 20 rows at 1280×720: Apply and the buttons in view, no player's token
// covered. Rules and edge cases: bun test.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { footprintsOf, overlaps } from "./support/canvas";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { mapPoint } from "./support/map";
import { rollNow } from "./support/rolls";
import { sceneRow } from "./support/scenes";
import { openWindow } from "./support/shell";
import { dmIntent } from "./support/text-fit";
import { storedTheme } from "./support/theme";

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error("no box");
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

/** Mira's player, on the sheet's Actions tab. */
async function miraSheet(player: Page): Promise<Locator> {
  const sheet = await openWindow(player, "char.sheet");
  await sheet.locator('[data-testid="charx-tab"][data-value="actions"]').click();
  return sheet;
}

/** The Damage button of Mira's spell `name`, rolled at once. */
const rollSpell = (sheet: Locator, name: string) =>
  rollNow(
    sheet
      .getByTestId("charx-spell")
      .filter({ hasText: name })
      .getByRole("button", { name: /damage/i })
      .first(),
  );

/** The templates' label pills on the map canvas: `eph-…` = one not kept. */
const templatesOn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    type KNode = { id(): string };
    const K = (window as unknown as { Konva?: { stages: { find(s: string): KNode[] }[] } }).Konva;
    return (K?.stages[0]?.find(".scn-template-label") ?? []).map((n) => n.id());
  });
const ephemerals = async (page: Page) =>
  (await templatesOn(page)).filter((id) => id.startsWith("eph-"));

/** The AoE tool's 20 ft sphere on cell (12, 6): everyone but Mira stands in it. */
async function drawSphere(page: Page) {
  await page.getByTestId("map-tool-aoe").click();
  await page.getByTestId("scn-aoe-shape-sphere").click();
  await page.getByTestId("scn-aoe-size").fill("20");
  await page.getByTestId("scn-aoe-size").press("Enter");
  const p = await mapPoint(page, 12, 6);
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => ephemerals(page)).toHaveLength(1);
}

/** `floor` twice: what a target takes of `total` (FR-AREA-18). */
const taken = (total: number, save: string, defense: string) =>
  Math.floor(
    Math.floor(total * (save === "full" ? 1 : save === "half" ? 0.5 : 0)) *
      (defense === "half" ? 0.5 : 1),
  );

test("FR-AREA-01 FR-AREA-02 FR-AREA-03 FR-AREA-04 FR-AREA-12 FR-AREA-13 FR-AREA-17 FR-AREA-21 player-1's sphere → Targets in area → Roll saves → presets as rolled → Apply → HP → Undo → the saves still there", async ({
  browser,
}) => {
  const { secret, link } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  const player = await rolePage(browser);
  await player.goto(link("Player 1"));
  await live(player);
  await expect(player.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
  await drawSphere(player);
  await expect.poll(() => ephemerals(dm)).toHaveLength(1);
  const sheet = await miraSheet(player);
  await rollSpell(sheet, "Fireball");

  const init = await openWindow(dm, "cbt.initiative");
  await init.getByTestId("cbt-init-card").last().click();
  const popup = dm.getByTestId("cbt-popup");
  const rows = popup.getByTestId("cbt-popup-target-row");
  const rowOf = (name: string) =>
    rows.filter({ has: dm.locator("[data-target-name]").getByText(name, { exact: true }) });
  const targets = popup.getByTestId("area-targets");
  const roll = popup.getByTestId("area-roll-saves");
  const totals = () => popup.getByTestId("area-save-result").allTextContents();

  // Hers, though "Fog Cloud" is there too: no list. Hidden, renamed and Thorn included, Mira not.
  await expect(targets).toHaveAttribute("data-value", /^eph-/);
  await targets.click();
  await expect(rows).toHaveCount(11);
  await expect(dm.getByTestId("area-template-option")).toHaveCount(0);
  // Named under the buttons; Thorn's save is the DM's to set, and Apply stays on.
  await expect(popup.getByTestId("area-taken")).toHaveText("Sphere, by Player 1");
  await expect(rowOf("Thorn").getByTestId("area-save")).toHaveAttribute("data-value", "unset");
  await expect(popup.getByTestId("area-unset-saves")).toHaveText("Thorn: set the save");
  await expect(popup.getByTestId("cbt-popup-apply")).toBeEnabled();
  await expect(rowOf("Mira")).toHaveCount(0);
  await expect(rowOf("Thorn").getByTestId("area-adv")).toHaveCount(0);
  await expect(rowOf("Quasit").getByTestId("area-adv")).toHaveAttribute("data-value", "on");
  await expect(rowOf("Goblin 2").getByTestId("area-adv")).toHaveAttribute("data-value", "off");
  await expect(rowOf("Goblin 8").getByTestId("cbt-popup-target-mult")).toHaveAttribute(
    "data-value",
    "half",
  );

  await expect(roll).toHaveText("Roll saves (10)");
  await roll.click();
  await expect(roll).toHaveText("Saves rolled");
  await expect(rowOf("Thorn").getByTestId("area-save-result")).toHaveText("—");
  const rolled = await totals();

  // Small damage, so every step shows in the HP: 8, 4, 4 → 2.
  await popup.getByTestId("cbt-popup-damage").fill("8");
  await dm.screenshot({ path: test.info().outputPath("rolled.png") });
  const seen = await rows.evaluateAll((els) =>
    els.map((e) => {
      const value = (id: string) =>
        e.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-value") ?? "";
      return {
        id: e.getAttribute("data-record-id") ?? "",
        name: e.querySelector("[data-target-name]")?.textContent ?? "",
        result: value("area-save-result"),
        save: value("area-save"),
        defense: value("cbt-popup-target-mult"),
        preview:
          e.querySelector('[data-testid="cbt-popup-target-preview"]')?.textContent?.trim() ?? "",
      };
    }),
  );
  for (const t of seen) {
    if (t.name === "Thorn") continue;
    expect([t.name, t.save]).toEqual([t.name, t.result === "success" ? "half" : "full"]);
    const left = Math.max(0, 7 - taken(8, t.save, t.defense));
    expect([t.name, t.preview]).toEqual([t.name, `7 → ${left}`]);
  }
  await popup.getByTestId("cbt-popup-apply").click();
  await expect(popup).toHaveCount(0);
  const hpOf = (id: string) =>
    init.locator(`[data-testid="cbt-init-row-hp"][data-record-id="${id}"]`);
  for (const t of seen.filter((x) => x.name !== "Thorn")) {
    await expect(hpOf(t.id)).toHaveText(new RegExp(`^${t.preview.split("→ ")[1]}\\s*/\\s*7`));
  }

  // Her log's saves line: the creatures she knows of, no DC; nobody hidden or renamed.
  const line = player.getByTestId("dice-log-entry").filter({ hasText: "DEX saves" });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("Quasit");
  await expect(line).not.toContainText(/Goblin 7|Cloaked|DC/);

  // Undo: HP and the card back, with the saves already rolled.
  await init.getByTestId("cbt-init-undo").click();
  for (const t of seen.filter((x) => x.name !== "Thorn")) {
    await expect(hpOf(t.id)).toHaveText(/^7\s*\/\s*7/);
  }
  await init.getByTestId("cbt-init-card").last().click();
  await popup.getByTestId("area-targets").click();
  await expect(rows).toHaveCount(11);
  await expect(roll).toHaveText("Saves rolled");
  expect(await totals()).toEqual(rolled);
  await popup.getByTestId("cbt-popup-dismiss").click();
  await expect(popup).toHaveCount(0);
  await player.context().close();
  await dm.context().close();
});

test("FR-AREA-02 FR-AREA-07 FR-AREA-09 FR-AREA-15 FR-AREA-17 FR-AREA-18 the DM's own hand: a template from the list, adv on a rolled row, Nothing on a success, Save and Defense set; Sacred Flame reads Nothing", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
  const smoke = (await dmIntent(dm, secret, "scn.placeTemplate", {
    sceneId: recordId("area-hall", "scene"),
    shape: "sphere",
    x: 5,
    y: 11,
    size: 5,
    angle: 0,
    label: "Smoke",
  })) as { templateId: string };
  const player = await rolePage(browser);
  await player.goto(link("Player 1"));
  await live(player);
  const sheet = await miraSheet(player);
  await rollSpell(sheet, "Fireball");
  const init = await openWindow(dm, "cbt.initiative");
  await init.getByTestId("cbt-init-card").last().click();
  const popup = dm.getByTestId("cbt-popup");
  const rows = popup.getByTestId("cbt-popup-target-row");
  const rowOf = (name: string) =>
    rows.filter({ has: dm.locator("[data-target-name]").getByText(name, { exact: true }) });
  const pick = (scope: Locator, id: string, value: string) =>
    scope.locator(`[data-testid="${id}"][data-value="${value}"]`).click();
  const roll = popup.getByTestId("area-roll-saves");

  // Two templates, neither hers nor named Fireball: the list. Esc closes it, not the popup.
  const options = dm.getByTestId("area-template-option");
  await popup.getByTestId("area-targets").click();
  await expect(options).toHaveCount(2);
  await dm.screenshot({ path: test.info().outputPath("list.png") });
  await dm.keyboard.press("Escape");
  await expect(options).toHaveCount(0);
  await expect(popup).toBeVisible();
  await popup.getByTestId("area-targets").click();
  const fog = options.filter({ hasText: "Fog Cloud" });
  await expect(fog).toContainText("5 ft radius · by DM · 2 creatures");
  await fog.click();
  await expect(rows).toHaveCount(2);
  await expect(popup.getByTestId("area-taken")).toHaveText("Fog Cloud, by DM");
  for (const name of ["Quasit", "Thorn"]) {
    await popup.getByTestId("cbt-popup-target-add").click();
    await dm.getByTestId("cbt-popup-target-option").filter({ hasText: name }).click();
  }
  await expect(rows).toHaveCount(4);
  await roll.click();
  await expect(roll).toHaveText("Saves rolled");
  await popup.getByTestId("cbt-popup-damage").fill("8");

  // adv on a rolled row: its save isn't current, and is again once switched back.
  const quasit = rowOf("Quasit");
  const result = quasit.getByTestId("area-save-result");
  const first = await result.textContent();
  await quasit.getByTestId("area-adv").click();
  await expect(result).toHaveText("—");
  await expect(roll).toHaveText("Roll saves (1)");
  await quasit.getByTestId("area-adv").click();
  await expect(result).toHaveText(first ?? "");
  await expect(roll).toHaveText("Saves rolled");
  await quasit.getByTestId("area-adv").click();
  await roll.click();
  await expect(roll).toHaveText("Saves rolled");
  await expect(quasit.getByTestId("area-adv")).toHaveAttribute("data-value", "off");

  // Thorn by hand; Nothing re-presets the others only.
  const thorn = rowOf("Thorn");
  await expect(popup.getByTestId("area-unset-saves")).toHaveText("Thorn: set the save");
  await pick(thorn, "area-save-option", "half");
  await expect(popup.getByTestId("area-unset-saves")).toHaveCount(0);
  await expect(thorn.getByTestId("cbt-popup-target-preview")).toHaveText("10 → 6");
  await pick(popup, "area-on-success-option", "none");
  const states = await rows.evaluateAll((els) =>
    els.map((e) =>
      ["area-save-result", "area-save"].map((id) =>
        e.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-value"),
      ),
    ),
  );
  for (const [saved, save] of states) {
    if (saved !== "none") expect(save).toBe(saved === "success" ? "none" : "full");
  }
  await expect(thorn.getByTestId("area-save")).toHaveAttribute("data-value", "half");

  // Defense after the save: 8 → 4 → 2. Esc in its list leaves the popup.
  await thorn.getByTestId("cbt-popup-target-mult").click();
  const defenses = dm.getByTestId("cbt-popup-target-mult-option");
  await expect(defenses).toHaveCount(4);
  await dm.keyboard.press("Escape");
  await expect(defenses).toHaveCount(0);
  await expect(popup).toBeVisible();
  await thorn.getByTestId("cbt-popup-target-mult").click();
  await pick(dm.locator("body"), "cbt-popup-target-mult-option", "half");
  await expect(thorn.getByTestId("cbt-popup-target-preview")).toHaveText("10 → 8");
  await popup.getByTestId("cbt-popup-dismiss").click();
  await expect(popup).toHaveCount(0);

  // The SRD's Sacred Flame: a success does nothing.
  await rollSpell(sheet, "Sacred Flame");
  await init.getByTestId("cbt-init-card").last().click();
  await expect(popup.getByTestId("area-on-success")).toHaveAttribute("data-value", "none");
  await popup.getByTestId("cbt-popup-dismiss").click();
  await expect(popup).toHaveCount(0);
  await dmIntent(dm, secret, "scn.deleteTemplate", { templateId: smoke.templateId });
  await player.context().close();
  await dm.context().close();
});

test("FR-AREA-24 the DM's own sphere stays while the popup is open; Later brings back the AoE tool with it", async ({
  browser,
}) => {
  const { secret, recordId } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  await live(dm);
  await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
  await drawSphere(dm);
  const init = await openWindow(dm, "cbt.initiative");
  const goblin = init.getByTestId("cbt-init-row").filter({
    has: dm.getByTestId("cbt-init-row-name").getByText("Goblin 2", { exact: true }),
  });
  await goblin.getByTestId("cbt-init-row-attack").click();
  await rollNow(
    dm.locator('[data-testid="cbt-init-row-attack-option"][data-value="damage"]').first(),
  );
  const popup = dm.getByTestId("cbt-popup");
  await expect(popup).toBeVisible();
  await expect(dm.getByTestId("map-tool-select")).toHaveAttribute("data-state", "on");
  await dm.waitForTimeout(500);
  expect(await ephemerals(dm)).toEqual(["eph-own"]);
  await expect(popup.getByTestId("area-roll-saves")).toHaveCount(0);
  await expect(popup.getByTestId("area-targets")).toHaveAttribute("data-value", "eph-own");
  await popup.getByTestId("area-targets").click();
  // The attacker isn't in its own area.
  await expect(popup.getByTestId("cbt-popup-target-row")).toHaveCount(10);
  await popup.getByTestId("cbt-popup-later").click();
  await expect(popup).toHaveCount(0);
  await expect(dm.getByTestId("map-tool-aoe")).toHaveAttribute("data-state", "on");
  expect(await ephemerals(dm)).toEqual(["eph-own"]);

  // Another scene with the popup open: it ends there and then, and doesn't come back with the tool.
  await init.getByTestId("cbt-init-card").last().click();
  await expect(popup).toBeVisible();
  expect(await ephemerals(dm)).toEqual(["eph-own"]);
  const res = await dm.request.post("/api/scenes", {
    headers: { Authorization: `Bearer ${secret}` },
    data: { name: "Next room", mapAssetId: recordId("images", "asset", 0) },
  });
  expect(res.ok()).toBe(true);
  const scenes = await openWindow(dm, "map.scenes");
  await sceneRow(dm, "Next room").getByRole("button").first().click();
  await expect(popup.getByTestId("area-targets")).toBeDisabled();
  await sceneRow(dm, "Goblin Warren").getByRole("button").first().click();
  await expect(popup.getByTestId("area-targets")).toBeEnabled(); // "Fog Cloud"
  expect(await ephemerals(dm)).toEqual([]);
  await scenes.getByTestId("ui-window-close").click();
  await popup.getByTestId("cbt-popup-dismiss").click();
  await dm.context().close();
});

for (const theme of ["gilt", "default"] as const) {
  test(`FR-AREA-05 FR-AREA-16 (sec. 7) 20 rows at 1280×720 in ${theme}: one line each, columns in line, "N more" under the list, buttons and Apply in view, no player's token covered; a 21st turns both off`, async ({
    browser,
  }) => {
    const { secret, link, recordId } = e2eEnv();
    const encounterId = recordId("area-combat", "encounter");
    const dm = await rolePage(browser);
    await storedTheme(dm, theme);
    await dm.setViewportSize({ width: 1280, height: 720 });
    await loginDm(dm, secret);
    await live(dm);
    await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
    // Mira low on the left: clear of the popup as it opens there (even with one more row), under it
    // once its list is full, unless it was placed for that height. Moved after the map is fitted,
    // and home again at the end, so both themes measure the same view.
    const moveMira = (col: number, row: number) =>
      dmIntent(dm, secret, "map.teleportToken", {
        tokenId: recordId("area-hall", "token", 0),
        col,
        row,
      });
    await moveMira(3, 13);
    if (theme === "gilt") {
      await dmIntent(dm, secret, "cbtx.addCombatants", {
        encounterId,
        items: [{ definitionId: recordId("enemy-1", "imported-entity"), quantity: 11 }],
      });
    }
    const player = await rolePage(browser);
    await player.goto(link("Player 1"));
    await live(player);
    const sheet = await miraSheet(player);

    const init = await openWindow(dm, "cbt.initiative");
    await rollSpell(sheet, "Fireball");
    await init.getByTestId("cbt-init-card").last().click();
    const popup = dm.getByTestId("cbt-popup");
    await expect(popup.getByTestId("area-save-dc")).toHaveText(/DC 15 DEX/);
    await dm.screenshot({ path: test.info().outputPath("open.png") });
    const at = await box(popup);

    const rows = popup.getByTestId("cbt-popup-target-row");
    const goblins = dm
      .getByTestId("cbt-popup-target-option")
      .filter({ hasText: /Goblin|Quasit|Cloaked/ });
    // Everything that adds height: the template's name, a player's row, a full list.
    await popup.getByTestId("area-targets").click();
    await expect(popup.getByTestId("area-taken")).toHaveText("Fog Cloud, by DM");
    await expect(rows).toHaveCount(2);
    await popup.getByTestId("cbt-popup-target-add").click();
    await dm.getByTestId("cbt-popup-target-option").filter({ hasText: "Thorn" }).click();
    await expect(rows).toHaveCount(3);
    for (let n = 4; n <= 20; n++) {
      await popup.getByTestId("cbt-popup-target-add").click();
      await goblins.first().click();
      await expect(rows).toHaveCount(n);
    }
    await expect(popup.getByTestId("area-roll-saves")).toHaveText("Roll saves (19)");
    await popup.getByTestId("area-roll-saves").click();
    await expect(popup.getByTestId("area-roll-saves")).toHaveText("Saves rolled");
    await expect(popup.locator('[data-testid="area-save-result"][data-value="none"]')).toHaveCount(
      1,
    );
    await expect(popup.getByTestId("area-unset-saves")).toHaveText("Thorn: set the save");

    // Placed at its full height when it opened: it grew in place, and covers neither player's token.
    const full = await box(popup);
    await dm.screenshot({ path: test.info().outputPath(`full-${theme}.png`) });
    console.log(`20 rows, ${theme}: popup ${JSON.stringify(full)}`);
    expect([full.x, full.y]).toEqual([at.x, at.y]);
    expect(full.y + full.h).toBeLessThanOrEqual(720);
    const pcs = await footprintsOf(dm, ["Mira", "Thorn"]);
    expect(pcs.map((p) => p.label).sort()).toEqual(["Mira", "Thorn"]);
    expect(pcs.filter((p) => overlaps(full, p)).map((p) => p.label)).toEqual([]);
    // The list scrolls; the save line, Roll saves and Apply are on screen.
    const list = popup.locator('[data-slot="card-targets"]');
    expect((await box(list)).h).toBeLessThanOrEqual(288);
    for (const id of [
      "area-on-success",
      "area-roll-saves",
      "area-taken",
      "cbt-popup-more",
      "area-unset-saves",
      "cbt-popup-apply",
    ]) {
      await expect(popup.getByTestId(id)).toBeInViewport({ ratio: 1 });
    }
    // A row's controls stay on one line and leave its name room.
    const lines = await rows.evaluateAll((els) =>
      els.map((e) => {
        const line = e.firstElementChild as HTMLElement;
        const name = e.querySelector("[data-target-name]") as HTMLElement;
        return {
          text: name.textContent,
          over: line.scrollWidth - line.clientWidth,
          name: name.clientWidth,
          cut: name.scrollWidth > name.clientWidth,
        };
      }),
    );
    expect(lines.filter((l) => l.over > 0 || (l.cut && l.name < 60))).toEqual([]);
    // Save and Defense start at the same place on every row, a player's (no adv) included, and
    // hovering a row (Remove shows) moves nothing.
    const starts = () =>
      rows.evaluateAll((els) => {
        const at = (e: Element, id: string) =>
          Math.round(e.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().x ?? -1);
        return [
          ...new Set(els.map((e) => `${at(e, "area-save")} ${at(e, "cbt-popup-target-mult")}`)),
        ];
      });
    const columns = await starts();
    expect(columns).toHaveLength(1);
    await rows.first().hover();
    await expect(rows.first().getByTestId("cbt-popup-target-remove")).toBeVisible();
    expect(await starts()).toEqual(columns);

    // "N more": the rows not wholly in the list; it scrolls to them, and goes at the end.
    const more = popup.getByTestId("cbt-popup-more");
    const below = () =>
      list.evaluate((el) => {
        const ul = el.querySelector("ul") as HTMLElement;
        const fold = ul.getBoundingClientRect().bottom + 1;
        return [...ul.children].filter((r) => r.getBoundingClientRect().bottom > fold).length;
      });
    const hidden = await below();
    expect(hidden).toBeGreaterThan(10);
    await expect(more).toHaveText(`${hidden} more`);

    await more.click();
    await expect.poll(below).toBeLessThan(hidden);
    await expect(more).toHaveText(`${await below()} more`);
    await list.locator("ul").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(more).toBeHidden();

    // FR-AREA-05: the 21st.
    await popup.getByTestId("cbt-popup-target-add").click();
    await goblins.first().click();
    await expect(rows).toHaveCount(21);
    await expect(popup.getByTestId("cbt-popup-max-targets")).toHaveText("Max 20 targets");
    await expect(popup.getByTestId("area-roll-saves")).toBeDisabled();
    await expect(popup.getByTestId("cbt-popup-apply")).toBeDisabled();
    await popup.getByTestId("cbt-popup-dismiss").click();
    await expect(popup).toHaveCount(0);
    await moveMira(3, 7);
    await player.context().close();
    await dm.context().close();
  });
}
